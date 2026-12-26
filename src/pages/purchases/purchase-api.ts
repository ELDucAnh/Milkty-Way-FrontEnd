import { useRef, useState } from "react";
import { ApiError, getBackendStaff } from "../../utils/backend-auth";
import { useToast } from "../../components/common/useToast";
import { listManagedInventoryItems, type InventoryItem } from "../inventory/inventory-api";
import { listLots, listWarehouses, stockError, type Lot } from "../inventory/stock-api";
import { allOperationRows, operationPage, readOperation, writeOperation } from "../shared/operations-api";
import { vietnamToday } from "../reports/report-api";

type DocumentRow = { id: string; code: string; lockVersion: number };
export type Supplier = DocumentRow & {
  name: string;
  taxCode: string;
  province: string;
  address: string;
  category: string;
  contactPerson: string;
  phone: string;
  email: string;
  partnerSince: string;
  paymentTerm: string;
  foodSafetyStandard: string;
  isActive: boolean;
};
export const statuses = {
  DRAFT: "Bản nháp",
  PLACED: "Đã đặt",
  PARTIAL: "Nhận một phần",
  RECEIVED: "Đã nhận đủ",
  CANCELLED: "Đã hủy",
};
export type Purchase = DocumentRow & {
  supplierId: string;
  warehouseId: string;
  status: keyof typeof statuses;
  orderDate: string;
  expectedDelivery: string;
  paymentTerm: string;
  note: string;
  total: string;
  paid: string;
  creditVnd: string;
  refundedVnd: string;
  netTotalVnd: string;
  netPaidVnd: string;
  debtVnd: string;
  refundDueVnd: string;
  lines: {
    id: string;
    inventoryItemId: string;
    orderedQuantity: string;
    receivedQuantity: string;
    remainingQuantity?: string;
    unitPrice: string;
  }[];
};
type Receipt = {
  id: string;
  code: string;
  document: string;
  attachmentFileId?: string | null;
  receivedBy: string;
  receivedAt: string;
  purchaseOrderId?: string | null;
  lines: {
    id: string;
    purchaseLineId: string | null;
    quantity: string;
    qualityAtReceipt: Lot["quality"] | null;
    lot: Lot | null;
    note: string;
  }[];
};
export type SupplierReturn = DocumentRow & {
  purchaseOrderId: string;
  createdBy: string;
  status: "DRAFT" | "CONFIRMED" | "CANCELLED";
  reason: string;
  creditVnd: string;
  settlement: "CREDIT" | "REPLACEMENT" | "RETURN_ONLY";
  lines: { receiptLineId: string; quantity: string; creditVnd: string }[];
};
type Refund = { id: string; purchaseOrderId: string; code: string; amount: string; reason: string; createdAt: string };
export function purchaseRights() {
  const actor = getBackendStaff();
  const read = actor?.permissions.includes("inventory.read") ?? false;
  const admin = read && actor?.role === "ADMIN";
  return {
    read,
    admin,
    actor,
    manage: admin && actor.permissions.includes("inventory.purchaseManage"),
    receive: read && (actor?.permissions.includes("inventory.receive") ?? false),
  };
}
export const documentCode = (prefix: string) =>
  [prefix, vietnamToday().replace(/-/g, ""), crypto.randomUUID().slice(0, 8)].join("-").toUpperCase();
export const money = (n: string | number) =>
  Number(n).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " đ";
export const validMoney = (n: string) => /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(n);
export const validCost = (n: string) => /^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(n);
export const validQty = (n: string) => /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(n);
export const difference = (a: string | number, b: string | number) =>
  Math.round((Number(a) - Number(b)) * 1000) / 1000;
export function lineTotal(q: string, c: string) {
  if (!validQty(q) || !validCost(c)) return 0;
  const scaled = (n: string, places: number) => {
    const [whole, part = ""] = n.split(".");
    return BigInt(whole + part.padEnd(places, "0"));
  };
  return Number((scaled(q, 3) * scaled(c, 6) + 5000000n) / 10000000n) / 100;
}
function rows<T>(resource: string, filters: Record<string, string> = {}) {
  return allOperationRows<T>((page, size) => operationPage("/inventory/" + resource, page, filters, size));
}
export const listSuppliers = () => rows<Supplier>("suppliers");
export const getSupplier = (id: string) => readOperation<Supplier>("/inventory/suppliers/" + id);
export const listOrders = () => rows<Purchase>("purchase-orders");
const purchasePath = (id: string) => "/inventory/purchase-orders/" + encodeURIComponent(id);
export const getOrder = (id: string) => readOperation<Purchase>(purchasePath(id));
export const listPurchaseReturns = (purchaseOrderId: string) =>
  rows<SupplierReturn>("supplier-returns", { purchaseOrderId });
export const listPurchaseRefunds = (id: string) => readOperation<Refund[]>(purchasePath(id) + "/refunds");
export const listReceipts = () => rows<Receipt>("receipts");
export const getReturn = (id: string) => readOperation<SupplierReturn>("/inventory/supplier-returns/" + id);
export const postInventory = <T = unknown>(path: string, body: unknown) =>
  writeOperation<T>("/inventory/" + path, "POST", body);
export const placeOrder = ({ id, lockVersion }: Purchase) =>
  postInventory("purchase-orders/" + id + "/place", { lockVersion });
export function paymentLimits(order: Purchase) {
  const cents = (value: string) => Math.round(Number(value) * 100);
  return {
    min: (cents(order.paid) + 1) / 100,
    max: (cents(order.netTotalVnd) + cents(order.refundedVnd)) / 100,
  };
}
export async function loadDetail(id: string) {
  const [order, returns, refunds, receipts] = await Promise.all([
    getOrder(id),
    listPurchaseReturns(id),
    listPurchaseRefunds(id),
    listReceipts(),
  ]);
  const ids = new Set(order.lines.map((l) => l.id));
  const returned = new Map<string, number>();
  for (const doc of returns) {
    if (doc.status !== "CONFIRMED") continue;
    for (const line of doc.lines)
      returned.set(line.receiptLineId, (returned.get(line.receiptLineId) ?? 0) + Number(line.quantity));
  }
  const sources = receipts.flatMap((r) =>
    r.lines
      .filter((l) => l.purchaseLineId && ids.has(l.purchaseLineId))
      .map((l) => {
        const available =
          l.lot && l.qualityAtReceipt
            ? Math.max(
                0,
                Math.min(
                  difference(l.quantity, returned.get(l.id) ?? 0),
                  difference(l.lot.quantity, l.lot.reservedQuantity),
                ),
              )
            : 0;
        return { ...l, receipt: r.code, available };
      }),
  );
  return { order, returns, refunds, sources };
}
export async function loadCatalog() {
  const [suppliers, ingredients, warehouses] = await Promise.all([
    listSuppliers(),
    listManagedInventoryItems(),
    listWarehouses(),
  ]);
  return { suppliers, ingredients, central: warehouses.filter((w) => w.kind === "CENTRAL" && w.isActive) };
}
export function orderView(order: Purchase, ingredients: InventoryItem[], suppliers: Supplier[]) {
  return {
    ...order,
    source: order,
    supplier: suppliers.find((s) => s.id === order.supplierId)?.name ?? order.supplierId,
    lines: order.lines.map((l) => ({
      ...l,
      ingredientId: l.inventoryItemId,
      unit: ingredients.find((i) => i.id === l.inventoryItemId)?.baseUnit ?? "",
      orderedQuantity: Number(l.orderedQuantity),
      receivedQuantity: Number(l.receivedQuantity),
      remainingQuantity: l.remainingQuantity == null
        ? difference(l.orderedQuantity, l.receivedQuantity)
        : Number(l.remainingQuantity),
      unitPrice: Number(l.unitPrice),
    })),
  };
}
export type OrderView = ReturnType<typeof orderView>;
export async function loadOrders() {
  const [catalog, orders, stock] = await Promise.all([loadCatalog(), listOrders(), listLots({})]);
  return {
    ...catalog,
    purchaseOrders: orders.map((o) => orderView(o, catalog.ingredients, catalog.suppliers)),
    lots: stock.filter((l) => catalog.central.some((w) => w.id === l.warehouseId) && Number(l.quantity) > 0),
  };
}
export async function loadReceiving() {
  const [data, records] = await Promise.all([loadOrders(), listReceipts()]);
  const actor = getBackendStaff();
  const byLine = new Map(
    data.purchaseOrders.flatMap((o) => o.lines.map((l) => [l.id, { order: o, line: l }] as const)),
  );
  const receipts = records.map((r) => ({
    ...r,
    purchaseOrderId: r.purchaseOrderId ?? byLine.get(r.lines[0]?.purchaseLineId ?? "")?.order.id,
    receiver: r.receivedBy === actor?.id ? actor.fullName : r.receivedBy,
    lines: r.lines.map((l) => {
      const line = byLine.get(l.purchaseLineId ?? "")?.line;
      return {
        ...l,
        ingredientId: l.lot?.inventoryItemId ?? line?.ingredientId,
        lotCode: l.lot?.code,
        receivedQuantity: Number(l.quantity),
        unit: l.lot?.baseUnit ?? line?.unit,
        quality:
          l.qualityAtReceipt === "PASS" ? "pass" : l.qualityAtReceipt === "QUARANTINE" ? "fail" : "unknown",
      };
    }),
  }));
  return { ...data, receipts };
}
export function usePurchaseAction(reload: () => void) {
  const toast = useToast();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>, success = "", onConflict = reload, onUncertain?: () => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await action();
      if (success) {
        toast.success(success);
        reload();
      }
    } catch (e) {
      if (onUncertain && (!(e instanceof ApiError) || e.status >= 500)) {
        toast.warning("Chưa xác định kết quả. Kiểm tra lại đơn trước khi gửi tiếp.");
        onUncertain();
        return;
      }
      toast.error(stockError(e));
      if (e instanceof ApiError && [404, 409].includes(e.status)) onConflict();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, run };
}

import { useRef, useState } from "react";
import { useToast } from "../../components/common/useToast";
import { staffRequest, getBackendStaff, ApiError } from "../../utils/backend-auth";
import { loadStaffNames, operationPage, readOperation } from "../shared/operations-api";
import { listManagedInventoryItems, type InventoryItem } from "./inventory-api";
import { listLots, listWarehouses, stockError, type Lot, type Warehouse } from "./stock-api";
import { vietnamToday } from "../reports/report-api";
import { validQty } from "../purchases/purchase-api";

type Versioned = { id: string; lockVersion: number };
type Document = Versioned & { code: string; date: string; shift: string };
export type Plan = Document & {
  warehouseId: string;
  createdBy: string;
  status: "DRAFT" | "PENDING" | "APPROVED";
  expectedCups: number;
  note: string;
  lines: { id: string; inventoryItemId: string; quantity: string; approvedQuantity: string | null }[];
};
export type Transfer = Document & {
  sourceId: string;
  destinationId: string;
  planId: string | null;
  senderId: string;
  receiverId: string | null;
  sentAt: string | null;
  discrepancyReason: string;
  status: "DRAFT" | "PENDING_DISPATCH" | "IN_TRANSIT" | "RECEIVED" | "DISCREPANCY";
  lines: {
    id: string;
    lotId: string;
    destinationLotId: string | null;
    proposedQuantity: string;
    sentQuantity: string;
    receivedQuantity: string | null;
  }[];
};
export const transferStatus = {
  DRAFT: "draft",
  PENDING_DISPATCH: "pending-dispatch",
  IN_TRANSIT: "in-transit",
  RECEIVED: "received",
  DISCREPANCY: "discrepancy",
} as const;
export type AllocationStatus = (typeof transferStatus)[Transfer["status"]];
export const transferLabels = {
  draft: "Bản nháp",
  "pending-dispatch": "Chờ xuất",
  "in-transit": "Đang giao",
  received: "Đã nhận",
  discrepancy: "Có chênh lệch",
};
export const getStore = (data: { stores: Warehouse[] }, id: string) => data.stores.find((s) => s.id === id);
export const getIngredient = (data: { ingredients: InventoryItem[] }, id: string) =>
  data.ingredients.find((s) => s.id === id);
export const positive = (value: string) => validQty(value) && Number(value) > 0;
export const milli = (value: string | number) => Math.round(Number(value) * 1000);
export function availableLotQuantity(lot: Lot, today = vietnamToday()) {
  return lot.quality === "PASS" && !lot.isLocked && (!lot.expiryDate || lot.expiryDate > today)
    ? Math.max(0, milli(lot.quantity) - milli(lot.reservedQuantity)) / 1000
    : 0;
}
export function staffName(id: string | null, names?: ReadonlyMap<string, string>) {
  if (!id) return "—";
  const actor = getBackendStaff();
  return actor?.id === id ? actor.fullName : names?.get(id) ?? "Chưa rõ tên";
}
export async function workflowRows<T>(resource: string, filters: Record<string, string> = {}) {
  const page = (n: number) => operationPage<T>("/inventory/" + resource, n, filters, 100);
  const first = await page(1);
  const rows = first.data.slice();
  const count = Math.ceil((first.meta?.total ?? rows.length) / 100);
  for (let n = 2; n <= count; n += 4) {
    const parts = await Promise.all(
      Array.from({ length: Math.min(4, count - n + 1) }, (_, i) => page(n + i)),
    );
    for (const part of parts) rows.push(...part.data);
  }
  return rows;
}
export const readFlow = <T>(path: string) => readOperation<T>("/inventory/" + path);
export async function saveFlow<T = unknown>(path: string, body: unknown, method: "POST" | "PUT" = "POST") {
  return (await staffRequest<T>("/inventory/" + path, { method, body: JSON.stringify(body) })).data;
}
export const transition = <T = unknown>(
  resource: string,
  row: Versioned,
  action: string,
  fields: Record<string, unknown> = {},
) => saveFlow<T>(resource + "/" + row.id + "/" + action, { ...fields, lockVersion: row.lockVersion });
export function useFlowAction(reload: () => void, onConflict: () => void) {
  const toast = useToast();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  async function run(task: () => Promise<unknown>, success = "", done?: () => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await task();
      done?.();
      if (success) {
        toast.success(success);
        reload();
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError && error.code?.startsWith("IN_") ? error.message : stockError(error),
      );
      if (error instanceof ApiError && [409, 404].includes(error.status)) {
        onConflict();
        reload();
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, run };
}
export const destinations = () => readFlow<Warehouse[]>("transfer-destinations");
export function planView(plan: Plan, ingredients: InventoryItem[]) {
  return {
    ...plan,
    storeId: plan.warehouseId,
    status: ({ DRAFT: "draft", PENDING: "pending", APPROVED: "approved" } as const)[plan.status],
    lines: plan.lines.map((l) => ({
      ...l,
      ingredientId: l.inventoryItemId,
      quantity: Number(l.quantity),
      unit: getIngredient({ ingredients }, l.inventoryItemId)?.baseUnit ?? "",
    })),
  };
}
export type DistributionPlan = ReturnType<typeof planView>;
export function transferView(ticket: Transfer, lots: Lot[], names?: ReadonlyMap<string, string>) {
  return {
    ...ticket,
    storeId: ticket.destinationId,
    sender: staffName(ticket.senderId, names),
    receiver: staffName(ticket.receiverId, names),
    status: transferStatus[ticket.status],
    lines: ticket.lines.map((l) => {
      const lot = lots.find((x) => x.id === l.lotId) ?? lots.find((x) => x.id === l.destinationLotId);
      return {
        ...l,
        batchId: lot?.code ?? l.lotId,
        ingredientId: lot?.inventoryItemId ?? "",
        unit: lot?.baseUnit ?? "",
        sentQuantity: Number(l.sentQuantity),
        receivedQuantity: l.receivedQuantity === null ? null : Number(l.receivedQuantity),
      };
    }),
  };
}
export type AllocationTicket = ReturnType<typeof transferView>;
export async function loadTransfers() {
  const [ingredients, sources, stores, lots, plans, tickets] = await Promise.all([
    listManagedInventoryItems(),
    listWarehouses(),
    destinations(),
    listLots({}),
    workflowRows<Plan>("plans", { status: "APPROVED" }),
    workflowRows<Transfer>("transfers"),
  ]);
  const names = await loadStaffNames(tickets.flatMap(t => [t.senderId, t.receiverId]));
  return {
    ingredients,
    sources: sources.filter((w) => w.isActive),
    stores: stores.filter((w) => w.isActive),
    lots: lots.map((l) => ({ ...l, ingredientId: l.inventoryItemId, lotCode: l.code })),
    plans: plans.map((p) => planView(p, ingredients)),
    allocations: tickets.map((t) => transferView(t, lots, names)),
  };
}
export function remainingPlan(plan: DistributionPlan, tickets: AllocationTicket[]) {
  const remaining = new Map(plan.lines.map((l) => [l.ingredientId, milli(l.approvedQuantity ?? "0")]));
  for (const t of tickets)
    if (t.planId === plan.id)
      for (const l of t.lines)
        if (remaining.has(l.ingredientId)) {
          remaining.set(l.ingredientId, Math.max(0, remaining.get(l.ingredientId)! - milli(l.sentQuantity)));
        }
  return remaining;
}
export function planLots(plan: DistributionPlan, tickets: AllocationTicket[], lots: Lot[]) {
  const remaining = remainingPlan(plan, tickets);
  return lots.flatMap((l) => {
    const need = remaining.get(l.inventoryItemId) ?? 0;
    const take = Math.min(need, milli(availableLotQuantity(l)));
    remaining.set(l.inventoryItemId, need - take);
    return take > 0 ? [{ lotId: l.id, quantity: String(take / 1000) }] : [];
  });
}

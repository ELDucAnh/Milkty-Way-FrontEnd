import { ApiError, getBackendStaff, staffRequest } from "../../utils/backend-auth";
import { formatQuantity } from "../shared/formatters";
import { operationPage, readOperation, writeOperation } from "../shared/operations-api";
import { orderReadError, type OrderDetail } from "./order-api";

export const returnStatuses = { PENDING: "Chờ duyệt", APPROVED: "Đã duyệt", REJECTED: "Đã từ chối", COMPLETED: "Hoàn tất" };
type ReturnStatus = keyof typeof returnStatuses;
export const dispositions = { NO_RESTOCK: "Giữ riêng", DISCARD: "Hủy bỏ", RESTOCK: "Nhập lại kho" };
type StockItem = { lotId: string; quantity: string };
type ReturnLine = { orderItemId: string; quantity: number; disposition: keyof typeof dispositions; stockItems?: StockItem[] };
export type ReplacementLine = {
  variantId: string;
  quantity: number;
  options?: { optionValueId: string; quantity?: number; code?: string; isDefaultApplied?: boolean }[];
};
type Mode = "EXCHANGE" | "REFUND";
type OrderRef = { id: string; code: string };
type Actor = { id: string; name: string };
export type SalesReturn = {
  id: string; code: string; order: OrderRef; branch: OrderRef & { name: string };
  status: ReturnStatus; mode: Mode; reason: string; refundVnd: number; lockVersion: number; createdAt: string;
  lines: (ReturnLine & {
    id: string; productName: string; sku: string; amountVnd: number;
    stockItems: { lotId: string; quantity: string }[];
  })[];
  replacementLines: (ReplacementLine & { sku?: string; productName?: string; lineTotalVnd?: number })[];
  replacementSubtotalVnd?: number | null;
  replacementTotalVnd: number | null; differenceVnd: number | null;
  replacementOrder: OrderRef | null;
  refunds: { id: string; paymentId: string; amountVnd: number; createdAt: string }[];
  refundPlan?: { paymentId: string; method: string; amountVnd: number; refundedVnd: number; refundIds: string[]; status: "PENDING" | "REFUNDED" }[];
  refundedVnd?: number;
  pendingRefundVnd?: number;
  history: { action: "CREATED" | Exclude<ReturnStatus, "PENDING">; by: Actor | null; at: string; note: string | null }[];
};
export type ReturnableItems = {
  order: OrderRef;
  eligible: boolean; reason: string | null; refundableVnd: number;
  items: { orderItemId: string; productName: string; sku: string; quantity: number; remainingQuantity: number;
    returnedQuantity: number; heldQuantity: number; maxRefundVnd: number; returnedVnd?: number; heldVnd?: number }[];
  canRestock?: boolean;
  restockableLots?: RestockableLot[];
};
export type RestockableLot = { lotId: string; lotCode: string; itemName: string; unitCode: string; maxQuantity: string };
export type ReturnInput = {
  orderId: string; mode: Mode; reason: string; lines: ReturnLine[]; replacementLines?: ReplacementLine[];
};
export type CompleteReturnInput = { lockVersion: number; shiftId?: string; replacementOrderId?: string };

const returnPath = (id: string) => "/returns/" + encodeURIComponent(id);
export const listReturns = (page: number, filters: Record<string, string>, size: number) =>
  operationPage<SalesReturn>("/returns", page, filters, size);
export const getSalesReturn = (id: string) => readOperation<SalesReturn>(returnPath(id));
export const getReturnableItems = (orderId: string) =>
  readOperation<ReturnableItems>(`/orders/${encodeURIComponent(orderId)}/returnable-items`);
const attemptSlot = (orderId: string) => `milktyway.return.v1:${getBackendStaff()?.id}:${orderId}`;

export function pendingSalesReturn(orderId: string): { key: string; input: ReturnInput } | null {
  try {
    return JSON.parse(sessionStorage.getItem(attemptSlot(orderId)) ?? "null");
  } catch {
    return null;
  }
}

export async function createSalesReturn(input: ReturnInput) {
  const slot = attemptSlot(input.orderId);
  const previous = pendingSalesReturn(input.orderId);
  if (previous && JSON.stringify(previous.input) !== JSON.stringify(input))
    throw new Error("Có yêu cầu lập phiếu đang chờ xác nhận. Hãy gửi lại yêu cầu đó.");
  const attempt = previous ?? { key: crypto.randomUUID(), input };
  sessionStorage.setItem(slot, JSON.stringify(attempt));
  try {
    const response = await staffRequest<SalesReturn>("/returns", {
      method: "POST",
      headers: { "Idempotency-Key": attempt.key },
      body: JSON.stringify(attempt.input),
    });
    sessionStorage.removeItem(slot);
    return response.data;
  } catch (error) {
    if (error instanceof ApiError) {
      const rejected = [400, 403, 404, 422].includes(error.status) ||
        (error.status === 409 && (error.code === "OR_RETURN_ORDER_NOT_PAID" || error.code === "OR_RETURN_ORDER_NOT_COMPLETED"));
      const uncertainReplay = previous && (error.status === 403 || error.status === 404 ||
        error.code === "OR_RETURN_QUANTITY_EXCEEDED");
      if (rejected && !uncertainReplay) sessionStorage.removeItem(slot);
    }
    throw error;
  }
}

function lotLimitError(lot: RestockableLot, maxQuantity: string | number) {
  return `Lô ${lot.lotCode} vượt hạn mức nhập lại. Tối đa ${formatQuantity(maxQuantity)} ${lot.unitCode} cho cả phiếu.`;
}

export function restockError(lines: ReturnLine[], lots: RestockableLot[]) {
  const byId = new Map(lots.map(lot => [lot.lotId, lot]));
  const used = new Map<string, number>();
  for (const line of lines) {
    if (line.disposition !== "RESTOCK") continue;
    if (!line.stockItems?.length || line.stockItems.length > 20) return "Chọn từ 1 đến 20 lô cho mỗi dòng nhập lại.";
    for (const item of line.stockItems) {
      if (!item.lotId || !/^\d{1,9}(?:\.\d{1,3})?$/.test(item.quantity) || Number(item.quantity) <= 0)
        return "Chọn lô và nhập số lượng dương, tối đa 3 chữ số thập phân.";
      const total = (used.get(item.lotId) ?? 0) + Math.round(Number(item.quantity) * 1000);
      const lot = byId.get(item.lotId);
      if (!lot) return "Lô đã chọn không còn khả dụng. Vui lòng chọn lại lô.";
      if (total > Math.round(Number(lot.maxQuantity) * 1000)) return lotLimitError(lot, lot.maxQuantity);
      used.set(item.lotId, total);
    }
  }
  return "";
}
export const decideSalesReturn = (row: SalesReturn, decision: "APPROVE" | "REJECT", note: string) =>
  writeOperation<SalesReturn>(returnPath(row.id) + "/decision", "POST", {
    decision, lockVersion: row.lockVersion, note: note.trim() || undefined,
  });
export const completeSalesReturn = (id: string, input: CompleteReturnInput) =>
  writeOperation<SalesReturn>(returnPath(id) + "/complete", "POST", input);

const replacementErrors: Record<string, string> = {
  NOT_FOUND: "Chọn đơn POS thay thế khác đơn gốc.",
  OTHER_BRANCH: "Đơn thay thế phải cùng chi nhánh với phiếu.",
  CANCELLED: "Đơn thay thế đã bị hủy.",
  NOT_PAID: "Đơn thay thế phải được thanh toán đầy đủ.",
  ALREADY_LINKED: "Đơn thay thế đã gắn với phiếu đổi món khác.",
  ITEMS_MISMATCH: "Đơn thay thế cần khớp từng dòng món, số lượng và tùy chọn đã báo giá.",
  TOTAL_MISMATCH: "Tạm tính của đơn thay thế không khớp báo giá trên phiếu.",
};

export function replacementError(row: SalesReturn, order: OrderDetail) {
  if (order.id === row.order.id) return replacementErrors.NOT_FOUND;
  if (order.branch.id !== row.branch.id) return replacementErrors.OTHER_BRANCH;
  if (order.status === "CANCELLED") return replacementErrors.CANCELLED;
  if (order.paymentStatus !== "PAID") return replacementErrors.NOT_PAID;
  if (row.replacementOrder && row.replacementOrder.id !== order.id) return "Phiếu đã gắn với một đơn thay thế khác.";

  // The new contract compares each priced line (including defaults) before discounts.
  if (row.replacementSubtotalVnd !== undefined) {
    const signatures = (lines: ReplacementLine[]) => lines.map(line => JSON.stringify([
      line.variantId, line.quantity,
      (line.options ?? []).map(option => `${option.optionValueId}:${option.quantity ?? 1}`).sort(),
    ])).sort().join("\n");
    if (signatures(row.replacementLines) !== signatures(order.items)) {
      return row.replacementSubtotalVnd === null
        ? "Phiếu cũ thiếu cấu hình món thay thế khớp với đơn POS. Cần đối soát phiếu trước khi hoàn tiền."
        : replacementErrors.ITEMS_MISMATCH;
    }
    if (row.replacementSubtotalVnd !== null && order.subtotalVnd !== row.replacementSubtotalVnd) return replacementErrors.TOTAL_MISMATCH;
    if (row.replacementSubtotalVnd === null && order.totalVnd !== row.replacementTotalVnd) return replacementErrors.TOTAL_MISMATCH;
    return "";
  }

  return matchesLegacyReplacement(row, order) ? "" : "Đơn thay thế phải khớp món, tùy chọn, số lượng và tổng tiền trên phiếu.";
}

function matchesLegacyReplacement(row: SalesReturn, order: OrderDetail) {
  if (order.totalVnd !== row.replacementTotalVnd) return false;
  const counts = (lines: ReplacementLine[]) => {
    const result = new Map<string, number>();
    for (const line of lines) {
      const options = (line.options ?? []).map(option => `${option.optionValueId}:${option.quantity ?? 1}`).sort();
      const key = JSON.stringify([line.variantId, options]);
      result.set(key, (result.get(key) ?? 0) + line.quantity);
    }
    return result;
  };
  const expected = counts(row.replacementLines);
  const matches = (actual: Map<string, number>) =>
    expected.size === actual.size && [...expected].every(([key, quantity]) => actual.get(key) === quantity);
  if (matches(counts(order.items))) return true;

  // Phiếu lưu tùy chọn đã gửi, còn đơn POS lưu cả mặc định do BE tự thêm.
  return matches(counts(order.items.map(item => ({
    ...item,
    options: item.options.filter(option =>
      !(option.isDefaultApplied === true && option.unitPriceVnd === 0 && option.quantity === 1)),
  }))));
}

export function returnError(error: unknown, lots?: RestockableLot[]) {
  if (error instanceof ApiError) {
    if (error.code === "OR_RETURN_RESTOCK_INVALID") {
      const lot = lots?.find(item => item.lotId === error.details?.lotId);
      const max = error.details?.maxQuantity;
      if (lot && (typeof max === "string" || typeof max === "number")) return lotLimitError(lot, max);
    }
    if (error.code === "OR_RETURN_REPLACEMENT_REQUIRED") return "Nhập mã đơn POS thay thế đã thanh toán.";
    if (error.code === "OR_RETURN_REPLACEMENT_INVALID" && typeof error.details?.reason === "string")
      return replacementErrors[error.details.reason] ?? error.message;
    if (error.code === "PA_SHIFT_REQUIRED") return "Chọn ca đang mở để hoàn tiền mặt.";
    if (error.code?.startsWith("PA_") || error.code?.startsWith("OR_RETURN_")) return error.message;
  }
  return orderReadError(error);
}

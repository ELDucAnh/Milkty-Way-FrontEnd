import { ApiError } from "../../utils/backend-auth";
import { operationPage, readOperation, writeOperation } from "../shared/operations-api";
import { orderReadError, type OrderDetail } from "./order-api";

export const returnStatuses = { PENDING: "Chờ duyệt", APPROVED: "Đã duyệt", REJECTED: "Đã từ chối", COMPLETED: "Hoàn tất" };
type ReturnStatus = keyof typeof returnStatuses;
export const dispositions = { NO_RESTOCK: "Giữ riêng", DISCARD: "Hủy bỏ", RESTOCK: "Nhập lại kho" };
type ReturnLine = { orderItemId: string; quantity: number; disposition: keyof typeof dispositions };
export type ReplacementLine = {
  variantId: string;
  quantity: number;
  options?: { optionValueId: string; quantity?: number }[];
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
  replacementLines: ReplacementLine[]; replacementTotalVnd: number | null; differenceVnd: number | null;
  replacementOrder: OrderRef | null;
  refunds: { id: string; paymentId: string; amountVnd: number; createdAt: string }[];
  history: { action: "CREATED" | Exclude<ReturnStatus, "PENDING">; by: Actor | null; at: string; note: string | null }[];
};
export type ReturnableItems = {
  order: OrderRef;
  eligible: boolean; reason: string | null; refundableVnd: number;
  items: { orderItemId: string; productName: string; sku: string; quantity: number; remainingQuantity: number;
    returnedQuantity: number; heldQuantity: number; maxRefundVnd: number }[];
};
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
export const createSalesReturn = (input: ReturnInput) => writeOperation<SalesReturn>("/returns", "POST", input);
export const decideSalesReturn = (row: SalesReturn, decision: "APPROVE" | "REJECT", note: string) =>
  writeOperation<SalesReturn>(returnPath(row.id) + "/decision", "POST", {
    decision, lockVersion: row.lockVersion, note: note.trim() || undefined,
  });
export const completeSalesReturn = (id: string, input: CompleteReturnInput) =>
  writeOperation<SalesReturn>(returnPath(id) + "/complete", "POST", input);

export function matchesReplacement(row: SalesReturn, order: OrderDetail) {
  if (order.id === row.order.id || order.branch.id !== row.branch.id || order.channel !== "COUNTER" ||
    order.status === "CANCELLED" || order.paymentStatus !== "PAID" || order.totalVnd !== row.replacementTotalVnd) return false;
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

export function returnError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === "PA_SHIFT_REQUIRED") return "Chọn ca đang mở để hoàn tiền mặt.";
    if (error.code?.startsWith("PA_")) return error.message;
  }
  return orderReadError(error);
}

import { ApiError, getBackendStaff, staffRequest } from "../../utils/backend-auth";
import { allOperationRows, listTerminals, operationPage, readOperation, writeOperation } from "../shared/operations-api";
import type { OrderDetail } from "./order-api";
import type { ShiftRecord } from "./cash-handover-api";
import { getTerminalStatus, shiftStatus } from "./cash-handover-api";
export type { ShiftRecord } from "./cash-handover-api";

type Method = OrderDetail["paymentMethod"];
export type Refund = {
  id: string; paymentId: string; amountVnd: number; reason: string; createdAt: string;
};
export type Payment = OrderDetail["payments"][number] & {
  orderId: string; shiftId: string | null; createdAt: string; expiresAt: string | null;
  failureReason: string | null;
  checkoutUrl?: string | null;
  qrContent?: string | null;
  qrDataUrl?: string | null;
};
export type PaymentHistory = Payment & { refunds: Refund[] };
export type Reconciliation = {
  shiftId: string; openingCashVnd: number; closingCashVnd: number | null;
  expectedCashVnd: number; differenceVnd: number | null;
  methods: {
    method: Method; succeededVnd: number; refundedVnd: number;
    netVnd: number; voidedVnd: number; pendingCount: number;
  }[];
};

export function canUsePaymentShift({ branchId, terminalId }: Pick<ShiftRecord, "branchId" | "terminalId">, actor = getBackendStaff()) {
  return !!actor && (actor.role === "ADMIN" || actor.assignments.some(assignment =>
    assignment.branchId === branchId &&
    (actor.role !== "POS_STAFF" || !assignment.terminalId || assignment.terminalId === terminalId)));
}

export const cashMethod = (method: Method) => method === "CASH" || method === "COD";

export const refundable = (payment: PaymentHistory) =>
  payment.status === "SUCCEEDED" ? payment.amountVnd - payment.refunds.reduce((sum, item) => sum + item.amountVnd, 0) : 0;
export const listShifts = (branchId: string, status = "") =>
  allOperationRows<ShiftRecord>((page, size) => operationPage("/cash-shifts", page, { branchId, status }, size));

export async function listCurrentOpenShifts(branchId: string) {
  const [terminals, shifts] = await Promise.all([listTerminals(branchId), listShifts(branchId, "OPEN")]);
  const currentIds = new Set(terminals.filter(terminal => terminal.branchId === branchId && terminal.isActive).map(terminal => terminal.id));
  return shifts.filter(shift => shift.branchId === branchId && currentIds.has(shift.terminalId) && shiftStatus(shift) === "OPEN");
}

export async function checkPaymentShift(shift: ShiftRecord) {
  const current = await getTerminalStatus(shift.terminalId);
  if (current.terminal.branchId !== shift.branchId || current.terminal.id !== shift.terminalId ||
      current.status !== "OPEN" || current.shift?.id !== shift.id) {
    throw new ApiError(409, "PA_SHIFT_CLOSED", "Ca đã thay đổi. Chọn lại ca đang mở tại quầy hiện hành.");
  }
}
export const reconcileShift = (id: string) => readOperation<Reconciliation>(`/cash-shifts/${id}/reconciliation`);
export async function listPayments(orderId: string) {
  const path = `/orders/${orderId}/payments`;
  const slot = storageKey(path);
  const rows = await readOperation<PaymentHistory[]>(path);
  // A pending attempt can be resumed directly, even when the original POST response was lost.
  if (rows.some(row => row.status === "PENDING")) sessionStorage.removeItem(slot);
  return rows;
}
export const getPayment = (id: string) => readOperation<PaymentHistory>(`/payments/${id}`);
export const cancelPayment = (id: string) => writeOperation<Payment>(`/payments/${id}/cancel`, "POST");
export const settlePayment = (id: string, action: "confirm" | "verify", input: {
  outcome: "SUCCEEDED" | "FAILED" | "CANCELLED"; note: string; tenderedVnd?: number;
}) => writeOperation<Payment>(`/payments/${id}/${action}`, "POST", input);

type RefundInput = { amountVnd: number; reason: string; shiftId?: string };
type CreateInput = { method: Method; shiftId?: string };
type Attempt<T> = { key: string; input: T };
const storageKey = (path: string) => `milktyway.payment.v1:${getBackendStaff()?.id}:${path}`;
const refundPath = (id: string) => `/payments/${id}/refunds`;
export function pendingRefund(id: string): Attempt<RefundInput> | null {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey(refundPath(id))) ?? "null");
  } catch {
    return null;
  }
}
export function pendingCreation(orderId: string): Attempt<CreateInput> | null {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey(`/orders/${orderId}/payments`)) ?? "null");
  } catch {
    return null;
  }
}

// A lost response must be replayed with the original actor, payload and key, even after reload.
async function postOnce<T>(path: string, input: object, initialKey?: string) {
  const slot = storageKey(path);
  const previous: Attempt<object> | null = JSON.parse(sessionStorage.getItem(slot) ?? "null");
  const attempt = previous ?? { key: initialKey ?? crypto.randomUUID(), input };
  if (JSON.stringify(attempt.input) !== JSON.stringify(input)) {
    throw new Error("Còn yêu cầu chưa rõ kết quả. Vui lòng kiểm tra lại giao dịch trước khi đổi nội dung.");
  }
  sessionStorage.setItem(slot, JSON.stringify(attempt));
  try {
    const result = await staffRequest<T>(path, {
      method: "POST", headers: { "Idempotency-Key": attempt.key }, body: JSON.stringify(attempt.input),
    });
    sessionStorage.removeItem(slot);
    return result.data;
  } catch (error) {
    if (error instanceof ApiError && [400, 404, 409, 422].includes(error.status)) sessionStorage.removeItem(slot);
    throw error;
  }
}

export const createPayment = (orderId: string, method: Method, shiftId?: string, key?: string) =>
  postOnce<Payment>(`/orders/${orderId}/payments`, { method, ...(shiftId && { shiftId }) }, key);
export const refundPayment = (id: string, input: RefundInput) => postOnce<Refund>(refundPath(id), input);

export function paymentError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404) return "Không tìm thấy giao dịch hoặc ca trong phạm vi của bạn.";
    if (error.status === 403) return "Bạn không có quyền thao tác tại chi nhánh hoặc quầy này.";
    if (error.status === 401) return "Phiên đăng nhập đã hết hạn.";
    if (error.status === 429) return "Thao tác quá nhanh. Vui lòng đợi rồi thử lại.";
    if (error.code === "PA_REFUND_EXCEEDS_PAYMENT" && typeof error.details?.reservedVnd === "number" &&
      error.details.reservedVnd > 0 && typeof error.details.refundableVnd === "number") {
      return `Giao dịch đang giữ ${error.details.reservedVnd.toLocaleString("vi-VN")} đ cho phiếu trả. Có thể hoàn riêng tối đa ${error.details.refundableVnd.toLocaleString("vi-VN")} đ.`;
    }
    if (error.code?.startsWith("PA_") || error.code?.startsWith("OR_")) return error.message;
  }
  if (error instanceof Error && error.message.startsWith("Còn yêu cầu")) return error.message;
  if (error instanceof DOMException && ["QuotaExceededError", "SecurityError"].includes(error.name))
    return "Không lưu được yêu cầu. Kiểm tra quyền lưu trữ của trình duyệt và tải lại giao dịch.";
  return "Chưa xác định được kết quả. Kiểm tra kết nối và tải lại trước khi tiếp tục.";
}

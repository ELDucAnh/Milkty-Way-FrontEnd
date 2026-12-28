import { ApiError, type BackendStaff } from "../../utils/backend-auth";
import { branchTerminal } from "../../utils/branch-terminal";
import { inventoryError } from "../inventory/inventory-api";
import { listTerminals, readOperation, writeOperation, type Terminal } from "../shared/operations-api";

export type HandoverCount = { lotId: string; countedQuantity: string };
export type Handover = {
  id: string; requesterId: string; requesterName: string; requestedAt: string;
  reviewerId: string; reviewerName: string; confirmedAt: string | null;
  reviewerEmployeeCode?: string | null;
  closingCashVnd: number; expectedCashVnd: number; note: string | null; inventory: HandoverCount[];
};
export const shiftStatusLabel = { OPEN: "Đang mở", HANDOVER_PENDING: "Chờ xác nhận", CLOSED: "Đã đóng" };
export type ShiftRecord = {
  id: string; terminalId: string; terminalCode: string; branchId: string; openedById: string;
  openedByName?: string; closedById?: string | null; status?: keyof typeof shiftStatusLabel;
  openedAt: string; closedAt: string | null; openingCashVnd: number; closingCashVnd: number | null;
  note: string | null; handover?: Handover | null;
  lastRejection?: { requesterId: string; reviewerName: string; rejectedAt: string; reason: string } | null;
};
export const shiftStatus = (shift: ShiftRecord) =>
  shift.status ?? (shift.closedAt ? "CLOSED" : shift.handover ? "HANDOVER_PENDING" : "OPEN");

export const canReviewHandovers = (actor: BackendStaff | null) =>
  actor?.role === "BRANCH_MANAGER" && actor.permissions.includes("shifts.verifyHandover");

export function handoverMode(shift: ShiftRecord, actor: BackendStaff | null) {
  const status = shiftStatus(shift);
  if (status === "OPEN" && actor?.permissions.includes("shifts.close")) return "send";
  if (status === "HANDOVER_PENDING" && shift.handover && actor) {
    if (shift.handover.requesterId === actor.id) return "sent";
    if (canReviewHandovers(actor) && shift.handover.reviewerId === actor.id) return "review";
  }
  return "view";
}

export const handoverTitles = {
  send: "Gửi bàn giao",
  sent: "Bàn giao đã gửi",
  review: "Duyệt bàn giao",
  view: "Biên bản bàn giao",
};

export const terminalStatusLabel = {
  AVAILABLE: "Sẵn sàng", OPEN: "Đang mở", HANDOVER_PENDING: "Chờ xác nhận", INACTIVE: "Tạm ngưng",
};
type TerminalState = { terminal: Terminal; status: keyof typeof terminalStatusLabel; shift: ShiftRecord | null };
type HandoverPreview = {
  shift: ShiftRecord; expectedCashVnd: number; cashReceivedVnd: number;
  cashRefundedVnd: number; pendingCount: number;
  eligibleReviewers: { id: string; fullName: string; employeeCode: string }[];
};
const shiftPath = (id: string) => "/cash-shifts/" + encodeURIComponent(id);
export const getTerminalStatus = (id: string) =>
  readOperation<TerminalState>("/pos-terminals/" + encodeURIComponent(id) + "/status");
export const setTerminalStatus = (terminal: Terminal, reason: string) =>
  writeOperation<Terminal>("/pos-terminals/" + encodeURIComponent(terminal.id), "PATCH", {
    isActive: !terminal.isActive, reason: reason.trim(), lockVersion: terminal.lockVersion,
  });
export async function openCashShift(terminal: Terminal, grantedId: string | null | undefined, cash: { openingCashVnd?: number }) {
  const current = branchTerminal(terminal.branchId, await listTerminals(terminal.branchId), grantedId);
  if (current?.id !== terminal.id) throw new ApiError(409, "BR_SHIFT_TERMINAL_CHANGED");
  const { status } = await getTerminalStatus(current.id);
  if (status !== "AVAILABLE") throw new ApiError(409, "BR_SHIFT_TERMINAL_CHANGED");
  return writeOperation<ShiftRecord>("/cash-shifts/open", "POST", { terminalId: current.id, ...cash });
}
export const getHandoverPreview = (id: string) =>
  readOperation<HandoverPreview>(shiftPath(id) + "/handover-preview");
export async function requestHandover(preview: HandoverPreview, body: {
  closingCashVnd: number; reviewerId: string; note: string | null; inventory: HandoverCount[];
}) {
  const { id } = preview.shift;
  const current = await getHandoverPreview(id);
  if (current.shift.id !== id || shiftStatus(current.shift) !== "OPEN" || current.pendingCount !== 0 ||
      current.shift.openingCashVnd !== preview.shift.openingCashVnd ||
      current.cashReceivedVnd !== preview.cashReceivedVnd || current.cashRefundedVnd !== preview.cashRefundedVnd ||
      current.expectedCashVnd !== preview.expectedCashVnd) {
    throw new ApiError(409, "BR_HANDOVER_CONFLICT");
  }
  if (!current.eligibleReviewers?.some(reviewer => reviewer.id === body.reviewerId)) {
    throw new ApiError(422, "BR_INVALID_REVIEWER");
  }
  return writeOperation<ShiftRecord>(shiftPath(id) + "/handover/request", "POST", body);
}
export const confirmHandover = (id: string, handoverId: string, confirmRecount: boolean) =>
  writeOperation<ShiftRecord>(shiftPath(id) + "/handover/confirm", "POST",
    { handoverId, confirmCash: true, confirmInventory: true, confirmRecount });
export const withdrawHandover = (id: string, handoverId: string) =>
  writeOperation<ShiftRecord>(shiftPath(id) + "/handover/withdraw", "POST", { handoverId });

export const handoverRejectionMaxLength = 300;
export function rejectHandover(id: string, handoverId: string, reason: string) {
  const trimmed = reason.trim();
  if (!trimmed || trimmed.length > handoverRejectionMaxLength) {
    throw new ApiError(422, "BR_INVALID_REJECTION_REASON");
  }
  return writeOperation<ShiftRecord>(shiftPath(id) + "/handover/reject", "POST", { handoverId, reason: trimmed });
}

export function handoverError(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "BR_HANDOVER_CONFLICT": return "Dữ liệu ca đã thay đổi hoặc còn giao dịch chờ. Kiểm tra lại trước khi tiếp tục.";
      case "BR_INVALID_REVIEWER": return "Quản lý đã chọn không còn đủ điều kiện xác nhận ca này. Vui lòng chọn lại.";
      case "BR_INVALID_REJECTION_REASON": return "Nhập lý do trả phiếu từ 1 đến 300 ký tự.";
      case "BR_HANDOVER_REASON_REQUIRED": return "Nhập lý do khi đóng thay người mở ca.";
      case "BR_INVALID_HANDOVER_LOTS": return "Kiểm tra lại các lô kiểm đếm của chi nhánh.";
      case "BR_HANDOVER_RECOUNT_REQUIRED": return "Xác nhận đã đếm lại tiền trước khi chốt ca.";
    }
  }
  return inventoryError(error);
}

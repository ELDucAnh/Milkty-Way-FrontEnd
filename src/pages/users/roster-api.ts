import { allOperationRows, operationPage, readOperation, writeOperation } from "../shared/operations-api";
import type { BackendStaff } from "../../utils/backend-auth";
export type WorkShift = {
  id: string;
  branchId: string;
  userId: string;
  startsAt: string;
  endsAt: string;
  status: "SCHEDULED" | "CANCELLED";
  lockVersion: number;
  note: string;
};
export const changeLabels = {
  PENDING_ACCEPTANCE: "Chờ nhận",
  PENDING_APPROVAL: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối",
  CANCELLED: "Đã hủy",
};
export type Change = {
  id: string;
  clientRequestId: string;
  shift: WorkShift;
  shiftId: string;
  shiftVersion: number;
  lockVersion: number;
  requesterId: string;
  replacementId: string;
  status: keyof typeof changeLabels;
  reason: string;
  decisionReason: string;
};
export const actions = {
  ACCEPT: "Nhận ca",
  DECLINE: "Từ chối",
  APPROVE: "Duyệt",
  REJECT: "Bác yêu cầu",
  CANCEL: "Rút yêu cầu",
};
export type Action = keyof typeof actions;
export const pending = (c: Change) => c.status === "PENDING_ACCEPTANCE" || c.status === "PENDING_APPROVAL";
export const future = (s: WorkShift) => s.status === "SCHEDULED" && Date.parse(s.startsAt) > Date.now();
export function decisions(c: Change, actor: BackendStaff): Action[] {
  if (!pending(c)) return [];
  if (c.requesterId === actor.id) return ["CANCEL"];
  const valid = future(c.shift) && c.shift.lockVersion === c.shiftVersion && c.shift.userId === c.requesterId;
  if (c.replacementId === actor.id)
    return valid && c.status === "PENDING_ACCEPTANCE" ? ["ACCEPT", "DECLINE"] : ["DECLINE"];
  if (
    actor.role === "ADMIN" ||
    (actor.role === "BRANCH_MANAGER" && actor.assignments.some((a) => a.branchId === c.shift.branchId))
  )
    return valid && c.status === "PENDING_APPROVAL" ? ["APPROVE", "REJECT"] : ["REJECT"];
  return [];
}
export const vnTime = (value: string) => new Date(value + "+07:00").toISOString();
export async function loadRoster(day: string, branchId = "", userId = "") {
  const from = vnTime(day + "T00:00");
  const to = new Date(Date.parse(from) + 31 * 86400000).toISOString();
  const [shifts, changes] = await Promise.all([
    allOperationRows<WorkShift>((page, size) =>
      operationPage("/staff/work-shifts", page, { from, to, branchId, userId }, size),
    ),
    allOperationRows<Change>((page, size) => operationPage("/staff/shift-changes", page, { branchId }, size)),
  ]);
  return {
    shifts,
    changes: userId ? changes.filter((c) => c.requesterId === userId || c.replacementId === userId) : changes,
  };
}

export function shiftTimeError(startsAt: string, endsAt: string, now = Date.now()) {
  const start = Date.parse(startsAt);
  const duration = Date.parse(endsAt) - start;
  if (!Number.isFinite(duration) || start <= now) return "Ca phải bắt đầu trong tương lai.";
  if (duration <= 0 || duration > 86400000) return "Giờ kết thúc phải sau giờ bắt đầu và cách tối đa 24 giờ.";
  return "";
}

type Replacement = Pick<BackendStaff, "id" | "employeeCode" | "fullName" | "role">;
export const replacements = (shiftId: string) =>
  readOperation<Replacement[]>("/staff/shift-replacements?" + new URLSearchParams({ shiftId }));
export const createShift = (input: Pick<WorkShift, "branchId" | "userId" | "startsAt" | "endsAt" | "note">) =>
  writeOperation<WorkShift>("/staff/work-shifts", "POST", input);
export const cancelShift = (s: WorkShift, reason: string) =>
  writeOperation<WorkShift>(`/staff/work-shifts/${s.id}/cancel`, "POST", {
    lockVersion: s.lockVersion,
    reason,
  });
export const requestChange = (s: WorkShift, replacementId: string, reason: string, clientRequestId: string) =>
  writeOperation<Change>("/staff/shift-changes", "POST", {
    shiftId: s.id,
    shiftVersion: s.lockVersion,
    replacementId,
    reason,
    clientRequestId,
  });
export const decideChange = (c: Change, action: Action, reason: string) =>
  writeOperation<Change>(`/staff/shift-changes/${c.id}/decision`, "POST", {
    action,
    lockVersion: c.lockVersion,
    reason,
  });

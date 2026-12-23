import { allOperationRows, operationPage } from "../shared/operations-api";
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
export async function loadRoster(day: string) {
  const from = vnTime(day + "T00:00");
  const to = new Date(Date.parse(from) + 31 * 86400000).toISOString();
  const [shifts, changes] = await Promise.all([
    allOperationRows<WorkShift>((page, size) =>
      operationPage("/staff/work-shifts", page, { from, to }, size),
    ),
    allOperationRows<Change>((page, size) => operationPage("/staff/shift-changes", page, {}, size)),
  ]);
  return { shifts, changes };
}

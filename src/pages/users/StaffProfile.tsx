import { getBackendStaff } from "../../utils/backend-auth";
import { readOperation, type StaffRow } from "../shared/operations-api";
export type Profile = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  address: string;
  employeeCode: string;
  profileVersion: number;
  avatarFileId?: string | null;
  createdAt: string;
};
export const myProfile = () => readOperation<Profile>("/users/me/profile");

export function inManagedStaffScope(actor: NonNullable<ReturnType<typeof getBackendStaff>>, target: StaffRow) {
  if (actor.role === "ADMIN") return true;
  if (actor.role !== "BRANCH_MANAGER" || !["POS_STAFF", "INVENTORY_STAFF"].includes(target.role)) return false;
  const branches = new Set(actor.assignments.map(a => a.branchId).filter(Boolean));
  return target.assignments.length
    ? target.assignments.every(({ branchId }) => !!branchId && branches.has(branchId))
    : !!target.reassignmentBranchId && branches.has(target.reassignmentBranchId);
}

export async function loadStaffProfile(target: StaffRow) {
  const actor = getBackendStaff();
  if (!actor) return null;
  if (actor.id === target.id) return myProfile();
  if (!actor.permissions.includes("users.read")) return null;
  if (!inManagedStaffScope(actor, target)) return null;
  return readOperation<Profile>(`/users/${encodeURIComponent(target.id)}/profile`);
}

export const mySessions = () =>
  readOperation<
    { id: string; createdAt: string; expiresAt: string; idleExpiresAt: string; current: boolean }[]
  >("/users/me/sessions");

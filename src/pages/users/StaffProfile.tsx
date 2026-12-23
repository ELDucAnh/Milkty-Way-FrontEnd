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
  createdAt: string;
};
export const myProfile = () => readOperation<Profile>("/users/me/profile");

export async function loadStaffProfile(target: StaffRow) {
  const actor = getBackendStaff();
  if (!actor) return null;
  if (actor.id === target.id) return myProfile();
  if (!actor.permissions.includes("users.read")) return null;
  if (actor.role !== "ADMIN") {
    if (actor.role !== "BRANCH_MANAGER" ||
        !["POS_STAFF", "INVENTORY_STAFF"].includes(target.role) ||
        !target.assignments.length ||
        !target.assignments.every(({ branchId }) =>
          branchId && actor.assignments.some(a => a.branchId === branchId))) return null;
  }
  return readOperation<Profile>(`/users/${encodeURIComponent(target.id)}/profile`);
}

export const mySessions = () =>
  readOperation<
    { id: string; createdAt: string; expiresAt: string; idleExpiresAt: string; current: boolean }[]
  >("/users/me/sessions");

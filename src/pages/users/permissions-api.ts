import { operationPage, readOperation, writeOperation, type StaffRow } from "../shared/operations-api";

export const matrixRoles = ["ADMIN", "BRANCH_MANAGER", "POS_STAFF", "INVENTORY_STAFF"] as const;
export type PermissionChange = { role: StaffRow["role"]; permission: string; allowed: boolean };
export type MatrixEntry = PermissionChange & { editable: boolean; defaultAllowed: boolean };
export type PermissionMatrix = { lockVersion: number; entries: MatrixEntry[] };
export const permissionKey = (entry: Pick<PermissionChange, "role" | "permission">) =>
  entry.role + ":" + entry.permission;
export function matrixChanges(matrix: PermissionMatrix, edits: Record<string, boolean>): PermissionChange[] {
  return matrix.entries.flatMap(entry => {
    const allowed = edits[permissionKey(entry)];
    return entry.editable && allowed !== undefined && allowed !== entry.allowed
      ? [{ role: entry.role, permission: entry.permission, allowed }] : [];
  });
}

const matrixPath = "/permissions/matrix";
export const getPermissionMatrix = () => readOperation<PermissionMatrix>(matrixPath);
export const savePermissionMatrix = (lockVersion: number, reason: string, changes: PermissionChange[]) =>
  writeOperation<PermissionMatrix>(matrixPath, "PATCH", { lockVersion, reason, changes });
export const resetPermissionMatrix = (lockVersion: number, reason: string) =>
  writeOperation<PermissionMatrix>(matrixPath + "/reset", "POST", { lockVersion, reason });

export type AuditRow = {
  id: string; actorId: string; actorName: string | null; targetId: string;
  targetType: string | null; branchId: string | null; warehouseId: string | null;
  action: string; reason: string; createdAt: string;
};
export const listAuditLogs = (page: number, filters: Record<string, string>) =>
  operationPage<AuditRow>("/audit-logs", page, filters);

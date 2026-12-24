import { getBackendStaff, getScopeTerminals, staffRequest, type BackendStaff } from "../../utils/backend-auth";

export const canOperate = (permission: string) => getBackendStaff()?.permissions.includes(permission) ?? false;

export async function readOperation<T>(path: string) {
  return (await staffRequest<T>(path)).data;
}

export async function writeOperation<T = unknown>(path: string, method: "PUT" | "POST" | "PATCH" | "DELETE", body?: unknown) {
  return (await staffRequest<T>(path, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })).data;
}

export const operationPageSize = 15;

export function operationPage<T, M = { page: number; pageSize: number; total: number }>(path: string, page: number, filters: Record<string, string> = {}, pageSize = operationPageSize) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return staffRequest<T[], M>(`${path}?${params}`);
}

export async function allOperationRows<T>(load: (page: number, pageSize: number) => ReturnType<typeof operationPage<T>>) {
  const pageSize = 100;
  const first = await load(1, pageSize);
  const remaining = Math.max(0, Math.ceil((first.meta?.total ?? first.data.length) / pageSize) - 1);
  const suffix = await Promise.all(Array.from({ length: remaining }, (_, index) => load(index + 2, pageSize)));
  return first.data.concat(...suffix.map(({ data }) => data));
}

export type Terminal = { id: string; branchId: string; code: string; isActive: boolean };
export const listTerminals = (branchId: string) => allOperationRows<Terminal>(
  (page, size) => operationPage("/pos-terminals", page, { branchId }, size),
);
export async function listShiftTerminals(branchId: string) {
  return getScopeTerminals(branchId) ?? listTerminals(branchId);
}

export function inBranchScope(branchId: string) {
  return getBackendStaff()?.scopes.some((scope) => scope.kind === "CHAIN" ||
    (scope.kind === "BRANCH" && scope.branchIds.includes(branchId))) ?? false;
}

export const staffRoleLabels = {
  ADMIN: "Quản trị viên",
  BRANCH_MANAGER: "Quản lý chi nhánh",
  POS_STAFF: "Nhân viên POS",
  INVENTORY_STAFF: "Nhân viên kho",
} satisfies Record<BackendStaff["role"], string>;

export type StaffRow = Omit<BackendStaff, "kind" | "permissions">;

export const listStaff = () => allOperationRows<StaffRow>((page, size) => operationPage("/users", page, {}, size));

// Names are optional display data. Keep the underlying record available if /users fails.
export async function loadStaffNames(ids: (string | null | undefined)[]) {
  const actor = getBackendStaff();
  const names = new Map<string, string>();
  if (actor) names.set(actor.id, actor.fullName);
  if (canOperate("users.read") && ids.some(id => id && !names.has(id))) {
    for (const person of await listStaff().catch(() => [])) {
      if (person.fullName?.trim()) names.set(person.id, person.fullName);
    }
  }
  return names;
}

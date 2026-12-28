import { currentStaff, setBackendSession, type Role } from "./auth";
import { branchTerminal } from "./branch-terminal";
import type { Branch } from "../pages/inventory/inventory-api";
import type { Terminal } from "../pages/shared/operations-api";

export const apiBaseUrl = (import.meta.env?.VITE_API_BASE_URL || "http://localhost:3000/api/v1").replace(/\/+$/, "");
const roles = {
  ADMIN: "owner",
  BRANCH_MANAGER: "manager",
  POS_STAFF: "cashier",
  INVENTORY_STAFF: "warehouse",
} as const satisfies Record<string, Role>;

type StaffScope =
  | { kind: "CHAIN" }
  | { kind: "BRANCH"; branchIds: string[] }
  | { kind: "WAREHOUSE"; warehouseIds: string[] };

export type BackendStaff = {
  kind: "STAFF";
  id: string;
  employeeCode: string;
  email: string;
  phone?: string | null;
  fullName: string;
  role: keyof typeof roles;
  status: "ACTIVE" | "LOCKED";
  scopes: StaffScope[];
  assignments: Array<{
    id: string;
    branchId: string | null;
    warehouseId: string | null;
    terminalId: string | null;
    startedAt: string;
  }>;
  permissions: string[];
  reassignmentBranchId?: string | null;
};

type Credentials = { accessToken: string; expiresIn: number };
type SessionStatus = "loading" | "ready" | "error";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code?: string, message?: string, readonly details?: Record<string, unknown>, readonly retryAfter?: number) {
    super(message || `MilktyWay API returned ${status}`);
  }
}

type ApiResult<T, M = { page: number; pageSize: number; total: number }> = { data: T; meta?: M };

async function requestResponse(path: string, options: RequestInit, timeout = 10_000) {
  const headers = new Headers(options.headers);
  headers.set("X-Requested-With", "MilktyWay");
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers,
    credentials: "include",
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.error?.code, body?.error?.message, body?.error?.details, Number(response.headers.get("Retry-After")));
  }
  return response;
}

async function jsonResult<T, M = { page: number; pageSize: number; total: number }>(response: Response): Promise<ApiResult<T, M>> {
  return response.status === 204 ? { data: undefined as T } : await response.json();
}

async function requestResult<T>(path: string, options: RequestInit = {}) {
  return jsonResult<T>(await requestResponse(path, options));
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  return (await requestResult<T>(path, options)).data;
}

export function requestStaffPasswordReset(email: string) {
  return request<{ expiresIn: number; resendAfterSeconds: number }>("/auth/password-reset/request", {
    method: "POST",
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
}

export async function confirmStaffPasswordReset(email: string, code: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  await request<void>("/auth/password-reset/confirm", {
    method: "POST",
    body: JSON.stringify({ email: normalizedEmail, code, password }),
  });
  if (staff?.email.toLowerCase() === normalizedEmail) endRevokedSession(staff.id);
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;
const sessionLock = "milktyway.staff.auth";
const sessionEventKey = "milktyway.staff.auth.changed";

function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request(sessionLock, operation) : operation();
}

let credentials: Credentials | null = null;
let staff: BackendStaff | null = null;
let activeBranchId: string | null = null;
let scopeBranches: Branch[] = [];
let scopeExpiresAt = 0;
let activeTerminalId: string | null = null;
let status: SessionStatus = "loading";
let restoring: Promise<void> | undefined;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

if (typeof window !== "undefined") setBackendSession(null);

export const getBackendStaff = () => staff;
export const getBackendBranchId = () => activeBranchId;
// Reuse only complete results from this session's recent /auth/me bootstrap.
export const getScopeBranches = () => Date.now() < scopeExpiresAt ? scopeBranches : [];
export const getBackendTerminalId = () => activeTerminalId;
export const getSessionStatus = () => status;

export async function staffResponse(path: string, options: RequestInit = {}, timeout?: number) {
  const userId = staff?.id;
  const token = credentials?.accessToken;
  if (!userId || !token) throw new ApiError(401);
  const send = (accessToken: string) => {
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    return requestResponse(path, { ...options, headers }, timeout);
  };
  try {
    return await send(token);
  } catch (error) {
if (!isUnauthorized(error)||(error instanceof ApiError&&error.code==="SO_PASSWORD_INCORRECT")) throw error;
    if (userId === staff?.id && token === credentials?.accessToken) await restoreSession(true);
    if (userId !== staff?.id || !credentials) throw error;
    return send(credentials.accessToken);
  }
}

export async function staffRequest<T, M = { page: number; pageSize: number; total: number }>(path: string, options: RequestInit = {}) {
  return jsonResult<T, M>(await staffResponse(path, options));
}

function notifyOtherTabs() {
  try { localStorage.setItem(sessionEventKey, Date.now().toString()); }
  catch { /* The current tab can still use its server session. */ }
}

if (typeof window !== "undefined") window.addEventListener("storage", (event) => {
  if (event.key === sessionEventKey) void restoreSession();
  if (event.key === "milktyway.staff.permissions.changed") void refreshStaffPermissions().catch(() => {});
});

let permissionsRefresh: Promise<void> | undefined;
export function refreshStaffPermissions(): Promise<void> {
  if (permissionsRefresh) return permissionsRefresh;
  const actor = staff;
  if (!actor) return Promise.resolve();
  permissionsRefresh = (async () => {
    const { data: profile } = await staffRequest<BackendStaff>("/auth/me");
    if (staff !== actor || profile.id !== actor.id) return;
    if (profile.role !== actor.role || profile.status !== actor.status ||
      JSON.stringify(profile.assignments) !== JSON.stringify(actor.assignments) ||
      JSON.stringify(profile.scopes) !== JSON.stringify(actor.scopes)) {
      await restoreSession(true);
      return;
    }
    const existing = currentStaff();
    if (!existing || existing.staffId !== actor.id) return;
    staff = profile;
    if (profile.permissions.join() !== actor.permissions.join() || profile.fullName !== existing.name) {
      setBackendSession({ staff: { ...existing, name: profile.fullName }, permissions: profile.permissions });
      if (profile.fullName !== existing.name) window.dispatchEvent(new Event("milktyway:profile-updated"));
    }
  })().finally(() => { permissionsRefresh = undefined; });
  return permissionsRefresh;
}

export async function refreshAfterMatrixWrite() {
  // Wait for any earlier read so it cannot overwrite the permissions after this write.
  await permissionsRefresh?.catch(() => {});
  try { localStorage.setItem("milktyway.staff.permissions.changed", crypto.randomUUID()); }
  catch { /* Focus refresh still works if storage is unavailable. */ }
  await refreshStaffPermissions();
}

function clearSession(nextStatus: SessionStatus) {
  clearTimeout(refreshTimer);
  credentials = null;
  staff = null;
  activeBranchId = null;
  scopeBranches = [];
  scopeExpiresAt = 0;
  activeTerminalId = null;
  status = nextStatus;
  setBackendSession(null);
}
export function endRevokedSession(userId:string){
if(staff?.id!==userId)return;
clearSession("ready");
notifyOtherTabs();
}
export function updateSignedInProfile(profile:Pick<BackendStaff,"id"|"fullName"|"phone">){
 const existing=currentStaff();
 if(!staff||profile.id!==staff.id||existing?.staffId!==profile.id)return;
 staff={...staff,fullName:profile.fullName,phone:profile.phone};
 setBackendSession({staff:{...existing,name:profile.fullName},permissions:staff.permissions});
 window.dispatchEvent(new Event("milktyway:profile-updated"));
}
async function readAssignment(profile: BackendStaff, accessToken: string) {
  const unassigned = { branchId: null, branchCode: null, counterCode: null, terminalId: null, scoped: [] as Branch[], terminalMissing: false };
  const assignedBranches = new Set(profile.scopes.flatMap(
    (scope) => scope.kind === "BRANCH" ? scope.branchIds : [],
  ));
  if (!assignedBranches.size) return unassigned;

  // Resolve codes for screens that still identify their local records by branch code.
  try {
    const endpoint = "/branches?pageSize=100";
    const first = await requestResult<Branch[]>(endpoint);
    const branches = first.data;
    if (first.meta && branches.filter(({ id }) => assignedBranches.has(id)).length < assignedBranches.size) {
      const remaining = await Promise.all(Array.from(
        { length: Math.ceil(first.meta.total / first.meta.pageSize) - 1 },
        (_, index) => request<Branch[]>(`${endpoint}&page=${index + 2}`),
      ));
      branches.push(...remaining.flat());
    }
    const assignment = profile.assignments.find(
      (entry) => entry.branchId && assignedBranches.has(entry.branchId) &&
        branches.some((branch) => branch.id === entry.branchId),
    );
    const branch = branches.find((entry) => entry.id === assignment?.branchId);
    if (!branch) return unassigned;

    const scoped = branches.filter(({ id }) => assignedBranches.has(id));
    let terminals: Terminal[] | undefined;
    if (profile.role === "POS_STAFF" || assignment?.terminalId) {
      const url = `/pos-terminals?branchId=${branch.id}&pageSize=100`;
      const options = { headers: bearer(accessToken) };
      try {
        const result = await requestResult<Terminal[]>(url, options);
        const pages = result.meta ? Math.ceil(result.meta.total / result.meta.pageSize) : 1;
        const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) },
          (_, index) => request<Terminal[]>(`${url}&page=${index + 2}`, options)));
        terminals = result.data.concat(...rest);
      } catch { /* Keep the branch but never assume access to a terminal. */ }
    }
    const counter = branchTerminal(branch.id, terminals ?? [], assignment?.terminalId);
    return { branchId: branch.id, branchCode: branch.code, counterCode: counter?.code ?? null,
      terminalId: counter?.id ?? null, scoped: scoped.length === assignedBranches.size ? scoped : [],
      terminalMissing: !!assignment?.terminalId && !!terminals && !terminals.some(item => item.id === assignment.terminalId) };
  } catch {
    return unassigned;
  }
}

async function loadSession(next: Credentials): Promise<void> {
  const readProfile = async () => {
    const profile = await request<BackendStaff>("/auth/me", { headers: bearer(next.accessToken) });
    if (profile.kind !== "STAFF" || profile.status !== "ACTIVE" ||
        !Object.prototype.hasOwnProperty.call(roles, profile.role)) {
      throw new ApiError(401);
    }
    return profile;
  };
  let profile = await readProfile();
  let scope = await readAssignment(profile, next.accessToken);
  if (scope.terminalMissing) {
    // A deployment can remap the assignment between /auth/me and the terminal list.
    profile = await readProfile();
    scope = await readAssignment(profile, next.accessToken);
  }
  const role = roles[profile.role];
  const { branchId, branchCode, counterCode, terminalId, scoped } = scope;
  scopeBranches = scoped;
  scopeExpiresAt = Date.now() + 30_000;
  credentials = next;
  staff = profile;
  activeBranchId = branchId;
  activeTerminalId = terminalId;
  status = "ready";
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => { void restoreSession(true); }, Math.max(1, next.expiresIn - 30) * 1000);
  setBackendSession({
    staff: {
      staffId: profile.id,
      name: profile.fullName,
      businessRole: role,
      loginRole: role,
      email: profile.email,
      branchId: branchCode,
      counterId: counterCode,
      canVerifyShift: false,
    },
    permissions: profile.permissions,
  });
}

async function refreshCredentials(): Promise<Credentials> {
  // Another tab may have rotated the cookie since this tab last used it.
  const { csrfToken } = await request<{ csrfToken: string }>("/auth/csrf?kind=STAFF");
  return request<Credentials>("/auth/refresh", {
    method: "POST",
    headers: { "X-CSRF-Token": csrfToken },
    body: JSON.stringify({ kind: "STAFF" }),
  });
}

const retryKey = "milktyway.auth.retryAt";
let retryAt = 0;

function setRetryAt(time: number) {
  retryAt = time;
  try {
    if (time) sessionStorage.setItem(retryKey, String(time));
    else sessionStorage.removeItem(retryKey);
  } catch { /* Storage can be disabled. Keep the cooldown for this page. */ }
}

function waitForRetry(time: number) {
  clearSession("error");
  refreshTimer = setTimeout(() => void restoreSession(), Math.max(0, time - Date.now()));
}

export function restoreSession(inBackground = false): Promise<void> {
  if (restoring) return restoring;
  if (!inBackground) clearSession("loading");
  restoring = withSessionLock(async () => {
    if (!retryAt) {
      try { retryAt = Number(sessionStorage.getItem(retryKey)); }
      catch { /* No persisted cooldown. */ }
    }
    if (retryAt > Date.now() && retryAt <= Date.now() + 3600000) return waitForRetry(retryAt);
    if (retryAt) setRetryAt(0);
    try { await loadSession(await refreshCredentials()); }
    catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        const seconds = Math.min(3600, Math.max(1, error.retryAfter || 60));
        setRetryAt(Date.now() + seconds * 1000);
        return waitForRetry(retryAt);
      }
      clearSession(isUnauthorized(error) ? "ready" : "error");
    }
  }).finally(() => { restoring = undefined; });
  return restoring;
}

export function loginStaff(email: string, password: string, remember: boolean): Promise<void> {
  return withSessionLock(async () => {
    const next = await request<Credentials>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: email.trim(), password, remember }),
    });
    try {
      await loadSession(next);
      setRetryAt(0);
      notifyOtherTabs();
    } catch (error) {
      clearSession("ready");
      throw error;
    }
  });
}

export function logoutStaff(): Promise<void> {
  return withSessionLock(async () => {
    try {
      if (credentials) {
        try {
          await request("/auth/logout", { method: "POST", headers: bearer(credentials.accessToken) });
        } catch (error) {
          if (!isUnauthorized(error)) throw error;
          const next = await refreshCredentials();
          credentials = next;
          await request("/auth/logout", { method: "POST", headers: bearer(next.accessToken) });
        }
      }
    } catch (error) {
      if (!isUnauthorized(error)) throw error;
    }
    clearSession("ready");
    notifyOtherTabs();
  });
}

export function loginErrorMessage(error: unknown): string {
  if (isUnauthorized(error)) return "Email hoặc mật khẩu chưa đúng, hoặc tài khoản đã bị khóa.";
  if (error instanceof ApiError && (error.status === 400 || error.status === 422))
    return "Thông tin đăng nhập không hợp lệ. Vui lòng kiểm tra lại email và mật khẩu.";
  if (error instanceof ApiError && error.status === 429) return "Bạn thử đăng nhập quá nhiều lần. Vui lòng đợi rồi thử lại.";
  return "Không đăng nhập được vào máy chủ. Vui lòng kiểm tra kết nối và thử lại.";
}

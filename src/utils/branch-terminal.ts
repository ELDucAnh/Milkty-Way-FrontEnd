// BE still requires a terminal UUID. Keep explicit grants and resolve branch-only
// grants consistently even with legacy seed data containing multiple terminals.
export function branchTerminal<T extends { id: string; branchId: string; code: string; isActive?: boolean }>(
  branchId: string | null,
  terminals: readonly T[],
  grantedId?: string | null,
) {
  if (!branchId) return null;
  const active = terminals.filter(item => item.branchId === branchId && item.isActive !== false);
  if (grantedId) return active.find(item => item.id === grantedId) ?? null;
  return active.sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }) || a.id.localeCompare(b.id))[0] ?? null;
}

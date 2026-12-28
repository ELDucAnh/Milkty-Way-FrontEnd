import { listWarehouses, stockError, type Warehouse } from "../inventory/stock-api";
import { branchTerminal } from "../../utils/branch-terminal";
import RosterButton from "./RosterButton";
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { ApiError, getBackendStaff } from "../../utils/backend-auth";
import { listScopedBranches, listManagedBranches, type Branch } from "../inventory/inventory-api";
import { InventoryError, InventoryHeader, SaveButtons, useInventoryQuery, useInventorySave } from "../inventory/inventory-ui";
import { canOperate, inBranchScope, listTerminals, operationPage, staffRoleLabels, writeOperation, type StaffRow } from "../shared/operations-api";
import { fieldText, OperationsPager, submitForm, uuidPattern } from "../shared/operations-ui";
import { inManagedStaffScope } from "./StaffProfile";

type Panel = { kind: "details" | "access" | "assignment"; user: StaffRow };
const subordinate = (role: StaffRow["role"]) => role === "POS_STAFF" || role === "INVENTORY_STAFF";

export function StaffPermissionsPage() {
  const staff = getBackendStaff();
  return <div className="space-y-5">
    <InventoryHeader title="Quyền của tài khoản" subtitle="Các quyền của bạn trong phiên đăng nhập này.">
      <Link className="btn btn-secondary" to="/users">Danh sách nhân viên</Link>
    </InventoryHeader>
    {staff && <section className="card space-y-3 p-4">
      <h2 className="font-semibold">{staffRoleLabels[staff.role]}</h2>
      <ul className="flex flex-wrap gap-2">{staff.permissions.map((permission) => <li key={permission}><Badge>{permission}</Badge></li>)}</ul>
    </section>}
  </div>;
}

export default function StaffOperationsPage() {
  const actor = getBackendStaff();
  const admin = actor?.role === "ADMIN";
  const [page, setPage] = useState(1);
  const [panel, setPanel] = useState<Panel>();
  const canManageBranches = canOperate("branches.manage");
  const canReadWarehouses = canOperate("inventory.read");
  const load = useCallback(() => operationPage<StaffRow>("/users", page), [page]);
  const loadWarehouses = useCallback(() => (canReadWarehouses ? listWarehouses() : Promise.resolve([])), [canReadWarehouses]);
  const query = useInventoryQuery(load);
  const branchQuery = useInventoryQuery(canManageBranches ? listManagedBranches : listScopedBranches);
  const warehouseQuery = useInventoryQuery(loadWarehouses, stockError);
  const branchName = (id: string) => branchQuery.data?.find((item) => item.id === id)?.code ?? id;
  const warehouseName = (id: string) => {
    const wh = warehouseQuery.data?.find((item) => item.id === id);
    return wh ? `${wh.code} · ${wh.name}` : id;
  };
  const destinations = branchQuery.data?.filter(({ id, isActive }) => isActive && inBranchScope(id)) ?? [];
  const toast = useToast();
  const close = () => setPanel(undefined);
  function saved(message: string) {
    close();
    query.reload();
    toast.success(message);
  }
  const canManage = (record: StaffRow) => !!actor && actor.id !== record.id && inManagedStaffScope(actor, record);

  return <div className="space-y-5">
    <InventoryHeader title="Nhân viên" subtitle="Xem tài khoản, cập nhật quyền truy cập và phân công theo phạm vi quản lý.">
      <RosterButton management />
    </InventoryHeader>
    <InventoryError message={query.error} retry={query.reload} />
    <InventoryError message={branchQuery.error} retry={branchQuery.reload} />
    <section className="card overflow-hidden">
      {!query.error && <DataTable<StaffRow> data={query.data?.data} rowKey={(row) => row.id} caption="Danh sách nhân viên" loading={query.loading} pagination={false} columns={[
        { id: "code", header: "Mã nhân viên", render: (row) => row.employeeCode },
        { id: "name", header: "Họ tên / Email", render: (row) => <div>
          <button className="font-semibold text-[var(--primary)] hover:underline" onClick={() => setPanel({ kind: "details", user: row })}>{row.fullName}</button>
          <p className="break-all text-xs text-[var(--muted)]">{row.email}</p>
        </div> },
        { id: "role", header: "Vai trò", render: (row) => staffRoleLabels[row.role] },
        { id: "branch", header: "Phạm vi", render: (row) => row.role === "ADMIN" ? "Toàn chuỗi" : row.assignments.map(
          (assignment) => assignment.branchId ? branchName(assignment.branchId) : "Kho được phân công",
        ).join(", ") || (row.reassignmentBranchId ? `Chờ phân công · ${branchName(row.reassignmentBranchId)}` : "Chưa phân công") },
        { id: "status", header: "Trạng thái", render: (row) => <Badge variant={row.status === "ACTIVE" ? "success" : "warning"}>{row.status === "ACTIVE" ? "Hoạt động" : "Đã khóa"}</Badge> },
        { id: "actions", header: "Thao tác", render: (row) => canManage(row) && <div className="flex flex-wrap gap-2">
          {canOperate("users.updateAccess") && <button className="btn btn-secondary btn-sm" onClick={() => setPanel({ kind: "access", user: row })}>Đổi quyền / Khóa</button>}
          {canOperate("staffAssignments.create") && row.role !== "ADMIN" &&
            <button className="btn btn-secondary btn-sm" onClick={() => setPanel({ kind: "assignment", user: row })}>Phân công</button>}
        </div> },
      ]} />}
      {query.data?.meta && <OperationsPager page={page} total={query.data.meta.total} onChange={setPage} />}
    </section>
    {panel?.kind === "details" && <Modal isOpen title={panel.user.fullName} onClose={close}>
      <div className="space-y-2">
        <p>{panel.user.employeeCode} · {staffRoleLabels[panel.user.role]}</p>
        <p className="break-words">{panel.user.email}</p>
        <h3 className="font-semibold">Phân công hiện tại</h3>
        {panel.user.assignments.length ? <ul className="space-y-2 text-sm">
          {panel.user.assignments.map((item) => <li key={item.id} className="break-words">
            {item.branchId && <p>Chi nhánh {branchName(item.branchId)}</p>}
            {item.warehouseId && <p>Kho {warehouseName(item.warehouseId)}</p>}
          </li>)}
        </ul> : <p>{panel.user.role === "ADMIN" ? "Toàn chuỗi" : "Chưa được phân công."}</p>}
      </div>
    </Modal>}
    {panel?.kind === "access" && canManage(panel.user) && canOperate("users.updateAccess") && <AccessDialog user={panel.user} admin={admin} onClose={close} onSaved={updated => {
      saved("Đã cập nhật quyền truy cập.");
      if (updated.role !== panel.user.role && updated.role !== "ADMIN" && canManage(updated) && canOperate("staffAssignments.create")) {
        setPanel({ kind: "assignment", user: updated });
      }
    }} />}
    {panel?.kind === "assignment" && canManage(panel.user) && canOperate("staffAssignments.create") && <AssignmentDialog user={panel.user} branches={destinations} branchError={branchQuery.error} retryBranches={branchQuery.reload}
      warehouses={warehouseQuery.data ?? []} canReadWarehouses={canReadWarehouses} warehouseError={warehouseQuery.error} retryWarehouses={warehouseQuery.reload}
      mustChooseBranch={!admin} onClose={close} onSaved={() => saved("Đã ghi nhận phân công.")} />}
  </div>;
}

type DialogProps = { user: StaffRow; onClose: () => void; onSaved: () => void };

function AccessDialog({ user, admin, onClose, onSaved }: Omit<DialogProps, "onSaved"> & { admin: boolean; onSaved: (updated: StaffRow) => void }) {
  const { saving, error, run } = useInventorySave();
  const [role, setRole] = useState(user.role);
  const [status, setStatus] = useState(user.status);
  const roles = (Object.keys(staffRoleLabels) as Array<StaffRow["role"]>).filter((value) =>
    admin ? value !== "ADMIN" || user.role === "ADMIN" : subordinate(value),
  );
  const canSave = roles.includes(role) && (role !== user.role || status !== user.status);
  return <Modal isOpen title="Cập nhật quyền truy cập" onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-4" onSubmit={submitForm((form) => {
      if (!canSave) return;
      void run(async () => {
        const updated = await writeOperation<StaffRow>(`/users/${user.id}/access`, "PATCH", {
          ...(role !== user.role ? { role } : {}), ...(status !== user.status ? { status } : {}), reason: fieldText(form, "reason"),
        });
        onSaved(updated);
      });
    })}>
      <p className="text-sm">{user.fullName} · {user.employeeCode}</p>
      <fieldset className="space-y-3" disabled={saving}>
        <label className="form-label">Vai trò
          <select className="form-input form-select" aria-label="Vai trò" value={role}
            onChange={(event) => setRole(event.target.value as StaffRow["role"])}>
            {roles.map((value) => <option key={value} value={value}>{staffRoleLabels[value]}</option>)}
          </select>
        </label>
        <label className="form-label">Trạng thái tài khoản
          <select className="form-input form-select" aria-label="Trạng thái tài khoản" value={status} onChange={(event) => setStatus(event.target.value as StaffRow["status"])}>
            <option value="ACTIVE">Hoạt động</option><option value="LOCKED">Đã khóa</option>
          </select>
        </label>
        <label className="form-label">Lý do<input className="form-input" name="reason" required minLength={5} maxLength={500} /></label>
      </fieldset>
      {role !== user.role && <p className="text-sm text-[var(--muted)]">Đổi vai trò sẽ kết thúc phân công cũ. Hãy phân công lại sau khi lưu.</p>}
      <InventoryError message={error} />
      <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" type="submit" disabled={saving || !canSave}>{saving ? "Đang lưu…" : "Lưu quyền truy cập"}</button>
      </div>
    </form>
  </Modal>;
}

function AssignmentDialog({ user, branches, mustChooseBranch, branchError, retryBranches, warehouses, canReadWarehouses, warehouseError, retryWarehouses, onClose, onSaved }: DialogProps & {
  branches: Branch[]; mustChooseBranch: boolean; branchError: string; retryBranches: () => void;
  warehouses: Warehouse[]; canReadWarehouses: boolean; warehouseError: string; retryWarehouses: () => void;
}) {
  const current = user.assignments[0];
  const warehouse = user.role === "INVENTORY_STAFF";
  const pos = user.role === "POS_STAFF";
  const branchRequired = !warehouse || mustChooseBranch;
  const [selected, setSelected] = useState(current?.branchId ?? user.reassignmentBranchId ?? "");
  const [warehouseId, setWarehouseId] = useState(current?.warehouseId ?? "");
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const branchId = branches.some(({ id }) => id === selected) ? selected : "";
  const selectableWarehouses = warehouses.filter((w) => w.isActive && (branchId ? w.branchId === branchId : w.kind === "CENTRAL"));
  const useWarehouseSelect = canReadWarehouses && !warehouseError;
  const validWarehouseId = useWarehouseSelect
    ? (selectableWarehouses.some((w) => w.id === warehouseId) ? warehouseId : "")
    : warehouseId;
  const load = useCallback(() => pos && branchId ? listTerminals(branchId) : Promise.resolve([]), [pos, branchId]);
  const terminals = useInventoryQuery(load);
  const waitingForTerminals = pos && !!branchId && (terminals.loading || !!terminals.error);
  const terminal = pos ? branchTerminal(branchId, terminals.data ?? []) : null;
  const missingTerminal = pos && !!branchId && !waitingForTerminals && !terminal;
  const sameBranch = !!current && current.branchId === (branchId || null);
  const sameTerminal = (current?.terminalId ?? null) === (terminal?.id ?? null);
  const unchanged = sameBranch && sameTerminal &&
    (current.warehouseId ?? "").toLowerCase() === validWarehouseId.trim().toLowerCase();
  const correcting = sameBranch && pos && terminal && !sameTerminal;
  const blocked = waitingForTerminals || missingTerminal || unchanged || (branchRequired && !branchId) || (correcting && !confirmTransfer) || (warehouse && useWarehouseSelect && !validWarehouseId);
  const { saving, error, run } = useInventorySave();
  return <Modal isOpen title="Phân công nhân viên" onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-4" onSubmit={submitForm((form) => void run(async () => {
      if (blocked || (pos && !terminal)) return;
      if (pos) {
        const latest = branchTerminal(branchId, await listTerminals(branchId));
        if (!latest || latest.id !== terminal?.id) {
          terminals.reload();
          throw new ApiError(409, "BR_ASSIGNMENT_TERMINAL_CHANGED");
        }
      }
      await writeOperation("/staff-assignments", "POST", {
        userId: user.id,
        branchId: branchId || null,
        warehouseId: warehouse ? fieldText(form, "warehouse") : null,
        terminalId: terminal?.id ?? null,
        reason: fieldText(form, "reason"),
      });
      onSaved();
    }))}>
      <p className="text-sm">{user.fullName} · {staffRoleLabels[user.role]}</p>
      <InventoryError message={branchError} retry={retryBranches} />
      {warehouse && <InventoryError message={warehouseError} retry={retryWarehouses} />}
      <fieldset disabled={saving} className="space-y-3">
        <label className="form-label">Chi nhánh
          <select className="form-input form-select" aria-label="Chi nhánh" value={branchId} required={branchRequired} onChange={(event) => {
            const next = event.target.value;
            setSelected(next);
            setConfirmTransfer(false);
            if (useWarehouseSelect) {
              const allowed = warehouses.filter((w) => w.isActive && (next ? w.branchId === next : w.kind === "CENTRAL"));
              if (!allowed.some((w) => w.id === warehouseId)) setWarehouseId("");
            }
          }}>
            <option value="">{branchRequired ? "Chọn chi nhánh" : "Kho tổng"}</option>
            {branches.map(({ id, code, name }) => <option key={id} value={id}>{code} · {name}</option>)}
          </select>
        </label>
        {pos && branchId && <InventoryError message={missingTerminal ? "Chi nhánh chưa có quầy hoạt động." : terminals.error} retry={terminals.reload} />}
        {warehouse && (useWarehouseSelect ? <label className="form-label">Kho phân công
          <select className="form-input form-select" aria-label="Kho phân công" name="warehouse" required value={validWarehouseId} onChange={(event) => setWarehouseId(event.target.value)}>
            <option value="">{selectableWarehouses.length ? "Chọn kho" : branchId ? "Chi nhánh chưa có kho hoạt động" : "Chưa có kho tổng hoạt động"}</option>
            {selectableWarehouses.map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
          </select>
        </label> : <label className="form-label">UUID kho
          <input className="form-input" name="warehouse" pattern={uuidPattern} required value={warehouseId} onChange={event => setWarehouseId(event.target.value)} />
        </label>)}
        {correcting && <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50/60 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--primary)]" checked={confirmTransfer} onChange={(event) => setConfirmTransfer(event.target.checked)} />
          <span>Xác nhận chuyển {user.fullName} sang quầy {terminal.code} (nhân viên sẽ cần đăng nhập lại).</span>
        </label>}
        <label className="form-label">Lý do<input className="form-input" name="reason" required minLength={5} maxLength={500} /></label>
      </fieldset>
      <InventoryError message={error} />
      <SaveButtons busy={saving} disabled={blocked} label={correcting ? `Chuyển sang quầy ${terminal.code}` : "Lưu phân công"} onCancel={onClose} />
    </form>
  </Modal>;
}

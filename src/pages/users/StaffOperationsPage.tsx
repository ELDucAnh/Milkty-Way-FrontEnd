import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { getBackendStaff } from "../../utils/backend-auth";
import { listBranches, listManagedBranches, type Branch } from "../inventory/inventory-api";
import { InventoryError, InventoryHeader, SaveButtons, useInventoryQuery, useInventorySave } from "../inventory/inventory-ui";
import { canOperate, inBranchScope, listTerminals, operationPage, staffRoleLabels, writeOperation, type StaffRow } from "../shared/operations-api";
import { fieldText, OperationsPager, submitForm, uuidPattern } from "../shared/operations-ui";

type Panel = { kind: "details" | "access" | "assignment"; user: StaffRow };
const subordinate = (role: StaffRow["role"]) => role === "POS_STAFF" || role === "INVENTORY_STAFF";

export function StaffPermissionsPage() {
  const staff = getBackendStaff();
  return <div className="space-y-5">
    <InventoryHeader title="Quyền của tài khoản" subtitle="Quyền hiện hành do backend cấp cho phiên đăng nhập.">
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
  const load = useCallback(() => operationPage<StaffRow>("/users", page), [page]);
  const query = useInventoryQuery(load);
  const branchQuery = useInventoryQuery(admin ? listManagedBranches : listBranches);
  const branchName = (id: string) => branchQuery.data?.find((item) => item.id === id)?.code ?? id;
  const destinations = branchQuery.data?.filter(({ id, isActive }) => isActive && inBranchScope(id)) ?? [];
  const toast = useToast();
  const close = () => setPanel(undefined);
  function saved(message: string) {
    close();
    query.reload();
    toast.success(message);
  }
  const canManage = (record: StaffRow) => actor?.id !== record.id && (admin || subordinate(record.role));

  return <div className="space-y-5">
    <InventoryHeader title="Nhân viên" subtitle="Xem tài khoản, cập nhật quyền truy cập và phân công theo phạm vi quản lý." />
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
        ).join(", ") || "Chưa phân công" },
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
            {item.terminalId && <p>UUID quầy {item.terminalId}</p>}
            {item.warehouseId && <p>UUID kho {item.warehouseId}</p>}
          </li>)}
        </ul> : <p>{panel.user.role === "ADMIN" ? "Toàn chuỗi" : "Chưa được phân công."}</p>}
      </div>
    </Modal>}
    {panel?.kind === "access" && <AccessDialog user={panel.user} admin={admin} onClose={close} onSaved={() => saved("Đã cập nhật quyền truy cập.")} />}
    {panel?.kind === "assignment" && <AssignmentDialog user={panel.user} branches={destinations} branchError={branchQuery.error} retryBranches={branchQuery.reload}
      mustChooseBranch={!admin} onClose={close} onSaved={() => saved("Đã ghi nhận phân công.")} />}
  </div>;
}

type DialogProps = { user: StaffRow; onClose: () => void; onSaved: () => void };

function AccessDialog({ user, admin, onClose, onSaved }: DialogProps & { admin: boolean }) {
  const { saving, error, run } = useInventorySave();
  const [role, setRole] = useState(user.role);
  const [status, setStatus] = useState(user.status);
  const roles = (Object.keys(staffRoleLabels) as Array<StaffRow["role"]>).filter((value) => admin || subordinate(value));
  return <Modal isOpen title="Cập nhật quyền truy cập" onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-4" onSubmit={submitForm((form) => {
      if (role === user.role && status === user.status) return;
      void run(async () => {
        await writeOperation(`/users/${user.id}/access`, "PATCH", {
          ...(role !== user.role ? { role } : {}), ...(status !== user.status ? { status } : {}), reason: fieldText(form, "reason"),
        });
        onSaved();
      });
    })}>
      <p className="text-sm">{user.fullName} · {user.employeeCode}</p>
      <fieldset className="space-y-3" disabled={saving}>
        <label className="form-label">Vai trò
          <select className="form-input form-select" aria-label="Vai trò" value={role} onChange={(event) => setRole(event.target.value as StaffRow["role"])}>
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
      {role !== user.role && <p className="text-sm text-[var(--muted)]">Kiểm tra lại phân công sau khi đổi vai trò.</p>}
      <InventoryError message={error} />
      <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" type="submit" disabled={saving || (role === user.role && status === user.status)}>{saving ? "Đang lưu…" : "Lưu quyền truy cập"}</button>
      </div>
    </form>
  </Modal>;
}

function AssignmentDialog({ user, branches, mustChooseBranch, branchError, retryBranches, onClose, onSaved }: DialogProps & {
  branches: Branch[]; mustChooseBranch: boolean; branchError: string; retryBranches: () => void;
}) {
  const current = user.assignments[0];
  const warehouse = user.role === "INVENTORY_STAFF";
  const pos = user.role === "POS_STAFF";
  const branchRequired = !warehouse || mustChooseBranch;
  const [selected, setSelected] = useState(current?.branchId ?? "");
  const branchId = branches.some(({ id }) => id === selected) ? selected : "";
  const load = useCallback(() => pos && branchId ? listTerminals(branchId) : Promise.resolve([]), [pos, branchId]);
  const terminals = useInventoryQuery(load);
  const { saving, error, run } = useInventorySave();
  return <Modal isOpen title="Phân công nhân viên" onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-4" onSubmit={submitForm((form) => void run(async () => {
      await writeOperation("/staff-assignments", "POST", {
        userId: user.id,
        branchId: branchId || null,
        warehouseId: warehouse ? fieldText(form, "warehouse") : null,
        terminalId: pos ? fieldText(form, "terminal") || null : null,
        reason: fieldText(form, "reason"),
      });
      onSaved();
    }))}>
      <p className="text-sm">{user.fullName} · {staffRoleLabels[user.role]}</p>
      <InventoryError message={branchError} retry={retryBranches} />
      <fieldset disabled={saving} className="space-y-3">
        <label className="form-label">Chi nhánh
          <select className="form-input form-select" aria-label="Chi nhánh" value={branchId} required={branchRequired} onChange={(event) => setSelected(event.target.value)}>
            <option value="">{branchRequired ? "Chọn chi nhánh" : "Kho tổng"}</option>
            {branches.map(({ id, code, name }) => <option key={id} value={id}>{code} · {name}</option>)}
          </select>
        </label>
        {pos && branchId && <>
          <InventoryError message={terminals.error} retry={terminals.reload} />
          <label className="form-label">Quầy
            <select className="form-input form-select" aria-label="Quầy" name="terminal" key={`${branchId}:${terminals.loading}`}
              defaultValue={branchId === current?.branchId ? current.terminalId ?? "" : ""} disabled={terminals.loading || !!terminals.error}>
              <option value="">Tất cả quầy được phép tại chi nhánh</option>
              {terminals.data?.filter(({ isActive }) => isActive).map(({ id, code }) => <option key={id} value={id}>{code}</option>)}
            </select>
          </label>
        </>}
        {warehouse && <label className="form-label">UUID kho
          <input className="form-input" name="warehouse" pattern={uuidPattern} required defaultValue={current?.warehouseId ?? ""} />
        </label>}
        <label className="form-label">Lý do<input className="form-input" name="reason" required minLength={5} maxLength={500} /></label>
      </fieldset>
      <InventoryError message={error} />
      <SaveButtons busy={saving} disabled={pos && !!branchId && (terminals.loading || !!terminals.error)} label="Lưu phân công" onCancel={onClose} />
    </form>
  </Modal>;
}

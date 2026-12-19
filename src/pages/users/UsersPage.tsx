import { branchTerminal } from "../../utils/branch-terminal";
import { useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import StatCard from "../../components/common/StatCard";
import Badge from "../../components/common/Badge";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { allOperationRows, canOperate, operationPage, readOperation, writeOperation, type StaffRow } from "../shared/operations-api";
import { fieldText, submitForm } from "../shared/operations-ui";
import { listScopedBranches } from "../inventory/inventory-api";
import { InventoryError, useInventoryQuery, useInventorySave } from "../inventory/inventory-ui";
import { homePath, scopedBranch } from "../../utils/auth";

interface UserEmployee {
  id: string;
  name: string;
  email: string;
  code: string;
  role: string;
  roleTone: "purple" | "info" | "warning" | "gray";
  branch: string;
  branchBadge: "purple" | "info";
  phone: string;
  shiftStatus: string;
  shiftTone: "success" | "gray";
  lastLogin: string;
  initials: string;
  avatarBg: string;
}

const legacyRoles = {
  ADMIN: ["Chủ Doanh Nghiệp", "purple"],
  BRANCH_MANAGER: ["Quản Lý Chi Nhánh", "info"],
  POS_STAFF: ["Thu Ngân Quầy POS", "warning"],
  INVENTORY_STAFF: ["Nhân Viên Kho Chi Nhánh", "gray"],
} as const;

const loadEmployees = () => allOperationRows<StaffRow>((page, size) => operationPage("/users", page, {}, size));

function employeeList(staff: StaffRow[], branches: CreationOptions["branches"]) {
  const branchNames = new Map(branches.map(({ id, code, name }) => [id, code + " — " + name]));
  const employees = staff.map((row): UserEmployee => {
    const [role, roleTone] = legacyRoles[row.role];
    return { id: row.id, name: row.fullName, email: row.email, code: row.employeeCode, role, roleTone,
      branch: row.role === "ADMIN" ? "Toàn chuỗi" : [...new Set(row.assignments.map(({ branchId }) => branchId ? branchNames.get(branchId) ?? branchId : "Kho được phân công"))].join(", ") || "Chưa phân công",
      branchBadge: row.role === "ADMIN" ? "purple" : "info", phone: row.phone ?? "—",
      shiftStatus: "—", shiftTone: "gray", lastLogin: "—",
      initials: row.fullName.trim().split(/\s+/).slice(-2).map((part) => part.charAt(0)).join("").toUpperCase(),
      avatarBg: row.role === "ADMIN" ? "bg-purple-600" : "bg-slate-600",
    };
  });
  return { employees, branchOptions: Array.from(branchNames.values()) };
}

type CreationOptions = {
  roles: Array<Exclude<StaffRow["role"], "ADMIN">>;
  branches: Array<{ id: string; code: string; name: string }>;
  warehouses: Array<{ id: string; code: string; name: string; branchId: string | null }>;
  terminals: Array<{ id: string; code: string; branchId: string }>;
};

const loadCreationOptions = () => readOperation<CreationOptions>("/users/creation-options");

function AddEmployeeModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const options = useInventoryQuery(loadCreationOptions);
  const { saving, error, run } = useInventorySave();
  const [role, setRole] = useState("POS_STAFF");
  const [selectedBranch, setSelectedBranch] = useState("");
  const isWarehouse = role === "INVENTORY_STAFF";
  const isCashier = role === "POS_STAFF";
  const branches = options.data?.branches ?? [];
  const central = isWarehouse && options.data?.warehouses.some(warehouse => warehouse.branchId === null);
  const branch = selectedBranch || branches[0]?.id || (central ? "central" : "");
  const branchId = branch === "central" ? null : branch;
  const terminal = isCashier ? branchTerminal(branchId, options.data?.terminals ?? []) : null;
  const missingTerminal = isCashier && !!branchId && !terminal;
  const warehouses = options.data?.warehouses.filter(item => item.branchId === branchId) ?? [];
  const close = () => { if (!saving) onClose(); };

  const handleAddUser = submitForm(form => {
    if (saving || !options.data || !branch || missingTerminal) return;
    void run(async () => {
      await writeOperation("/users", "POST", {
        fullName: fieldText(form, "fullName"),
        employeeCode: fieldText(form, "employeeCode"),
        email: fieldText(form, "email"),
        phone: fieldText(form, "phone") || null,
        password: form.get("password"),
        role,
        branchId,
        warehouseId: isWarehouse ? fieldText(form, "warehouseId") : null,
        terminalId: terminal?.id ?? null,
      });
      onSaved();
    });
  });

  return (
    <Modal open onClose={close} title="Thêm Nhân Viên &amp; Gán Chi Nhánh Mới" size="lg">
      <form onSubmit={handleAddUser} className="space-y-4">
        <InventoryError message={options.error} retry={options.reload} />
        <fieldset className="space-y-4 min-w-0" disabled={saving || !options.data}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="staff-name">Họ và Tên Nhân Viên <span className="text-red-500">*</span></label>
              <input id="staff-name" name="fullName" className="form-input" placeholder="Nguyễn Văn A..." maxLength={120} required />
            </div>
            <div>
              <label className="form-label" htmlFor="staff-code">Mã Nhân Sự <span className="text-red-500">*</span></label>
              <input id="staff-code" name="employeeCode" className="form-input" maxLength={40} pattern="[A-Za-z0-9_\-]+" required />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="staff-email">Email Đăng Nhập <span className="text-red-500">*</span></label>
              <input id="staff-email" type="email" name="email" className="form-input" placeholder="ten@MilktyWay.vn" maxLength={254} required />
            </div>
            <div>
              <label className="form-label" htmlFor="staff-phone">Số Điện Thoại <span className="text-red-500">*</span></label>
              <input id="staff-phone" type="tel" name="phone" className="form-input" placeholder="09xxxxxxxx" pattern="0[0-9]{9}" required />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="staff-role">Vai Trò Nghiệp Vụ <span className="text-red-500">*</span></label>
              <select id="staff-role" className="form-input form-select" value={role} required
                onChange={event => {
                  setRole(event.target.value);
                  if (selectedBranch === "central") setSelectedBranch("");
                }}>
                {options.data?.roles.map(value => <option key={value} value={value}>{legacyRoles[value][0]}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="staff-branch">Gán Chi Nhánh Công Tác <span className="text-red-500">*</span></label>
              <select id="staff-branch" className="form-input form-select" value={branch} required
                disabled={branches.length === 1 && !central} onChange={event => setSelectedBranch(event.target.value)}>
                {branches.map(item => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}
                {central && <option value="central">Kho tổng</option>}
              </select>
            </div>
            {isWarehouse && <div>
              <label className="form-label" htmlFor="staff-warehouse">Kho <span className="text-red-500">*</span></label>
              <select key={branch} id="staff-warehouse" name="warehouseId" className="form-input form-select" defaultValue="" required>
                <option value="">{warehouses.length ? "Chọn kho" : "Chưa có kho hoạt động"}</option>
                {warehouses.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
              </select>
            </div>}
          </div>
          <div>
            <label className="form-label" htmlFor="staff-password">Mật Khẩu Ban Đầu (Mặc định)</label>
            <input id="staff-password" type="password" name="password" defaultValue="MilktyWay@2026" className="form-input" autoComplete="new-password" minLength={12} maxLength={256} required />
            <p className="text-xs text-[var(--muted)] mt-1">Mật khẩu cần ít nhất 12 ký tự.</p>
          </div>
        </fieldset>
        <InventoryError message={missingTerminal ? "Chi nhánh chưa có quầy hoạt động." : error} />
        <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
          <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}>Hủy Bỏ</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !options.data || !branch || missingTerminal || (isWarehouse && !warehouses.length)}>
            {saving ? "Đang lưu…" : "Tạo Tài Khoản"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function UsersPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const branchScope = scopedBranch();
  const query = useInventoryQuery(loadEmployees);
  const locations = useInventoryQuery(listScopedBranches);
  const { employees, branchOptions: BRANCH_OPTIONS } = useMemo(
    () => employeeList(query.data ?? [], locations.data ?? []), [query.data, locations.data],
  );
  const [search, setSearch] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("");
  const [selectedRole, setSelectedRole] = useState("");
  const [selectedShift, setSelectedShift] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<UserEmployee | null>(null);

  const canAddEmployee = canOperate("users.create");

  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (branchScope && !emp.branch.includes(branchScope)) return false;
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        emp.name.toLowerCase().includes(q) ||
        emp.code.toLowerCase().includes(q) ||
        emp.phone.includes(q) ||
        emp.email.toLowerCase().includes(q);

      const matchBranch = !selectedBranch || emp.branch.includes(selectedBranch);
      const matchRole = !selectedRole || emp.role.includes(selectedRole);
      const matchShift =
        !selectedShift ||
        (selectedShift === "active"
          ? emp.shiftStatus.includes("Đang") || emp.shiftStatus.includes("Online")
          : !emp.shiftStatus.includes("Đang") && !emp.shiftStatus.includes("Online"));

      return matchSearch && matchBranch && matchRole && matchShift;
    });
  }, [employees, search, selectedBranch, selectedRole, selectedShift, branchScope]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <nav className="breadcrumb" aria-label="Đường dẫn trang">
            <Link to={homePath()}>Trang chủ</Link>
            <span className="sep">/</span>
            <Link to="/users">Người dùng</Link>
            <span className="sep">/</span>
            <span className="current">Tất cả người dùng</span>
          </nav>
          <h1 className="page-title">Nhân Viên &amp; Điều Phối Ca Chi Nhánh</h1>
          <p className="page-subtitle">
            Quản lý danh sách nhân sự, phân công chi nhánh và theo dõi trạng thái ca làm việc.
          </p>
        </div>
        <div className="page-header-actions">
          <Link to="/users/roles" className="btn btn-secondary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            Phân Quyền Vai Trò
          </Link>
          {canAddEmployee && (<button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowAddModal(true)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Thêm Nhân Viên
          </button>)}
        </div>
      </div>

      {/* Stats Grid */}
      <InventoryError message={query.error} retry={query.reload} />
      <InventoryError message={locations.error} retry={locations.reload} />
      {!branchScope && (<section aria-label="Thống kê nhân sự">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <StatCard
            label="Tổng Nhân Sự Chuỗi"
            value={employees.length + " Nhân viên"}
            subLabel="Trong phạm vi tài khoản"
            tone="info"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 00-3-3.87" />
                <path d="M16 3.13a4 4 0 010 7.75" />
              </svg>
            }
          />
          <StatCard
            label="Đang Trong Ca Làm Việc"
            value="—"
            valueClassName="text-[var(--primary)]"
            subLabel="Chưa có dữ liệu ca theo nhân viên"
            tone="primary"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            }
          />
          <StatCard
            label="Quản Lý Chi Nhánh"
            value={employees.filter((person) => person.role === legacyRoles.BRANCH_MANAGER[0]).length + " Quản lý"}
            subLabel="Phụ trách đối soát ca & hủy hỏng"
            tone="purple"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2a5 5 0 00-5 5v3H6a2 2 0 00-2 2v8a2 2 0 002 2h12a2 2 0 002-2v-8a2 2 0 00-2-2h-1V7a5 5 0 00-5-5zm-3 8V7a3 3 0 016 0v3H9z" />
              </svg>
            }
          />
          <StatCard
            label="Thu Ngân & Barista"
            value={employees.filter((person) => person.role === legacyRoles.POS_STAFF[0]).length + " Nhân viên"}
            valueClassName="text-[var(--warning)]"
            subLabel="Vận hành máy POS & Quầy bar"
            tone="warning"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 8h1a4 4 0 010 8h-1" />
                <path d="M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z" />
                <line x1="6" y1="1" x2="6" y2="4" />
                <line x1="10" y1="1" x2="10" y2="4" />
                <line x1="14" y1="1" x2="14" y2="4" />
              </svg>
            }
          />
        </div>
      </section>)}

      {/* Filter Bar */}
      <section aria-label="Bộ lọc nhân viên">
        <div className="filter-bar mb-5 flex flex-wrap gap-3">
          <div className="search-box flex-1 min-w-[240px]">
            <svg className="search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              className="form-input"
              placeholder="Tìm theo tên nhân viên, mã nhân sự, số điện thoại..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!branchScope && (<select
            className="form-input form-select w-auto"
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
          >
            <option value="">Tất cả 12 Chi Nhánh</option>
            {BRANCH_OPTIONS.map((opt) => {
              const code = opt.startsWith("CN") ? opt.slice(0, 4) : opt.startsWith("Kho") ? "Kho Tổng" : "Trụ Sở";
              return (
                <option key={opt} value={code}>
                  {opt}
                </option>
              );
            })}
          </select>)}
          <select
            className="form-input form-select w-auto"
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
          >
            <option value="">Tất cả vai trò</option>
            <option value="Chủ Doanh Nghiệp">Chủ Doanh Nghiệp (Admin)</option>
            <option value="Quản Lý">Quản Lý Chi Nhánh</option>
            <option value="Thu Ngân">Thu Ngân Quầy POS</option>
            <option value="Nhân Viên Kho">Nhân Viên Kho Chi Nhánh</option>
          </select>
          <select
            className="form-input form-select w-auto"
            value={selectedShift}
            onChange={(e) => setSelectedShift(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="active">Đang trong ca trực</option>
            <option value="inactive">Nghỉ ca / Ngoài giờ</option>
          </select>
        </div>
      </section>

      {/* Users Table */}
      <section aria-label="Bảng danh sách nhân viên">
        <div className="card p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <caption className="sr-only">Danh sách nhân sự chuỗi MilktyWay</caption>
              <thead>
                <tr>
                  <th className="w-10">
                    <input type="checkbox" aria-label="Chọn tất cả" />
                  </th>
                  <th>Nhân Viên</th>
                  <th>Mã Nhân Sự</th>
                  <th>Vai Trò Nghiệp Vụ</th>
                  <th>Chi Nhánh Công Tác</th>
                  <th>Thông Tin Liên Hệ</th>
                  <th className="text-center">Trạng Thái Ca</th>
                  <th>Lần Đăng Nhập Gần Nhất</th>
                  <th>Thao Tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp) => (
                  <tr key={emp.id}>
                    <td>
                      <input type="checkbox" aria-label={`Chọn ${emp.name}`} />
                    </td>
                    <td>
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-full ${emp.avatarBg} text-white font-bold flex items-center justify-center shrink-0`}
                        >
                          {emp.initials}
                        </div>
                        <div>
                          <div className="font-bold text-[var(--text)]">{emp.name}</div>
                          <div className="text-[11px] text-[var(--muted)]">{emp.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="font-mono text-xs font-semibold">{emp.code}</td>
                    <td>
                      <Badge variant={emp.roleTone}>{emp.role}</Badge>
                    </td>
                    <td>
                      <Badge variant={emp.branchBadge}>{emp.branch}</Badge>
                    </td>
                    <td className="text-xs">{emp.phone}</td>
                    <td className="text-center">
                      <Badge variant={emp.shiftTone}>{emp.shiftStatus}</Badge>
                    </td>
                    <td className="text-xs text-[var(--muted)]">{emp.lastLogin}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-icon-sm"
                        onClick={() => {
                          setSelectedEmployee(emp);
                          toast.info(`Xem hồ sơ chi tiết nhân viên: ${emp.name}`, {
                            title: "Hồ Sơ Nhân Sự",
                          });
                        }}
                        aria-label={`Xem hồ sơ chi tiết ${emp.name}`}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-5 py-3 border-t border-[var(--border)] text-xs text-[var(--muted)]">
            <div>
              Hiển thị 1 - {filteredEmployees.length} trong tổng số {branchScope ? `${filteredEmployees.length} nhân viên chi nhánh ${branchScope}` : employees.length + " nhân viên"}
            </div>
            <div className="flex gap-1">
              <button type="button" className="btn btn-secondary btn-sm" disabled>
                Trước
              </button>
              <button type="button" className="btn btn-primary btn-sm">
                1
              </button>
              <button type="button" className="btn btn-secondary btn-sm">
                2
              </button>
              <button type="button" className="btn btn-secondary btn-sm">
                3
              </button>
              <button type="button" className="btn btn-secondary btn-sm">
                Sau
              </button>
            </div>
          </div>
        </div>
      </section>

      {showAddModal && <AddEmployeeModal
        onClose={() => setShowAddModal(false)}
        onSaved={() => {
          setShowAddModal(false);
          query.reload();
          toast.success("Đã tạo tài khoản nhân viên.");
        }}
      />}

      {/* Employee Details Modal */}
      <Modal
        open={!!selectedEmployee}
        onClose={() => setSelectedEmployee(null)}
        title="Hồ Sơ Nhân Sự &amp; Chi Nhánh Trực Ca"
        size="lg"
        footer={
          <div className="flex justify-between items-center w-full">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSelectedEmployee(null);
                navigate("/users/roles");
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              Ma Trận Phân Quyền Vai Trò
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setSelectedEmployee(null)}
            >
              Đóng
            </button>
          </div>
        }
      >
        {selectedEmployee && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-4 p-4 rounded-xl bg-[var(--background)] border border-[var(--border)]">
              <div
                className={`w-14 h-14 rounded-2xl ${selectedEmployee.avatarBg} text-white font-bold text-xl flex items-center justify-center shrink-0 shadow-md`}
              >
                {selectedEmployee.initials}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-base font-bold text-[var(--text)]">
                  {selectedEmployee.name}
                </div>
                <div className="text-xs text-[var(--muted)] mt-0.5">
                  Mã nhân viên: <strong className="font-mono">{selectedEmployee.code}</strong> · ID: <span className="font-mono">{selectedEmployee.id}</span>
                </div>
                <div className="flex gap-2 mt-2 flex-wrap items-center">
                  <Badge variant={selectedEmployee.roleTone}>{selectedEmployee.role}</Badge>
                  <Badge variant={selectedEmployee.shiftTone}>{selectedEmployee.shiftStatus}</Badge>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl border border-[var(--border)] space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Thông Tin Liên Lạc &amp; Tài Khoản
                </div>
                <div>
                  <div className="text-xs text-[var(--muted)]">Email đăng nhập:</div>
                  <div className="font-medium text-blue-600">{selectedEmployee.email}</div>
                </div>
                <div>
                  <div className="text-xs text-[var(--muted)]">Số điện thoại:</div>
                  <div className="font-mono font-medium text-[var(--text)]">{selectedEmployee.phone}</div>
                </div>
                <div>
                  <div className="text-xs text-[var(--muted)]">Trực ca gần nhất:</div>
                  <div className="text-xs text-[var(--text)] font-medium">{selectedEmployee.lastLogin}</div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-[var(--border)] space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Chi Nhánh &amp; Phạm Vi Phân Quyền
                </div>
                <div>
                  <div className="text-xs text-[var(--muted)]">Địa bàn công tác:</div>
                  <div className="font-semibold text-[var(--text)]">{selectedEmployee.branch}</div>
                </div>
                <div>
                  <div className="text-xs text-[var(--muted)]">Quyền hạn truy cập:</div>
                  <div className="text-xs text-[var(--text)]">
                    {selectedEmployee.role.includes("Chủ Doanh Nghiệp")
                      ? "Toàn quyền hệ thống chuỗi 12 chi nhánh & Kho tổng"
                      : selectedEmployee.role.includes("Quản Lý")
                        ? "Quản lý nhân sự, kho, đối soát ca tại chi nhánh được gán"
                        : selectedEmployee.role.includes("Thu Ngân")
                          ? "Bán hàng POS cảm ứng, tích điểm thành viên, mở/đóng ca"
                          : "Quản lý nhập xuất lô hàng FEFO & kiểm kê mù"}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}


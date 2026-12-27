import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import Modal from "../../components/common/Modal";
import { Fragment, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useToast } from "../../components/common/useToast";
import { ApiError, refreshAfterMatrixWrite } from "../../utils/backend-auth";
import { InventoryError, SaveButtons, useInventoryQuery } from "../inventory/inventory-ui";
import { inventoryError } from "../inventory/inventory-api";
import { canOperate, staffRoleLabels } from "../shared/operations-api";
import {
  getPermissionMatrix, matrixChanges, matrixRoles, permissionKey, resetPermissionMatrix, savePermissionMatrix,
  type PermissionMatrix,
} from "./permissions-api";

const groups = [
  { title: "Tài khoản và nhân sự", modules: ["users", "staffAssignments", "staffRoster", "staffShiftChanges"] },
  { title: "Chi nhánh, quầy POS và ca bán hàng", modules: ["branches", "terminals", "shifts"] },
  { title: "Thực đơn và công thức", modules: ["catalog"] },
  { title: "Kho và nguyên liệu", modules: ["inventory"] },
  { title: "Đơn hàng và thanh toán", modules: ["orders", "invoices", "payments", "returns", "complaints"] },
  { title: "Ưu đãi và hội viên", modules: ["promotions", "members"] },
  { title: "Báo cáo và cấu hình", modules: ["reports", "expenses", "settings", "notifications", "files", "audit"] },
];
const names: Record<string, string> = {
  "users.read": "Xem nhân viên", "users.create": "Tạo tài khoản nhân viên", "users.updateAccess": "Đổi vai trò hoặc khóa tài khoản",
  "users.updateProfile": "Sửa hồ sơ nhân viên", "staffAssignments.create": "Phân công nhân viên",
  "staffRoster.read": "Xem lịch làm việc", "staffRoster.manage": "Quản lý lịch làm việc",
  "staffShiftChanges.request": "Yêu cầu đổi ca nhân sự", "staffShiftChanges.approve": "Duyệt đổi ca nhân sự",
  "branches.manage": "Quản lý chi nhánh", "terminals.create": "Tạo quầy POS",
  "terminals.manage": "Tạm ngưng và kích hoạt lại quầy POS",
  "shifts.open": "Mở ca bán", "shifts.close": "Gửi bàn giao ca", "shifts.summary": "Xem tóm tắt ca",
  "shifts.verifyHandover": "Xác nhận bàn giao ca",
  "catalog.read": "Xem danh mục và công thức", "catalog.manage": "Quản lý danh mục và công thức",
  "catalog.approve": "Duyệt thay đổi danh mục và công thức", "catalog.branchAvailability": "Khóa hoặc mở bán món",
  "inventory.read": "Xem kho", "inventory.manageItems": "Quản lý nguyên liệu",
  "inventory.receive": "Nhận hàng, xuất dùng và cập nhật QC lô", "inventory.count": "Kiểm kê",
  "inventory.reconcile": "Lập và xử lý đối soát kho", "inventory.approveCount": "Duyệt kiểm kê và đối soát",
  "inventory.transferDispatch": "Gửi và xuất giao điều chuyển", "inventory.transferReceive": "Nhận điều chuyển",
  "inventory.production": "Quản lý mẻ sản xuất", "inventory.purchaseManage": "Quản lý đơn mua",
  "inventory.reportShortage": "Báo thiếu nguyên liệu",
  "orders.pos": "Bán tại POS", "orders.read": "Xem đơn hàng", "orders.kitchen": "Vận hành hàng đợi pha chế",
  "orders.online": "Xử lý đơn trực tuyến", "orders.cancel": "Hủy đơn",
  "orders.manualDiscount": "Giảm giá thủ công tại POS",
  "returns.create": "Lập phiếu đổi trả", "returns.approve": "Duyệt hoặc từ chối phiếu đổi trả",
  "invoices.issue": "Phát hành hóa đơn", "complaints.handle": "Xử lý khiếu nại",
  "payments.verify": "Xác minh thanh toán", "payments.read": "Xem giao dịch",
  "payments.collect": "Thu tiền", "payments.refund": "Hoàn tiền",
  "promotions.read": "Xem khuyến mãi", "promotions.manage": "Quản lý khuyến mãi",
  "members.read": "Xem danh bạ hội viên", "members.lookup": "Tra hội viên", "members.enroll": "Đăng ký hội viên",
  "reports.read": "Xem báo cáo kinh doanh", "reports.inventory": "Xem báo cáo tồn kho",
  "expenses.create": "Tạo chi phí", "expenses.approve": "Duyệt chi phí",
  "settings.read": "Xem cài đặt", "settings.manage": "Sửa cài đặt",
  "notifications.read": "Xem thông báo", "files.use": "Sử dụng tệp riêng tư", "audit.read": "Xem nhật ký thao tác",
};

export default function RolesPage() {
  const toast = useToast();
  const query = useInventoryQuery(getPermissionMatrix);
  const [saved, setSaved] = useState<PermissionMatrix>();
  const matrix = saved ?? query.data;
  const [edits, setEdits] = useState<Record<string, boolean>>({});
  const [dialog, setDialog] = useState<"save" | "reset">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const changes = matrix ? matrixChanges(matrix, edits) : [];
  const entries = new Map(matrix?.entries.map(entry => [permissionKey(entry), entry]));
  const keys = [...new Set(matrix?.entries.map(entry => entry.permission))];
  const grouped = [...groups, { title: "Quyền khác", modules: [] }].map(({ title, modules }) => ({
    title,
    keys: keys.filter(key => modules.length ? modules.includes(key.split(".")[0])
      : !groups.some(group => group.modules.includes(key.split(".")[0]))),
  })).filter(group => group.keys.length);

  function open(mode: "save" | "reset") {
    setError("");
    setDialog(mode);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!matrix || !dialog || lock.current || (dialog === "save" && !changes.length)) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (reason.length < 5 || reason.length > 500) {
      setError("Nhập lý do từ 5 đến 500 ký tự.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const next = dialog === "reset"
        ? await resetPermissionMatrix(matrix.lockVersion, reason)
        : await savePermissionMatrix(matrix.lockVersion, reason, changes);
      setSaved(next);
      setEdits({});
      setDialog(undefined);
      toast.success(dialog === "reset" ? "Đã đặt lại quyền mặc định." : "Đã lưu ma trận quyền.");
      await refreshAfterMatrixWrite().catch(() => toast.warning("Ma trận đã lưu. Chuyển lại vào tab để cập nhật quyền của phiên."));
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        setDialog(undefined);
        setSaved(undefined);
        setEdits({});
        query.reload();
        setError("Ma trận đã được cập nhật ở phiên khác. Kiểm tra bản mới và chọn lại các ô cần sửa.");
      } else setError(inventoryError(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/users" />
          <h1 className="page-title">Ma Trận Phân Quyền 4 Vai Trò Nghiệp Vụ</h1>
          <p className="page-subtitle">
            Thiết lập ma trận phân quyền và phạm vi truy cập dữ liệu theo vai trò nghiệp vụ.
          </p>
        </div>
        <div className="page-header-actions">
          {canOperate("audit.read") && <Link to="/users/audit-logs" className="btn btn-secondary">Nhật ký thao tác</Link>}
          {canOperate("users.read") && <Link to="/users" className="btn btn-secondary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            Danh Sách Nhân Viên
          </Link>}
          <button type="button" className="btn btn-primary" disabled={busy || !changes.length} onClick={() => open("save")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Lưu Thay Đổi
          </button>
        </div>
      </div>

      {/* 4 Roles Overview Cards */}
      <section aria-label="4 vai trò cốt lõi">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <div className="card border-[var(--primary)] bg-[var(--primary-light)]">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[15px] font-bold text-[var(--text)]">1. Chủ Doanh Nghiệp</span>
              <span className="badge badge-success">Toàn chuỗi</span>
            </div>
            <div className="stat-sub-label mb-3">
              Quản trị cấu hình chuỗi, đơn mua, nhân sự và ma trận quyền.
            </div>

          </div>

          <div className="card border-blue-400 bg-blue-50/20">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[15px] font-bold text-[var(--text)]">2. Quản Lý Chi Nhánh</span>
              <span className="badge badge-info">Theo Chi Nhánh</span>
            </div>
            <div className="stat-sub-label mb-3">
              Quản lý ca bán hàng tại CN, duyệt biên bản hủy hỏng, đối soát tiền mặt cuối ca, khóa món tạm thời khi hết nguyên liệu.
            </div>

          </div>

          <div className="card">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[15px] font-bold text-[var(--text)]">3. Thu Ngân Quầy POS</span>
              <span className="badge badge-warning">Tại Quầy</span>
            </div>
            <div className="stat-sub-label mb-3">
              Bán hàng Touch POS, chọn option size/đường/đá/topping, tích điểm SĐT hội viên.
            </div>

          </div>

          <div className="card">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[15px] font-bold text-[var(--text)]">4. Nhân Viên Kho CN</span>
              <span className="badge badge-gray">Kho &amp; FEFO</span>
            </div>
            <div className="stat-sub-label mb-3">
              Nhập nguyên liệu theo Lô &amp; HSD (FEFO), kiểm kê mù định kỳ, xuất hao hụt, nhận điều chuyển kho khẩn cấp.
            </div>

          </div>
        </div>
      </section>

      <InventoryError message={query.error} retry={query.reload} />
      {!dialog && <InventoryError message={error} />}
      {query.loading && !matrix && <p role="status">Đang tải ma trận quyền…</p>}
      {/* Permission Matrix Table */}
      <section aria-label="Ma trận phân quyền chi tiết">
        <div className="card p-0 overflow-hidden">
          <div className="card-header pt-4 px-5 pb-3 border-b border-[var(--border)] flex justify-between items-center flex-wrap gap-2.5">
            <div>
              <h3 className="card-title m-0">Ma Trận Thẩm Quyền Chi Tiết (Role-Based Access Control)</h3>
              <div className="stat-sub-label mt-0.5">
                Tích chọn các quyền hạn thao tác được cấp cho từng vai trò nghiệp vụ
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !matrix} onClick={() => open("reset")}>
                Đặt Lại Mặc Định
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ minWidth: 280 }}>Phân Hệ / Chức Năng Nghiệp Vụ</th>
                  <th className="text-center" style={{ width: 140 }}>
                    Chủ Doanh Nghiệp
                  </th>
                  <th className="text-center" style={{ width: 140 }}>
                    Quản Lý Chi Nhánh
                  </th>
                  <th className="text-center" style={{ width: 140 }}>
                    Thu Ngân POS
                  </th>
                  <th className="text-center" style={{ width: 140 }}>
                    Nhân Viên Kho
                  </th>
                </tr>
              </thead>
              <tbody>
                {grouped.map(group => <Fragment key={group.title}>
                  <tr className="bg-[var(--background)]">
                    <td colSpan={5} className="font-extrabold text-[var(--text)] text-xs uppercase tracking-wide">{group.title}</td>
                  </tr>
                  {group.keys.map(permission => <tr key={permission}>
                    <td className="pl-6 font-medium text-[var(--text)]" title={permission}>{names[permission] ?? permission}</td>
                    {matrixRoles.map(role => {
                      const key = permissionKey({ role, permission });
                      const entry = entries.get(key);
                      return <td className="text-center" key={role}>
                        <input type="checkbox" checked={edits[key] ?? entry?.allowed ?? false}
                          disabled={busy || !entry?.editable} aria-label={`${names[permission] ?? permission} · ${staffRoleLabels[role]}`}
                          title={entry?.editable ? undefined : "Quyền này được khóa theo chính sách"}
                          className="accent-[#22B573] cursor-pointer disabled:cursor-not-allowed"
                          onChange={event => {
                            const allowed = event.target.checked;
                            setEdits(current => ({ ...current, [key]: allowed }));
                          }} />
                      </td>;
                    })}
                  </tr>)}
                </Fragment>)}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      {dialog && <Modal isOpen title={dialog === "reset" ? "Đặt lại ma trận quyền" : "Lưu thay đổi quyền"}
        onClose={() => { if (!busy) { setDialog(undefined); setError(""); } }}>
        <form className="space-y-4" onSubmit={submit}>
          <p>{dialog === "reset"
            ? "Khôi phục toàn bộ ma trận về mặc định và bỏ các chỉnh sửa đang chọn."
            : `Áp dụng ${changes.length} thay đổi quyền cho các vai trò đã chọn.`}</p>
          <label className="form-label">Lý do
            <textarea name="reason" className="form-input" rows={3} minLength={5} maxLength={500} required disabled={busy} />
          </label>
          <InventoryError message={error} />
          <SaveButtons busy={busy} label={dialog === "reset" ? "Xác nhận đặt lại" : "Xác nhận lưu"} onCancel={() => { setDialog(undefined); setError(""); }} />
        </form>
      </Modal>}
    </div>
  );
}

import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useSettings } from "./chain-settings";
export default function SalesSettingsPage() {
  const { form, setDraft, busy, handleSubmit, reset, fallback } = useSettings("sales");
  if (!form) return fallback;
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/settings/general" />
          <h1 className="page-title">Cấu Hình Bán Hàng POS &amp; Kênh Online</h1>
          <p className="page-subtitle">Cấu hình áp dụng cho toàn chuỗi.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="max-w-4xl space-y-6">
        {/* Đơn Hàng Online & Timeout Sự Cố */}
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Cấu Hình Đơn Hàng Trực Tuyến &amp; Xử Lý Mất Kết Nối</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label" htmlFor="confirmation-timeout">Thời hạn xác nhận đơn trực tuyến</label>
              <select
                id="confirmation-timeout"
                aria-describedby="confirmation-timeout-help"
                className="form-input form-select"
                value={String(form.confirmationTimeoutMinutes)}
                onChange={(e) => setDraft({ ...form, confirmationTimeoutMinutes: Number(e.target.value) })}
              >
                {Array.from({ length: 120 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1} phút
                  </option>
                ))}
              </select>
              <div id="confirmation-timeout-help" className="text-[11px] text-[var(--muted)] mt-1">
                Áp dụng cho thời hạn xác nhận mới. Đơn đang chờ giữ nguyên thời hạn.
              </div>
            </div>
            <div>
              <label className="form-label">Tự Động Nhận Đơn (Auto-Accept Delivery)</label>
              <select
                className="form-input form-select"
                value={String(form.onlineAcceptance)}
                onChange={(e) => setDraft({ ...form, onlineAcceptance: e.target.value })}
              >
                <option value="auto">Tự động nhận đơn đủ điều kiện</option>
                <option value="manual">Thu ngân phải bấm xác nhận thủ công trên màn hình</option>
              </select>
            </div>
          </div>
        </div>

        {/* Quy Chuẩn Bán Hàng Tại Quầy POS */}
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Cấu Hình Màn Hình Thu Ngân Touch POS</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label">Mức Đường &amp; Đá Mặc Định Cho Món Mới</label>
              <select
                className="form-input form-select"
                value={String(form.defaultSugarIcePercent)}
                onChange={(e) => setDraft({ ...form, defaultSugarIcePercent: Number(e.target.value) })}
              >
                <option value="100">100% Đường · 100% Đá (Công thức chuẩn món)</option>
                <option value="70">70% Đường · 70% Đá (Ít ngọt)</option>
                <option value="50">50% Đường · 50% Đá</option>
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="cash-declaration">Khai báo tiền đầu ca (cuối ca luôn phải kiểm đếm)</label>
              <select
                id="cash-declaration"
                className="form-input form-select"
                value={String(form.requireCashDeclaration)}
                onChange={(e) => setDraft({ ...form, requireCashDeclaration: e.target.value === "true" })}
              >
                <option value="true">Bắt buộc (Nhập quỹ tiền lẻ ban đầu trước khi mở bán)</option>
                <option value="false">Không bắt buộc</option>
              </select>
            </div>
            <div>
              <label className="form-label">Tỷ Lệ Tích Điểm Hội Viên Chuỗi (Loyalty)</label>
              <select
                className="form-input form-select"
                value={String(form.loyaltySpendPerPointVnd)}
                onChange={(e) => setDraft({ ...form, loyaltySpendPerPointVnd: Number(e.target.value) })}
              >
                <option value="10000">10.000 ₫ = 1 điểm</option>
                <option value="20000">20.000 ₫ = 1 điểm</option>
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="loyalty-retention">Thời hạn điểm hội viên</label>
              <select
                id="loyalty-retention"
                className="form-input form-select"
                value={String(form.loyaltyRetention)}
                onChange={(e) => setDraft({ ...form, loyaltyRetention: e.target.value })}
              >
                <option value="12m">12 Tháng kể từ ngày tích lũy (Chuẩn đặc tả mục 10)</option>
                <option value="endyear">Cuối năm tài chính (31/12 hàng năm)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={reset} disabled={busy} className="btn btn-secondary">
            Hủy Bỏ
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            Lưu Cấu Hình Bán Hàng
          </button>
        </div>
      </form>
    </div>
  );
}

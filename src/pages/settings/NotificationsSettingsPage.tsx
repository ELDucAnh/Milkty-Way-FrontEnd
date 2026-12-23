import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useSettings } from "./chain-settings";
export default function NotificationsSettingsPage() {
  const { form, setDraft, busy, handleSubmit, reset, fallback } = useSettings("notifications");
  if (!form) return fallback;
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/settings/general" />
          <h1 className="page-title">Cấu Hình Cảnh Báo Tự Động &amp; Kịch Bản Sự Cố</h1>
          <p className="page-subtitle">Cấu hình áp dụng cho toàn chuỗi.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="max-w-4xl space-y-6">
        {/* Cảnh báo FEFO & Kho Hàng */}
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Cảnh Báo Hạn Sử Dụng FEFO &amp; Tồn An Toàn</h3>
          </div>

          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4 p-3 rounded-lg border border-[var(--border)]">
              <div>
                <div className="font-bold text-[var(--text)] text-sm">Cảnh Báo Lô Hàng Cận Date</div>
                <div className="text-xs text-[var(--muted)] mt-0.5">
                  Thông báo lô sắp hết hạn và đã hết hạn trong hộp thư.
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.expiringLots}
                onChange={(e) => setDraft({ ...form, expiringLots: e.target.checked })}
                className="w-5 h-5 accent-[#22B573] cursor-pointer mt-1"
              />
            </div>

            <div className="flex items-start justify-between gap-4 p-3 rounded-lg border border-[var(--border)]">
              <div>
                <div className="font-bold text-[var(--text)] text-sm">
                  Cảnh Báo Nguyên Liệu Dưới Tồn An Toàn (Safety Stock Alert)
                </div>
                <div className="text-xs text-[var(--muted)] mt-0.5">
                  Cảnh báo khi tồn khả dụng xuống dưới ngưỡng cấu hình.
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.lowStock}
                onChange={(e) => setDraft({ ...form, lowStock: e.target.checked })}
                className="w-5 h-5 accent-[#22B573] cursor-pointer mt-1"
              />
            </div>

            <div className="flex items-start justify-between gap-4 p-3 rounded-lg border border-[var(--border)]">
              <div>
                <div className="font-bold text-[var(--text)] text-sm">Nhắc Kiểm Tra Mẻ Đã Nấu</div>
                <div className="text-xs text-[var(--muted)] mt-0.5">
                  Nhắc trước 15 phút và khi mẻ đạt giới hạn bảo quản.
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.cookedBatch}
                onChange={(e) => setDraft({ ...form, cookedBatch: e.target.checked })}
                className="w-5 h-5 accent-[#22B573] cursor-pointer mt-1"
              />
            </div>
          </div>
        </div>

        {/* Cảnh Báo Vận Hành & Tài Chính */}
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Cảnh Báo Vận Hành &amp; Điểm Hòa Vốn</h3>
          </div>

          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4 p-3 rounded-lg border border-red-200 bg-red-50/20">
              <div>
                <div className="font-bold text-red-700 text-sm">Cảnh Báo Chi Nhánh Dưới Điểm Hòa Vốn</div>
                <div className="text-xs text-red-600 mt-0.5">
                  Thông báo cho quản trị viên khi chi nhánh lỗ liên tiếp theo kỳ cấu hình.
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.belowBreakEven}
                onChange={(e) => setDraft({ ...form, belowBreakEven: e.target.checked })}
                className="w-5 h-5 accent-red-600 cursor-pointer mt-1"
              />
            </div>

            <div className="flex items-start justify-between gap-4 p-3 rounded-lg border border-[var(--border)]">
              <div>
                <div className="font-bold text-[var(--text)] text-sm">
                  Cảnh Báo Đơn Online Quá 3 Phút Chưa Xác Nhận
                </div>
                <div className="text-xs text-[var(--muted)] mt-0.5">
                  Nhắc thu ngân xử lý đơn trực tuyến đang chờ xác nhận.
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.pendingOnlineOrders}
                onChange={(e) => setDraft({ ...form, pendingOnlineOrders: e.target.checked })}
                className="w-5 h-5 accent-[#22B573] cursor-pointer mt-1"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={reset} disabled={busy} className="btn btn-secondary">
            Hủy Bỏ
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            Lưu Cấu Hình Cảnh Báo
          </button>
        </div>
      </form>
    </div>
  );
}

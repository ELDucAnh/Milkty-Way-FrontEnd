import { WarehouseCreation } from "./WarehouseCreation";
import { getBackendStaff } from "../../utils/backend-auth";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { InventoryError } from "../inventory/inventory-ui";
import { useStockSettings } from "./useStockSettings";

export default function InventorySettingsPage() {
  const settings = useStockSettings();
  const value = settings.value;
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/settings/general" />
          <h1 className="page-title">Cấu Hình Quản Lý Kho &amp; Quy Tắc Xuất FEFO</h1>
          <p className="page-subtitle">
            Quy tắc xuất kho, cận hạn và kiểm kê áp dụng theo cấu hình. Lịch kiểm kê và hao hụt chỉ lưu tham chiếu, hệ thống không tự hủy hàng.
          </p>
        </div>
        {getBackendStaff()?.role === "ADMIN" && <WarehouseCreation />}
      </div>

      <InventoryError message={settings.error} retry={settings.reload} />
      {settings.loading && <p role="status">Đang tải cấu hình…</p>}
      {value && <form key={settings.data?.lockVersion ?? "new"} onSubmit={settings.submit} className="max-w-4xl">
        <fieldset disabled={settings.saving || settings.readOnly} className="space-y-6">
        {/* Quy tắc FEFO & Xuất kho */}
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Quy Chuẩn Xuất Kho FEFO (First-Expired, First-Out)</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label" htmlFor="fefo-enforcement">
                Cơ Chế Bắt Buộc Xuất Lô Theo Hạn Dùng (FEFO)
              </label>
              <select id="fefo-enforcement" className="form-input form-select" name="fefo" required defaultValue={value.fefo}>
                <option value="FORCE">Bắt buộc 100% (Hệ thống tự động chọn Lô có EXP gần nhất)</option>
                <option value="WARN">Cảnh báo nhắc nhở (Cho phép thủ kho chọn lô khác nếu có lý do)</option>
              </select>
              <div className="text-[11px] text-[var(--muted)] mt-1">
                Đảm bảo nguyên vật liệu sắp hết hạn được sử dụng trước, chống ứ đọng hủy hàng.
              </div>
            </div>
            <div>
              <label className="form-label" htmlFor="exp-warning-days">
                Thời Gian Bắt Đầu Cảnh Báo Cận Date (Ngày)
              </label>
              <input
                id="exp-warning-days"
                type="number"
                className="form-input"
                name="expiryWarningDays" required defaultValue={value.expiryWarningDays}
                min={1}
                max={30}
              />
              <div className="text-[11px] text-[var(--muted)] mt-1">
                Lô hàng có hạn dùng dưới số ngày này sẽ được tô đỏ trên dashboard toàn chuỗi.
              </div>
            </div>
            <div className="col-span-full">
              <label className="form-label">
                Thời hạn kiểm tra trân châu sau khi nấu
              </label>
              <select className="form-input form-select" name="cookedPearlMaxHours" required defaultValue={value.cookedPearlMaxHours}>
                <option value="4">4 giờ</option>
                <option value="6">6 giờ</option>
              </select>
            </div>
          </div>
        </div>

        {/* Định mức hao hụt & Kiểm kê mù */}
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Định Mức Hao Hụt Pha Chế &amp; Kiểm Kê Mù (Blind Audit)</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label">Tỷ Lệ Hao Hụt Pha Chế Cho Phép Tối Đa (%)</label>
              <input
                type="number"
                className="form-input"
                name="maxWastePercent" required defaultValue={value.maxWastePercent}
                step={0.1}
                min={0}
                max={10}
              />
              <div className="text-[11px] text-[var(--muted)] mt-1">
                Bao gồm bám dính bình lắc, ca đong và hao hụt đá tan (Mặc định 2.5%).
              </div>
            </div>
            <div>
              <label className="form-label">Chế Độ Kiểm Kê Kho Chi Nhánh</label>
              <select className="form-input form-select" name="countMode" required defaultValue={value.countMode}>
                <option value="BLIND">Kiểm kê mù (Blind Count — Ẩn số tồn hệ thống khi nhân viên đếm)</option>
                <option value="OPEN">Kiểm kê mở (Hiển thị số tồn hệ thống đối chiếu trực tiếp)</option>
              </select>
              <div className="text-[11px] text-[var(--muted)] mt-1">
                Kiểm kê mù giúp ngăn chặn việc nhân viên điền số khống mà không đếm thực tế.
              </div>
            </div>
            <div>
              <label className="form-label">Tần Suất Kiểm Kê Bắt Buộc</label>
              <select className="form-input form-select" name="countFrequency" required defaultValue={value.countFrequency}>
                <option value="WEEKLY">Hàng tuần (Chủ nhật cuối ca tối)</option>
                <option value="DAILY">Hàng ngày sau khi đóng ca bán</option>
                <option value="MONTHLY">Hàng tháng</option>
              </select>
            </div>
            <div>
              <label className="form-label">Thẩm Quyền Phê Duyệt Biên Bản Hủy Hàng</label>
              <select className="form-input form-select" name="countApproval" required defaultValue={value.countApproval}>
                <option value="MANAGER">Quản lý chi nhánh hoặc quản trị viên</option>
                <option value="ADMIN">Chỉ quản trị viên</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button
            type="reset"
            className="btn btn-secondary"
          >
            Hủy Bỏ
          </button>
          <button type="submit" disabled={settings.readOnly || settings.saving} className="btn btn-primary">
            Lưu Cấu Hình Kho
          </button>
        </div>
        </fieldset>
      </form>}
    </div>
  );
}


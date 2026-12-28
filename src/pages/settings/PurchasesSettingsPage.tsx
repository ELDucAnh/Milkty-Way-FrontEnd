import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { InventoryError } from "../inventory/inventory-ui";
import { useStockSettings } from "./useStockSettings";
import { useState } from "react";
import type { ReceivingSchedule as Schedule } from "../inventory/stock-api";
import { ReceivingSchedule } from "./ReceivingSchedule";
import { receivingScheduleError } from "./receiving-schedule";

export default function PurchasesSettingsPage() {
  const settings = useStockSettings();
  const value = settings.value;
  const [draft, setDraft] = useState<{ version: number | null; schedule: Schedule }>();
  const [scheduleError, setScheduleError] = useState("");
  const changed = draft && draft.version === settings.data?.lockVersion ? draft.schedule : undefined;
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/settings/general" />
          <h1 className="page-title">Cấu Hình Thu Mua &amp; Điều Chuyển Cấp Cứu</h1>
          <p className="page-subtitle">
            Điều kiện hạn dùng áp dụng khi kiểm nhận. Chứng nhận, quy trình và bán kính lưu tham chiếu, hàng vẫn cần xác nhận xuất và nhận.
          </p>
        </div>
      </div>

      <InventoryError message={settings.error} retry={settings.reload} />
      {settings.loading && <p role="status">Đang tải cấu hình…</p>}
      {value && <form key={settings.data?.lockVersion ?? "new"} onSubmit={event => {
        event.preventDefault();
        const error = changed ? receivingScheduleError(changed) : "";
        setScheduleError(error);
        if (!error) void settings.submit(event, changed ? { receivingSchedule: changed } : undefined);
      }} onReset={() => { setDraft(undefined); setScheduleError(""); }} className="max-w-4xl">
        <fieldset disabled={settings.saving} className="space-y-6">
        {/* Nghiệm thu đầu vào & HSD tối thiểu */}
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Tiêu Chuẩn Nghiệm Thu Nguyên Liệu Đầu Vào (ATVSTP &amp; HSD)</h3>
          </div>

          <fieldset disabled={settings.readOnly} className="min-w-0 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label">
                Hạn Dùng Tối Thiểu Khi Nhận Nguyên Liệu Khô / Bột Sữa / Trà
              </label>
              <select className="form-input form-select" name="minimumShelfLifePercent" required defaultValue={value.minimumShelfLifePercent}>
                <option value="70">Tối thiểu 70% tổng thời hạn sử dụng ghi trên bao bì</option>
                <option value="80">Tối thiểu 80%</option>
                {![70,80].includes(value.minimumShelfLifePercent) && <option value={value.minimumShelfLifePercent}>{value.minimumShelfLifePercent}%</option>}
              </select>
              <div className="text-[11px] text-[var(--muted)] mt-1">
                Từ chối nhận hàng nếu nhà cung cấp giao lô hàng cận date không đạt chuẩn.
              </div>
            </div>
            <div>
              <label className="form-label">
                Hạn Dùng Tối Thiểu Đối Với Sữa Tươi Thanh Trùng &amp; Trái Cây
              </label>
              <select className="form-input form-select" name="minimumShelfLifeDays" required defaultValue={value.minimumShelfLifeDays}>
                <option value="10">Tối thiểu 10 ngày</option>
                <option value="7">Tối thiểu 7 ngày</option>
                {![7,10].includes(value.minimumShelfLifeDays) && <option value={value.minimumShelfLifeDays}>{value.minimumShelfLifeDays} ngày</option>}
              </select>
            </div>
            <div className="col-span-full">
              <label className="form-label">
                Bắt Buộc Chụp Ảnh Phiếu Kiểm Nghiệm &amp; Mã Lô (Lot Number)
              </label>
              <div className="flex items-center gap-2 mt-1">
                <input
                  type="checkbox"
                  id="require-batch-cert"
                name="requireBatchCertificate" defaultChecked={value.requireBatchCertificate}
                  className="w-4 h-4 accent-[#22B573] cursor-pointer"
                />
              <input type="hidden" name="requireBatchCertificate" value="off" />
              <label
                  htmlFor="require-batch-cert"
                  className="text-xs text-[var(--text)] cursor-pointer"
                >
                Yêu cầu chứng nhận lô hàng khi kiểm nhận.
                </label>
              </div>
            </div>
          </fieldset>
        </div>

        {/* Điều Chuyển Kho Cấp Cứu Giữa 12 Chi Nhánh */}
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Quy Chuẩn Điều Chuyển Nguyên Liệu Khẩn Cấp (Stock Transfers)</h3>
          </div>

          <fieldset disabled={settings.readOnly} className="min-w-0 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label">Quy trình mua hàng</label>
              <select className="form-input form-select" name="procurementFlow" required defaultValue={value.procurementFlow}>
                <option value="THREE_STEPS">Ba bước</option>
                <option value="TWO_STEPS">Hai bước</option>
              </select>
              <div className="text-[11px] text-[var(--muted)] mt-1">
                Hệ thống bảo toàn đúng mã Lô và hạn sử dụng FEFO sang kho chi nhánh mới.
              </div>
            </div>
            <div>
              <label className="form-label">Bán Kính Ưu Tiên Gợi Ý Chi Nhánh Điều Chuyển</label>
              <select className="form-input form-select" name="deliveryRadiusKm" required defaultValue={value.deliveryRadiusKm}>
                <option value="5">5 km</option>
                <option value="10">10 km</option>
                {![5,10].includes(value.deliveryRadiusKm) && <option value={value.deliveryRadiusKm}>{value.deliveryRadiusKm} km</option>}
              </select>
            </div>
          </fieldset>
          <ReceivingSchedule value={changed ?? value.receivingSchedule ?? { weekly: [], exceptions: [] }}
            readOnly={settings.readOnly} onChange={schedule => {
              setDraft({ version: settings.data?.lockVersion ?? null, schedule });
              setScheduleError("");
            }} />
          {scheduleError && <InventoryError message={scheduleError} />}
        </div>

        <div className="flex justify-end gap-3">
          <button
            type="reset"
            disabled={settings.readOnly}
            className="btn btn-secondary"
          >
            Hủy Bỏ
          </button>
          <button type="submit" disabled={settings.readOnly || settings.saving} className="btn btn-primary">
            Lưu Cấu Hình Mua Hàng
          </button>
        </div>
        </fieldset>
      </form>}
    </div>
  );
}


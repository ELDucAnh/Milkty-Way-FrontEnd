import { useCallback, useRef, useState } from "react";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { listManagedBranches } from "../inventory/inventory-api";
import { listWarehouses } from "../inventory/stock-api";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { useSettings } from "./chain-settings";
import { PrivateImage } from "../../components/shared/PrivateAttachment";
import { canOperate, writeOperation } from "../shared/operations-api";
import { imageTypes, withPrivateUpload } from "../shared/private-files-api";
export default function GeneralSettingsPage() {
  const [logo, setLogo] = useState<File | null>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const canUseFiles = canOperate("files.use") && canOperate("settings.manage");
  const { form, setDraft, busy, handleSubmit, reset, fallback } = useSettings("general", async (input, previous) => {
    const { logoFileId, ...fields } = input.value;
    await withPrivateUpload(logo, "CHAIN_SETTINGS", id => writeOperation("/settings/general", "PUT", {
      ...input,
      value: { ...fields, ...(id ? { logoFileId: id } : logoFileId !== previous.logoFileId ? { logoFileId } : {}) },
    }));
    setLogo(null);
  });
  const canManageBranches = canOperate("branches.manage");
  const canReadWarehouses = canOperate("inventory.read");
  const loadScale = useCallback(async () => {
    if (!canManageBranches && !canReadWarehouses) return null;
    const [branches, warehouses] = await Promise.all([
      canManageBranches ? listManagedBranches() : Promise.resolve(null),
      canReadWarehouses ? listWarehouses() : Promise.resolve(null),
    ]);
    return {
      branches: branches ? { active: branches.filter((b) => b.isActive).length, total: branches.length } : null,
      warehouses: warehouses ? warehouses.filter((w) => w.isActive).length : null,
    };
  }, [canManageBranches, canReadWarehouses]);
  const scale = useInventoryQuery(loadScale);
  if (!form) return fallback;
  const scaleParts = scale.data
    ? [
        scale.data.branches ? `${scale.data.branches.active}/${scale.data.branches.total} chi nhánh đang hoạt động` : null,
        scale.data.warehouses !== null ? `${scale.data.warehouses} kho đang hoạt động` : null,
      ].filter(Boolean)
    : [];
  const scaleText = scaleParts.length
    ? scaleParts.join(" · ")
    : scale.loading
      ? "Đang tải quy mô chuỗi…"
      : "—";
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/settings/general" />
          <h1 className="page-title">Thông Tin Doanh Nghiệp &amp; Cài Đặt Chung</h1>
          <p className="page-subtitle">Cấu hình doanh nghiệp và hóa đơn áp dụng cho toàn chuỗi.</p>
        </div>
      </div>

      {/* General Settings Form */}
      <form onSubmit={handleSubmit} className="max-w-4xl space-y-6">
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Hồ Sơ Thương Hiệu Chuỗi Trà Sữa</h3>
          </div>

          <div className="flex items-center gap-5 mb-5">
            <div className="w-[72px] h-[72px] rounded-[18px] bg-gradient-to-br from-[#22B573] to-[#16A34A] flex items-center justify-center text-white text-3xl font-extrabold shrink-0 shadow-md overflow-hidden">
              <PrivateImage id={canOperate("files.use") ? form.logoFileId : null} file={canUseFiles ? logo : null} alt="Logo thương hiệu" fallback="MW" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text)]">Logo Thương Hiệu MilktyWay</div>
              <div className="text-xs text-[var(--muted)] mt-0.5 break-all">{logo?.name ?? "JPG, PNG hoặc WebP"}</div>
              <input ref={logoInput} type="file" accept={imageTypes.join(",")} aria-label="Chọn logo" hidden onChange={event => {
                const file = event.currentTarget.files?.[0];
                if (file) setLogo(file);
                event.currentTarget.value = "";
              }} />
              <div className="flex gap-2.5 mt-2">
                <button type="button" className="btn btn-secondary btn-sm" disabled={!canUseFiles || busy} onClick={() => logoInput.current?.click()}>
                  Đổi Logo
                </button>
                <button type="button" className="btn btn-ghost btn-sm text-[var(--danger)]" disabled={!canUseFiles || busy || (!logo && !form.logoFileId)}
                  onClick={() => { setLogo(null); setDraft({ ...form, logoFileId: null }); }}>
                  Mặc Định
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label" htmlFor="company-name">
                Tên Doanh Nghiệp Pháp Lý <span className="text-red-500">*</span>
              </label>
              <input
                id="company-name"
                type="text"
                className="form-input"
                value={form.companyName}
                maxLength={200}
                onChange={(e) => setDraft({ ...form, companyName: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="tax-vat">
                Mã Số Thuế Doanh Nghiệp (MST)
              </label>
              <input
                id="tax-vat"
                type="text"
                className="form-input"
                value={form.taxVat}
                maxLength={30}
                onChange={(e) => setDraft({ ...form, taxVat: e.target.value })}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="support-email">
                Email Chăm Sóc Khách Hàng
              </label>
              <input
                id="support-email"
                type="email"
                className="form-input"
                value={form.supportEmail}
                onChange={(e) => setDraft({ ...form, supportEmail: e.target.value })}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="business-phone">
                Hotline Tổng Đài Toàn Chuỗi
              </label>
              <input
                id="business-phone"
                type="text"
                className="form-input"
                value={form.businessPhone}
                maxLength={100}
                onChange={(e) => setDraft({ ...form, businessPhone: e.target.value })}
              />
            </div>
            <div className="col-span-full">
              <label className="form-label" htmlFor="hq-address">
                Trụ Sở Điều Hành Chính
              </label>
              <input
                id="hq-address"
                type="text"
                className="form-input"
                value={form.hqAddress}
                maxLength={500}
                onChange={(e) => setDraft({ ...form, hqAddress: e.target.value })}
              />
            </div>
            <div className="col-span-full">
              <label className="form-label">Quy Mô Chuỗi Cửa Hàng Hiện Tại</label>
              <input
                type="text"
                className="form-input"
                value={scaleText}
                readOnly
              />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Định Dạng Tiền Tệ &amp; Bản Địa Hóa</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label" htmlFor="base-currency">
                Đơn Vị Tiền Tệ Mặc Định
              </label>
              <select
                id="base-currency"
                className="form-input form-select"
                value={form.baseCurrency}
                onChange={(e) => setDraft({ ...form, baseCurrency: e.target.value })}
              >
                <option value="vnd">VNĐ (₫) — Việt Nam Đồng</option>
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="date-format">
                Định Dạng Ngày Tháng &amp; Hạn Dùng FEFO
              </label>
              <select
                id="date-format"
                className="form-input form-select"
                value={form.dateFormat}
                onChange={(e) => setDraft({ ...form, dateFormat: e.target.value })}
              >
                <option value="dmy">DD/MM/YYYY (Chuẩn Việt Nam: 28/10/2026)</option>
                <option value="ymd">YYYY-MM-DD (ISO)</option>
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="timezone">
                Múi Giờ Hệ Thống
              </label>
              <select
                id="timezone"
                className="form-input form-select"
                value={form.timezone}
                onChange={(e) => setDraft({ ...form, timezone: e.target.value })}
              >
                <option value="gmt7">GMT+7 (Asia/Ho_Chi_Minh — Giờ chuẩn Việt Nam)</option>
              </select>
            </div>
            <div>
              <label className="form-label">Quy Định Làm Tròn Tiền Bán Lẻ POS</label>
              <select
                className="form-input form-select"
                value={form.roundingRule}
                onChange={(e) => setDraft({ ...form, roundingRule: e.target.value })}
              >
                <option value="1000">Làm tròn đến 1.000 ₫ (Không dùng tiền lẻ xu)</option>
                <option value="500">Làm tròn đến 500 ₫</option>
                <option value="0">Không làm tròn (Chính xác tuyệt đối)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Cấu Hình Máy In Bill K80/K57 */}
        <div className="card">
          <div className="card-header mb-4 pb-3 border-b border-[var(--border)]">
            <h3 className="card-title">Cấu Hình Máy In Hóa Đơn &amp; Phiếu Pha Chế (K80 / K57)</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label">Khổ Giấy In Mặc Định Tại Quầy</label>
              <select
                className="form-input form-select"
                value={form.paperSize}
                onChange={(e) => setDraft({ ...form, paperSize: e.target.value })}
              >
                <option value="k80">Khổ K80 (Khổ rộng 80mm — Tiêu chuẩn quán trà sữa)</option>
                <option value="k57">Khổ K57 (Khổ nhỏ 57mm — Máy POS cầm tay)</option>
              </select>
            </div>
            <div>
              <label className="form-label">Chế Độ In Hóa Đơn Khi Thanh Toán</label>
              <select
                className="form-input form-select"
                value={form.printMode}
                onChange={(e) => setDraft({ ...form, printMode: e.target.value })}
              >
                <option value="auto">Tự động in bill ngay khi hoàn tất đơn</option>
                <option value="ask">Hỏi thu ngân trước khi in</option>
                <option value="ereceipt">Chỉ xuất hóa đơn điện tử / E-Receipt</option>
              </select>
            </div>
            <div className="col-span-full">
              <label className="form-label">Nội Dung Chân Hóa Đơn (Footer Bill)</label>
              <input
                type="text"
                className="form-input"
                value={form.billFooter}
                maxLength={500}
                onChange={(e) => setDraft({ ...form, billFooter: e.target.value })}
              />
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button type="button" className="btn btn-secondary" onClick={() => { setLogo(null); reset(); }} disabled={busy}>
            Hủy Bỏ
          </button>
          <button disabled={busy} type="submit" className="btn btn-primary">
            Lưu Cấu Hình
          </button>
        </div>
      </form>
    </div>
  );
}

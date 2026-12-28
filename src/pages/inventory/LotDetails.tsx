import { formatQuantity } from "../shared/formatters";
import DataTable from "../../components/common/DataTable";
import { useCallback, useState } from "react";
import { formatDateTime } from "../../utils/format";
import DatePicker from "../../components/common/DatePicker";
import { Link } from "react-router-dom";
import { canVisit } from "../../utils/auth";
import { canOperate, operationPage } from "../shared/operations-api";
import { AttachmentDownload, AttachmentInput } from "../../components/shared/PrivateAttachment";
import { withPrivateUpload } from "../shared/private-files-api";
import { vietnamToday } from "../reports/report-api";
import { postInventory, purchaseRights, validQty } from "../purchases/purchase-api";
import { InventoryError, useInventoryQuery } from "./inventory-ui";
import { getLot, setQuality, stockError, type Lot } from "./stock-api";
import { useStockSave } from "./useStockSave";

type Movement = {
  warehouseId?: string;
  lotCode?: string;
  baseUnit?: string;
  shift?: string | null;
  cashShiftId?: string | null;
  id: string;
  createdAt: string;
  kind: string;
  quantity: string;
  balanceAfter: string;
  referenceId: string;
};
const types: Record<string, string> = {
  RECEIPT: "Nhập kho",
  USE: "Xuất dùng",
  WASTE: "Hao hụt",
  TRANSFER_IN: "Nhập chuyển",
  TRANSFER_OUT: "Xuất chuyển",
  PRODUCTION: "Sản xuất",
  PRODUCTION_OUTPUT: "Nhập thành phẩm",
  COUNT: "Kiểm kê",
  ADJUSTMENT: "Điều chỉnh",
  RETURN: "Trả hàng",
  SUPPLIER_RETURN: "Trả hàng NCC",
  CUSTOMER_RETURN: "Khách trả hàng",
};

export function LotDetails({ id, onUpdated }: { id: string; onUpdated: () => void }) {
  const detail = useInventoryQuery(
    useCallback(() => getLot(id), [id]),
    stockError,
  );
  const [page, setPage] = useState(1);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const validDates = !dateFrom || !dateTo || dateFrom <= dateTo;
  const history = useInventoryQuery(
    useCallback(() => validDates
      ? operationPage<Movement>("/inventory/movements", page, { lotId: id, dateFrom, dateTo }, 10)
      : Promise.resolve(null), [id, page, dateFrom, dateTo, validDates]),
    stockError,
  );
  const lot = detail.data;
  const [mode, setMode] = useState("");
  const [certificate, setCertificate] = useState<File | null>(null);
  const [removeCertificate, setRemoveCertificate] = useState(false);
  const canUseFiles = canOperate("files.use");
  const save = useStockSave();
  function closeForm() {
    setMode("");
    setCertificate(null);
    setRemoveCertificate(false);
  }
  const refresh = () => {
    closeForm();
    setPage(1);
    detail.reload();
    history.reload();
    onUpdated();
  };
  const expired = lot?.expiryDate && lot.expiryDate <= vietnamToday();
  const free = lot
    ? (Math.round(Number(lot.quantity) * 1000) - Math.round(Number(lot.reservedQuantity) * 1000)) / 1000
    : 0;
  const limit = mode === "WASTE" ? free : Number(lot?.available ?? 0);
  const quality = mode === "quality";
  return (
    <section className="space-y-3 text-sm">
      <InventoryError message={detail.error} retry={detail.reload} />
      {lot && (
        <>
          <h3 className="font-semibold">
            Lô {lot.code} · {lot.warehouseName}
          </h3>
          <p>
            Khả dụng {formatQuantity(lot.available)} {lot.baseUnit} · Giữ chỗ {formatQuantity(lot.reservedQuantity)} {lot.baseUnit}
          </p>
          {canUseFiles && lot.certificateFileId && <AttachmentDownload
            id={lot.certificateFileId} name={lot.code} label="Tải chứng nhận lô" />}
          {purchaseRights().receive &&
            (!mode ? (
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-secondary btn-sm" onClick={() => setMode("quality")}>
                  Chất lượng lô
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={limit <= 0}
                  onClick={() => setMode("USE")}
                >
                  Xuất dùng
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={free <= 0}
                  onClick={() => setMode("WASTE")}
                >
                  Hủy hao hụt
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  const reason = String(data.get("reason")).trim();
                  const quantity = String(data.get("quantity"));
                  const state = data.get("quality") as Lot["quality"];
                  if (!reason || (quality && expired && state === "PASS")) return;
                  if (!quality && (!validQty(quantity) || Number(quantity) <= 0 || Number(quantity) > limit))
                    return;
                  const lockVersion = lot.lockVersion;
                  void save.run(
                    () =>
                      quality
                        ? withPrivateUpload(certificate, "LOT_CERTIFICATE", uploadedId => setQuality(id, {
                            lockVersion,
                            reason,
                            quality: state,
                            isLocked: data.has("locked"),
                            ...(uploadedId ? { certificateFileId: uploadedId } :
                              removeCertificate ? { certificateFileId: null } : {}),
                          }))
                        : postInventory("issues", { lotId: id, lockVersion, reason, kind: mode, quantity }),
                    refresh,
                  );
                }}
              >
                <fieldset className="space-y-3" disabled={save.busy}>
                  {quality ? (
                    <>
                      <label className="form-label">
                        Chất lượng
                        <select
                          name="quality"
                          className="form-input form-select"
                          defaultValue={expired ? "QUARANTINE" : lot.quality}
                        >
                          <option value="PASS" disabled={!!expired}>
                            Đạt
                          </option>
                          <option value="QUARANTINE">Cách ly</option>
                        </select>
                      </label>
                      <label>
                        <input type="checkbox" name="locked" defaultChecked={lot.isLocked} /> Khóa lô
                      </label>
                      {canUseFiles && <>
                        <AttachmentInput label="Tệp chứng nhận lô" file={certificate} onChange={file => {
                          setCertificate(file);
                          if (file) setRemoveCertificate(false);
                        }} />
                        {lot.certificateFileId && !certificate && <label className="form-label">
                          <input type="checkbox" checked={removeCertificate} onChange={e => setRemoveCertificate(e.target.checked)} /> Gỡ chứng nhận khỏi lô
                        </label>}
                      </>}
                    </>
                  ) : (
                    <label className="form-label">
                      Số lượng {mode === "USE" ? "xuất dùng" : "hủy hao hụt"} (tối đa {limit} {lot.baseUnit})
                      <input
                        name="quantity"
                        type="number"
                        min="0.001"
                        step="0.001"
                        max={limit}
                        required
                        className="form-input"
                      />
                    </label>
                  )}
                  <label className="form-label">
                    Lý do *
                    <input name="reason" required pattern=".*\S.*" maxLength={1000} className="form-input" />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button type="button" className="btn btn-secondary" onClick={closeForm}>
                      Đóng
                    </button>
                    <button className={mode === "WASTE" ? "btn btn-danger" : "btn btn-primary"}>
                      {quality
                        ? "Lưu chất lượng"
                        : mode === "USE"
                          ? "Xác nhận xuất dùng"
                          : "Xác nhận hủy hao hụt"}
                    </button>
                  </div>
                </fieldset>
              </form>
            ))}
        </>
      )}
      <h3 className="font-semibold">Lịch sử biến động</h3>
      <InventoryError message={history.error} retry={history.reload} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="form-label">Biến động từ ngày
          <DatePicker value={dateFrom} max={dateTo || undefined} onChange={e => { setDateFrom(e.target.value); setPage(1); }} />
        </label>
        <label className="form-label">Biến động đến ngày
          <DatePicker value={dateTo} min={dateFrom || undefined} onChange={e => { setDateTo(e.target.value); setPage(1); }} />
        </label>
      </div>
      {!validDates && <p role="alert">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p>}
      {validDates && <DataTable<Movement>
        stackOnMobile
        data={history.data?.data}
        rowKey={(m) => m.id}
        loading={history.loading}
        emptyMessage="Chưa có biến động."
        pageSize={10}
        serverPagination={{
          page,
          total: history.data?.meta?.total ?? history.data?.data.length ?? 0,
          onPageChange: setPage,
        }}
        columns={[
          { id: "time", header: "Thời điểm", render: (m) => formatDateTime(m.createdAt) },
          { id: "type", header: "Loại", render: (m) => types[m.kind] ?? m.kind },
          { id: "quantity", header: "Số lượng", render: (m) => `${formatQuantity(m.quantity)} ${m.baseUnit ?? lot?.baseUnit ?? ""}` },
          { id: "balance", header: "Tồn sau", render: (m) => formatQuantity(m.balanceAfter) },
          { id: "reference", header: "Tham chiếu", render: m => <>
            {m.lotCode && <div>{lot?.warehouseName ?? "—"} · {m.lotCode}</div>}
            {m.cashShiftId && canVisit("/sales/shifts")
              ? <Link className="underline" to={`/sales/shifts?shiftId=${m.cashShiftId}`}>{m.shift || "Xem ca bán"}</Link>
              : <span>{m.shift ?? "—"}</span>}
            <div className="text-xs break-all text-[var(--muted)]">{m.referenceId}</div>
          </> },
        ]}
      />}
    </section>
  );
}

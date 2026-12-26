import { useState } from "react";
import DatePicker from "../../components/common/DatePicker";
import Modal from "../../components/common/Modal";
import { AttachmentInput } from "../../components/shared/PrivateAttachment";
import { withPrivateUpload } from "../shared/private-files-api";
import { canOperate } from "../shared/operations-api";
import { vietnamToday } from "../reports/report-api";
import {
  documentCode,
  postInventory,
  usePurchaseAction,
  validCost,
  validQty,
  type loadReceiving,
} from "./purchase-api";

type Catalog = Pick<Awaited<ReturnType<typeof loadReceiving>>, "central" | "ingredients">;

export function DirectReceipt({
  data,
  close,
  reload,
}: {
  data: Catalog;
  close: () => void;
  reload: () => void;
}) {
  const [code] = useState(() => documentCode("PN"));
  const [ids, setIds] = useState([0]);
  const [error, setError] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const { run, busy } = usePurchaseAction(reload);
  const today = vietnamToday();
  const ingredients = data.ingredients.filter((i) => i.isActive);
  return (
    <Modal
      isOpen
      title="Nhập không theo đơn"
      size="lg"
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        className="space-y-4"
        onChange={() => setError("")}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const field = (key: string) => String(form.get(key) ?? "").trim();
          const lines = ids.map((id) => ({
            inventoryItemId: field("item" + id),
            lotCode: field("lot" + id),
            quantity: field("quantity" + id),
            unitCost: field("cost" + id),
            manufactureDate: field("made" + id) || null,
            expiryDate: field("expiry" + id) || null,
            quality: field("quality" + id),
            note: field("note" + id),
          }));
          if (!field("document") || !field("code")) return setError("Nhập mã phiếu và chứng từ.");
          if (new Set(lines.map((l) => l.inventoryItemId + "/" + l.lotCode)).size !== lines.length)
            return setError("Trùng mã lô của cùng nguyên liệu.");
          for (const l of lines) {
            if (!l.lotCode || !validCost(l.unitCost) || !validQty(l.quantity) || Number(l.quantity) <= 0)
              return setError("Kiểm tra mã lô, số lượng và giá vốn.");
            if (l.quality === "QUARANTINE" && !l.note) return setError("Nhập lý do cách ly.");
            if (
              l.expiryDate &&
              ((l.manufactureDate && l.expiryDate <= l.manufactureDate) ||
                (l.quality === "PASS" && l.expiryDate <= today))
            )
              return setError("Kiểm tra hạn dùng lô " + l.lotCode);
          }
          void run(
            async () => {
              await withPrivateUpload(attachment, "RECEIPT", id => postInventory("receipts", {
                code: field("code"),
                document: field("document"),
                warehouseId: field("warehouse"),
                lines,
                ...(id ? { attachmentFileId: id } : {}),
              }));
              close();
            },
            "Đã nhập hàng vào kho tổng.",
            () => {
              reload();
              setError("Kiểm tra lịch sử nhập trước khi gửi lại.");
            },
          );
        }}
      >
        <fieldset disabled={busy} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="form-label">
              Mã phiếu *
              <input className="form-input" name="code" defaultValue={code} maxLength={80} required />
            </label>
            <div className="form-label">
              Kho tổng *
              {data.central.length === 1 ? (
                <>
                  <input type="hidden" name="warehouse" value={data.central[0].id} />
                  <div className="form-input mt-1 flex items-center bg-[var(--background)] font-semibold text-[var(--heading-color)]">
                    Kho tổng · {data.central[0].code} ({data.central[0].name})
                  </div>
                </>
              ) : data.central.length > 1 ? (
                <select
                  className="form-input form-select mt-1"
                  required
                  name="warehouse"
                  defaultValue={data.central[0].id}
                >
                  {data.central.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} · {w.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="form-input mt-1 text-xs text-rose-600 bg-rose-50/60">
                  Chưa có Kho tổng trong hệ thống (tạo tại Cài đặt kho)
                </div>
              )}
            </div>
          </div>
          <label className="form-label">
            Chứng từ *
            <input name="document" className="form-input" maxLength={160} required />
          </label>
          {canOperate("files.use") && <AttachmentInput label="Tệp chứng từ" file={attachment} onChange={setAttachment} />}
          {ids.map((id) => (
            <Line
              key={id}
              id={id}
              ingredients={ingredients}
              remove={ids.length > 1 ? () => setIds(ids.filter((i) => i !== id)) : undefined}
            />
          ))}
          {error && (
            <p role="alert" className="text-sm text-[var(--danger)]">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
            <button
              className="btn btn-secondary"
              type="button"
              disabled={ids.length >= 100}
              onClick={() => setIds([...ids, Math.max(...ids) + 1])}
            >
              + Thêm dòng
            </button>
            <button type="button" className="btn btn-secondary" onClick={close}>
              Đóng
            </button>
            <button className="btn btn-primary col-span-full">Xác nhận nhập kho</button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

function Line({
  id,
  ingredients,
  remove,
}: Pick<Catalog, "ingredients"> & { id: number; remove?: () => void }) {
  const [item, setItem] = useState("");
  const [hold, setHold] = useState(false);
  const dates = ingredients.find((i) => i.id === item)?.shelfLifeDays != null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-[var(--border)] rounded-xl p-3">
      <label className="form-label">
        Nguyên liệu *
        <select
          name={"item" + id}
          className="form-input form-select"
          required
          onChange={(e) => setItem(e.target.value)}
        >
          <option value="">Chọn nguyên liệu</option>
          {ingredients.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} ({i.baseUnit})
            </option>
          ))}
        </select>
      </label>
      <label className="form-label">
        Mã lô *<input className="form-input" required maxLength={80} name={"lot" + id} />
      </label>
      <label className="form-label">
        Số lượng *
        <input
          className="form-input"
          required
          type="number"
          step="0.001"
          min="0.001"
          name={"quantity" + id}
        />
      </label>
      <label className="form-label">
        Giá vốn (đ) *
        <input className="form-input" required type="number" step="0.000001" min="0" name={"cost" + id} />
      </label>
      <label className="form-label">
        Ngày sản xuất {dates && "*"}
        <DatePicker className="mt-1" max={vietnamToday()} required={dates} name={"made" + id} />
      </label>
      <label className="form-label">
        Hạn dùng {dates && "*"}
        <DatePicker className="mt-1" required={dates} name={"expiry" + id} />
      </label>
      <label className="form-label">
        Chất lượng
        <select
          className="form-input form-select"
          name={"quality" + id}
          onChange={(e) => setHold(e.target.value === "QUARANTINE")}
        >
          <option value="PASS">Đạt</option>
          <option value="QUARANTINE">Cách ly</option>
        </select>
      </label>
      {hold && (
        <label className="form-label">
          Lý do cách ly *<input className="form-input" name={"note" + id} required maxLength={2000} />
        </label>
      )}
      {remove && (
        <div className="sm:col-span-2 flex justify-end pt-1">
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 hover:text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400 transition-colors"
            onClick={remove}
            aria-label="Xóa dòng"
            title="Xóa dòng"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <line x1="10" y1="11" x2="10" y2="17" />
              <line x1="14" y1="11" x2="14" y2="17" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

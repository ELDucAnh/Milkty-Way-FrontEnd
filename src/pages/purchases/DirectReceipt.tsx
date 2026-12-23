import { useState } from "react";
import Modal from "../../components/common/Modal";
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
              await postInventory("receipts", {
                code: field("code"),
                document: field("document"),
                warehouseId: field("warehouse"),
                lines,
              });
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
            <label className="form-label">
              Kho tổng *
              <select className="form-input form-select" required name="warehouse">
                <option value="">Chọn kho tổng</option>
                {data.central.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} · {w.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="form-label">
            Chứng từ *
            <input name="document" className="form-input" maxLength={160} required />
          </label>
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
        <input className="form-input" type="date" max={vietnamToday()} required={dates} name={"made" + id} />
      </label>
      <label className="form-label">
        Hạn dùng {dates && "*"}
        <input className="form-input" type="date" required={dates} name={"expiry" + id} />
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
        <div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={remove}>
            Xóa dòng
          </button>
        </div>
      )}
    </div>
  );
}

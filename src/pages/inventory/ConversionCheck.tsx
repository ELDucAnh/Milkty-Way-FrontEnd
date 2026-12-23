import { formatQuantity } from "../shared/formatters";
import { useState } from "react";
import Modal from "../../components/common/Modal";
import { listInventoryItems } from "./inventory-api";
import { InventoryError, useInventoryQuery } from "./inventory-ui";
import { convert, stockError, type Conversion } from "./stock-api";
import { validQty } from "../purchases/purchase-api";

export function ConversionCheck({ conversion, close }: { conversion: Conversion; close: () => void }) {
  const items = useInventoryQuery(listInventoryItems);
  const options = items.data?.filter(
    (i) =>
      i.isActive &&
      i.baseUnitId === conversion.baseUnitId &&
      (!conversion.inventoryItemId || i.id === conversion.inventoryItemId),
  );
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal isOpen title={"Quy đổi · " + conversion.name} onClose={close}>
      <InventoryError message={items.error} retry={items.reload} />
      <form
        onChange={() => setResult("")}
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const quantity = String(data.get("quantity"));
          if (busy || !options?.length) return;
          if (!validQty(quantity)) return setResult("Nhập số lượng không âm, tối đa 3 chữ số thập phân.");
          setBusy(true);
          try {
            const value = await convert(conversion.id, String(data.get("item")), quantity);
            setResult(formatQuantity(value.quantity) + " " + value.baseUnit);
          } catch (error) {
            setResult(stockError(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset className="space-y-3" disabled={busy || !options?.length}>
          <label className="form-label">
            Nguyên liệu
            <select className="form-input form-select" required name="item">
              {options?.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.code} · {i.name}
                </option>
              ))}
            </select>
          </label>
          {options?.length === 0 && <p>Không có nguyên liệu phù hợp.</p>}
          <label className="form-label">
            Số lượng ({conversion.name})
            <input name="quantity" type="number" min="0" step="0.001" className="form-input" required />
          </label>
          <div className="flex items-center justify-between gap-2">
            <output className="text-sm font-semibold">{result}</output>
            <button className="btn btn-primary">Quy đổi</button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

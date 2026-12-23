import { formatQuantity } from "../shared/formatters";
import { useState } from "react";
import Modal from "../../components/common/Modal";
import { formatDateTime } from "../../utils/format";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { listShortages, listWarehouses, resolveShortage, stockError } from "../inventory/stock-api";
import { useStockSave } from "../inventory/useStockSave";
import { listBranches } from "../inventory/inventory-api";
import { listCatalogProducts } from "../inventory/catalog-workflow-api";

type Named = { id: string; name: string };
type Catalog = { ingredients: (Named & { baseUnit: string })[] };
const labels: Record<string, string> = {
  OPEN: "Mới",
  ACKNOWLEDGED: "Đã tiếp nhận",
  RESOLVED: "Đã xử lý",
  REJECTED: "Từ chối",
};
const load = () => listShortages({});
const emptyProducts = async () => [];

export function ShortageInbox(props: Catalog) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn btn-secondary" onClick={() => setOpen(true)}>
        Báo thiếu
      </button>
      {open && <Inbox {...props} close={() => setOpen(false)} />}
    </>
  );
}

function Inbox({ ingredients, close }: Catalog & { close: () => void }) {
  const branches = useInventoryQuery(listBranches);
  const shortages = useInventoryQuery(load, stockError);
  const products = useInventoryQuery(
    shortages.data?.some((row) => row.productId) ? listCatalogProducts : emptyProducts,
  );
  const warehouses = useInventoryQuery(listWarehouses, stockError);
  const save = useStockSave();
  const [selected, setSelected] = useState("");
  return (
    <Modal
      title="Danh sách báo thiếu"
      isOpen
      size="lg"
      onClose={() => {
        if (!save.busy) close();
      }}
    >
      <InventoryError message={shortages.error} retry={shortages.reload} />
      <InventoryError message={warehouses.error} retry={warehouses.reload} />
      <InventoryError message={branches.error} retry={branches.reload} />
      <InventoryError message={products.error} retry={products.reload} />
      {shortages.loading && <p role="status">Đang tải…</p>}
      {shortages.data?.length === 0 && <p>Chưa có báo thiếu.</p>}
      <div className="space-y-3 text-sm">
        {shortages.data?.map((row) => {
          const item = ingredients.find((i) => i.id === row.inventoryItemId);
          const place = row.branchId
            ? branches.data?.find((s) => s.id === row.branchId)
            : warehouses.data?.find((w) => w.id === row.warehouseId);
          return (
            <div key={row.id} className="rounded-xl border border-[var(--border)] p-3 space-y-2">
              <div className="flex flex-wrap gap-2 justify-between">
                <strong>
                  {place?.name ?? row.branchId ?? row.warehouseId} ·{" "}
                  {item?.name ??
                    products.data?.find((p) => p.id === row.productId)?.name ??
                    row.inventoryItemId ??
                    row.productId}
                  {row.quantityNeeded && " · " + formatQuantity(row.quantityNeeded) + " " + (item?.baseUnit ?? "")}
                </strong>
                <span>{labels[row.status]}</span>
              </div>
              <p>
                {formatDateTime(row.createdAt)} · {row.priority === "URGENT" && "Khẩn · "}
                {row.reason}
              </p>
              {row.resolution && <p>Phản hồi · {row.resolution}</p>}
              {["OPEN", "ACKNOWLEDGED"].includes(row.status) &&
                (selected !== row.id ? (
                  <button
                    className="btn btn-secondary btn-sm"
                    disabled={save.busy}
                    onClick={() => setSelected(row.id)}
                  >
                    Xử lý
                  </button>
                ) : (
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = new FormData(e.currentTarget);
                      const resolution = String(form.get("resolution")).trim();
                      if (resolution)
                        void save.run(
                          () => resolveShortage(row, String(form.get("status")), resolution),
                          () => {
                            setSelected("");
                            shortages.reload();
                          },
                        );
                    }}
                  >
                    <fieldset className="space-y-2" disabled={save.busy}>
                      <label className="form-label">
                        Trạng thái
                        <select className="form-input form-select" name="status" required>
                          <option value="">Chọn trạng thái</option>
                          {row.status === "OPEN" && <option value="ACKNOWLEDGED">Tiếp nhận</option>}
                          <option value="RESOLVED">Đã xử lý</option>
                          <option value="REJECTED">Từ chối</option>
                        </select>
                      </label>
                      <label className="form-label">
                        Phản hồi *
                        <input
                          className="form-input"
                          name="resolution"
                          required
                          pattern=".*\S.*"
                          maxLength={2000}
                        />
                      </label>
                      <div className="flex justify-end gap-2">
                        <button type="button" className="btn btn-secondary" onClick={() => setSelected("")}>
                          Hủy
                        </button>
                        <button className="btn btn-primary">Lưu phản hồi</button>
                      </div>
                    </fieldset>
                  </form>
                ))}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

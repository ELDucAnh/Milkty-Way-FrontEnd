import { useState } from "react";
import Modal from "../../components/common/Modal";
import { listBranches } from "../inventory/inventory-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { createWarehouse, listWarehouses, type Warehouse } from "../inventory/stock-api";
import { useStockSave } from "../inventory/useStockSave";

export function WarehouseCreation() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn btn-primary" onClick={() => setOpen(true)}>
        + Thêm kho
      </button>
      {open && <WarehouseForm close={() => setOpen(false)} />}
    </>
  );
}

function WarehouseForm({ close }: { close: () => void }) {
  const warehouses = useInventoryQuery(listWarehouses);
  const branches = useInventoryQuery(listBranches);
  const [kind, setKind] = useState<Warehouse["kind"]>("CENTRAL");
  const save = useStockSave();
  return (
    <Modal
      isOpen
      title="Thêm kho"
      onClose={() => {
        if (!save.busy) close();
      }}
    >
      <InventoryError message={warehouses.error} retry={warehouses.reload} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          const code = String(data.get("code")).trim().toUpperCase();
          const name = String(data.get("name")).trim();
          const branchId = kind === "COUNTER" ? String(data.get("branchId") || "") : null;
          if (!name || branchId === "") return;
          void save.run(async () => {
            await createWarehouse({ code, name, kind, branchId });
            form.reset();
            setKind("CENTRAL");
          }, warehouses.reload);
        }}
      >
        <fieldset disabled={save.busy} className="space-y-3">
          <label className="form-label">
            Mã kho *
            <input name="code" required pattern="[A-Za-z0-9_\-]+" maxLength={40} className="form-input" />
          </label>
          <label className="form-label">
            Tên kho *
            <input name="name" required pattern=".*\S.*" maxLength={160} className="form-input" />
          </label>
          <label className="form-label">
            Loại kho
            <select
              name="kind"
              className="form-input form-select"
              value={kind}
              onChange={(e) => setKind(e.target.value as Warehouse["kind"])}
            >
              <option value="CENTRAL">Kho tổng</option>
              <option value="KITCHEN">Bếp</option>
              <option value="COUNTER">Kho quầy</option>
            </select>
          </label>
          {kind === "COUNTER" && (
            <>
              <InventoryError message={branches.error} retry={branches.reload} />
              <label className="form-label">
                Chi nhánh *
                <select required className="form-input form-select" name="branchId">
                  <option value="">Chọn chi nhánh</option>
                  {branches.data?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={close} className="btn btn-secondary">
              Đóng
            </button>
            <button className="btn btn-primary">Thêm kho</button>
          </div>
        </fieldset>
      </form>
      <details className="mt-3 text-sm">
        <summary>Danh sách kho ({warehouses.data?.length ?? 0})</summary>
        {warehouses.data?.map((w) => (
          <p key={w.id}>
            {w.code} · {w.name}
          </p>
        ))}
      </details>
    </Modal>
  );
}

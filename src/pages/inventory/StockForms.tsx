import { formatQuantity } from "../shared/formatters";
import { useCallback, useState } from "react";
import { LotDetails } from "./LotDetails";
import DataTable from "../../components/common/DataTable";
import { InventoryError, useInventoryQuery } from "./inventory-ui";
import { listLots, stockError } from "./stock-api";

export function ItemStock({ inventoryItemId, onUpdated }: { inventoryItemId: string; onUpdated: () => void }) {
  const [selected, setSelected] = useState("");
  const lots = useInventoryQuery(useCallback(() => listLots({ inventoryItemId }), [inventoryItemId]), stockError);
  return (
    <>
      <InventoryError message={lots.error} retry={lots.reload} />
      <DataTable
        stackOnMobile
        pagination={false}
        data={lots.data ?? []}
        loading={lots.loading}
        rowKey={(l) => l.id}
        emptyMessage="Chưa có lô tại kho đang xem."
        columns={[
          {
            id: "lot", header: "Lô/mẻ",
            render: (l) => (
              <button type="button" className="btn btn-secondary btn-sm"
                aria-expanded={selected === l.id} onClick={() => setSelected(selected === l.id ? "" : l.id)}>{l.code}</button>
            ),
          },
          { id: "made", header: "Ngày SX", render: (l) => l.manufactureDate ?? "—" },
          { id: "expiry", header: "Hạn dùng", render: (l) => l.expiryDate ?? "—" },
          { id: "quantity", header: "SL", render: (l) => formatQuantity(l.quantity) },
          { id: "warehouse", header: "Vị trí", render: (l) => l.warehouseName },
          {
            id: "quality", header: "Chất lượng",
            render: (l) => (l.quality === "PASS" ? "Đạt" : "Cách ly") + (l.isLocked ? " · Khóa" : ""),
          },
        ]}
      />
      {selected && <LotDetails key={selected} id={selected} onUpdated={() => { lots.reload(); onUpdated(); }} />}
    </>
  );
}

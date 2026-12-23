import { useCallback } from "react";
import DataTable from "../../components/common/DataTable";
import { InventoryError, useInventoryQuery } from "./inventory-ui";
import { listLots, stockError } from "./stock-api";

export function ItemStock({ inventoryItemId }: { inventoryItemId: string }) {
  const lots = useInventoryQuery(useCallback(() => listLots({ inventoryItemId }), [inventoryItemId]), stockError);
  return (
    <>
      <InventoryError message={lots.error} retry={lots.reload} />
      <DataTable>
        <table className="w-full text-sm">
          <thead>
            <tr>
              {["Lô/mẻ", "Ngày SX", "Hạn dùng", "SL", "Vị trí", "Chất lượng"].map((label) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lots.data?.map((l) => (
              <tr key={l.id}>
                <td>
                {l.code}
                </td>
                <td>{l.manufactureDate ?? "—"}</td>
                <td>{l.expiryDate ?? "—"}</td>
                <td>{l.quantity}</td>
                <td>{l.warehouseName}</td>
                <td>
                  {l.quality === "PASS" ? "Đạt" : "Cách ly"}
                  {l.isLocked ? " · Khóa" : ""}
                </td>
              </tr>
            ))}
            {lots.data?.length === 0 && (
              <tr>
                <td colSpan={6}>Chưa có lô tại kho đang xem.</td>
              </tr>
            )}
          </tbody>
        </table>
      </DataTable>
    </>
  );
}

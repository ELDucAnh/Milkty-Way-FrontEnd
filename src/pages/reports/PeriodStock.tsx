import { formatQuantity } from "../shared/formatters";
import DataTable from "../../components/common/DataTable";
import { useCallback, useState } from "react";
import Modal from "../../components/common/Modal";
import { formatCurrency } from "../../utils/format";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { listWarehouses, stockError } from "../inventory/stock-api";
import { initialPeriod, periodError, stockPeriod, type StockPeriod } from "./inventory-report-api";

const fields: [keyof StockPeriod, string][] = [
  ["opening", "Đầu kỳ"],
  ["received", "Nhập"],
  ["produced", "Sản xuất"],
  ["transferIn", "Chuyển đến"],
  ["transferOut", "Chuyển đi"],
  ["used", "Xuất dùng"],
  ["wasted", "Hao hụt"],
  ["returned", "Trả hàng"],
  ["adjustment", "Điều chỉnh"],
  ["closing", "Cuối kỳ"],
];

export function PeriodStock() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn btn-secondary" onClick={() => setOpen(true)}>
        Nhập xuất tồn theo kỳ
      </button>
      {open && <Report close={() => setOpen(false)} />}
    </>
  );
}

function Report({ close }: { close: () => void }) {
  const [period, setPeriod] = useState(initialPeriod);
  const error = periodError(period);
  const warehouses = useInventoryQuery(listWarehouses, stockError);
  const report = useInventoryQuery(
    useCallback(() => (error ? Promise.resolve([]) : stockPeriod(period)), [period, error]),
    stockError,
  );
  const rows = report.data ?? [];
  const change = (field: keyof typeof period, value: string) => {
    setPeriod({ ...period, [field]: value });
  };
  return (
    <Modal isOpen size="2xl" title="Nhập xuất tồn theo kỳ" onClose={close}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="form-label">
            Từ ngày
            <input
              className="form-input"
              type="date"
              value={period.dateFrom}
              onChange={(e) => change("dateFrom", e.target.value)}
            />
          </label>
          <label className="form-label">
            Đến ngày
            <input
              className="form-input"
              type="date"
              value={period.dateTo}
              onChange={(e) => change("dateTo", e.target.value)}
            />
          </label>
          <label className="form-label">
            Kho
            <select
              className="form-input form-select"
              value={period.warehouseId}
              onChange={(e) => change("warehouseId", e.target.value)}
            >
              <option value="">Tất cả kho</option>
              {warehouses.data?.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} · {w.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <InventoryError message={warehouses.error} retry={warehouses.reload} />
        <InventoryError message={report.error} retry={report.reload} />
        {error ? (
          <p role="alert">{error}</p>
        ) : report.loading ? (
          <p role="status">Đang tải…</p>
        ) : report.data && !rows.length ? (
          <p>Không có dữ liệu trong kỳ.</p>
        ) : (
          <>
            <DataTable<StockPeriod>
              stackOnMobile
              data={rows}
              pageSize={15}
              rowKey={(r) => r.warehouseId + r.inventoryItemId}
              columns={[
                {
                  id: "warehouse",
                  header: "Kho",
                  render: (r) => warehouses.data?.find((w) => w.id === r.warehouseId)?.code ?? r.warehouseId,
                },
                { id: "item", header: "Nguyên liệu", render: (r) => r.code + " · " + r.name },
                { id: "unit", header: "ĐVT", render: (r) => r.baseUnit },
                ...fields.map(([id, header]) => ({ id, header, render: (r: StockPeriod) => formatQuantity(r[id]) })),
                {
                  id: "value",
                  header: "Giá trị cuối kỳ",
                  render: (r) => formatCurrency(Number(r.closingValueVnd)),
                },
              ]}
            />
          </>
        )}
      </div>
    </Modal>
  );
}

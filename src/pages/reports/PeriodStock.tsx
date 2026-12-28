import { formatQuantity } from "../shared/formatters";
import DataTable from "../../components/common/DataTable";
import DatePicker from "../../components/common/DatePicker";
import RowActions from "../../components/common/RowActions";
import { DetailModal } from "../../components/shared/ui-kit";
import { useCallback, useState } from "react";
import Modal from "../../components/common/Modal";
import { formatCurrency } from "../../utils/format";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { listLots, listWarehouses, stockError } from "../inventory/stock-api";
import { initialPeriod, periodError, stockPeriodPage, type StockPeriod } from "./inventory-report-api";
import { operationPageSize } from "../shared/operations-api";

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
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        Nhập xuất tồn theo kỳ
      </button>
      {open && <Report close={() => setOpen(false)} />}
    </>
  );
}

function Report({ close }: { close: () => void }) {
  const [period, setPeriod] = useState(initialPeriod);
  const [groupBy, setGroupBy] = useState<"ITEM" | "LOT">("ITEM");
  const [lotId, setLotId] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<StockPeriod | null>(null);
  const error = periodError(period);
  const warehouses = useInventoryQuery(listWarehouses, stockError);
  const lots = useInventoryQuery(useCallback(() => groupBy === "LOT"
    ? listLots({ warehouseId: period.warehouseId }) : Promise.resolve([]), [groupBy, period.warehouseId]), stockError);
  const report = useInventoryQuery(
    useCallback(() => error ? Promise.resolve(null) : stockPeriodPage(period, page, groupBy, lotId),
      [period, error, page, groupBy, lotId]),
    stockError,
  );
  const rows = report.data?.data ?? [];
  const change = (field: keyof typeof period, value: string) => {
    setPeriod({ ...period, [field]: value });
    if (field === "warehouseId") setLotId("");
    setPage(1);
  };
  return (
    <Modal isOpen size="2xl" title="Nhập xuất tồn theo kỳ" onClose={close}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="form-label">
            Từ ngày
            <DatePicker
              value={period.dateFrom}
              onChange={(e) => change("dateFrom", e.target.value)}
            />
          </label>
          <label className="form-label">
            Đến ngày
            <DatePicker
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
          <label className="form-label">Gộp theo
            <select className="form-input form-select" value={groupBy} onChange={e => {
              setGroupBy(e.target.value === "LOT" ? "LOT" : "ITEM");
              setLotId("");
              setPage(1);
            }}>
              <option value="ITEM">Nguyên liệu</option>
              <option value="LOT">Lô hàng</option>
            </select>
          </label>
          {groupBy === "LOT" && <label className="form-label">Lô hàng
            <select className="form-input form-select" value={lotId} disabled={lots.loading}
              onChange={e => { setLotId(e.target.value); setPage(1); }}>
              <option value="">Tất cả lô</option>
              {lots.data?.map(lot => <option key={lot.id} value={lot.id}>
                {lot.code} · {lot.itemName} · {lot.warehouseName}
              </option>)}
            </select>
          </label>}
        </div>
        <InventoryError message={warehouses.error} retry={warehouses.reload} />
        <InventoryError message={report.error} retry={report.reload} />
        {groupBy === "LOT" && <InventoryError message={lots.error} retry={lots.reload} />}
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
              pageSize={operationPageSize}
              serverPagination={{ page, total: report.data?.meta?.total ?? rows.length, onPageChange: setPage }}
              rowKey={(r) => r.lotId ?? r.warehouseId + "/" + r.inventoryItemId}
              columns={[
                {
                  id: "warehouse-item",
                  header: "Kho & Nguyên liệu",
                  render: (r) => (
                    <div>
                      <div className="font-semibold">{r.code} · {r.name}</div>
                      <div className="text-xs text-[var(--muted)]">
                        {r.warehouseName || warehouses.data?.find((w) => w.id === r.warehouseId)?.code || "—"}
                        {r.lotCode ? ` · Lô ${r.lotCode}` : ""} · {r.baseUnit}
                      </div>
                    </div>
                  ),
                },
                { id: "opening", header: "Đầu kỳ", render: (r) => formatQuantity(r.opening) },
                {
                  id: "in",
                  header: "Tổng nhập / tăng",
                  render: (r) => formatQuantity(Number(r.received) + Number(r.produced) + Number(r.transferIn)),
                },
                {
                  id: "out",
                  header: "Tổng xuất / giảm",
                  render: (r) => formatQuantity(Number(r.transferOut) + Number(r.used) + Number(r.wasted) + Number(r.returned)),
                },
                {
                  id: "closing",
                  header: "Cuối kỳ & Giá trị",
                  render: (r) => (
                    <div>
                      <div className="font-bold tabular-nums">{formatQuantity(r.closing)} {r.baseUnit}</div>
                      <div className="text-xs text-[var(--muted)] tabular-nums">{formatCurrency(Number(r.closingValueVnd))}</div>
                    </div>
                  ),
                },
                {
                  id: "actions",
                  header: "Thao tác",
                  className: "text-center w-20",
                  render: (r) => (
                    <RowActions
                      label={`Chi tiết ${r.code}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                    >
                      <button
                        type="button"
                        className="w-full rounded-lg px-2.5 py-2 text-left text-[var(--primary)] hover:bg-[var(--background)]"
                        onClick={() => setDetail(r)}
                      >
                        Xem đầy đủ 10 chỉ tiêu
                      </button>
                    </RowActions>
                  ),
                },
              ]}
            />
            {detail && (
              <DetailModal
                isOpen
                onClose={() => setDetail(null)}
                title={`Nhập xuất tồn · ${detail.code} ${detail.name}`}
                subtitle={`${detail.warehouseName || warehouses.data?.find((w) => w.id === detail.warehouseId)?.code || "—"}${detail.lotCode ? ` · Lô ${detail.lotCode}` : ""} · ĐVT: ${detail.baseUnit}`}
                size="md"
                footer={<div className="flex justify-end"><button type="button" className="btn btn-secondary" onClick={() => setDetail(null)}>Đóng</button></div>}
              >
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  {fields.map(([key, label]) => (
                    <div key={key}>
                      <dt className="text-xs text-[var(--muted)]">{label}</dt>
                      <dd className="font-semibold tabular-nums">{formatQuantity(detail[key])} {detail.baseUnit}</dd>
                    </div>
                  ))}
                  <div className="col-span-2 pt-2 border-t border-[var(--border)]">
                    <dt className="text-xs text-[var(--muted)]">Giá trị tồn cuối kỳ</dt>
                    <dd className="font-bold text-[var(--primary)] tabular-nums">{formatCurrency(Number(detail.closingValueVnd))}</dd>
                  </div>
                </dl>
              </DetailModal>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

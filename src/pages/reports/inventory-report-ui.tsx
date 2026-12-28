import { useState, useCallback } from "react";
import DatePicker from "../../components/common/DatePicker";
import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import { listWarehouses, stockError, type Warehouse } from "../inventory/stock-api";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { initialPeriod, periodError, type Period } from "./inventory-report-api";
import "./inventory-report-print.css";

export function useWarehouseReport<T>(load: (p: Period) => Promise<T>) {
  const [period, setPeriod] = useState(initialPeriod);
  const error = periodError(period);
  const query = useInventoryQuery(
    useCallback(() => (error ? Promise.resolve(null as T) : load(period)), [load, period, error]),
    stockError,
  );
  const warehouses = useInventoryQuery(listWarehouses, stockError);
  return { period, setPeriod, periodError: error, query, warehouses };
}

export function WarehouseReportFilter({
  period,
  onChange,
  warehouses,
  error,
}: {
  period: Period;
  onChange: (next: Period) => void;
  warehouses: Warehouse[];
  error?: string;
}) {
  return (
    <div className="report-controls space-y-2">
      <PageFilter label="Bộ lọc báo cáo kho & thu mua" onClear={() => onChange(initialPeriod())}>
        <PageFilterField label="Từ ngày" htmlFor="wr-from">
          <DatePicker id="wr-from" value={period.dateFrom} max={period.dateTo || undefined} onChange={(e) => onChange({ ...period, dateFrom: e.target.value })} />
        </PageFilterField>
        <PageFilterField label="Đến ngày" htmlFor="wr-to">
          <DatePicker id="wr-to" value={period.dateTo} min={period.dateFrom || undefined} onChange={(e) => onChange({ ...period, dateTo: e.target.value })} />
        </PageFilterField>
        <PageFilterField label="Kho" htmlFor="wr-warehouse">
          <PageFilterSelect id="wr-warehouse" value={period.warehouseId} onChange={(e) => onChange({ ...period, warehouseId: e.target.value })}>
            <option value="">Tất cả kho trong phạm vi</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} · {w.name}
              </option>
            ))}
          </PageFilterSelect>
        </PageFilterField>
      </PageFilter>
      {error && <p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
    </div>
  );
}

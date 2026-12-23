import { useState, useCallback } from "react";
import { listWarehouses, stockError } from "../inventory/stock-api";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { initialPeriod, type Period } from "./inventory-report-api";
import "./inventory-report-print.css";

export function useWarehouseReport<T>(load: (p: Period) => Promise<T>) {
  const [period] = useState(initialPeriod);
  const query = useInventoryQuery(useCallback(() => load(period), [load, period]), stockError);
  const warehouses = useInventoryQuery(listWarehouses, stockError);
  return { period, query, warehouses };
}

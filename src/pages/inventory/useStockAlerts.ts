import { useMemo, useRef } from "react";
import { useToast } from "../../components/common/useToast";
import { getBackendBranchId, getBackendStaff } from "../../utils/backend-auth";
import type { ExpiringLotRow, StockItemRow } from "../shared/stock-summary";
import { formatDate, formatNumber } from "../shared/formatters";
import { vietnamToday } from "../reports/report-api";
import {
  listBalances,
  listLots,
  listMutes,
  listWarehouses,
  saveMute,
  stockError,
  type Lot,
} from "./stock-api";
import { useInventoryQuery } from "./inventory-ui";

async function loadAlerts() {
  const [warehouses, balances, expiring, expired, rules] = await Promise.all([
    listWarehouses(),
    listBalances(),
    listLots({ status: "EXPIRING" }),
    listLots({ status: "EXPIRED" }),
    listMutes(),
  ]);
  return { warehouses: warehouses.filter((w) => w.isActive), balances, expiring, expired, rules };
}

export function useStockAlerts(scope: string, branchFilter?: { id?: string }) {
  const toast = useToast();
  const pending = useRef(false);
  const role = getBackendStaff()?.role;
  const canMute = role === "ADMIN" || role === "BRANCH_MANAGER";
  const query = useInventoryQuery(loadAlerts, stockError);
  const data = query.data;
  const dashboard = !!branchFilter;
  const branchId = branchFilter?.id ?? getBackendBranchId();
  const view = useMemo(() => {
    const all = data?.warehouses ?? [];
    const stores = all.map((w) => ({ id: w.code, code: w.code, name: w.name }));
    const visible = all.filter(
      (w) =>
        scope === "ALL" ||
        (dashboard || role === "BRANCH_MANAGER" ? !!branchId && w.branchId === branchId : w.code === scope),
    );
    const included = new Set(visible.map((w) => w.id));
    const byId = new Map(all.map((w) => [w.id, w]));
    const stockItems: (StockItemRow & { warehouseId: string })[] = [];
    const catalog = new Map<
      string,
      { name: string; baseUnit: string; branchMinimums: Record<string, number> }
    >();
    for (const row of data?.balances ?? []) {
      const warehouse = byId.get(row.warehouseId);
      if (!warehouse) continue;
      const entry = catalog.get(row.inventoryItemId) ?? {
        name: row.name,
        baseUnit: row.baseUnit,
        branchMinimums: {} as Record<string, number>,
      };
      entry.branchMinimums[warehouse.code] = Number(row.minimum);
      catalog.set(row.inventoryItemId, entry);
      if (!included.has(warehouse.id)) continue;
      const empty = !Number(row.available);
      stockItems.push({
        id: warehouse.id + "/" + row.inventoryItemId,
        warehouseId: warehouse.id,
        ingredientId: row.inventoryItemId,
        sku: row.code,
        name: row.name,
        warehouse: warehouse.code,
        unit: row.baseUnit,
        stockActual: Number(row.available),
        stockMin: Number(row.minimum),
        totalValue: Number(row.inventoryValueVnd),
        ignored: row.alertMuted,
        status: row.low ? (empty ? "Hết khả dụng" : "Dưới ngưỡng") : "Đủ tồn",
        statusTone: row.low ? (empty ? "danger" : "warning") : "success",
        category: warehouse.name,
        categoryTone: "info",
        costPrice: Number(row.onHand) ? Number(row.inventoryValueVnd) / Number(row.onHand) : 0,
      });
    }
    const today = Date.parse(vietnamToday());
    function expiry(lot: Lot): ExpiringLotRow {
      const days = (Date.parse(lot.expiryDate!) - today) / 86400000;
      return {
        id: lot.id,
        batchId: lot.code,
        ingredientId: lot.inventoryItemId,
        name: lot.itemName,
        warehouse: byId.get(lot.warehouseId)!.code,
        quantity: formatNumber(Number(lot.quantity)) + " " + lot.baseUnit,
        expDate: formatDate(lot.expiryDate!),
        remainingText: days <= 0 ? "Hết hạn" : "Còn " + days + " ngày",
        remainingTone: days <= 0 ? "danger" : "warning",
        actionNote: days <= 0 ? "Cách ly" : "Ưu tiên FEFO",
        actionButtonText: "Xem lô",
      };
    }
    const expiringLots = [...(data?.expired ?? []), ...(data?.expiring ?? [])]
      .filter((l) => included.has(l.warehouseId) && l.expiryDate)
      .sort((a, b) => a.expiryDate!.localeCompare(b.expiryDate!))
      .map(expiry);
    const mutedRules = (data?.rules ?? [])
      .filter((r) => r.isActive && (!r.warehouseId || included.has(r.warehouseId)))
      .map((r) => ({
        ...r,
        ingredientId: r.inventoryItemId,
        scope: r.warehouseId ? byId.get(r.warehouseId)!.code : "ALL",
        ignoredBy: r.updatedBy,
        ignoredAt: formatDate(r.updatedAt.slice(0, 10)),
      }));
    return {
      warehouses: all,
      visibleWarehouses: visible,
      stores,
      catalog,
      stockItems,
      expiringLots,
      mutedRules,
      central: visible.some((w) => w.kind === "CENTRAL"),
      totalValue: stockItems.reduce((sum, r) => sum + r.totalValue, 0),
    };
  }, [data, scope, branchId, dashboard, role]);

  function matchingRule(row: StockItemRow) {
    return (
      view.mutedRules.find((r) => r.ingredientId === row.ingredientId && r.scope === row.warehouse) ??
      view.mutedRules.find((r) => r.ingredientId === row.ingredientId && !r.warehouseId)
    );
  }
  async function change(
    warehouseId: string | null,
    inventoryItemId: string,
    isActive: boolean,
    reason: string,
  ) {
    if (!data || pending.current || !canMute || (!warehouseId && role !== "ADMIN")) return;
    const rule = data.rules.find(
      (r) => r.warehouseId === warehouseId && r.inventoryItemId === inventoryItemId,
    );
    pending.current = true;
    try {
      const saved = await saveMute({
        warehouseId,
        inventoryItemId,
        reason,
        isActive,
        lockVersion: rule?.lockVersion ?? null,
      });
      toast.success(isActive ? "Đã ẩn cảnh báo." : "Đã khôi phục cảnh báo.");
      return saved.id;
    } catch (error) {
      toast.error(stockError(error));
    } finally {
      pending.current = false;
      query.reload();
    }
  }
  function mute(row: StockItemRow, reason: string, global = false) {
    const warehouse = data?.warehouses.find((w) => w.code === row.warehouse);
    if (warehouse) return change(global ? null : warehouse.id, row.ingredientId, true, reason);
  }
  function restore(id: string) {
    const rule = data?.rules.find((r) => r.id === id);
    if (rule) return change(rule.warehouseId, rule.inventoryItemId, false, "Khôi phục cảnh báo tồn an toàn");
  }
  return {
    ...view,
    canMute,
    admin: role === "ADMIN",
    mute,
    restore,
    matchingRule,
    ready: !!data,
    error: query.error,
    reload: query.reload,
  };
}

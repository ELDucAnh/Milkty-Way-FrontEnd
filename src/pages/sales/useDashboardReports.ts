import { useEffect, useState } from "react";
import type { TimeUnit } from "../../data/sales/charts";
import { staffRequest } from "../../utils/backend-auth";
import { listScopedBranches } from "../inventory/inventory-api";

interface Totals {
  orderCount: number;
  grossSalesVnd: number;
  discountVnd: number;
  netSalesVnd: number;
  refundedVnd: number;
  drinkCount: number;
}

interface Dashboard {
  current: Totals;
  prior: Totals;
  previous: { from: string; to: string };
  byChannel: { channel: string; netSalesVnd: number }[];
  customers: { returningMemberOrders: number; newOrGuestOrders: number };
  branches: {
    branch: { id: string; code: string; name: string };
    orderCount: number;
    netSalesVnd: number;
    growthPercent: number | null;
  }[];
}

export interface SalesBucket extends Totals {
  key: string;
  label: string;
  branches: { branchId: string; orderCount: number }[];
}

interface ProductRow {
  productId: string;
  name: string;
  quantity: number;
  netSalesVnd: number;
  trend: { quantityPercent: number | null } | null;
}

// RP-1 reports sales after discounts, excluding shipping. Deduct a separate
// refund only when the reported figure is still the pre-refund amount.
export function netRevenue(totals: Totals) {
  const beforeRefund = totals.grossSalesVnd - totals.discountVnd;
  return totals.netSalesVnd === beforeRefund
    ? totals.netSalesVnd - totals.refundedVnd
    : totals.netSalesVnd;
}

export function averageOrder(totals: Totals) {
  return totals.orderCount ? Math.round(netRevenue(totals) / totals.orderCount) : 0;
}

export function percentLabel(value: number | null) {
  if (value === null) return "—";
  return (value > 0 ? "+" : "") + value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%";
}

export function comparison(value?: number, prior?: number) {
  if (value === undefined || prior === undefined || !prior) {
    return { delta: value && prior === 0 ? "Mới" : undefined, deltaTone: "neutral" as const };
  }
  const change = ((value - prior) / prior) * 100;
  const percent = Math.sign(change) * Math.round(Math.abs(change) * 10) / 10;
  return {
    delta: percentLabel(percent),
    deltaTone: percent > 0 ? "up" as const : percent < 0 ? "down" as const : "neutral" as const,
  };
}

export function orderCountAt(bucket: SalesBucket, branchId?: string) {
  if (!branchId) return bucket.orderCount;
  return bucket.branches.find(b => b.branchId === branchId)?.orderCount ?? 0;
}

export function peakWindow(hours: SalesBucket[], branchId?: string) {
  let count = 0;
  let label = "—";
  for (const hour of hours) {
    const n = orderCountAt(hour, branchId);
    if (n > count) {
      count = n;
      label = hour.label;
    }
  }
  return label;
}

async function requestReport<T>(path: string) {
  return (await staffRequest<T>(path)).data;
}

// Keep independent failures local to their panels. Never show a previous branch's
// data while a newer request is pending or after responses arrive out of order.
function useResource<T>(path: string | null, attempt: number, load: (path: string) => Promise<T>) {
  const [state, setState] = useState<{ path: string; attempt: number; data?: T; failed: boolean }>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    const timer = window.setTimeout(() => {
      load(path).then(
        data => { if (active) setState({ path, attempt, data, failed: false }); },
        () => { if (active) setState({ path, attempt, failed: true }); },
      );
    }, 100);
    return () => { active = false; clearTimeout(timer); };
  }, [path, attempt, load]);
  return state && state.path === path && state.attempt === attempt ? state : undefined;
}

interface SalesReport {
  totals: Totals;
  previous: { from: string; to: string; totals: Totals };
  rows: SalesBucket[];
}

export function useDashboardReports(scope: string, from: string, to: string, unit: TimeUnit) {
  const [attempt, setAttempt] = useState(0);
  const branches = useResource("branches", attempt, listScopedBranches);
  const branch = branches?.data?.find(b => b.code === scope);
  const unknownBranch = scope !== "ALL" && !!branches?.data && !branch;
  const params = new URLSearchParams({ from, to });
  if (branch) params.set("branchId", branch.id);
  const ready = scope === "ALL" || !!branch;
  const query = (resource: string, extra = "") =>
    ready ? "/reports/" + resource + "?" + params.toString() + extra : null;
  const dashboard = useResource(query("dashboard"), attempt, requestReport<Dashboard>);
  const products = useResource(query("products", "&groupBy=product&sort=-quantity&limit=5"), attempt, requestReport<{ rows: ProductRow[] }>);
  const sales = (group: TimeUnit) => query("sales", "&groupBy=" + group + "&splitBy=branch");
  const hourly = useResource(sales("hour"), attempt, requestReport<SalesReport>);
  const grouped = useResource(unit === "hour" ? null : sales(unit), attempt, requestReport<SalesReport>);
  const chart = unit === "hour" ? hourly : grouped;
  const failed = unknownBranch || [branches, dashboard, products, hourly, chart].some(r => r?.failed);

  // Both reports use the same business dates and branch. Use a single
  // response for both periods. A refund amount cannot tell us how many
  // drinks were returned, so drinkCount always comes from the report.
  const fallback = dashboard?.failed ? hourly?.data ?? chart?.data : undefined;
  return {
    branches: branches?.data,
    dashboard: dashboard?.data,
    current: dashboard?.data?.current ?? fallback?.totals,
    prior: dashboard?.data?.prior ?? fallback?.previous.totals,
    previous: dashboard?.data?.previous ?? fallback?.previous,
    hours: hourly?.data?.rows,
    buckets: chart?.data?.rows,
    products: products?.data?.rows,
    failed,
    retry: () => setAttempt(n => n + 1),
  };
}

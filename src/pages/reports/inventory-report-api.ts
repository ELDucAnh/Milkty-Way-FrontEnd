import { allOperationRows, operationPage, readOperation } from "../shared/operations-api";
import { salesPeriod, queryString } from "./report-api";
import { getOrder, listPurchaseRefunds, listPurchaseReturns, type Purchase } from "../purchases/purchase-api";

export type Period = { dateFrom: string; dateTo: string; warehouseId: string };
export function initialPeriod(): Period {
  const { from, to } = salesPeriod("month");
  return { dateFrom: from, dateTo: to, warehouseId: "" };
}
export function periodError({ dateFrom, dateTo }: Period) {
  const days = (Date.parse(dateTo) - Date.parse(dateFrom)) / 86400000 + 1;
  if (!Number.isInteger(days) || days < 1) return "Chọn ngày bắt đầu và kết thúc hợp lệ theo đúng thứ tự.";
  return days > 366 ? "Kỳ báo cáo tối đa 366 ngày." : "";
}

export type StockPeriod = {
  warehouseId: string;
  warehouseName?: string;
  lotId?: string | null;
  lotCode?: string | null;
  inventoryItemId: string;
  code: string;
  name: string;
  baseUnit: string;
  opening: string;
  received: string;
  produced: string;
  transferIn: string;
  transferOut: string;
  used: string;
  wasted: string;
  returned: string;
  adjustment: string;
  closing: string;
  closingValueVnd: string;
};
export type ReceiptReport = {
  receiptId: string;
  code: string;
  receivedAt: string;
  warehouseId: string;
  purchaseOrderId: string | null;
  supplierId: string | null;
  receivedLines: number;
  passedLines: number;
  quarantinedLines: number;
  unassessedLines: number;
  receivedValueVnd: string;
};
type Amounts = {
  orderCount: number;
  total: string;
  paid: string;
  debt: string;
  creditVnd: string;
  refundedVnd: string;
  refundDueVnd: string;
};
type Procurement = Amounts & { suppliers: (Amounts & { supplierId: string })[] };
export type Scorecard = {
  supplierId: string;
  code: string;
  name: string;
  category: string;
  foodSafetyStandard: string;
  deliveryCount: number;
  inspectedLines: number;
  unassessedLines: number;
  onTimeRate: number | null;
  qualityPassRate: number | null;
  averageLeadTimeDays: number | null;
  score: number | null;
  tier: "A+" | "A" | "B" | "C" | null;
};

function pages<T>(path: string, period: Period) {
  return allOperationRows<T>((page, size) => operationPage("/inventory/" + path, page, period, size));
}
export const stockPeriod = (period: Period) => pages<StockPeriod>("reports/stock", period);
export const stockPeriodPage = (period: Period, page: number, groupBy: "ITEM" | "LOT", lotId = "") =>
  operationPage<StockPeriod>("/inventory/reports/stock", page, { ...period, groupBy, lotId });
export const supplierScores = (period: Period) => pages<Scorecard>("reports/suppliers", period);
export async function purchaseReport(period: Period) {
  const [totals, receipts, orders] = await Promise.all([
    readOperation<Procurement>("/inventory/reports/purchases?" + queryString(period)),
    pages<ReceiptReport>("reports/receipts", period),
    pages<Purchase>("purchase-orders", period),
  ]);
  const placed = orders.filter((o) => o.status !== "DRAFT" && o.status !== "CANCELLED");
  const qc = receipts.reduce(
    (a, r) => ({
      pass: a.pass + r.passedLines,
      hold: a.hold + r.quarantinedLines,
      unknown: a.unknown + r.unassessedLines,
    }),
    { pass: 0, hold: 0, unknown: 0 },
  );
  const assessed = qc.pass + qc.hold;
  const groups = new Map<string, Purchase[]>();
  for (const order of placed) {
    const group = groups.get(order.supplierId);
    if (group) group.push(order);
    else groups.set(order.supplierId, [order]);
  }
  const mismatched =
    !matchesOrders(totals, placed) ||
    groups.size !== totals.suppliers.length ||
    totals.suppliers.some((s) => !matchesOrders(s, groups.get(s.supplierId) ?? []));
  return {
    totals,
    orders: placed,
    receipts,
    qc,
    rate: assessed ? (100 * qc.pass) / assessed : null,
    mismatched,
  };
}

// API trả số thập phân dạng chuỗi. So khớp theo xu hoặc phần nghìn đơn vị.
function scaled(value: string, places = 3) {
  const [whole, part = ""] = value.replace("-", "").split(".");
  return BigInt(whole + part.padEnd(places, "0")) * (value.startsWith("-") ? -1n : 1n);
}
const cents = (v: string) => scaled(v, 2);

async function checkPurchase(id: string) {
  // The order is authoritative. An unavailable ledger is not a zero balance.
  const [order, refunds, returns] = await Promise.all([
    getOrder(id),
    listPurchaseRefunds(id).catch(() => null),
    listPurchaseReturns(id).catch(() => null),
  ]);
  if (order.id !== id) throw new Error("Sai mã đơn mua.");
  if (!refunds || !returns || refunds.some(r => r.purchaseOrderId !== id) || returns.some(r => r.purchaseOrderId !== id)) {
    return { order, check: "unavailable" as const };
  }
  const refunded = refunds.reduce((sum, r) => sum + cents(r.amount), 0n);
  const credited = returns
    .filter(r => r.status === "CONFIRMED" && r.settlement === "CREDIT")
    .reduce((sum, r) => sum + cents(r.creditVnd), 0n);
  const matches = refunded === cents(order.refundedVnd) && credited === cents(order.creditVnd)
    && cents(order.paid) - refunded === cents(order.netPaidVnd)
    && cents(order.total) - credited === cents(order.netTotalVnd);
  return { order, check: matches ? "matched" as const : "mismatch" as const };
}

export async function purchaseDetail(id: string) {
  const result = await checkPurchase(id);
  // A return or refund can be committed between the three reads.
  return result.check === "mismatch" ? checkPurchase(id) : result;
}

function matchesOrders(amounts: Amounts, orders: Purchase[]) {
  const fields = {
    total: "netTotalVnd",
    paid: "netPaidVnd",
    debt: "debtVnd",
    creditVnd: "creditVnd",
    refundedVnd: "refundedVnd",
    refundDueVnd: "refundDueVnd",
  } as const;
  return (
    amounts.orderCount === orders.length &&
    (Object.keys(fields) as (keyof typeof fields)[]).every(
      (key) => cents(amounts[key]) === orders.reduce((total, o) => total + cents(o[fields[key]]), 0n),
    )
  );
}
export function balanced(r: StockPeriod) {
  return (
    [r.opening, r.received, r.produced, r.transferIn, r.adjustment].reduce((n, x) => n + scaled(x), 0n) ===
    [r.transferOut, r.used, r.wasted, r.returned, r.closing].reduce((n, x) => n + scaled(x), 0n)
  );
}
export const numberText = (value: number | null, suffix = "") =>
  value === null ? "—" : value.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + suffix;
export function scoreSummary(rows: Scorecard[]) {
  function average(field: "onTimeRate" | "averageLeadTimeDays" | "qualityPassRate") {
    let sum = 0,
      count = 0;
    for (const row of rows) {
      const value = row[field];
      if (value === null) continue;
      const weight = field === "qualityPassRate" ? row.inspectedLines : row.deliveryCount;
      sum += value * weight;
      count += weight;
    }
    return count ? sum / count : null;
  }
  return {
    onTime: average("onTimeRate"),
    quality: average("qualityPassRate"),
    lead: average("averageLeadTimeDays"),
    deliveries: rows.reduce((n, r) => n + r.deliveryCount, 0),
    unknown: rows.reduce((n, r) => n + r.unassessedLines, 0),
    active: rows.filter((r) => r.deliveryCount > 0).length,
    graded: rows.filter((r) => r.tier === "A+" || r.tier === "A").length,
  };
}

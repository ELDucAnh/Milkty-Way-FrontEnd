import { ApiError, staffResponse } from "../../utils/backend-auth";

export type Filters = Record<string, string | number | undefined>;
export type ExportKind = "sales" | "products" | "customers" | "promotions" | "profit-loss" | "expenses" | "orders";
export type BranchRef = { id: string; code: string; name: string };

export function queryString(filters: Filters) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  return query.toString();
}

export function vietnamToday(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(now);
}

export function shiftMonth(month: string, offset: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toISOString().slice(0, 7);
}

export function salesPeriod(time: string, today = vietnamToday()) {
  const day = new Date(today);
  const monday = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * 86400000);
  const from = time === "day" ? today : time === "week" ? monday.toISOString().slice(0, 10) : today.slice(0, 8) + "01";
  return { from, to: today };
}

export function reportError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Phiên làm việc đã hết hạn.";
    if (error.status === 403) return "Bạn không có quyền thực hiện thao tác này trong phạm vi đã chọn.";
    if (error.status === 404) return "Không tìm thấy dữ liệu trong phạm vi của bạn.";
    if (error.code?.startsWith("RP_")) return error.message;
    if (error.status === 422 || error.status === 400) return "Kiểm tra lại ngày, số tiền và nội dung đã nhập.";
  }
  return "Chưa nhận được phản hồi hợp lệ từ máy chủ. Vui lòng tải lại dữ liệu.";
}

export async function downloadCsv(report: ExportKind, filters: Filters) {
  const response = await staffResponse("/reports/export?" + queryString({ report, ...filters }), {}, 60_000);
  if (!response.headers.get("content-type")?.toLowerCase().startsWith("text/csv")) throw new Error("Invalid CSV");
  const name = response.headers.get("content-disposition")?.match(/filename="?([^";]+\.csv)/i)?.[1];
  const blob = await response.blob();
  if (!blob.size) throw new Error("Empty CSV");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name || report + ".csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export interface SalesReport {
  totals: {
    netSalesVnd: number; drinkCount: number; drinksPerDay: number; averageOrderVnd: number;
    drinksPerOrder: number; discountVnd: number; discountRatePercent: number;
    refundedVnd: number; estimatedCogsVnd: number; actualCogsVnd: number;
  };
  changePercent: { netSalesVnd: number | null };
  rows: Array<{
    key: string; label: string; drinkCount: number; grossProfitVnd: number; netSalesVnd: number;
    sharePercent?: number;
  }>;
}
export function channelShares(rows: Pick<SalesReport["rows"][number], "key" | "netSalesVnd">[]) {
  let offline = 0, online = 0;
  for (const { key, netSalesVnd } of rows) {
    if (key === "ONLINE") online += netSalesVnd;
    else if (["COUNTER", "TAKEAWAY", "OFFLINE"].includes(key)) offline += netSalesVnd;
  }
  if (offline < 0 || online < 0 || offline + online === 0) return null;
  const tenths = Math.round(offline * 1000 / (offline + online));
  return { offline: tenths / 10, online: (1000 - tenths) / 10 };
}

export interface ProductReport {
  rows: Array<{
    variantId: string; label: string; category: { code: string; name: string } | null;
    quantity: number; netSalesVnd: number; refundedVnd?: number; trend: { quantityPercent: number | null } | null;
  }>;
}
type Tier = "BRONZE" | "SILVER" | "GOLD" | "VIP";
export interface CustomerReport {
  summary: { totalMembers: number; newMembers: number; visitsPerMonth: number; vipGoldVisitsPerMonth: number };
  vipGold: { members: number; memberPercent: number; revenueSharePercent: number };
  byTier: Array<{ tier: Tier; members: number; memberPercent: number }>;
  retentionByWeek: Array<{ week: string; label: string; ratePercent: number }>;
  topCustomers: Array<{
    customerId: string; name: string | null; phone: string; tier: Tier; points: number;
    orderCount: number; netSalesVnd: number; favoriteBranch: BranchRef | null;
  }>;
}
export interface ProfitFigures {
  orderCount: number; grossSalesVnd: number; estimatedCogsVnd: number;
  expenses: { rentVnd: number; payrollVnd: number; utilitiesVnd: number; otherVnd: number };
  promotionCostVnd: number; refundedVnd: number; totalCostVnd: number; preTaxProfitVnd: number;
  estimatedTaxVnd: number; afterTaxProfitVnd: number; netMarginPercent: number | null;
  breakEvenSalesVnd: number | null; breakEvenPercent: number | null;
}
export interface ProfitReport<T> {
  totals: ProfitFigures;
  rows: Array<ProfitFigures & T>;
  estimates: { cogsPercent: number; taxPercent: number };
  partial: boolean;
}
export interface CampaignReport {
  rows: Array<{
    promotion: { id: string; code: string; name: string; scopeLabel: string; startsOn: string; endsOn: string };
    uses: number; ordersGrossSalesVnd: number; refundedVnd?: number; discountVnd: number; estimatedCogsVnd: number;
    estimatedTaxVnd: number; afterTaxProfitVnd: number; returnOnDiscountPercent: number | null;
  }>;
}

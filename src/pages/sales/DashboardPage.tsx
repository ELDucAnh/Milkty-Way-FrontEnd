import PageFilter, { PageFilterField } from "../../components/common/PageFilter";
import DatePicker from "../../components/common/DatePicker";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import TemplateChart, { type ChartSeriesItem } from "../../components/sales/TemplateChart";
import {
  chartPeriodRange,
  CHART_PERIOD_UNIT,
  dateFromIsoWeek,
  isoWeekValue,
  useVietnamToday,
  type ChartPeriod,
} from "./DashboardRange";
import {
  averageOrder,
  branchCupsAt,
  branchRevenueMillionAt,
  comparison,
  netRevenue,
  orderCountAt,
  peakWindow,
  percentLabel,
  useDashboardReports,
  type BranchAttentionFlag,
} from "./useDashboardReports";
import { TIME_UNIT_META } from "../../data/sales/charts";
import {
  ConfirmInline,
  EmptyState,
  InfoTip,
  KpiStrip,
  MiniProgress,
  ScopeBadge,
  SegmentedControl,
  DetailModal,
  StatusPill,
  UndoBanner,
  usePageUiState,
} from "../../components/shared/ui-kit";
import { scopedBranch } from "../../utils/auth";
import { getBackendStaff } from "../../utils/backend-auth";
import { formatCurrency, formatDate } from "../shared/formatters";
import type { StockItemRow } from "../shared/stock-summary";
import { useStockAlerts } from "../inventory/useStockAlerts";
import { InventoryError } from "../inventory/inventory-ui";
import { orderCancelReasons } from "./order-api";

type ChartTab = "revenue" | "customers" | "cups";
type KpiKey = "cups" | "revenue" | "customers" | "aov" | "returns";

const TRAFFIC_COLORS = [
  "#10B981", "#8B5CF6", "#EF4444", "#06B6D4", "#3B82F6", "#EC4899",
  "#84CC16", "#F59E0B", "#6366F1", "#D97706", "#0F766E", "#64748B",
];

const ATTENTION_META: Record<BranchAttentionFlag, { label: string; tone: "danger" | "warning" | "info" }> = {
  LOSS: { label: "Đang lỗ", tone: "danger" },
  LOW_MARGIN: { label: "Biên LN thấp", tone: "warning" },
  NO_EXPENSES: { label: "Chưa nhập chi phí", tone: "info" },
  BELOW_BREAK_EVEN: { label: "Dưới hòa vốn", tone: "warning" },
};

const PERIOD_LABELS: Record<ChartPeriod, string> = {
  day: "Theo Ngày (Giờ)",
  week: "Theo Tuần (T2–CN)",
  month: "Theo Tháng (Ngày)",
  year: "Theo Năm (Tháng)",
};

const PERIOD_AXIS_X: Record<ChartPeriod, string> = {
  day: "Khung giờ trong ngày",
  week: "Ngày trong tuần",
  month: "Ngày trong tháng",
  year: "Tháng trong năm",
};

function growthClass(percent: number | null) {
  return !percent ? "text-[var(--muted)]" : percent > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-[var(--danger)]";
}

const MUTE_REASONS = [
  "Ngưng kinh doanh món dùng nguyên liệu này",
  "Đã chuyển sang mã nguyên liệu thay thế",
  "Nguyên liệu thời vụ đã kết thúc",
];

export default function DashboardPage() {
  const branchScope = scopedBranch();
  const admin = getBackendStaff()?.role === "ADMIN";

  const [ui, setUi] = usePageUiState<{
    branch: string;
    chartPeriod: ChartPeriod;
    chartTab: ChartTab;
    reportDate: string;
    visibleBranches: string[] | null;
  }>("mw_ui_dashboard_v2", {
    branch: branchScope ?? "ALL",
    chartPeriod: "month",
    reportDate: "",
    chartTab: "revenue",
    visibleBranches: null,
  });

  const today = useVietnamToday();
  const activeBranch = branchScope ?? ui.branch;
  const warehouseKey = activeBranch === "ALL" ? "Toàn chuỗi" : activeBranch;
  const chartPeriod: ChartPeriod = (["day", "week", "month", "year"] as const).includes(ui.chartPeriod)
    ? ui.chartPeriod
    : "month";

  // Drawers & Popovers
  const [kpiDrawerKey, setKpiDrawerKey] = useState<KpiKey | null>(null);
  const [branchCompareOpen, setBranchCompareOpen] = useState(false);
  const [compareThresholdIngId, setCompareThresholdIngId] = useState<string | null>(null);
  const [mutedListDrawerOpen, setMutedListDrawerOpen] = useState(false);
  const [allAlertsDrawerOpen, setAllAlertsDrawerOpen] = useState(false);
  const [muteTarget, setMuteTarget] = useState<StockItemRow | null>(null);
  const [muteScope, setMuteScope] = useState<"branch" | "ALL">("branch");
  const [muteReason, setMuteReason] = useState(MUTE_REASONS[0]);
  const [undoMuteRuleId, setUndoMuteRuleId] = useState<{ id: string; name: string } | null>(null);

  const date = ui.reportDate || today;
  const { from, to } = chartPeriodRange(chartPeriod, date, today);
  const timeUnit = CHART_PERIOD_UNIT[chartPeriod];
  const reports = useDashboardReports(activeBranch, from, to, timeUnit);
  const stockSummary = useStockAlerts(activeBranch, { id: reports.branches?.find(b => b.code === activeBranch)?.id });

  const lowStockItems = useMemo(
    () =>
      stockSummary.stockItems
        .filter((item) => !item.ignored && item.statusTone !== "success")
        .sort((a, b) => a.stockActual - a.stockActual),
    [stockSummary.stockItems],
  );

  const mutedRules = stockSummary.mutedRules;

  const { dashboard, current, prior, previous, buckets, hours, products, cancelReasons } = reports;
  const totalRevenue = current && netRevenue(current);
  const aov = current && averageOrder(current);
  const placeholder = "—";
  const scopeLabel = activeBranch === "ALL" ? "Toàn chuỗi" : activeBranch;
  const timeMeta = TIME_UNIT_META[timeUnit];
  const axisX = PERIOD_AXIS_X[chartPeriod];
  const storeOptions = reports.branches?.map(b => ({ id: b.code, code: b.code, name: b.name }));
  const periodLabel = from === to ? formatDate(from) : formatDate(from) + " – " + formatDate(to);

  const labels = useMemo(() => buckets?.map(b => {
    if (chartPeriod === "day") return b.label.slice(0, 5);
    if (chartPeriod === "month") return b.key.slice(8, 10) + "/" + b.key.slice(5, 7);
    return b.label;
  }) ?? [], [buckets, chartPeriod]);

  const branchOptions = useMemo(() => (reports.branches ?? []).map((branch, index) => ({
    id: branch.id, branchId: branch.code, name: branch.name, color: TRAFFIC_COLORS[index % TRAFFIC_COLORS.length],
  })), [reports.branches]);

  const selectedBranches = useMemo(
    () => ui.visibleBranches ?? branchOptions.slice(0, 3).map(branch => branch.branchId),
    [branchOptions, ui.visibleBranches],
  );

  const showMultiBranch = admin && activeBranch === "ALL" && selectedBranches.length > 0;

  const chartSeries = useMemo<ChartSeriesItem[]>(() => {
    if (!buckets) return [];
    const activeSet = branchOptions.filter(b => selectedBranches.includes(b.branchId));
    if (!showMultiBranch || activeSet.length === 0) {
      return [{
        label: `${ui.chartTab === "revenue" ? "Doanh thu" : ui.chartTab === "customers" ? "Lượng khách" : "Số ly"} (${scopeLabel})`,
        color: TRAFFIC_COLORS[0],
        data: buckets.map(b =>
          ui.chartTab === "revenue"
            ? Number((b.netSalesVnd / 1_000_000).toFixed(2))
            : ui.chartTab === "customers"
              ? b.orderCount
              : b.drinkCount,
        ),
      }];
    }
    return activeSet.map(b => ({
      label: b.branchId,
      color: b.color,
      data: buckets.map(row =>
        ui.chartTab === "revenue"
          ? Number(branchRevenueMillionAt(row, b.id).toFixed(2))
          : ui.chartTab === "customers"
            ? orderCountAt(row, b.id)
            : branchCupsAt(row, b.id),
      ),
    }));
  }, [buckets, branchOptions, selectedBranches, showMultiBranch, ui.chartTab, scopeLabel]);

  const branchComparisonRows = useMemo(() => (dashboard?.branches ?? []).map(({ branch, orderCount, netSalesVnd, priorNetSalesVnd, growthPercent }) => ({
    branchId: branch.code,
    branchName: branch.code + " — " + branch.name,
    cust: orderCount,
    rev: netSalesVnd,
    priorRev: priorNetSalesVnd ?? 0,
    avgUnit: buckets?.length ? Math.round(orderCount / buckets.length).toLocaleString("vi-VN") : "—",
    peakWindow: hours ? peakWindow(hours, branch.id) : "—",
    growth: growthPercent,
    flags: dashboard?.attention?.find(a => a.branch.id === branch.id)?.flags ?? [],
  })), [dashboard, hours, buckets]);

  const mostOrders = Math.max(0, ...branchComparisonRows.map(b => b.cust));
  const leaders = branchComparisonRows.filter(b => b.cust === mostOrders).map(b => b.branchId);
  const channelAmount = (code: string) => dashboard?.byChannel.find(c => c.channel === code)?.netSalesVnd ?? 0;
  const channelOrders = (code: string) => dashboard?.byChannel.find(c => c.channel === code)?.orderCount ?? 0;
  const channelShare = (code: string) => dashboard?.byChannel.find(c => c.channel === code)?.sharePercent ?? 0;
  const counterRevenue = channelAmount("COUNTER");
  const takeawayRevenue = channelAmount("TAKEAWAY");
  const onlineRevenue = channelAmount("ONLINE");

  const yearValue = date.slice(0, 4);
  const currentYearNum = Number(today.slice(0, 4));
  const yearOptions = Array.from({ length: 6 }, (_, i) => String(currentYearNum - 3 + i));

  async function confirmMuteIngredient() {
    if (!muteTarget) return;
    const id = await stockSummary.mute(muteTarget, muteReason, muteScope === "ALL");
    if (id) {
      setUndoMuteRuleId({ id, name: muteTarget.name });
      setMuteTarget(null);
    }
  }
  const restoreMutedRule = stockSummary.restore;
  const compareIngredient = compareThresholdIngId ? stockSummary.catalog.get(compareThresholdIngId) ?? null : null;

  const kpiModalTitle: Record<KpiKey, string> = {
    cups: "Chi tiết chỉ số: Số ly đã bán",
    revenue: "Chi tiết chỉ số: Doanh thu thuần",
    customers: "Chi tiết chỉ số: Lượng khách (Giao dịch)",
    aov: "Chi tiết chỉ số: Giá trị đơn trung bình (AOV)",
    returns: "Chi tiết chỉ số: Đơn hủy & Hoàn tiền",
  };

  return (
    <div>
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Tổng quan vận hành</h1>
          <p className="page-subtitle">
            Doanh thu và sản phẩm theo kỳ ({periodLabel}). Cảnh báo kho theo tồn khả dụng hiện tại.
          </p>
        </div>
      </div>

      {/* Top Filter: Only Scope + DatePicker */}
      <PageFilter className="dashboard-filters" label="Bộ lọc tổng quan">
        <ScopeBadge
          branchScope={branchScope}
          value={activeBranch}
          onChange={(next) => setUi((p) => ({ ...p, branch: next }))}
          stores={storeOptions ?? []}
          allLabel={storeOptions ? "Toàn chuỗi (" + storeOptions.length + " CN)" : "Toàn chuỗi"}
        />
        <PageFilterField label="Ngày dữ liệu" htmlFor="dashboard-anchor-date">
          <DatePicker
            id="dashboard-anchor-date"
            value={date}
            onChange={(e) => {
              if (e.target.value) setUi((p) => ({ ...p, reportDate: e.target.value }));
            }}
          />
        </PageFilterField>
      </PageFilter>

      {/* Stat Cards (each card opens its own explanation modal) */}
      <KpiStrip
        items={[
          {
            key: "cups",
            label: "Số ly đã bán",
            value: current ? current.drinkCount.toLocaleString("vi-VN") + " ly" : placeholder,
            subLabel: "so với kỳ trước",
            icon: "cup",
            tone: "primary",
            ...comparison(current?.drinkCount, prior?.drinkCount),
            onClick: () => setKpiDrawerKey("cups"),
            info: {
              summary: "Tổng số ly đồ uống thuộc các đơn hoàn thành trong kỳ.",
              details: [
                { label: "TB ly / ngày", value: current?.drinksPerDay != null ? current.drinksPerDay.toLocaleString("vi-VN") + " ly/ngày" : placeholder },
                { label: "TB ly / đơn", value: current?.drinksPerOrder != null ? current.drinksPerOrder.toLocaleString("vi-VN") + " ly/đơn" : placeholder },
                { label: "Kỳ trước", value: prior ? prior.drinkCount.toLocaleString("vi-VN") + " ly" : placeholder },
              ],
            },
          },
          {
            key: "revenue",
            label: "Doanh thu thuần",
            value: totalRevenue === undefined ? placeholder : formatCurrency(totalRevenue),
            subLabel: "sau khuyến mãi & hoàn tiền",
            icon: "currency",
            tone: "success",
            ...comparison(totalRevenue, prior && netRevenue(prior)),
            valueTone: "success",
            onClick: () => setKpiDrawerKey("revenue"),
            info: {
              summary: "Doanh thu gộp trừ giảm hạng, khuyến mãi và tiền hoàn (không gồm phí giao hàng).",
              details: [
                { label: "Doanh thu gộp", value: current ? formatCurrency(current.grossSalesVnd) : placeholder },
                { label: "Tổng giảm giá", value: current ? formatCurrency(current.discountVnd) : placeholder },
                { label: "Tiền hoàn", value: current ? formatCurrency(current.refundedVnd) : placeholder },
                { label: "Tại quầy", value: dashboard ? formatCurrency(counterRevenue) : placeholder },
                { label: "Mang đi / Online", value: dashboard ? formatCurrency(takeawayRevenue + onlineRevenue) : placeholder },
              ],
            },
          },
          {
            key: "customers",
            label: "Lượng khách",
            value: current ? current.orderCount.toLocaleString("vi-VN") : placeholder,
            subLabel: "tại quầy & online",
            icon: "branch",
            tone: "info",
            ...comparison(current?.orderCount, prior?.orderCount),
            onClick: () => setKpiDrawerKey("customers"),
            info: {
              summary: "Tổng số đơn hàng hoàn thành trong kỳ.",
              details: [
                { label: "Hội viên quay lại", value: dashboard ? dashboard.customers.returningMemberOrders.toLocaleString("vi-VN") + " lượt" : placeholder },
                { label: "Khách mới / vãng lai", value: dashboard ? dashboard.customers.newOrGuestOrders.toLocaleString("vi-VN") + " lượt" : placeholder },
                { label: "Kỳ trước", value: prior ? prior.orderCount.toLocaleString("vi-VN") + " đơn" : placeholder },
              ],
            },
          },
          {
            key: "aov",
            label: "Đơn TB (AOV)",
            value: aov === undefined ? placeholder : formatCurrency(aov),
            subLabel: "trên mỗi giao dịch",
            icon: "receipt",
            tone: "purple",
            ...comparison(aov, prior && averageOrder(prior)),
            onClick: () => setKpiDrawerKey("aov"),
            info: {
              summary: "Công thức = Doanh thu thuần ÷ Số đơn hoàn thành.",
              details: [
                { label: "Doanh thu thuần", value: totalRevenue !== undefined ? formatCurrency(totalRevenue) : placeholder },
                { label: "Số đơn hoàn thành", value: current ? current.orderCount.toLocaleString("vi-VN") + " đơn" : placeholder },
                { label: "Kỳ trước", value: prior ? formatCurrency(averageOrder(prior)) : placeholder },
              ],
            },
          },
          {
            key: "returns",
            label: "Đơn hủy",
            value: current ? `${current.cancelledCount} đơn` : placeholder,
            subLabel: current ? `Tiền hoàn ${formatCurrency(current.refundedVnd)}` : placeholder,
            icon: "transfer",
            tone: "warning",
            onClick: () => setKpiDrawerKey("returns"),
            info: {
              summary: "Số đơn bị hủy riêng và tiền đã hoàn trên đơn hoàn tất.",
              details: [
                { label: "Giá trị đơn hủy", value: current ? formatCurrency(current.cancelledValueVnd) : placeholder },
                { label: "Tỷ lệ hủy", value: current?.cancelRatePercent != null ? current.cancelRatePercent + "%" : placeholder },
                { label: "Tiền hoàn", value: current ? formatCurrency(current.refundedVnd) : placeholder },
              ],
            },
          },
          {
            key: "lowstock",
            label: "NL dưới ngưỡng",
            value: stockSummary.ready ? `${lowStockItems.length} mục` : placeholder,
            subLabel: warehouseKey,
            icon: "warning",
            tone: lowStockItems.length > 0 ? "danger" : "success",
            valueTone: lowStockItems.length > 0 ? "warning" : "success",
            onClick: () => setAllAlertsDrawerOpen(true),
            info: {
              summary: `Theo dõi tại ${warehouseKey}. Khả dụng = Tồn thực − Giữ chỗ − Bị khóa.`,
              details: [
                { label: "Hết khả dụng", value: `${lowStockItems.filter((i) => i.stockActual === 0).length} mục` },
                { label: "Đã bỏ qua cảnh báo", value: `${mutedRules.length} mục` },
              ],
            },
          },
        ]}
      />

      {/* Main Split Grid: 8/12 Unified Chart + 4/12 Alerts */}
      <InventoryError message={reports.failed ? "Không tải được một số dữ liệu báo cáo bảng điều khiển. Vui lòng thử lại." : ""} retry={reports.reload} />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        {/* Left 8/12: Unified Chart */}
        <section className="xl:col-span-8 card p-4 border border-[var(--border)] flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--heading-color)] flex items-center gap-1.5">
                <span>
                  {ui.chartTab === "revenue"
                    ? "Doanh thu theo thời gian"
                    : ui.chartTab === "customers"
                      ? "Lượng khách theo thời gian"
                      : "Sản lượng ly phục vụ"}
                </span>
                <span className="text-xs font-normal text-[var(--muted)]">
                  · {PERIOD_LABELS[chartPeriod]} ({periodLabel})
                </span>
              </h2>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">
                Trục dọc:{" "}
                {ui.chartTab === "revenue"
                  ? timeMeta.revenueAxisY
                  : ui.chartTab === "customers"
                    ? timeMeta.customerAxisY
                    : timeMeta.cupAxisY}{" "}
                · Trục ngang: {axisX}
              </p>
            </div>

            <SegmentedControl<ChartTab>
              ariaLabel="Chuyển loại biểu đồ"
              value={ui.chartTab}
              onChange={(next) => setUi((p) => ({ ...p, chartTab: next }))}
              options={[
                { value: "revenue", label: "Doanh thu" },
                { value: "customers", label: "Lượng khách" },
                { value: "cups", label: "Số ly" },
              ]}
            />
          </div>

          {/* Chart Time Period Filter + Adaptive Calendar Picker */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3 pb-2.5 border-b border-[var(--border)]">
            <SegmentedControl<ChartPeriod>
              ariaLabel="Bộ lọc kỳ biểu đồ"
              value={chartPeriod}
              onChange={(next) => setUi((p) => ({ ...p, chartPeriod: next }))}
              options={[
                { value: "day", label: "Ngày" },
                { value: "week", label: "Tuần" },
                { value: "month", label: "Tháng" },
                { value: "year", label: "Năm" },
              ]}
            />

            <div className="w-full sm:w-[210px]">
              {chartPeriod === "day" && (
                <DatePicker
                  aria-label="Chọn ngày biểu đồ"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) setUi((p) => ({ ...p, reportDate: e.target.value }));
                  }}
                />
              )}
              {chartPeriod === "week" && (
                <DatePicker
                  type="week"
                  aria-label="Chọn tuần biểu đồ"
                  value={isoWeekValue(date)}
                  onChange={(e) => {
                    const next = dateFromIsoWeek(e.target.value);
                    if (next) setUi((p) => ({ ...p, reportDate: next }));
                  }}
                />
              )}
              {chartPeriod === "month" && (
                <DatePicker
                  type="month"
                  aria-label="Chọn tháng biểu đồ"
                  value={date.slice(0, 7)}
                  onChange={(e) => {
                    if (e.target.value) setUi((p) => ({ ...p, reportDate: e.target.value + "-01" }));
                  }}
                />
              )}
              {chartPeriod === "year" && (
                <select
                  aria-label="Chọn năm biểu đồ"
                  className="form-input form-select"
                  value={yearOptions.includes(yearValue) ? yearValue : yearOptions[0]}
                  onChange={(e) => {
                    const nextYear = e.target.value;
                    const suffix = date.slice(4);
                    const nextDate = suffix === "-02-29" && Number(nextYear) % 4 !== 0 ? `${nextYear}-02-28` : `${nextYear}${suffix}`;
                    setUi((p) => ({ ...p, reportDate: nextDate }));
                  }}
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      Năm {y}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Multi-branch comparison selector: Admin only, ALL 3 chart tabs */}
          {admin && activeBranch === "ALL" && branchOptions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
              <span className="text-[11px] font-medium text-[var(--muted)] mr-1">
                So sánh chi nhánh:
              </span>
              {branchOptions.map((p) => {
                const on = selectedBranches.includes(p.branchId);
                return (
                  <button
                    key={p.branchId}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setUi((prev) => ({
                        ...prev,
                        visibleBranches: on
                          ? selectedBranches.filter((b) => b !== p.branchId)
                          : [...selectedBranches, p.branchId],
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${on
                      ? "border-[var(--border)] bg-[var(--background)] text-[var(--heading-color)] font-semibold"
                      : "border-transparent text-[var(--muted)] opacity-60 hover:opacity-100"
                      }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                    <span>{p.branchId}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  setUi((p) => ({
                    ...p,
                    visibleBranches:
                      selectedBranches.length > 0
                        ? []
                        : branchOptions.slice(0, 3).map((b) => b.branchId),
                  }))
                }
                className="ml-auto text-[11px] font-semibold text-[var(--primary)] hover:underline"
              >
                {selectedBranches.length > 0 ? "Ẩn tất cả (Xem toàn chuỗi)" : "Bật so sánh CN"}
              </button>
            </div>
          )}

          <div className="h-[270px] w-full">
            {!buckets ? null : (
              <TemplateChart
                series={chartSeries}
                labels={labels}
                bars={chartPeriod === "year" && !showMultiBranch}
                seriesLabel={
                  ui.chartTab === "revenue"
                    ? "Doanh thu"
                    : ui.chartTab === "customers"
                      ? "Lượng khách"
                      : "Sản lượng"
                }
                unitSuffix={ui.chartTab === "revenue" ? "Triệu đ" : ui.chartTab === "customers" ? "khách" : "ly"}
                xAxisTitle={axisX}
                yAxisTitle={
                  ui.chartTab === "revenue"
                    ? timeMeta.revenueAxisY
                    : ui.chartTab === "customers"
                      ? timeMeta.customerAxisY
                      : timeMeta.cupAxisY
                }
              />
            )}
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 px-3 py-1.5 text-xs text-emerald-900 dark:text-emerald-200">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <span>
                Giờ cao điểm {activeBranch === "ALL" ? "chuỗi" : activeBranch}:{" "}
                <strong className="font-bold text-emerald-700 dark:text-emerald-300">
                  {hours ? peakWindow(hours) : placeholder}
                </strong>
                {activeBranch === "ALL" && mostOrders > 0 && (
                  <>
                    {" · "}
                    <strong className="font-bold">{leaders.join(", ")}</strong> dẫn đầu lưu lượng
                  </>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setBranchCompareOpen(true)}
              className="btn btn-secondary btn-sm font-semibold text-[var(--primary)]"
            >
              So sánh chi tiết chi nhánh →
            </button>
          </div>
        </section>

        {/* Right 4/12: Below Threshold + Expiring Lots */}
        <div className="xl:col-span-4 space-y-3">
          {/* Below Threshold */}
          <section className="card p-4 border border-[var(--border)]">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm font-semibold text-[var(--heading-color)] truncate">
                  Nguyên liệu dưới ngưỡng
                </h2>
                <StatusPill
                  label={String(lowStockItems.length)}
                  tone={lowStockItems.length > 0 ? "warning" : "success"}
                />
              </div>
              <span className="text-[11px] text-[var(--muted)]">{warehouseKey}</span>
            </div>

            <InventoryError message={stockSummary.error} retry={stockSummary.reload} />
            {!stockSummary.ready ? null : lowStockItems.length === 0 ? (
              <EmptyState title="Không có cảnh báo dưới ngưỡng trong phạm vi này." />
            ) : (
              <div className="space-y-2 max-h-[210px] overflow-y-auto pr-0.5">
                {lowStockItems.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-lg border border-[var(--border)] px-2.5 py-2 border-l-[3px] ${item.stockActual === 0
                      ? "border-l-rose-500"
                      : "border-l-amber-500"
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        title={`${item.sku} — ${item.name} (${item.warehouse})`}
                        className="text-xs font-semibold text-[var(--heading-color)] truncate"
                      >
                        {item.name} · {item.warehouse}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.stockActual === 0 && (
                          <StatusPill label="Hết hàng" tone="danger" />
                        )}
                        <InfoTip
                          title={`Cách tính ngưỡng — ${item.name}`}
                          summary="So sánh lượng khả dụng (Tồn thực − Giữ chỗ − Bị khóa) với ngưỡng tồn an toàn tại kho."
                          details={[
                            { label: "Điểm kho áp dụng", value: item.warehouse },
                            { label: "Khả dụng hiện tại", value: `${item.stockActual.toLocaleString("vi-VN")} ${item.unit}` },
                            { label: `Ngưỡng áp dụng (${item.warehouse})`, value: `${item.stockMin.toLocaleString("vi-VN")} ${item.unit}` },
                          ]}
                          footerAction={{
                            label: "So sánh ngưỡng giữa các điểm kho",
                            onClick: () => setCompareThresholdIngId(item.ingredientId),
                          }}
                        />
                        <button
                          disabled={!stockSummary.canMute}
                          type="button"
                          title="Khóa / Bỏ qua cảnh báo nguyên liệu không còn xài nữa"
                          onClick={() => {
                            setMuteTarget(item);
                            setMuteScope("branch");
                            setMuteReason(MUTE_REASONS[0]);
                          }}
                          className="inline-flex h-5 w-5 items-center justify-center rounded border border-[var(--border)] text-[11px] text-[var(--muted)] hover:border-amber-400 hover:text-amber-600"
                        >
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                            <line x1="1" y1="1" x2="23" y2="23" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    <div className="mt-1.5">
                      <MiniProgress
                        value={item.stockActual}
                        max={item.stockMin}
                        tone={item.stockActual === 0 ? "danger" : "warning"}
                        label={`${item.stockActual.toLocaleString("vi-VN")} / ${item.stockMin.toLocaleString("vi-VN")} ${item.unit}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => setMutedListDrawerOpen(true)}
                className="text-[var(--muted)] hover:text-[var(--heading-color)] font-medium"
              >
                Đã bỏ qua ({mutedRules.length})
              </button>
              <button
                type="button"
                onClick={() => setAllAlertsDrawerOpen(true)}
                className="font-semibold text-[var(--primary)] hover:underline"
              >
                Xem tất cả ({lowStockItems.length}) →
              </button>
            </div>
          </section>

          {/* Compact Expiring FEFO */}
          <section className="card p-4 border border-[var(--border)]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-sm font-semibold text-[var(--heading-color)]">
                Lô cận hạn và hết hạn
              </h2>
              <StatusPill
                label={`${stockSummary.expiringLots.length} lô`}
                tone={stockSummary.expiringLots.length > 0 ? "danger" : "success"}
              />
            </div>
            {stockSummary.expiringLots.length === 0 ? (
              <p className="text-xs text-[var(--muted)] py-2">
                {stockSummary.ready ? "Không có lô cận hạn hoặc hết hạn." : "—"}
              </p>
            ) : (
              <div className="space-y-1.5">
                {stockSummary.expiringLots.slice(0, 4).map((lot) => (
                  <div
                    key={lot.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate" title={lot.name}>
                        {lot.name}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {lot.batchId} · {lot.quantity}
                      </div>
                    </div>
                    <StatusPill
                      label={lot.remainingText}
                      tone={lot.remainingTone === "danger" ? "danger" : "warning"}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Bottom Row: Top Selling Drinks */}
      <div className="mt-3.5">
        <section className="card p-0 overflow-hidden border border-[var(--border)]">
          <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--heading-color)]">
                Top 5 món bán chạy ({activeBranch === "ALL" ? "Toàn chuỗi" : activeBranch})
              </h2>
              <p className="text-[11px] text-[var(--muted)]">
                {periodLabel} · So với kỳ trước
              </p>
            </div>
            <Link
              to="/inventory/products"
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              Xem thực đơn →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[var(--background)] text-[var(--muted)] text-xs border-b border-[var(--border)]">
                <tr>
                  <th className="px-3.5 py-2 font-semibold">Món đồ uống</th>
                  <th className="px-3 py-2 font-semibold text-right">Sản lượng</th>
                  <th className="px-3 py-2 font-semibold text-right">Doanh thu thuần</th>
                  <th className="px-3 py-2 font-semibold text-right">Xu hướng</th>
                </tr>
              </thead>
              <tbody>
                {!products?.length && (
                  <tr>
                    <td colSpan={4} className="p-4 text-center text-[var(--muted)]">
                      {products ? "Chưa có món bán trong kỳ" : placeholder}
                    </td>
                  </tr>
                )}
                {products?.map(p => (
                  <tr key={p.productId} className="border-t border-[var(--border)] hover:bg-[var(--background)]">
                    <td className="px-3.5 py-2 font-medium text-[var(--heading-color)]">{p.name}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {p.quantity.toLocaleString("vi-VN")}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--muted)]">
                      {formatCurrency(p.netSalesVnd)}
                    </td>
                    <td className={"px-3 py-2 text-right text-xs font-semibold " + growthClass(p.trend?.quantityPercent ?? null)}>
                      {p.trend ? percentLabel(p.trend.quantityPercent) : "Mới"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Inline Mute Ingredient Popover Drawer */}
      <DetailModal
        isOpen={muteTarget !== null}
        onClose={() => setMuteTarget(null)}
        title="Bỏ qua cảnh báo nguyên liệu"
        subtitle={muteTarget ? `${muteTarget.sku} · ${muteTarget.name}` : undefined}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setMuteTarget(null)}
            >
              Hủy
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={confirmMuteIngredient}
            >
              Xác nhận bỏ qua
            </button>
          </>
        }
      >
        {muteTarget && (
          <div className="space-y-4 text-xs">
            <p className="text-[var(--muted)]">
              Các nguyên liệu không còn sử dụng hoặc đã ngừng nhập sẽ được lọc bỏ khỏi
              danh sách cảnh báo dưới ngưỡng để tránh nhiễu thông tin.
            </p>
            <div>
              <div className="font-semibold mb-1.5">Phạm vi áp dụng</div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] p-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="muteScope"
                    checked={muteScope === "branch"}
                    onChange={() => setMuteScope("branch")}
                    className="accent-emerald-600"
                  />
                  <span>
                    Chỉ ẩn tại <b>{muteTarget.warehouse}</b>
                  </span>
                </label>
                {stockSummary.admin && (
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] p-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="muteScope"
                      checked={muteScope === "ALL"}
                      onChange={() => setMuteScope("ALL")}
                      className="accent-emerald-600"
                    />
                    <span>
                      Ẩn trên <b>Toàn chuỗi (Tất cả chi nhánh &amp; Kho Tổng)</b>
                    </span>
                  </label>
                )}
              </div>
            </div>
            <div>
              <label className="form-label" htmlFor="mute-reason-select">
                Lý do ngưng theo dõi
              </label>
              <select
                id="mute-reason-select"
                className="form-input form-select text-xs"
                value={muteReason}
                onChange={(e) => setMuteReason(e.target.value)}
              >
                {MUTE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </DetailModal>

      {/* Compare Thresholds Across Locations Drawer */}
      <DetailModal
        isOpen={compareIngredient !== null}
        onClose={() => setCompareThresholdIngId(null)}
        title={`Ngưỡng theo điểm kho — ${compareIngredient?.name ?? ""}`}
        subtitle="Ngưỡng áp dụng theo kho"
      >
        {compareIngredient && (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--muted)]">
              Ngưỡng theo từng kho được phân quyền.
            </p>
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[var(--background)] text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Điểm kho</th>
                    <th className="px-3 py-2 font-semibold text-right">Ngưỡng áp dụng</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(compareIngredient.branchMinimums).map((loc) => (
                    <tr key={loc} className="border-t border-[var(--border)]">
                      <td className="px-3 py-2 font-medium">{loc}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        {compareIngredient.branchMinimums[loc].toLocaleString("vi-VN")}{" "}
                        {compareIngredient.baseUnit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DetailModal>

      {/* Muted Ingredients Drawer */}
      <DetailModal
        isOpen={mutedListDrawerOpen}
        onClose={() => setMutedListDrawerOpen(false)}
        title={`Nguyên liệu đã bỏ qua (${mutedRules.length})`}
        subtitle="Danh sách cảnh báo đã ẩn theo phạm vi kho"
      >
        {mutedRules.length === 0 ? (
          <EmptyState title="Chưa có nguyên liệu nào bị khóa cảnh báo." />
        ) : (
          <div className="space-y-2">
            {mutedRules.map((rule) => {
              const ing = stockSummary.catalog.get(rule.ingredientId);
              return (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[var(--heading-color)]">
                      {ing?.name ?? rule.ingredientId}
                    </div>
                    <div className="text-[var(--muted)] mt-0.5">
                      Phạm vi: <b>{rule.scope === "ALL" ? "Toàn chuỗi" : rule.scope}</b> ·{" "}
                      {rule.reason}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      {rule.ignoredBy} · {rule.ignoredAt}
                    </div>
                  </div>
                  {stockSummary.canMute && (stockSummary.admin || rule.warehouseId) && (
                    <ConfirmInline
                      triggerLabel="Khôi phục"
                      confirmText="Bật lại?"
                      tone="primary"
                      onConfirm={() => restoreMutedRule(rule.id)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </DetailModal>

      {/* All Low-Stock Drawer */}
      <DetailModal
        isOpen={allAlertsDrawerOpen}
        onClose={() => setAllAlertsDrawerOpen(false)}
        title={`Tất cả cảnh báo dưới ngưỡng (${lowStockItems.length})`}
        subtitle={warehouseKey}
      >
        {lowStockItems.length === 0 ? (
          <EmptyState title="Không còn cảnh báo tồn kho thấp." />
        ) : (
          <div className="space-y-2 text-xs">
            {lowStockItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[var(--heading-color)]">
                    {item.sku} · {item.name}
                  </div>
                  <div className="mt-1">
                    <MiniProgress
                      value={item.stockActual}
                      max={item.stockMin}
                      tone={item.stockActual === 0 ? "danger" : "warning"}
                      label={`${item.stockActual.toLocaleString("vi-VN")} / ${item.stockMin.toLocaleString("vi-VN")} ${item.unit}`}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!stockSummary.canMute}
                  onClick={() => {
                    setAllAlertsDrawerOpen(false);
                    setMuteScope("branch");
                    setMuteTarget(item);
                  }}
                  className="btn btn-secondary btn-sm shrink-0"
                >
                  Bỏ qua
                </button>
              </div>
            ))}
          </div>
        )}
      </DetailModal>

      {/* Individual KPI Breakdown Modal */}
      <DetailModal
        isOpen={kpiDrawerKey !== null}
        onClose={() => setKpiDrawerKey(null)}
        title={kpiDrawerKey ? kpiModalTitle[kpiDrawerKey] : ""}
        subtitle={`Phạm vi: ${scopeLabel} · Kỳ ${periodLabel}${previous ? ` (So sánh với ${formatDate(previous.from)} – ${formatDate(previous.to)})` : ""}`}
      >
        {kpiDrawerKey === "cups" && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30 p-3">
              <div className="text-[var(--muted)]">Tổng sản lượng ly đã bán (đơn hoàn thành)</div>
              <div className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                {current ? current.drinkCount.toLocaleString("vi-VN") + " ly" : placeholder}
              </div>
              <div className="text-[11px] text-[var(--muted)] mt-1">
                Tính từ tổng số lượng các dòng món (không gồm topping phụ trợ) thuộc đơn trạng thái COMPLETED.
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left">
                <tbody>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Số ly kỳ hiện tại</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{current ? current.drinkCount.toLocaleString("vi-VN") + " ly" : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Số ly kỳ trước</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{prior ? prior.drinkCount.toLocaleString("vi-VN") + " ly" : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Trung bình mỗi ngày</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{current?.drinksPerDay != null ? current.drinksPerDay.toLocaleString("vi-VN") + " ly/ngày" : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Trung bình mỗi đơn</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{current?.drinksPerOrder != null ? current.drinksPerOrder.toLocaleString("vi-VN") + " ly/đơn" : placeholder}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[var(--muted)]">Tổng số món / dòng hàng (itemCount)</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{current?.itemCount != null ? current.itemCount.toLocaleString("vi-VN") : placeholder}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {products && products.length > 0 && (
              <div>
                <h3 className="font-semibold text-[var(--heading-color)] mb-1.5">Đóng góp nhiều nhất trong kỳ</h3>
                <div className="rounded-xl border border-[var(--border)] overflow-hidden">
                  <table className="w-full text-left">
                    <tbody>
                      {products.map((p) => (
                        <tr key={p.productId} className="border-t first:border-t-0 border-[var(--border)]">
                          <td className="px-3 py-1.5 font-medium">{p.name}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums font-semibold">{p.quantity.toLocaleString("vi-VN")} ly</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {kpiDrawerKey === "revenue" && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30 p-3 space-y-1">
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">Công thức tính Doanh thu thuần</div>
              <div className="text-[var(--muted)]">
                <b>Doanh thu gộp</b> − <b>Giảm hạng TV</b> − <b>Khuyến mãi</b> − <b>Giảm thủ công</b> − <b>Tiền hoàn</b> = <b>Doanh thu thuần</b>
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left">
                <tbody>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">(+) Doanh thu gộp trước giảm giá</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{current ? formatCurrency(current.grossSalesVnd) : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">(−) Giảm giá hạng thành viên</td>
                    <td className="px-3 py-2 text-right font-semibold text-amber-600 tabular-nums">−{formatCurrency(current?.memberDiscountVnd ?? 0)}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">(−) Khuyến mãi và giảm thủ công</td>
                    <td className="px-3 py-2 text-right font-semibold text-amber-600 tabular-nums">−{formatCurrency(current
                      ? (current.promotionDiscountVnd ?? current.discountVnd - (current.memberDiscountVnd ?? 0) - (current.manualDiscountVnd ?? 0)) + (current.manualDiscountVnd ?? 0)
                      : 0)}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">(−) Tiền đã hoàn (Refunds)</td>
                    <td className="px-3 py-2 text-right font-semibold text-[var(--danger)] tabular-nums">−{current ? formatCurrency(current.refundedVnd) : placeholder}</td>
                  </tr>
                  <tr className="bg-[var(--background)] border-b border-[var(--border)]">
                    <td className="px-3 py-2 font-bold text-[var(--heading-color)]">(=) Doanh thu thuần kỳ này</td>
                    <td className="px-3 py-2 text-right font-bold text-emerald-600 tabular-nums">{totalRevenue !== undefined ? formatCurrency(totalRevenue) : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">(−) Tổng giá vốn (Thực tế: {formatCurrency(current?.actualCogsVnd ?? 0)} · Ước tính {dashboard?.estimates?.cogsPercent ?? 40}% cho phần chưa xuất kho)</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">−{current ? formatCurrency(current.estimatedCogsVnd) : placeholder}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-[var(--heading-color)]">(=) Lợi nhuận gộp ước tính</td>
                    <td className="px-3 py-2 text-right font-bold text-[var(--primary)] tabular-nums">{current?.grossProfitVnd != null ? formatCurrency(current.grossProfitVnd) : placeholder}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div>
              <h3 className="font-semibold text-[var(--heading-color)] mb-1.5">Phân bổ doanh thu theo kênh (không gồm phí ship {formatCurrency(current?.shippingFeeVnd ?? 0)})</h3>
              <div className="rounded-xl border border-[var(--border)] overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-[var(--background)] text-[var(--muted)] border-b border-[var(--border)]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Kênh bán</th>
                      <th className="px-3 py-2 font-semibold text-right">Số đơn</th>
                      <th className="px-3 py-2 font-semibold text-right">Doanh thu thuần</th>
                      <th className="px-3 py-2 font-semibold text-right">Tỷ trọng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { code: "COUNTER", label: "Tại quầy" },
                      { code: "TAKEAWAY", label: "Mang đi" },
                      { code: "ONLINE", label: "Trực tuyến" },
                    ].map((ch) => (
                      <tr key={ch.code} className="border-t border-[var(--border)]">
                        <td className="px-3 py-2 font-medium">{ch.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{channelOrders(ch.code).toLocaleString("vi-VN")}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatCurrency(channelAmount(ch.code))}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-[var(--muted)]">{channelShare(ch.code)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {kpiDrawerKey === "customers" && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/60 dark:bg-sky-950/30 p-3">
              <div className="text-[var(--muted)]">Tổng lượt khách (số đơn hoàn thành)</div>
              <div className="text-xl font-bold text-sky-700 dark:text-sky-300 mt-0.5 tabular-nums">
                {current ? current.orderCount.toLocaleString("vi-VN") + " lượt" : placeholder}
              </div>
              <div className="text-[11px] text-[var(--muted)] mt-1">
                Kỳ trước: {prior ? prior.orderCount.toLocaleString("vi-VN") + " lượt" : placeholder}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left">
                <tbody>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Hội viên quay lại (đã từng mua trước kỳ này)</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{dashboard ? dashboard.customers.returningMemberOrders.toLocaleString("vi-VN") + " lượt" : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Khách mới / vãng lai</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{dashboard ? dashboard.customers.newOrGuestOrders.toLocaleString("vi-VN") + " lượt" : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Đơn Tại quầy</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{channelOrders("COUNTER").toLocaleString("vi-VN")}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Đơn Mang đi</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{channelOrders("TAKEAWAY").toLocaleString("vi-VN")}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[var(--muted)]">Đơn Trực tuyến</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{channelOrders("ONLINE").toLocaleString("vi-VN")}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {kpiDrawerKey === "aov" && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-purple-200 dark:border-purple-800/70 bg-purple-50/60 dark:bg-purple-950/30 p-3 space-y-1">
              <div className="font-semibold text-purple-900 dark:text-purple-200">Công thức tính Đơn trung bình (AOV)</div>
              <div className="text-[var(--muted)]">
                <b>AOV</b> = <b>Doanh thu thuần</b> ÷ <b>Số đơn hoàn thành</b>
              </div>
              <div className="text-lg font-bold text-purple-700 dark:text-purple-300 tabular-nums pt-1">
                {totalRevenue !== undefined && current?.orderCount
                  ? `${formatCurrency(totalRevenue)} ÷ ${current.orderCount.toLocaleString("vi-VN")} = ${formatCurrency(aov ?? 0)}`
                  : placeholder}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left">
                <tbody>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Đơn TB kỳ này</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{aov !== undefined ? formatCurrency(aov) : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Đơn TB kỳ trước</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{prior ? formatCurrency(averageOrder(prior)) : placeholder}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[var(--muted)]">Số ly trung bình mỗi đơn</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{current?.drinksPerOrder != null ? current.drinksPerOrder.toLocaleString("vi-VN") + " ly/đơn" : placeholder}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {kpiDrawerKey === "returns" && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 p-3 space-y-1">
              <div className="font-semibold text-amber-900 dark:text-amber-200">Phân tách Đơn hủy &amp; Hoàn tiền</div>
              <div className="text-[var(--muted)]">
                Đơn hủy (trạng thái CANCELLED) không tính vào doanh thu thuần; tiền hoàn là các giao dịch hoàn tiền trên đơn đã hoàn tất.
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left">
                <tbody>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Số đơn hủy</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{current ? current.cancelledCount.toLocaleString("vi-VN") + " đơn" : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Giá trị đơn bị hủy</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{current ? formatCurrency(current.cancelledValueVnd) : placeholder}</td>
                  </tr>
                  <tr className="border-b border-[var(--border)]">
                    <td className="px-3 py-2 text-[var(--muted)]">Tỷ lệ hủy trên tổng đơn</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{current?.cancelRatePercent != null ? current.cancelRatePercent + "%" : placeholder}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[var(--muted)]">Tiền đã hoàn cho khách</td>
                    <td className="px-3 py-2 text-right font-bold text-[var(--danger)] tabular-nums">{current ? formatCurrency(current.refundedVnd) : placeholder}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {cancelReasons && cancelReasons.length > 0 && (
              <div>
                <h3 className="font-semibold text-[var(--heading-color)] mb-1.5">Chi tiết theo lý do hủy</h3>
                <div className="rounded-xl border border-[var(--border)] overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-[var(--background)] text-[var(--muted)] border-b border-[var(--border)]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Lý do</th>
                        <th className="px-3 py-2 font-semibold text-right">Số đơn</th>
                        <th className="px-3 py-2 font-semibold text-right">Giá trị</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cancelReasons.map((r) => (
                        <tr key={r.reason} className="border-t border-[var(--border)]">
                          <td className="px-3 py-1.5">{orderCancelReasons[r.reason as keyof typeof orderCancelReasons] ?? r.reason}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums font-semibold">{r.count}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums">{formatCurrency(r.valueVnd)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </DetailModal>

      {/* Dedicated Branch Comparison Modal */}
      <DetailModal
        isOpen={branchCompareOpen}
        onClose={() => setBranchCompareOpen(false)}
        title="So sánh chi tiết chi nhánh"
        size="lg"
        subtitle={`Kỳ ${periodLabel}${previous ? ` · Kỳ trước: ${formatDate(previous.from)} – ${formatDate(previous.to)}` : ""} · Cờ cảnh báo tính theo tháng hiện tại`}
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-[var(--border)] overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-[var(--background)] text-[var(--muted)] border-b border-[var(--border)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Chi nhánh</th>
                  <th className="px-3 py-2 font-semibold text-right">Doanh thu</th>
                  <th className="px-3 py-2 font-semibold text-right">Số đơn</th>
                  <th className="px-3 py-2 font-semibold">Cao điểm</th>
                  <th className="px-3 py-2 font-semibold text-right">Tăng trưởng</th>
                  <th className="px-3 py-2 font-semibold">Cảnh báo</th>
                </tr>
              </thead>
              <tbody>
                {!branchComparisonRows.length && (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-[var(--muted)]">
                      {dashboard ? "Chưa có giao dịch trong kỳ" : placeholder}
                    </td>
                  </tr>
                )}
                {branchComparisonRows.map((row) => (
                  <tr key={row.branchId} className="border-t border-[var(--border)]">
                    <td className="px-3 py-2 font-semibold text-[var(--heading-color)]">{row.branchName}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <div className="font-semibold text-[var(--text)]">{formatCurrency(row.rev)}</div>
                      <div className="text-[11px] text-[var(--muted)]">Kỳ trước: {formatCurrency(row.priorRev)}</div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.cust.toLocaleString("vi-VN")}</td>
                    <td className="px-3 py-2 text-[var(--text)]">{row.peakWindow}</td>
                    <td className={"px-3 py-2 text-right font-semibold tabular-nums " + growthClass(row.growth)}>
                      {percentLabel(row.growth)}
                    </td>
                    <td className="px-3 py-2">
                      {row.flags.length === 0 ? (
                        <StatusPill label="Ổn định" tone="success" />
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {row.flags.map((flag) => (
                            <StatusPill
                              key={flag}
                              label={ATTENTION_META[flag].label}
                              tone={ATTENTION_META[flag].tone}
                            />
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </DetailModal>

      <UndoBanner
        message={
          undoMuteRuleId
            ? `Đã bỏ qua cảnh báo "${undoMuteRuleId.name}".`
            : null
        }
        onUndo={() => {
          if (undoMuteRuleId) {
            restoreMutedRule(undoMuteRuleId.id);
            setUndoMuteRuleId(null);
          }
        }}
        onDismiss={() => setUndoMuteRuleId(null)}
      />
    </div>
  );
}

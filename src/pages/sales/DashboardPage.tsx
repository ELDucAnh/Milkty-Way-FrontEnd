import PageFilter, { PageFilterField } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import TemplateChart, { type ChartSeriesItem } from "../../components/sales/TemplateChart";
import DashboardRange, { reportRange, useVietnamToday, type DashboardPeriod } from "./DashboardRange";
import {
  averageOrder, comparison, netRevenue, orderCountAt, peakWindow, percentLabel, useDashboardReports,
} from "./useDashboardReports";
import { TIME_UNIT_META, type TimeUnit } from "../../data/sales/charts";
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
import { formatCurrency, formatDate } from "../shared/formatters";
import type { StockItemRow } from "../shared/stock-summary";
import { useStockAlerts } from "../inventory/useStockAlerts";
import { InventoryError } from "../inventory/inventory-ui";

type ChartTab = "revenue" | "customers" | "cups";

const TRAFFIC_COLORS = [
  "#10B981", "#8B5CF6", "#EF4444", "#06B6D4", "#3B82F6", "#EC4899",
  "#84CC16", "#F59E0B", "#6366F1", "#D97706", "#0F766E", "#64748B",
];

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


  const [ui, setUi] = usePageUiState<{
    branch: string;
    timeUnit: TimeUnit;
    chartTab: ChartTab;
    rangePreset: DashboardPeriod;
    reportDate: string;
    visibleTrafficBranches: string[] | null;
  }>("mw_ui_dashboard_v1", {
    branch: branchScope ?? "ALL",
    timeUnit: "month",
    reportDate: "",
    chartTab: "revenue",
    rangePreset: "month",
    visibleTrafficBranches: null,
  });

  const today = useVietnamToday();
  const activeBranch = branchScope ?? ui.branch;
  const warehouseKey = activeBranch === "ALL" ? "Toàn chuỗi" : activeBranch;

  // Drawers & Popovers
  const [kpiDrawerKey, setKpiDrawerKey] = useState<string | null>(null);
  const [rulesDrawerOpen, setRulesDrawerOpen] = useState(false);
  const [compareThresholdIngId, setCompareThresholdIngId] = useState<string | null>(null);
  const [mutedListDrawerOpen, setMutedListDrawerOpen] = useState(false);
  const [allAlertsDrawerOpen, setAllAlertsDrawerOpen] = useState(false);
  const [muteTarget, setMuteTarget] = useState<StockItemRow | null>(null);
  const [muteScope, setMuteScope] = useState<"branch" | "ALL">("branch");
  const [muteReason, setMuteReason] = useState(MUTE_REASONS[0]);
  const [undoMuteRuleId, setUndoMuteRuleId] = useState<{ id: string; name: string } | null>(null);

  const date = ui.reportDate || today;
  const { from, to } = reportRange(ui.rangePreset, date, today);
  const reports = useDashboardReports(activeBranch, from, to, ui.timeUnit);
  const stockSummary = useStockAlerts(activeBranch, { id: reports.branches?.find(b=>b.code===activeBranch)?.id });

  const lowStockItems = useMemo(
    () =>
      stockSummary.stockItems
        .filter((item) => !item.ignored && item.statusTone !== "success")
        .sort((a, b) => a.stockActual - b.stockActual),
    [stockSummary.stockItems],
  );

  const mutedRules = stockSummary.mutedRules;

  const { dashboard, current, prior, previous, buckets, hours, products } = reports;
  const totalRevenue = current && netRevenue(current);
  const aov = current && averageOrder(current);
  const placeholder = "—";
  const scopeLabel = activeBranch === "ALL" ? "Toàn chuỗi" : activeBranch;
  const timeMeta = TIME_UNIT_META[ui.timeUnit];
  const axisX = ui.timeUnit === "day" ? "Ngày" : ui.timeUnit === "week" ? "Tuần" : timeMeta.axisX;
  const storeOptions = reports.branches?.map(b => ({ id: b.code, code: b.code, name: b.name }));
  const periodLabel = from === to ? formatDate(from) : formatDate(from) + " – " + formatDate(to);

  const labels = useMemo(() => buckets?.map(b =>
    ui.timeUnit === "hour" ? b.label.slice(0, 5) : b.label,
  ) ?? [], [buckets, ui.timeUnit]);
  const revenue = useMemo(() => buckets?.map(b => netRevenue(b) / 1_000_000) ?? [], [buckets]);
  const cups = useMemo(() => buckets?.map(b => b.drinkCount) ?? [], [buckets]);

  const branchComparisonRows = useMemo(() => (dashboard?.branches ?? []).map(({ branch, orderCount, netSalesVnd, growthPercent }) => ({
    branchId: branch.code,
    branchName: branch.code + " — " + branch.name,
    cust: orderCount,
    rev: netSalesVnd,
    avgUnit: buckets?.length ? Math.round(orderCount / buckets.length).toLocaleString("vi-VN") : "—",
    peakWindow: hours ? peakWindow(hours, branch.id) : "—",
    growth: growthPercent,
  })), [dashboard, hours, buckets]);

  const trafficOptions = useMemo(() => (reports.branches ?? []).map((branch, index) => ({
    id: branch.id, branchId: branch.code, color: TRAFFIC_COLORS[index % TRAFFIC_COLORS.length],
  })), [reports.branches]);

  const visibleBranches = useMemo(() => ui.visibleTrafficBranches ??
    trafficOptions.slice(0, 3).map(branch => branch.branchId), [trafficOptions, ui.visibleTrafficBranches]);
  const customerSeries = useMemo<ChartSeriesItem[]>(() => {
    const selected = trafficOptions.filter(b => visibleBranches.includes(b.branchId));
    if (!selected.length || activeBranch !== "ALL") {
      return [{ label: scopeLabel, color: TRAFFIC_COLORS[0], data: buckets?.map(b => b.orderCount) ?? [] }];
    }
    return selected.map(b => ({
      label: b.branchId, color: b.color,
      data: buckets?.map(row => orderCountAt(row, b.id)) ?? [],
    }));
  }, [trafficOptions, buckets, activeBranch, scopeLabel, visibleBranches]);

  const mostOrders = Math.max(0, ...branchComparisonRows.map(b => b.cust));
  const leaders = branchComparisonRows.filter(b => b.cust === mostOrders).map(b => b.branchId);
  const counterRevenue = dashboard?.byChannel.find(c => c.channel === "COUNTER")?.netSalesVnd ?? 0;
  const otherRevenue = dashboard?.byChannel.filter(c => c.channel !== "COUNTER").reduce((sum, c) => sum + c.netSalesVnd, 0) ?? 0;
  async function confirmMuteIngredient() {
    if (!muteTarget) return;
    const id = await stockSummary.mute(muteTarget,muteReason,muteScope === "ALL");
    if (id) {
      setUndoMuteRuleId({ id, name:muteTarget.name });
      setMuteTarget(null);
    }
  }
  const restoreMutedRule = stockSummary.restore;
  const compareIngredient = compareThresholdIngId ? stockSummary.catalog.get(compareThresholdIngId) ?? null : null;

  return (
    <div>
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Tổng quan vận hành</h1>
          <p className="page-subtitle">
            Doanh thu và sản phẩm theo kỳ báo cáo. Cảnh báo kho theo tồn khả dụng hiện tại.
          </p>
        </div>

        <div className="page-header-actions">
          <button
            type="button"
            onClick={() => setRulesDrawerOpen(true)}
            className="btn btn-secondary"
          >
            <span>⋯</span>
            <span>Thuyết minh chỉ số</span>
          </button>
        </div>
      </div>

      <PageFilter className="dashboard-filters" label="Bộ lọc tổng quan">
        <ScopeBadge
          branchScope={branchScope}
          value={activeBranch}
          onChange={(next) => setUi((p) => ({ ...p, branch: next }))}
          stores={storeOptions ?? []}
          allLabel={storeOptions ? "Toàn chuỗi (" + storeOptions.length + " CN)" : "Toàn chuỗi"}
        />
        <PageFilterField label="Đơn vị thời gian" wide>
          <SegmentedControl<TimeUnit>
            ariaLabel="Đơn vị thời gian toàn Dashboard"
            value={ui.timeUnit}
            onChange={(next) => setUi((p) => ({ ...p, timeUnit: next }))}
            options={[
              { value: "hour", label: "Giờ" },
              { value: "day", label: "Ngày" },
              { value: "week", label: "Tuần" },
              { value: "month", label: "Tháng" },
              { value: "quarter", label: "Quý" },
            ]}
          />
        </PageFilterField>
        <DashboardRange
            period={ui.rangePreset}
            date={date}
            today={today}
            onPeriod={(rangePreset, timeUnit) => setUi(p => ({
              ...p, rangePreset, timeUnit,
              reportDate: rangePreset.startsWith("pick") ? date : p.reportDate,
            }))}
            onDate={reportDate => setUi(p => ({ ...p, reportDate }))}
          />
      </PageFilter>

      {/* Stat Cards (app.css .stat-card) */}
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
              summary: "Số ly đồ uống trong các đơn hoàn thành theo báo cáo bán hàng.",
              details: [
                { label: "Phạm vi", value: scopeLabel },
                { label: "Đơn vị thời gian", value: timeMeta.label },
              ],
            },
          },
          {
            key: "revenue",
            label: "Doanh thu thuần",
            value: totalRevenue === undefined ? placeholder : formatCurrency(totalRevenue),
            subLabel: "sau khuyến mãi",
            icon: "currency",
            tone: "success",
            ...comparison(totalRevenue, prior && netRevenue(prior)),
            valueTone: "success",
            onClick: () => setKpiDrawerKey("revenue"),
            info: {
              summary: "Doanh thu sau ưu đãi và hoàn tiền. Giá vốn gồm chi phí thực tế và phần ước tính cho đơn thiếu dữ liệu.",
              details: [
                { label: "Tại quầy", value: dashboard ? formatCurrency(counterRevenue) : placeholder },
                { label: "Online / Mang đi", value: dashboard ? formatCurrency(otherRevenue) : placeholder },
                { label: "Tổng giá vốn", value: current?.estimatedCogsVnd != null ? formatCurrency(current.estimatedCogsVnd) : placeholder },
                { label: "Trong đó giá vốn thực tế", value: current?.actualCogsVnd != null ? formatCurrency(current.actualCogsVnd) : placeholder },
                { label: "Tiền hoàn", value: current ? formatCurrency(current.refundedVnd) : placeholder },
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
              summary: "Mỗi đơn hoàn thành được tính là một lượt giao dịch.",
              details: [
                { label: "Hội viên quay lại", value: dashboard ? dashboard.customers.returningMemberOrders.toLocaleString("vi-VN") + " lượt" : placeholder },
                { label: "Khách mới / vãng lai", value: dashboard ? dashboard.customers.newOrGuestOrders.toLocaleString("vi-VN") + " lượt" : placeholder },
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
              summary: "Doanh thu thuần chia cho số đơn hoàn thành trong kỳ.",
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
              summary: "Số đơn hủy được tính riêng. Tiền hoàn ghi theo ngày kinh doanh của đơn đã hoàn tất.",
              details: [
                { label: "Giá trị đơn hủy", value: current ? formatCurrency(current.cancelledValueVnd) : placeholder },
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
              summary: `Đang theo dõi tại ${warehouseKey}. Đã lọc bỏ ${mutedRules.length} nguyên liệu ngưng sử dụng.`,
              details: [
                { label: "Hết khả dụng", value: `${lowStockItems.filter((i) => i.stockActual === 0).length} mục` },
                { label: "Đã bỏ qua cảnh báo", value: `${mutedRules.length} mục` },
              ],
            },
          },
        ]}
      />

      {/* Main Split Grid: 8/12 Unified Chart + 4/12 Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        {/* Left 8/12: Unified Chart */}
        <section className="xl:col-span-8 card p-4 border border-[var(--border)] flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--heading-color)] flex items-center gap-1.5">
                <span>
                  {ui.chartTab === "revenue"
                    ? "Doanh thu theo thời gian"
                    : ui.chartTab === "customers"
                      ? "Lượng khách theo chi nhánh & thời gian"
                      : "Sản lượng ly phục vụ"}
                </span>
                <span className="text-xs font-normal text-[var(--muted)]">
                  · Theo {timeMeta.label}
                </span>
              </h2>
              <p className="text-[11px] text-[var(--muted)]">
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

          {ui.chartTab === "customers" && activeBranch === "ALL" && (
            <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
              <span className="text-[11px] text-[var(--muted)] mr-1">
                So sánh chi nhánh:
              </span>
              {trafficOptions.map((p) => {
                const on = visibleBranches.includes(p.branchId);
                return (
                  <button
                    key={p.branchId}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setUi((prev) => ({
                        ...prev,
                        visibleTrafficBranches: on
                          ? visibleBranches.filter((b) => b !== p.branchId)
                          : [...visibleBranches, p.branchId],
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${on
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
            </div>
          )}

          <div className="h-[270px] w-full">
            {!buckets ? null : ui.chartTab === "revenue" ? (
              <TemplateChart
                values={revenue}
                labels={labels}
                seriesLabel={`Doanh thu (${activeBranch === "ALL" ? "Toàn chuỗi" : activeBranch})`}
                unitSuffix="Triệu đ"
                xAxisTitle={axisX}
                yAxisTitle={timeMeta.revenueAxisY}
              />
            ) : ui.chartTab === "customers" ? (
              <TemplateChart
                series={customerSeries}
                labels={labels}
                bars={false}
                seriesLabel="Lượng khách"
                unitSuffix="khách"
                xAxisTitle={axisX}
                yAxisTitle={timeMeta.customerAxisY}
              />
            ) : (
              <TemplateChart
                bars
                values={cups}
                labels={labels}
                seriesLabel="Sản lượng"
                unitSuffix="ly"
                xAxisTitle={axisX}
                yAxisTitle={timeMeta.cupAxisY}
              />
            )}
          </div>

          <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
            <span>
              Giờ cao điểm {activeBranch === "ALL" ? "chuỗi" : activeBranch}:{" "}
              <b className="text-[var(--text)]">{hours ? peakWindow(hours) : placeholder}</b>
              {activeBranch === "ALL" && mostOrders > 0 && " · " + leaders.join(", ") + " dẫn đầu lưu lượng"}
            </span>
            <button
              type="button"
              onClick={() => setRulesDrawerOpen(true)}
              className="font-semibold text-[var(--primary)] hover:underline"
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
                {lowStockItems.slice(0, 6).map((item) => {

                  return (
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
                          summary="So sánh lượng khả dụng với ngưỡng tồn an toàn tại kho."
                            details={[
                              {
                                label: "Điểm kho áp dụng",
                                value: item.warehouse,
                              },

                              {
                                label: `Ngưỡng áp dụng (${item.warehouse})`,
                                value: `${item.stockMin.toLocaleString("vi-VN")} ${item.unit}`,
                              },
                            ]}
                            footerAction={{
                              label: "So sánh ngưỡng giữa các điểm kho",
                              onClick: () => setCompareThresholdIngId(item.ingredientId),
                            }}
                          />
                          <button disabled={!stockSummary.canMute}
                            type="button"
                            title="Khóa / Bỏ qua cảnh báo nguyên liệu không còn xài nữa"
                            onClick={() => {
                              setMuteTarget(item);
                              setMuteScope("branch");
                              setMuteReason(MUTE_REASONS[0]);
                            }}
                            className="inline-flex h-5 w-5 items-center justify-center rounded border border-[var(--border)] text-[11px] text-[var(--muted)] hover:border-amber-400 hover:text-amber-600"
                          >
                            <svg
                              width="11"
                              height="11"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              aria-hidden="true"
                            >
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
                  );
                })}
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

      {/* Bottom Row: Customer Traffic by Branch + Top Selling Drinks */}
      <div className="mt-3.5 grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <section className="card p-0 overflow-hidden border border-[var(--border)]">
          <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--heading-color)]">
                Lượng khách theo chi nhánh ({timeMeta.label})
              </h2>
              <p className="text-[11px] text-[var(--muted)]">
                Phân tích khách hàng và khung giờ cao điểm từng điểm bán
              </p>
            </div>
            <Link
              to="/reports/profit-loss"
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              Xem Lãi/Lỗ →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[var(--background)] text-[var(--muted)] text-xs border-b border-[var(--border)]">
                <tr>
                  <th className="px-3.5 py-2 font-semibold">Chi nhánh</th>
                  <th className="px-3 py-2 font-semibold text-right">Tổng khách</th>
                  <th className="px-3 py-2 font-semibold text-right">TB / {timeMeta.label}</th>
                  <th className="px-3 py-2 font-semibold">Cao điểm</th>
                  <th className="px-3 py-2 font-semibold text-right">Tăng trưởng</th>
                </tr>
              </thead>
              <tbody>
                {!branchComparisonRows.length && (
                  <tr><td colSpan={5} className="p-4 text-center text-[var(--muted)]">
                    {dashboard ? "Chưa có giao dịch trong kỳ" : placeholder}
                  </td></tr>
                )}
                {branchComparisonRows.map((row) => (
                  <tr
                    key={row.branchId}
                    className="border-t border-[var(--border)] hover:bg-[var(--background)]"
                  >
                    <td className="px-3.5 py-2 font-semibold text-[var(--heading-color)]">
                      {row.branchName}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {row.cust.toLocaleString("vi-VN")}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--muted)]">
                      {row.avgUnit}
                    </td>
                    <td className="px-3 py-2 text-xs text-[var(--muted)]">
                      <b className="text-[var(--text)]">{row.peakWindow}</b>
                    </td>
                    <td className={"px-3 py-2 text-right font-semibold tabular-nums " + growthClass(row.growth)}>
                      {percentLabel(row.growth)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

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
                  <th className="px-3 py-2 font-semibold text-right">Doanh thu ước tính</th>
                  <th className="px-3 py-2 font-semibold text-right">Xu hướng</th>
                </tr>
              </thead>
              <tbody>
                {!products?.length && (
                  <tr><td colSpan={4} className="p-4 text-center text-[var(--muted)]">
                    {products ? "Chưa có món bán trong kỳ" : placeholder}
                  </td></tr>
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
        subtitle={
          muteTarget
            ? `${muteTarget.sku} · ${muteTarget.name} (${muteTarget.warehouse})`
            : undefined
        }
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
                {Object.keys(compareIngredient.branchMinimums).map(
                    (loc) => (
                      <tr key={loc} className="border-t border-[var(--border)]">
                        <td className="px-3 py-2 font-medium">{loc}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {compareIngredient.branchMinimums[loc].toLocaleString("vi-VN")}{" "}
                          {compareIngredient.baseUnit}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DetailModal>

      {/* Muted Ingredients Drawer (Restore anytime) */}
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
                    type="button" disabled={!stockSummary.canMute}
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

      {/* Rules & Per-Branch Inspector Drawer */}
      <DetailModal
        isOpen={rulesDrawerOpen || kpiDrawerKey !== null}
        onClose={() => {
          setRulesDrawerOpen(false);
          setKpiDrawerKey(null);
        }}
        title="Thuyết minh chỉ số & So sánh chi nhánh"
        subtitle={`Đơn vị đang xem: ${timeMeta.label} · Phạm vi: ${activeBranch === "ALL" ? "Toàn chuỗi" : activeBranch}`}
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-[var(--border)] p-3 space-y-2">
            <h3 className="font-semibold text-[var(--heading-color)]">
              Quy tắc tổng hợp chỉ số (Tính bởi hệ thống)
            </h3>
            <ul className="space-y-1.5 text-[var(--muted)] list-disc pl-4">
              <li>
                <b>Doanh thu thuần</b> là tiền bán sau giảm giá và hoàn tiền, không gồm phí giao hàng.
              </li>
              <li>
                <b>Kỳ đang xem</b> {periodLabel}.
                {previous && " Kỳ trước từ " + formatDate(previous.from) + " đến " + formatDate(previous.to) + "."}
                {" "}Tăng trưởng chi nhánh tính theo doanh thu, xu hướng món tính theo sản lượng.
              </li>
              <li>
                <b>Lượng khách theo chi nhánh</b>: Tổng hợp giao dịch theo từng chi nhánh và khung thời gian ({timeMeta.label}).
              </li>
              <li>
                <b>Ngưỡng cảnh báo</b> áp dụng theo kho, dựa trên lượng khả dụng.
              </li>
              <li>
                <b>Tồn khả dụng</b> chỉ gồm hàng đạt, chưa bị khóa và còn hạn sau khi trừ lượng giữ chỗ.
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-semibold text-[var(--heading-color)] mb-2">
              Bảng chỉ số theo chi nhánh
            </h3>
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[var(--background)] text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Chi nhánh</th>
                    <th className="px-3 py-2 font-semibold text-right">Doanh thu</th>
                    <th className="px-3 py-2 font-semibold text-right">Lượng khách</th>
                    <th className="px-3 py-2 font-semibold text-right">Tăng trưởng</th>
                  </tr>
                </thead>
                <tbody>
                  {!branchComparisonRows.length && (
                    <tr><td colSpan={4} className="p-4 text-center text-[var(--muted)]">
                      {dashboard ? "Chưa có giao dịch trong kỳ" : placeholder}
                    </td></tr>
                  )}
                  {branchComparisonRows.map((row) => (
                    <tr key={row.branchId} className="border-t border-[var(--border)]">
                      <td className="px-3 py-2 font-medium">{row.branchId}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        {formatCurrency(row.rev)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {row.cust.toLocaleString("vi-VN")}
                      </td>
                      <td className={"px-3 py-2 text-right font-semibold " + growthClass(row.growth)}>
                        {percentLabel(row.growth)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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

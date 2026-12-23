import PageFilter, { PageFilterField } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useMemo, useState } from "react";
import { useInventoryQuery } from "../inventory/inventory-ui";
import TemplateChart from "../../components/sales/TemplateChart";
import {
  EmptyState,
  FilterBar,
  InfoTip,
  KpiStrip,
  ScopeBadge,
  SegmentedControl,
  DetailModal,
  SortableTh,
  SortMenu,
  StatusPill,
  normalizeVi,
  usePageUiState,
  type SortOption,
} from "../../components/shared/ui-kit";
import { scopedBranch } from "../../utils/auth";
import { formatCurrency, formatNumber } from "../shared/formatters";
import { formatDate } from "../../utils/format";
import { shiftMonth, vietnamToday, type BranchRef, type CampaignReport, type ProfitReport } from "./report-api";
import { reportBranches, ReportStatus, useCsvExport, useReport } from "./report-ui";

type PlTab = "branches" | "promotions" | "trend";
type PlSortKey = "profit-desc" | "profit-asc" | "revenue-desc" | "revenue-asc" | "name-asc" | "name-desc";

const SORT_OPTIONS: SortOption<PlSortKey>[] = [
  { key: "profit-desc", label: "Lợi nhuận sau thuế cao → thấp", fieldLabel: "Lợi nhuận sau thuế" },
  { key: "profit-asc", label: "Cần tối ưu trước (LN thấp → cao)", fieldLabel: "Lợi nhuận sau thuế" },
  { key: "revenue-desc", label: "Doanh thu cao → thấp", fieldLabel: "Doanh thu" },
  { key: "revenue-asc", label: "Doanh thu thấp → cao", fieldLabel: "Doanh thu" },
  { key: "name-asc", label: "Mã chi nhánh A → Z", fieldLabel: "Chi nhánh" },
  { key: "name-desc", label: "Mã chi nhánh Z → A", fieldLabel: "Chi nhánh" },
];

type BranchPlRow = ReturnType<typeof toBranchRow>;
function toBranchRow(row: ProfitReport<{ branch: BranchRef }>["rows"][number]) {
  return {
    storeId: row.branch.code, storeName: row.branch.name, orders: row.orderCount,
    revenue: row.grossSalesVnd, cogs: row.estimatedCogsVnd,
    opexRent: row.expenses.rentVnd, opexStaff: row.expenses.payrollVnd,
    opexUtils: row.expenses.utilitiesVnd + row.expenses.otherVnd,
    promoCost: row.promotionCostVnd, refund: row.refundedVnd, totalCost: row.totalCostVnd, preTaxBalance: row.preTaxProfitVnd,
    taxAmount: row.estimatedTaxVnd, afterTaxProfit: row.afterTaxProfitVnd, netMarginPct: row.netMarginPercent,
    breakEven: row.breakEvenSalesVnd, breakEvenPercent: row.breakEvenPercent,
  };
}

export default function ProfitLossPage() {
  const { exporting, exportCsv } = useCsvExport();
  const branchScope = scopedBranch();
  const branches = useInventoryQuery(reportBranches);
  const today = vietnamToday();
  const [month, setMonth] = useState(today.slice(0, 7));

  const [ui, setUi] = usePageUiState<{
    branch: string;
    tab: PlTab;
    search: string;
    onlyUnprofitable: boolean;
    sortBy: PlSortKey;
    density: "normal" | "compact";
  }>("mw_ui_pl_report_v1", {
    branch: "ALL",
    tab: "branches",
    search: "",
    onlyUnprofitable: false,
    sortBy: "profit-desc",
    density: "normal",
  });

  const stores = branches.data ?? [];
  const activeBranch = branchScope ?? (stores.some(b => b.code === ui.branch) ? ui.branch : "ALL");
  const branchId = stores.find(b => b.code === activeBranch)?.id;
  const ready = !!branches.data && (activeBranch === "ALL" || !!branchId);
  const period = { branchId, fromMonth: month, toMonth: month, groupBy: "branch" };
  const campaignPeriod = {
    branchId, from: month + "-01",
    to: month === today.slice(0, 7) ? today : new Date(Date.parse(shiftMonth(month, 1) + "-01") - 86400000).toISOString().slice(0, 10),
  };
  const trendPeriod = { branchId, fromMonth: shiftMonth(month, -5), toMonth: month, groupBy: "month" };
  const report = useReport<ProfitReport<{ branch: BranchRef }>>("profit-loss", period, ready);
  const campaigns = useReport<CampaignReport>("promotions", campaignPeriod, ready);
  const trend = useReport<ProfitReport<{ month: string }>>("profit-loss", trendPeriod, ready && ui.tab === "trend");
  const branchRows = useMemo(() => report.data?.rows.map(toBranchRow) ?? [], [report.data]);
  const totals = report.data?.totals;
  const selectedReport = ui.tab === "promotions" ? campaigns : ui.tab === "trend" ? trend : report;
  const [selectedBranchDetail, setSelectedBranchDetail] =
    useState<BranchPlRow | null>(null);

  const scopedRows = useMemo(() => {
    const q = normalizeVi(ui.search.trim());
    const rows = branchRows.filter((row) => {
      if (ui.onlyUnprofitable && row.afterTaxProfit >= 0) return false;
      if (
        q &&
        !normalizeVi(`${row.storeId} ${row.storeName}`).includes(q)
      ) {
        return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      if (ui.sortBy === "profit-desc") return b.afterTaxProfit - a.afterTaxProfit;
      if (ui.sortBy === "profit-asc") return a.afterTaxProfit - b.afterTaxProfit;
      if (ui.sortBy === "revenue-desc") return b.revenue - a.revenue;
      if (ui.sortBy === "revenue-asc") return a.revenue - b.revenue;
      if (ui.sortBy === "name-desc") return b.storeId.localeCompare(a.storeId);
      return a.storeId.localeCompare(b.storeId);
    });
    return rows;
  }, [branchRows, ui.onlyUnprofitable, ui.search, ui.sortBy]);

  const unprofitableList = branchRows.filter(row => row.afterTaxProfit < 0);
  const filteredPromotions = useMemo(() => {
    const q = normalizeVi(ui.search.trim());
    return (campaigns.data?.rows ?? []).filter(({ promotion: p }) =>
      normalizeVi(`${p.code} ${p.name} ${p.scopeLabel}`).includes(q)
    ).map(({ promotion: p, ...row }) => ({
      id: p.id, name: p.name, code: p.code, branchScopeLabel: p.scopeLabel,
      period: formatDate(p.startsOn) + " – " + formatDate(p.endsOn),
      usageCount: row.uses, campaignRevenue: row.ordersGrossSalesVnd,
      discountCost: row.discountVnd, cogsCost: row.estimatedCogsVnd, taxAmount: row.estimatedTaxVnd,
      afterTaxProfit: row.afterTaxProfitVnd, returnPercent: row.returnOnDiscountPercent,
    }));
  }, [campaigns.data, ui.search]);

  const trendSeries = useMemo(() => {
    const rows = trend.data?.rows ?? [];
    return {
      labels: rows.map(row => row.month.split("-").reverse().join("/")),
      series: [
        { label: "Doanh thu", data: rows.map(row => row.grossSalesVnd / 1e6), color: "#0ea5e9" },
        { label: "Tổng chi phí", data: rows.map(row => row.totalCostVnd / 1e6), color: "#64748b" },
        { label: "Lợi nhuận sau thuế", data: rows.map(row => row.afterTaxProfitVnd / 1e6), color: "#10b981" },
      ],
    };
  }, [trend.data]);

  function exportTab() {
    if (ui.tab === "promotions") return exportCsv("promotions", campaignPeriod);
    return exportCsv("profit-loss", ui.tab === "trend" ? trendPeriod : period);
  }

  return (
    <div>
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Kết quả kinh doanh &amp; Lợi nhuận sau thuế</h1>
          <p className="page-subtitle">
            Báo cáo P&amp;L sau thuế chuẩn hóa từng chi nhánh và đánh giá hiệu quả từng chương trình khuyến mãi.
          </p>
        </div>

        <div className="page-header-actions">
          <input type="month" aria-label="Tháng báo cáo" className="form-input w-auto" value={month}
            min="2026-01" max={today.slice(0, 7)} onChange={event => {
              if (event.target.value && event.target.validity.valid) {
                setMonth(event.target.value);
                setUi(p => ({ ...p, onlyUnprofitable: false }));
              }
            }} />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={exportTab} disabled={exporting || !selectedReport.data}
            title="Xuất toàn bộ dữ liệu của tab theo kỳ và chi nhánh, không giới hạn theo tìm kiếm trên bảng"
          >
            {ui.tab === "promotions" ? "Xuất CSV khuyến mãi" : "Xuất CSV P&L"}
          </button>
        </div>
      </div>

      {/* Scope Bar */}
      <PageFilter label="Phạm vi dữ liệu">
        <ScopeBadge
          branchScope={branchScope}
          value={activeBranch}
          onChange={(next) =>
            setUi((p) => ({ ...p, branch: next, onlyUnprofitable: false }))
          }
          stores={stores.map(b => ({ id: b.code, code: b.code, name: b.name }))}
          allLabel={`Toàn chuỗi (${stores.length} CN)`}
          info={<InfoTip
              title="Báo cáo tài chính & hiệu quả khuyến mãi"
          summary="Giá vốn dùng chi phí thực tế khi đủ dữ liệu, phần còn lại tính theo tỷ lệ ước tính. Thuế là ước tính. Tổng chi phí gồm giá vốn, phiếu đã duyệt, ưu đãi và hoàn tiền."
          />}
        />
      </PageFilter>

      <ReportStatus queries={[branches, report, campaigns, ...(ui.tab === "trend" ? [trend] : [])]} />
      {branches.data && !ready && <p role="alert">Không xác định được chi nhánh được phân công.</p>}
      <KpiStrip
        items={[
          {
            key: "rev",
            label: "Tổng doanh thu gộp",
            value: totals ? formatCurrency(totals.grossSalesVnd) : "—",
            subLabel: (activeBranch === "ALL" ? stores.length + " chi nhánh" : activeBranch) + (report.data?.partial ? " · Tháng chưa kết thúc" : ""),
            icon: "currency",
            tone: "primary",
          },
          {
            key: "cost",
            label: "Tổng chi phí",
            value: totals ? formatCurrency(totals.totalCostVnd) : "—",
            subLabel: totals?.refundedVnd != null ? `Đã gồm hoàn tiền ${formatCurrency(totals.refundedVnd)}` : "—",
            icon: "receipt",
            tone: "info",
          },
          {
            key: "tax",
            label: "Nghĩa vụ thuế",
            value: totals ? formatCurrency(totals.estimatedTaxVnd) : "—",
            subLabel: report.data ? `Thuế TNDN tạm tính ${report.data.estimates.taxPercent}%` : "—",
            icon: "balance",
            tone: "purple",
          },
          {
            key: "profit",
            label: "Lợi nhuận sau thuế",
            value: totals ? formatCurrency(totals.afterTaxProfitVnd) : "—",
            subLabel: !totals ? "—" : totals.afterTaxProfitVnd === 0 ? "Cân bằng" : totals.afterTaxProfitVnd > 0 ? "Hoạt động có lãi" : "Cần tối ưu chi phí",
            icon: "document-check",
            tone: (totals?.afterTaxProfitVnd ?? 0) >= 0 ? "success" : "warning",
            valueTone: (totals?.afterTaxProfitVnd ?? 0) >= 0 ? "success" : "warning",
          },
        ]}
      />

      {/* Compact 1-Line Break-even Notice (replaces old loud red alert card) */}
      {unprofitableList.length > 0 && ui.tab === "branches" && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 mb-4 flex flex-wrap items-center justify-between gap-2 text-xs border-l-4 border-l-amber-500">
          <div className="text-[var(--text)]">
            <span className="font-semibold text-[var(--heading-color)]">
              Chi nhánh lỗ trong kỳ:
            </span>{" "}
            {unprofitableList.map((r, i) => (
              <span key={r.storeId}>
                {i > 0 && " · "}
                <strong>{r.storeId}</strong>{" "}
                <span className="text-rose-600 dark:text-rose-400 tabular-nums font-medium">
                  ({formatCurrency(r.afterTaxProfit)})
                </span>
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              setUi((p) => ({
                ...p,
                onlyUnprofitable: !p.onlyUnprofitable,
              }))
            }
            className="text-xs font-medium text-sky-600 hover:underline"
          >
            {ui.onlyUnprofitable ? "Hiện tất cả chi nhánh" : "Lọc nhóm cần tối ưu"}
          </button>
        </div>
      )}

      {/* Segmented Tabs + FilterBar */}
      <FilterBar
        className="report-tab-filters"
        search={ui.search}
        onSearchChange={(next) => setUi((p) => ({ ...p, search: next }))}
        searchPlaceholder={
          ui.tab === "promotions"
            ? "Tìm mã hoặc tên chương trình khuyến mãi..."
            : "Tìm mã hoặc tên chi nhánh..."
        }
        density={ui.density}
        onToggleDensity={() =>
          setUi((p) => ({
            ...p,
            density: p.density === "compact" ? "normal" : "compact",
          }))
        }
        filters={
          <PageFilterField label="Loại báo cáo" wide>
            <SegmentedControl<PlTab>
              ariaLabel="Loại báo cáo"
              value={ui.tab}
              onChange={(next) => setUi((p) => ({ ...p, tab: next, search: "" }))}
              options={[
                { value: "branches", label: "P&L Chi nhánh", badge: scopedRows.length },
                {
                  value: "promotions",
                  label: "Kết quả Khuyến mãi",
                  badge: filteredPromotions.length,
                },
                { value: "trend", label: "Xu hướng 6 tháng" },
              ]}
            />
          </PageFilterField>
        }
        sortMenu={
          ui.tab === "branches" ? (
            <SortMenu
              options={SORT_OPTIONS}
              value={ui.sortBy}
              onChange={(next) => setUi((p) => ({ ...p, sortBy: next }))}
            />
          ) : undefined
        }
      />

      {/* TAB 1: BRANCH P&L TABLE */}
      {ui.tab === "branches" && report.data && (
        <section className="card p-0 overflow-hidden">
          {scopedRows.length === 0 ? (
            <EmptyState
              title="Không có dữ liệu chi nhánh phù hợp bộ lọc."
              actionLabel="Xóa lọc"
              onAction={() =>
                setUi((p) => ({
                  ...p,
                  search: "",
                  onlyUnprofitable: false,
                }))
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table
                className={`data-table ${ui.density === "compact" ? "text-xs" : ""}`}
              >
                <thead>
                  <tr>
                    <SortableTh
                      label="Chi nhánh"
                      fieldHint="storeId"
                      ascKey="name-asc"
                      descKey="name-desc"
                      currentSort={ui.sortBy}
                      onSort={(next) =>
                        setUi((p) => ({ ...p, sortBy: next as PlSortKey }))
                      }
                    />
                    <SortableTh
                      label="Doanh thu"
                      fieldHint="revenue"
                      ascKey="revenue-asc"
                      descKey="revenue-desc"
                      currentSort={ui.sortBy}
                      onSort={(next) =>
                        setUi((p) => ({ ...p, sortBy: next as PlSortKey }))
                      }
                      align="right"
                    />
                    <th className="text-right">Tổng chi phí</th>
                    <th className="text-right">Trước thuế</th>
                    <th className="text-right">Thuế</th>
                    <SortableTh
                      label="Lợi nhuận sau thuế"
                      fieldHint="afterTaxProfit"
                      ascKey="profit-asc"
                      descKey="profit-desc"
                      currentSort={ui.sortBy}
                      onSort={(next) =>
                        setUi((p) => ({ ...p, sortBy: next as PlSortKey }))
                      }
                      align="right"
                    />
                    <th>Trạng thái</th>
                    <th className="text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {scopedRows.map((row) => {
                    const isPositive = row.afterTaxProfit >= 0;
                    return (
                      <tr
                        key={row.storeId}
                        className={
                          !isPositive ? "border-l-4 border-l-amber-500" : ""
                        }
                      >
                        <td>
                          <div className="font-semibold text-[var(--text)]">
                            {row.storeId} · {row.storeName}
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {formatNumber(row.orders)} đơn hoàn tất
                            {row.orders > 0 && !row.opexRent && !row.opexStaff && !row.opexUtils && " · Chưa có phiếu chi đã duyệt"}
                          </div>
                        </td>
                        <td className="text-right tabular-nums font-medium text-[var(--text)]">
                          {formatCurrency(row.revenue)}
                        </td>
                        <td className="text-right tabular-nums text-[var(--muted)]">
                          {formatCurrency(row.totalCost)}
                        </td>
                        <td className="text-right tabular-nums">
                          {formatCurrency(row.preTaxBalance)}
                        </td>
                        <td className="text-right tabular-nums text-[var(--muted)]">
                          {formatCurrency(row.taxAmount)}
                        </td>
                        <td className="text-right tabular-nums font-bold">
                          <span
                            className={
                              isPositive
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }
                          >
                            {formatCurrency(row.afterTaxProfit)}
                          </span>
                          <div className="text-[11px] font-normal text-[var(--muted)]">
                            Biên: {row.netMarginPct == null ? "—" : `${row.netMarginPct}%`}
                          </div>
                        </td>
                        <td>
                          <StatusPill
                            label={!row.orders && !row.totalCost ? "Chưa có số liệu" : isPositive ? "Đạt hòa vốn" : "Chưa hòa vốn"}
                            tone={isPositive ? "success" : "warning"}
                          />
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setSelectedBranchDetail(row)}
                          >
                            Cơ cấu chi phí
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: PROMOTION CAMPAIGN RESULTS */}
      {ui.tab === "promotions" && campaigns.data && (
        <section className="card p-0 overflow-hidden">
          {filteredPromotions.length === 0 ? (
            <EmptyState title="Chưa có chương trình khuyến mãi trong phạm vi chi nhánh này." />
          ) : (
            <div className="overflow-x-auto">
              <table
                className={`data-table ${ui.density === "compact" ? "text-xs" : ""}`}
              >
                <thead>
                  <tr>
                    <th>Chiến dịch Khuyến mãi</th>
                    <th>Phạm vi &amp; Lượt áp dụng</th>
                    <th className="text-right">Doanh thu tạo ra</th>
                    <th className="text-right">Chi phí giảm giá + Giá vốn</th>
                    <th className="text-right">Thuế</th>
                    <th className="text-right">Lợi nhuận sau thuế</th>
                    <th>Lãi sau thuế / giảm giá</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPromotions.map((pm) => {
                    const isPositive = pm.afterTaxProfit >= 0;
                    return (
                      <tr
                        key={pm.id}
                        className={
                          !isPositive ? "border-l-4 border-l-amber-500" : ""
                        }
                      >
                        <td>
                          <div className="font-mono text-[11px] text-[var(--muted)]">
                            {pm.code} · {pm.period}
                          </div>
                          <div className="font-semibold text-[var(--text)] mt-0.5">
                            {pm.name}
                          </div>
                        </td>
                        <td>
                          <div className="font-medium text-xs text-[var(--text)]">
                            {pm.branchScopeLabel}
                          </div>
                          <div className="text-[11px] text-[var(--muted)] tabular-nums">
                            Đã dùng: {formatNumber(pm.usageCount)} lượt
                          </div>
                        </td>
                        <td className="text-right tabular-nums font-medium">
                          {formatCurrency(pm.campaignRevenue)}
                        </td>
                        <td className="text-right tabular-nums text-[var(--muted)]">
                          <div>KM: {formatCurrency(pm.discountCost)}</div>
                          <div className="text-[11px]">
                            Vốn: {formatCurrency(pm.cogsCost)}
                          </div>
                        </td>
                        <td className="text-right tabular-nums text-[var(--muted)]">
                          {formatCurrency(pm.taxAmount)}
                        </td>
                        <td className="text-right tabular-nums font-bold">
                          <span
                            className={
                              isPositive
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }
                          >
                            {formatCurrency(pm.afterTaxProfit)}
                          </span>
                        </td>
                        <td>
                          <StatusPill label={pm.returnPercent == null ? "—" : `${formatNumber(pm.returnPercent)}%`} tone={isPositive ? "success" : "warning"} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: MULTI-MONTH TREND CHART */}
      {ui.tab === "trend" && trend.data && (
        <section className="card p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--heading-color)]">
                Xu hướng Doanh thu – Tổng chi phí – Lợi nhuận sau thuế (6 tháng)
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Phạm vi: {activeBranch === "ALL" ? `Toàn chuỗi (${stores.length} chi nhánh)` : activeBranch} · Đơn vị: Triệu đồng
              </p>
            </div>
          </div>
          <div className="h-[320px]">
            <TemplateChart
              labels={trendSeries.labels}
              series={trendSeries.series}
              unitSuffix="Tr.đ"
            />
          </div>
        </section>
      )}

      {/* DetailModal: Branch Cost Breakdown */}
      <DetailModal
        isOpen={!!selectedBranchDetail}
        onClose={() => setSelectedBranchDetail(null)}
        title={`Cơ cấu tài chính · ${selectedBranchDetail?.storeId ?? ""}`}
        subtitle={selectedBranchDetail?.storeName}
        footer={
          <div className="flex justify-end">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setSelectedBranchDetail(null)}
            >
              Đóng
            </button>
          </div>
        }
      >
        {selectedBranchDetail && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] divide-y divide-[var(--border)]">
              <div className="px-3 py-2 flex justify-between font-semibold">
                <span>Doanh thu gộp ({formatNumber(selectedBranchDetail.orders)} đơn)</span>
                <span className="tabular-nums">{formatCurrency(selectedBranchDetail.revenue)}</span>
              </div>
              <div className="px-3 py-2 flex justify-between text-[var(--muted)]">
                <span>Giá vốn nguyên vật liệu</span>
                <span className="tabular-nums">-{formatCurrency(selectedBranchDetail.cogs)}</span>
              </div>
              {selectedBranchDetail.refund > 0 && <div className="px-3 py-2 flex justify-between text-[var(--muted)]">
                <span>Hoàn tiền</span>
                <span className="tabular-nums">-{formatCurrency(selectedBranchDetail.refund)}</span>
              </div>}
              <div className="px-3 py-2 flex justify-between text-[var(--muted)]">
                <span>Chi phí mặt bằng</span>
                <span className="tabular-nums">-{formatCurrency(selectedBranchDetail.opexRent)}</span>
              </div>
              <div className="px-3 py-2 flex justify-between text-[var(--muted)]">
                <span>Quỹ lương nhân sự chi nhánh</span>
                <span className="tabular-nums">-{formatCurrency(selectedBranchDetail.opexStaff)}</span>
              </div>
              <div className="px-3 py-2 flex justify-between text-[var(--muted)]">
                <span>Điện nước, bao bì &amp; vận hành khác</span>
                <span className="tabular-nums">-{formatCurrency(selectedBranchDetail.opexUtils)}</span>
              </div>
              <div className="px-3 py-2 flex justify-between text-[var(--muted)]">
                <span>Ưu đãi hội viên và khuyến mãi</span>
                <span className="tabular-nums">-{formatCurrency(selectedBranchDetail.promoCost)}</span>
              </div>
              <div className="px-3 py-2 flex justify-between font-medium">
                <span>Cân đối trước thuế</span>
                <span className="tabular-nums">{formatCurrency(selectedBranchDetail.preTaxBalance)}</span>
              </div>
              <div className="px-3 py-2 flex justify-between text-[var(--muted)]">
                <span>Thuế TNDN tạm tính</span>
                <span className="tabular-nums">-{formatCurrency(selectedBranchDetail.taxAmount)}</span>
              </div>
              <div className="px-3 py-2.5 flex justify-between font-bold text-sm">
                <span>Lợi nhuận ròng sau thuế</span>
                <span
                  className={`tabular-nums ${selectedBranchDetail.afterTaxProfit >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                    }`}
                >
                  {formatCurrency(selectedBranchDetail.afterTaxProfit)}
                </span>
              </div>
            </div>
            {selectedBranchDetail.breakEven !== null && <p className="px-3 py-2">
              Doanh thu hòa vốn ước tính {formatCurrency(selectedBranchDetail.breakEven)} · Đạt {selectedBranchDetail.breakEvenPercent}%
            </p>}
          </div>
        )}
      </DetailModal>
    </div>
  );
}

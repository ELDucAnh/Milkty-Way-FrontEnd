import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useState } from "react";
import StatCard from "../../components/common/StatCard";
import Badge from "../../components/common/Badge";
import { getBackendBranchId } from "../../utils/backend-auth";
import { formatCurrency, formatNumber } from "../shared/formatters";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { percentLabel } from "../sales/useDashboardReports";
import { channelShares, salesPeriod, vietnamToday, type ProductReport, type SalesReport } from "./report-api";
import { reportBranches, ReportStatus, useCsvExport, useReport } from "./report-ui";

export default function SalesReportPage() {
  const branchScope = getBackendBranchId();
  const [selectedBranch, setSelectedBranch] = useState(branchScope ?? "");
  const [timeFilter, setTimeFilter] = useState("month");
  const branches = useInventoryQuery(reportBranches);
  const branchList = branches.data ?? [];
  const branchName = branchList.find(row => row.id === selectedBranch)?.code;
  const today = vietnamToday();
  const monthLabel = `Tháng ${today.slice(5, 7)}/${today.slice(0, 4)}`;
  const filters = { ...salesPeriod(timeFilter, today), branchId: selectedBranch };
  const groupBy = timeFilter === "month" ? "week" : timeFilter === "week" ? "day" : "hour";
  const trend = useReport<SalesReport>("sales", { ...filters, groupBy });
  const channels = useReport<SalesReport>("sales", { ...filters, groupBy: "channel" });
  const hours = useReport<SalesReport>("sales", { ...filters, groupBy: "hour" }, groupBy !== "hour");
  const products = useReport<ProductReport>("products", { ...filters, groupBy: "variant", sort: "-quantity", limit: 5 });
  const { exportCsv, exporting } = useCsvExport();
  const totals = trend.data?.totals;
  const change = trend.data?.changePercent.netSalesVnd;
  const shares = channelShares(channels.data?.rows ?? []);
  const leading = shares && shares.online > shares.offline ? "online" : "offline";
  const daily = (groupBy === "hour" ? trend : hours).data;
  // Six non-overlapping four-hour windows include the entire Vietnam business day.
  const windows = daily ? Array.from({ length: 6 }, (_, i) => {
    const rows = daily.rows.filter(row => Math.floor(Number(row.key) / 4) === i);
    return { time: `${4 * i}h–${4 * i + 4}h`, cups: rows.reduce((sum, row) => sum + row.drinkCount, 0) };
  }) : [];
  const peak = Math.max(0, ...windows.map(row => row.cups));
  const bars = (trend.data?.rows ?? []).map(row => ({
    label: groupBy === "hour" ? row.key + "h" : row.label,
    revenue: row.netSalesVnd, profit: row.grossProfitVnd,
  }));
  const maxVal = Math.max(1, ...bars.flatMap(row => [row.revenue, Math.abs(row.profit)]));
  const million = (value: number) => formatNumber(value / 1_000_000, 3);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/reports" />
          <h1 className="page-title">Báo Cáo Phân Tích Doanh Thu Chuỗi</h1>
          <p className="page-subtitle">
            Phân tích doanh thu theo chi nhánh, khung giờ cao điểm, kênh bán và món đồ uống bán chạy.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={exporting || !trend.data}
            onClick={() => exportCsv("sales", { ...filters, groupBy })}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Xuất CSV
          </button>
        </div>
      </div>
      <PageFilter label="Bộ lọc báo cáo doanh thu">
        <PageFilterField label="Chi nhánh" htmlFor="sales-report-branch">
          <PageFilterSelect
            key={`branch-${branchList.length}-${branches.loading ? "loading" : "ready"}`}
            id="sales-report-branch"
            aria-label="Chi nhánh báo cáo" disabled={!!branchScope || branches.loading}
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
          >
            {!branchScope && (
              <option value="">
                {branches.loading ? "Toàn chuỗi" : `Toàn chuỗi (${branchList.length} Chi Nhánh)`}
              </option>
            )}
            {branchList.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </PageFilterSelect>
        </PageFilterField>
        <PageFilterField label="Khoảng thời gian" wide>
          <div className="page-filter-actions">
            <button
            type="button"
            className={`btn ${timeFilter === "day" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setTimeFilter("day")}
          >
            Theo Ngày
          </button>
<button
            type="button"
            className={`btn ${timeFilter === "week" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setTimeFilter("week")}
          >
            Theo Tuần
          </button>
<button
            type="button"
            className={`btn ${timeFilter === "month" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setTimeFilter("month")}
          >
            {monthLabel}
          </button>
          </div>
        </PageFilterField>
      </PageFilter>

      <ReportStatus queries={[branches, trend, channels, products, ...(groupBy === "hour" ? [] : [hours])]} />
      <section aria-label="Thống kê doanh thu">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <StatCard
            label="Tổng Doanh Thu Bán Hàng"
            value={totals ? formatCurrency(totals.netSalesVnd) : "—"}
            subLabel={[change == null ? "Chưa có kỳ so sánh" : percentLabel(change) + " so với kỳ trước",
              totals && `Hoàn ${formatCurrency(totals.refundedVnd)}`].filter(Boolean).join(" · ")}
            tone="primary"
            trend={!change ? undefined : change > 0 ? "up" : "down"}
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="12" y1="1" x2="12" y2="23" />
                <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
              </svg>
            }
          />
          <StatCard
            label="Tổng Số Ly Phục Vụ"
            value={totals ? formatNumber(totals.drinkCount) + " ly" : "—"}
            valueClassName="text-[var(--primary)]"
            subLabel={totals && `Trung bình ${formatNumber(totals.drinksPerDay)} ly/ngày`}
            tone="info"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 8h1a4 4 0 010 8h-1" />
                <path d="M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z" />
                <line x1="6" y1="1" x2="6" y2="4" />
                <line x1="10" y1="1" x2="10" y2="4" />
                <line x1="14" y1="1" x2="14" y2="4" />
              </svg>
            }
          />
          <StatCard
            label="Giá Trị Đơn Trung Bình (AOV)"
            value={totals ? formatCurrency(totals.averageOrderVnd) : "—"}
            subLabel={totals && formatNumber(totals.drinksPerOrder) + " ly / đơn"}
            tone="purple"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6" />
              </svg>
            }
          />
          <StatCard
            label="Ưu Đãi Hội Viên &amp; Voucher"
            value={totals ? formatCurrency(totals.discountVnd) : "—"}
            valueClassName="text-[var(--warning)]"
            subLabel={totals && `Tỷ lệ chiết khấu ${formatNumber(totals.discountRatePercent)}%`}
            tone="warning"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            }
          />
        </div>
      </section>

      {/* Charts Row 1: Trend & Kênh Bán */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Doanh thu theo tuần */}
        <div className="card lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-[15px] font-bold text-[var(--text)] mb-0">
              Biểu Đồ Doanh Thu &amp; Lợi Nhuận Gộp ({timeFilter === "day" ? "Hôm Nay" : timeFilter === "week" ? "Tuần Này" : monthLabel})
            </h3>
            <span className="badge badge-info">{branchName ?? (selectedBranch ? "—" : `${branchList.length} Chi Nhánh`)}</span>
          </div>
          {/* Visual SVG Trend Graph */}
          <div className="h-[250px] flex flex-col justify-end overflow-x-auto">
            <div className="flex items-end justify-between h-[200px] gap-6 px-4 pt-4 border-b border-[var(--border)]"
              style={{ minWidth: bars.length * 105 }}>
              {bars.map((item) => {
                return (
                  <div key={item.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                    <div className="flex items-end gap-2 w-full justify-center h-full">
                      {/* Revenue Bar */}
                      <div
                        className="w-10 rounded-t-lg bg-[#22B573] hover:opacity-90 transition-all flex flex-col justify-between py-1 items-center text-[10px] text-white font-bold"
                        style={{ height: `${(item.revenue / maxVal) * 100}%`, padding: 0 }}
                        title={`Doanh thu: ${formatCurrency(item.revenue)}`}
                      >
                        <span>{item.revenue > 0 && million(item.revenue)}</span>
                      </div>
                      {/* Profit Bar */}
                      <div
                        className="w-8 rounded-t-lg bg-[#3B82F6] hover:opacity-90 transition-all flex flex-col justify-between py-1 items-center text-[10px] text-white font-bold"
                        style={{ height: `${(Math.abs(item.profit) / maxVal) * 100}%`, padding: 0,
                          backgroundColor: item.profit < 0 ? "var(--danger)" : undefined }}
                        title={`Lợi nhuận gộp: ${formatCurrency(item.profit)}`}
                      >
                        <span>{item.profit !== 0 && million(item.profit)}</span>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-[var(--muted)] text-center">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-center gap-6 mt-3 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[var(--text)]">
                <span className="w-3 h-3 rounded bg-[#22B573]"></span> Doanh Thu (Tr. VNĐ)
              </span>
              <span className="flex items-center gap-1.5 font-medium text-[var(--text)]">
                <span className="w-3 h-3 rounded bg-[#3B82F6]"></span> Lợi Nhuận Gộp Ước Tính (Tr. VNĐ)
              </span>
            </div>
          </div>
        </div>

        {/* Tỷ Trọng Kênh Bán */}
        <div className="card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[15px] font-bold text-[var(--text)] mb-0">Tỷ Trọng Kênh Bán</h3>
              <span className="text-xs text-[var(--muted)]">Doanh thu thuần</span>
            </div>
            <div className="h-[180px] flex items-center justify-center">
              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full -rotate-90" aria-hidden="true">
                  <circle cx="50" cy="50" r="45" stroke={shares ? "#3B82F6" : "var(--border)"} strokeWidth="8" fill="none" />
                  {shares && <circle cx="50" cy="50" r="45" stroke="#22B573" strokeWidth="8" fill="none"
                    pathLength="100" strokeDasharray={`${shares.offline} ${shares.online}`} />}
                </svg>
                <div className="text-center">
                  <div className="text-2xl font-black text-[var(--text)]">{shares ? formatNumber(shares[leading]) + "%" : "—"}</div>
                  <div className="text-xs text-[var(--muted)]">
                    {shares ? (leading === "online" ? "Online" : "Offline") : channels.loading ? "Đang tải…" : "Chưa có tỷ trọng"}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="space-y-1.5 border-t border-[var(--border)] pt-3 mt-3 text-xs">
            {(["offline", "online"] as const).map(key => (
              <div className="flex justify-between" key={key}>
                <span className="flex items-center gap-2 font-semibold">
                  <span className={`w-2.5 h-2.5 rounded-full ${key === "offline" ? "bg-[#22B573]" : "bg-[#3B82F6]"}`} />
                  {key === "online" ? "Online" : "Offline"}
                </span>
                <span className="font-bold">{shares ? formatNumber(shares[key]) + "%" : "—"}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Khung giờ cao điểm & Top món */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Khung giờ cao điểm */}
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <h3 className="card-title">Phân Bổ Số Ly Theo Khung Giờ (Giờ Vàng)</h3>
            <span className="text-xs text-[var(--muted)]">Đỉnh: {peak ? windows.filter(h => h.cups === peak).map(h => h.time).join(", ") : "—"}</span>
          </div>
          <div className="h-[230px] flex flex-col justify-end pt-4">
            <div className="flex items-end justify-between h-[180px] gap-2 px-2 border-b border-[var(--border)]">
              {windows.map((h) => {
                const color = h.cups === peak ? "bg-[#22B573]" : "bg-emerald-300";
                return (
                  <div key={h.time} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <div
                      className={`w-full rounded-t-md ${color} hover:opacity-90 transition-all flex items-start justify-center pt-1 text-[10px] font-bold text-white`}
                      style={{ height: `${(h.cups / Math.max(1, peak)) * 100}%`, padding: 0 }}
                      title={`${h.time}: ${h.cups} ly`}
                    >
                      <span>{h.cups > 0 && h.cups}</span>
                    </div>
                    <span className="text-[10px] text-[var(--muted)] text-center leading-tight">
                      {h.time}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Top Món Bán Chạy */}
        <div className="card p-0 overflow-hidden self-start">
          <div className="py-3 px-5 border-b border-[var(--border)] flex items-center justify-between">
            <h3 className="card-title text-[15px] mb-0">
              Top 5 Món Bán Chạy Nhất {selectedBranch ? `(${branchName ?? "—"})` : "Toàn Chuỗi"}
            </h3>
            <span className="text-xs font-semibold text-[var(--primary)]">
              {timeFilter === "day" ? "Hôm nay" : timeFilter === "week" ? "Tuần này" : monthLabel}
            </span>
            <button type="button" className="btn btn-secondary btn-sm" disabled={exporting || !products.data}
              onClick={() => exportCsv("products", { ...filters, groupBy: "variant", sort: "-quantity" })}>Xuất CSV món</button>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tên Món Đồ Uống</th>
                  <th>Nhóm Món</th>
                  <th className="text-center">Số Ly Đã Bán</th>
                  <th className="text-right">Doanh Thu Thuần</th>
                  <th className="text-center">Xu Hướng</th>
                </tr>
              </thead>
              <tbody>
                {products.data?.rows.length === 0 && <tr><td colSpan={5} className="text-center py-6 text-[var(--muted)]">Chưa có món bán trong kỳ.</td></tr>}
                {products.data?.rows.map(item => (
                  <tr key={item.variantId}>
                    <td className="font-bold text-[var(--text)]">{item.label}</td>
                    <td>
                      <Badge variant={item.category?.code === "milk-tea" ? "success" : "info"}>{item.category?.name ?? "—"}</Badge>
                    </td>
                    <td className="text-center font-bold text-[var(--primary)]">
                      {item.quantity.toLocaleString("vi-VN")} ly
                    </td>
                    <td className="text-right font-extrabold" title={item.refundedVnd == null ? undefined : `Đã trừ tiền hoàn ${formatCurrency(item.refundedVnd)}`}>
                      {item.netSalesVnd.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="text-center font-bold" style={{ color: item.trend?.quantityPercent == null ? "var(--muted)" : item.trend.quantityPercent < 0 ? "var(--danger)" : "var(--primary)" }}>
                      {percentLabel(item.trend?.quantityPercent ?? null)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}


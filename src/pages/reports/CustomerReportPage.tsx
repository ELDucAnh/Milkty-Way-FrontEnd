import { useState } from "react";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import Modal from "../../components/common/Modal";
import RowActions from "../../components/common/RowActions";
import StatCard from "../../components/common/StatCard";
import Badge from "../../components/common/Badge";
import { DetailModal } from "../../components/shared/ui-kit";
import { getBackendBranchId } from "../../utils/backend-auth";
import { formatNumber } from "../shared/formatters";
import { canOperate } from "../shared/operations-api";
import LoyaltyHistoryTable from "../sales/LoyaltyHistoryTable";
import { salesPeriod, shiftMonth, vietnamToday, type CustomerReport } from "./report-api";
import { ReportStatus, useCsvExport, useReport } from "./report-ui";

const tierLabels = {
  BRONZE: ["Thành viên", "gray", "#64748b"],
  SILVER: ["Bạc", "info", "#3b82f6"],
  GOLD: ["Vàng", "warning", "#f59e0b"],
  VIP: ["VIP", "purple", "#9333ea"],
} as const;

export default function CustomerReportPage() {
  const canReadHistory = canOperate("members.read");
  const [historyCustomer, setHistoryCustomer] = useState<CustomerReport["topCustomers"][number] | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<CustomerReport["topCustomers"][number] | null>(null);
  const today = vietnamToday();
  const branchId = getBackendBranchId() ?? "";
  const scope = { branchId, ...salesPeriod("month", today) };
  const year = { ...scope, from: shiftMonth(today.slice(0, 7), -11) + "-01" };
  const monthly = useReport<CustomerReport>("customers", { ...scope, limit: 1 });
  const ranking = useReport<CustomerReport>("customers", { ...year, limit: 20 });
  const { exportCsv, exporting } = useCsvExport();
  const summary = monthly.data?.summary;
  const vip = monthly.data?.vipGold;
  const weeks = monthly.data?.retentionByWeek ?? [];
  const tiers = monthly.data?.byTier.slice().reverse() ?? [];
  const memberCount = tiers.reduce((sum, row) => sum + row.members, 0);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/reports" />
          <h1 className="page-title">Báo Cáo Thành Viên &amp; Khách Hàng VIP</h1>
          <p className="page-subtitle">
            Thống kê phân hạng hội viên, tỷ lệ khách quay lại và hiệu quả chương trình ưu đãi.
          </p>
        </div>
        <div className="flex gap-2.5 flex-wrap items-center">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={exporting || !ranking.data}
            onClick={() => exportCsv("customers", { ...year, limit: 5000 })}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            Xuất CSV Loyalty
          </button>
        </div>
      </div>

      <ReportStatus queries={[monthly, ranking]} />
      <section aria-label="Thống kê hội viên">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
          <StatCard
            label="Tổng Số Thành Viên"
            value={summary ? formatNumber(summary.totalMembers) : "—"}
            subLabel={summary && `+${formatNumber(summary.newMembers)} mới trong tháng`}
            tone="info"
            trend={summary?.newMembers ? "up" : undefined}
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 00-3-3.87" />
                <path d="M16 3.13a4 4 0 010 7.75" />
              </svg>
            }
          />
          <StatCard
            label="Khách Hàng VIP &amp; Gold"
            value={vip ? `${formatNumber(vip.members)} (${formatNumber(vip.memberPercent)}%)` : "—"}
            valueClassName="text-[var(--warning)]"
            subLabel={vip && `Chiếm ${formatNumber(vip.revenueSharePercent)}% doanh thu tháng này`}
            tone="warning"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            }
          />
          <StatCard
            label="Tần Suất Ghé Quán"
            value={summary ? formatNumber(summary.visitsPerMonth) + " lần/tháng" : "—"}
            valueClassName="text-[var(--primary)]"
            subLabel={summary && `VIP và Vàng đạt ${formatNumber(summary.vipGoldVisitsPerMonth)} lần/tháng`}
            tone="primary"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 11-.57-8.38l5.67-5.67" />
              </svg>
            }
          />
        </div>
      </section>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Phân Bổ Hạng Thẻ */}
        <div className="card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[15px] font-bold text-[var(--text)] mb-0">
                Cơ Cấu 4 Hạng Thành Viên
              </h3>
              <Badge variant="info">MilktyWay Loyalty</Badge>
            </div>
            <div className="h-[200px] flex items-center justify-center">
              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full -rotate-90"
                  fill="none" strokeWidth="8" aria-hidden="true">
                  {!memberCount && <circle cx="50" cy="50" r="45" stroke="var(--border)" />}
                  {tiers.map((row, index) => {
                    if (!row.members) return null;
                    const start = tiers.slice(0, index).reduce((sum, tier) => sum + tier.members, 0);
                    return (
                      <circle key={row.tier} cx="50" cy="50" r="45" stroke={tierLabels[row.tier][2]}
                        pathLength={memberCount} strokeDashoffset={-start}
                        strokeDasharray={`${row.members} ${memberCount - row.members}`} />
                    );
                  })}
                </svg>
                <div className="text-center">
                  <div className="text-2xl font-black text-[var(--text)]">{summary ? formatNumber(summary.totalMembers) : "—"}</div>
                  <div className="text-[10px] text-[var(--muted)]">Hội viên chuỗi</div>
                </div>
              </div>
            </div>
          </div>
          <div className="space-y-1.5 border-t border-[var(--border)] pt-3 mt-3 text-xs">
            {tiers.map(row => (
              <div key={row.tier} className="flex justify-between items-center">
                <span className="inline-flex items-center gap-2 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: tierLabels[row.tier][2] }} />
                  <Badge variant={tierLabels[row.tier][1]}>{tierLabels[row.tier][0]}</Badge>
                </span>
                <span className="font-bold">{formatNumber(row.memberPercent)}% ({formatNumber(row.members)})</span>
              </div>
            ))}
          </div>
        </div>

        {/* Tần suất quay lại theo tuần */}
        <div className="card lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-[15px] font-bold text-[var(--text)] mb-0">
              Tỷ Lệ Khách Hàng Quay Lại (Retention Rate) Theo Tuần
            </h3>
            <Badge variant="success">Mục tiêu &gt; 65%</Badge>
          </div>
          <div className="h-[250px] flex flex-col justify-end pt-4">
            <div className="flex items-end justify-between h-[200px] gap-6 px-4 border-b border-[var(--border)]">
              {weeks.map((item) => (
                <div key={item.week} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <div
                    className="w-16 rounded-t-lg bg-[#22B573] hover:opacity-90 transition-all flex items-start justify-center text-xs font-bold text-white"
                    style={{ height: `${item.ratePercent}%`, width: "min(100%, 4rem)" }}
                  >
                    <span>{item.ratePercent > 0 && formatNumber(item.ratePercent) + "%"}</span>
                  </div>
                  <span className="text-xs font-semibold text-[var(--muted)]">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Top Loyalty Customers Table */}
      <section aria-label="Khách hàng thân thiết">
        <div className="card p-0 overflow-hidden">
          <div className="py-3 px-5 border-b border-[var(--border)] flex items-center justify-between">
            <h3 className="text-[15px] font-bold text-[var(--text)] mb-0">
              Top Hội Viên Thân Thiết Có Doanh Số Cao Nhất (12 Tháng Qua)
            </h3>
            <span className="text-xs text-[var(--muted)]">
              {year.from.split("-").reverse().join("/")} – {today.split("-").reverse().join("/")}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Khách Hàng</th>
                  <th>Hạng Thẻ</th>
                  <th className="text-right">Chi Tiêu 12T</th>
                  <th className="text-center">Số Lần Mua</th>
                  <th className="text-right">Điểm Khả Dụng</th>
                  <th className="!text-center whitespace-nowrap">Thao Tác</th>
                </tr>
              </thead>
              <tbody>
                {ranking.data?.topCustomers.length === 0 && <tr><td colSpan={6} className="text-center py-6 text-[var(--muted)]">Chưa có hội viên mua hàng trong kỳ.</td></tr>}
                {ranking.data?.topCustomers.map(c => (
                  <tr key={c.customerId}>
                    <td>
                      <button
                        type="button"
                        className="font-bold text-[var(--primary)] hover:underline text-left"
                        onClick={() => setDetailCustomer(c)}
                      >
                        {c.name || c.phone}
                      </button>
                      <div className="font-mono text-xs text-[var(--muted)]">{c.phone}</div>
                    </td>
                    <td>
                      <Badge variant={tierLabels[c.tier][1]}>{tierLabels[c.tier][0]}</Badge>
                    </td>
                    <td className="text-right font-bold text-[var(--primary)] tabular-nums">
                      {c.netSalesVnd.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="text-center font-semibold tabular-nums">{c.orderCount} đơn</td>
                    <td className="text-right font-semibold text-amber-600 tabular-nums">
                      {c.points.toLocaleString("vi-VN")} pts
                    </td>
                    <td className="text-center">
                      <RowActions
                        label={`Thao tác ${c.name || c.phone}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                      >
                        <button
                          type="button"
                          className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)]"
                          onClick={() => setDetailCustomer(c)}
                        >
                          Xem chi tiết
                        </button>
                        {canReadHistory && (
                          <button
                            type="button"
                            className="w-full rounded-lg px-2.5 py-2 text-left font-medium text-[var(--primary)] hover:bg-[var(--background)]"
                            onClick={() => setHistoryCustomer(c)}
                          >
                            Lịch sử tích điểm
                          </button>
                        )}
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      {detailCustomer && (
        <DetailModal
          isOpen
          onClose={() => setDetailCustomer(null)}
          title={`Chi tiết hội viên · ${detailCustomer.name || detailCustomer.phone}`}
          subtitle={detailCustomer.phone}
          badge={<Badge variant={tierLabels[detailCustomer.tier][1]}>{tierLabels[detailCustomer.tier][0]}</Badge>}
          size="md"
          footer={
            <div className="flex justify-end gap-2">
              {canReadHistory && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const target = detailCustomer;
                    setDetailCustomer(null);
                    setHistoryCustomer(target);
                  }}
                >
                  Lịch sử tích điểm
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={() => setDetailCustomer(null)}>
                Đóng
              </button>
            </div>
          }
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-[var(--muted)]">Tổng chi tiêu 12 tháng</dt>
              <dd className="font-bold text-[var(--primary)] tabular-nums">{detailCustomer.netSalesVnd.toLocaleString("vi-VN")} ₫</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--muted)]">Số lần mua</dt>
              <dd className="font-semibold">{detailCustomer.orderCount} đơn</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--muted)]">Điểm khả dụng</dt>
              <dd className="font-semibold text-amber-600">{detailCustomer.points.toLocaleString("vi-VN")} pts</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--muted)]">Chi nhánh hay ghé</dt>
              <dd>{detailCustomer.favoriteBranch ? `${detailCustomer.favoriteBranch.code} — ${detailCustomer.favoriteBranch.name}` : "—"}</dd>
            </div>
          </dl>
        </DetailModal>
      )}
      {canReadHistory && historyCustomer && (
        <Modal
          open
          size="xl"
          title={`Lịch sử tích điểm · ${historyCustomer.name || historyCustomer.phone}`}
          onClose={() => setHistoryCustomer(null)}
        >
          <LoyaltyHistoryTable customerId={historyCustomer.customerId} />
        </Modal>
      )}
    </div>
  );
}


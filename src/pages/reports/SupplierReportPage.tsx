import { useState } from "react";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import RowActions from "../../components/common/RowActions";
import StatCard from "../../components/common/StatCard";
import Badge from "../../components/common/Badge";
import { DetailModal } from "../../components/shared/ui-kit";
import { useWarehouseReport, WarehouseReportFilter } from "./inventory-report-ui";
import { ReportStatus } from "./report-ui";
import { supplierScores, scoreSummary, numberText } from "./inventory-report-api";

export default function SupplierReportPage() {
  const { period, setPeriod, periodError, query, warehouses } = useWarehouseReport(supplierScores);
  const rows = query.data ?? [];
  const [selected, setSelected] = useState<(typeof rows)[number] | null>(null);
  const stats = scoreSummary(rows);

  return (
    <div className="warehouse-report space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/reports" />
          <h1 className="page-title">Bảng Đánh Giá Hiệu Suất Nhà Cung Cấp (Scorecard)</h1>
          <p className="page-subtitle">
            Đánh giá chất lượng cung ứng, tỷ lệ giao hàng đúng hẹn và tuân thủ tiêu chuẩn.
          </p>
        </div>
        <div className="flex gap-2.5 flex-wrap">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!query.data?.length || !warehouses.data}
            onClick={() => window.print()}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Xuất PDF Scorecard
          </button>
        </div>
      </div>
      <WarehouseReportFilter period={period} onChange={setPeriod} warehouses={warehouses.data ?? []} error={periodError} />
      <ReportStatus queries={[query, warehouses]} />
      {query.data && warehouses.data && (
        <>
          {/* KPI Summary Cards */}
          <section aria-label="Thống kê nhà cung cấp">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
              <StatCard
                label="Tỷ Lệ Giao Đúng Hạn"
                value={numberText(stats.onTime, "%")}
                valueClassName="text-[var(--primary)]"
                subLabel={stats.deliveries + " lượt giao trong kỳ"}
                tone="primary"

                icon={
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="1" y="3" width="15" height="13" />
                    <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                    <circle cx="5.5" cy="18.5" r="2.5" />
                    <circle cx="18.5" cy="18.5" r="2.5" />
                  </svg>
                }
              />
              <StatCard
                label="Tỷ Lệ Đạt Kiểm Nhận"
                value={numberText(stats.quality, "%")}
                valueClassName="text-[var(--primary)]"
                subLabel={stats.unknown + " dòng chưa đánh giá"}
                tone="success"

                icon={
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                }
              />
              <StatCard
                label="Thời Gian Giao Trung Bình"
                value={numberText(stats.lead, " ngày")}
                subLabel="Từ ngày đặt đến ngày nhận"
                tone="info"
                icon={
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                }
              />
              <StatCard
                label="Đối Tác Đang Cung Ứng"
                value={stats.active + " đơn vị"}
                subLabel={stats.graded + " nhà cung cấp hạng A+ hoặc A"}
                tone="purple"
                icon={
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 00-3-3.87" />
                    <path d="M16 3.13a4 4 0 010 7.75" />
                  </svg>
                }
              />
            </div>
          </section>

          {/* Scorecard Table */}
          <section aria-label="Bảng chấm điểm chi tiết đối tác">
            <div className="card p-0 overflow-hidden">
              <div className="py-3 px-5 border-b border-[var(--border)] flex items-center justify-between">
                <h3 className="text-[15px] font-bold text-[var(--text)] mb-0">
                  Bảng Tổng Hợp Chấm Điểm Nhà Cung Cấp F&amp;B
                </h3>
                <span className="text-xs text-[var(--muted)]">
                  Đúng hẹn 30% · Chất lượng 70% · Thiếu dữ liệu kiểm nhận sẽ chưa xếp hạng
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Nhà Cung Cấp</th>
                      <th className="text-center">Lượt Giao</th>
                      <th className="text-center">Đúng Hẹn (%)</th>
                      <th className="text-center">Điểm Đánh Giá</th>
                      <th className="text-center">Xếp Hạng</th>
                      <th className="!text-center report-controls whitespace-nowrap">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!rows.length && (
                      <tr>
                        <td colSpan={6} className="text-center py-6 text-[var(--muted)]">Không có nhà cung cấp trong phạm vi này.</td>
                      </tr>
                    )}
                    {rows.map((sc) => (
                      <tr key={sc.supplierId}>
                        <td>
                          <button
                            type="button"
                            className="font-bold text-[var(--primary)] hover:underline text-left"
                            onClick={() => setSelected(sc)}
                          >
                            {sc.name}
                          </button>
                          <div className="text-xs text-[var(--muted)]">{sc.code} · {sc.category}</div>
                        </td>
                        <td className="text-center font-bold tabular-nums">{sc.deliveryCount}</td>
                        <td className="text-center font-bold text-emerald-600 tabular-nums">
                          {numberText(sc.onTimeRate, "%")}
                        </td>
                        <td className="text-center font-extrabold text-[var(--primary)] tabular-nums">
                          <div>{numberText(sc.score, " / 100")}</div>
                          <div className="text-[11px] font-normal text-[var(--muted)]">QC: {numberText(sc.qualityPassRate, "%")}</div>
                        </td>
                        <td className="text-center">
                          <Badge
                            variant={
                              sc.tier === "A+"
                                ? "success"
                                : sc.tier === "A"
                                  ? "info"
                                  : sc.tier === "C"
                                    ? "danger"
                                    : sc.tier
                                      ? "warning"
                                      : "gray"
                            }
                          >
                            {sc.tier ?? "Chưa xếp hạng"}
                          </Badge>
                        </td>
                        <td className="text-center report-controls">
                          <RowActions
                            label={`Thao tác ${sc.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                          >
                            <button
                              type="button"
                              className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)]"
                              onClick={() => setSelected(sc)}
                            >
                              Xem chi tiết chấm điểm
                            </button>
                          </RowActions>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
          {selected && (
            <DetailModal
              isOpen
              onClose={() => setSelected(null)}
              title={`Chấm điểm nhà cung cấp · ${selected.name}`}
              subtitle={`${selected.code} · ${selected.category}`}
              badge={
                <Badge
                  variant={
                    selected.tier === "A+"
                      ? "success"
                      : selected.tier === "A"
                        ? "info"
                        : selected.tier
                          ? "warning"
                          : "gray"
                  }
                >
                  {selected.tier ?? "Chưa xếp hạng"}
                </Badge>
              }
              size="md"
              footer={
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn btn-secondary" onClick={() => setSelected(null)}>
                    Đóng
                  </button>
                </div>
              }
            >
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-[var(--muted)]">Điểm tổng hợp</dt>
                  <dd className="font-extrabold text-[var(--primary)] tabular-nums">{numberText(selected.score, " / 100")}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Lượt giao trong kỳ</dt>
                  <dd className="font-semibold">{selected.deliveryCount}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Tỷ lệ giao đúng hẹn (30%)</dt>
                  <dd className="font-semibold text-emerald-600">{numberText(selected.onTimeRate, "%")}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Tỷ lệ đạt kiểm nhận (70%)</dt>
                  <dd className="font-semibold">{numberText(selected.qualityPassRate, "%")}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Dòng đã đánh giá kiểm nhận</dt>
                  <dd>{selected.inspectedLines} dòng</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Dòng chưa đánh giá</dt>
                  <dd>{selected.unassessedLines} dòng</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Thời gian giao TB (Lead Time)</dt>
                  <dd>{numberText(selected.averageLeadTimeDays, " ngày")}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Tiêu chuẩn ATVSTP</dt>
                  <dd>{selected.foodSafetyStandard || "—"}</dd>
                </div>
              </dl>
            </DetailModal>
          )}
        </>
      )}
    </div>
  );
}

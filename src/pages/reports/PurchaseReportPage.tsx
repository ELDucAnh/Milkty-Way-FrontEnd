import { useEffect, useRef, useState } from "react";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import RowActions from "../../components/common/RowActions";
import StatCard from "../../components/common/StatCard";
import Badge from "../../components/common/Badge";
import { DetailModal } from "../../components/shared/ui-kit";
import { useWarehouseReport, WarehouseReportFilter } from "./inventory-report-ui";
import { ReportStatus } from "./report-ui";
import { useToast } from "../../components/common/useToast";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { stockError } from "../inventory/stock-api";
import { listSuppliers, money } from "../purchases/purchase-api";
import { purchaseDetail, purchaseReport, numberText } from "./inventory-report-api";
import { formatDate } from "../shared/formatters";

export default function PurchaseReportPage() {
  const { period, setPeriod, periodError, query, warehouses } = useWarehouseReport(purchaseReport);
  const suppliers = useInventoryQuery(listSuppliers, stockError);
  const toast = useToast();
  const data = query.data;
  const count = data?.orders.length ?? 0;
  const vendors = new Map(suppliers.data?.map((s) => [s.id, s]));
  const locations = new Map(warehouses.data?.map((w) => [w.id, w.name]));
  const ready = data && suppliers.data && warehouses.data;
  const pending = useRef<{ id: string } | null>(null);
  const [detail, setDetail] = useState<{
    order: Awaited<ReturnType<typeof purchaseDetail>>["order"];
    check: Awaited<ReturnType<typeof purchaseDetail>>["check"];
    documents: string;
    warehouseName: string;
    supplierName: string;
    category: string;
    foodSafety: string;
  } | null>(null);
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  useEffect(() => () => { pending.current = null; }, [data]);

  async function showDetail(id: string) {
    if (!data || pending.current?.id === id) return;
    const request = { id };
    pending.current = request;
    setDetailLoadingId(id);
    try {
      const { order, check } = await purchaseDetail(id);
      if (pending.current !== request) return;
      const documents = data.receipts.filter(r => r.purchaseOrderId === id).map(r => r.code).join(", ");
      const vendor = vendors.get(order.supplierId);
      setDetail({
        order,
        check,
        documents,
        warehouseName: locations.get(order.warehouseId) ?? order.warehouseId,
        supplierName: vendor?.name ?? order.supplierId,
        category: vendor?.category || "—",
        foodSafety: vendor?.foodSafetyStandard || "—",
      });
    } catch (error) {
      if (pending.current === request) toast.error(stockError(error));
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setDetailLoadingId(null);
      }
    }
  }
  return (
    <div className="warehouse-report space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/reports" />
          <h1 className="page-title">Báo Cáo Thu Mua &amp; Nhập Hàng F&amp;B</h1>
          <p className="page-subtitle">
            Tổng hợp chi phí thu mua nguyên vật liệu và quản lý công nợ nhà cung cấp.
          </p>
        </div>
        <div className="flex gap-2.5 flex-wrap items-center">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!ready || !count}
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
            Xuất Báo Cáo PDF
          </button>
        </div>
      </div>
      <WarehouseReportFilter period={period} onChange={setPeriod} warehouses={warehouses.data ?? []} error={periodError} />
      <ReportStatus queries={[query, suppliers, warehouses]} />
      {data && ready && (
        <>
          {data.mismatched && (
            <p role="alert">Số liệu tổng hợp và chi tiết đơn chưa khớp. Hãy áp dụng lại bộ lọc để tải mới.</p>
          )}
          {/* KPI Summary Cards */}
          <section aria-label="Thống kê nhập hàng">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
              <StatCard
                label="Tổng Chi Phí Mua Hàng"
                value={money(data.totals.total)}
                subLabel={
                  data.totals.orderCount + " đơn theo ngày đặt · Giảm trừ " + money(data.totals.creditVnd)
                }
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
                    <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <path d="M16 10a4 4 0 01-8 0" />
                  </svg>
                }
              />
              <StatCard
                label="Đã Thanh Toán"
                value={money(data.totals.paid)}
                valueClassName="text-[var(--primary)]"
                subLabel={"Thực trả sau hoàn · Đã hoàn " + money(data.totals.refundedVnd)}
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
                    <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                }
              />
              <StatCard
                label="Công Nợ Còn Lại"
                value={money(data.totals.debt)}
                valueClassName="text-[var(--warning)]"
                subLabel={"NCC còn phải hoàn " + money(data.totals.refundDueVnd)}
                tone="warning"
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
                label="Tỷ Lệ Đạt Chuẩn Nhập Kho"
                value={numberText(data.rate, "%")}
                valueClassName="text-emerald-600"
                subLabel={
                  data.qc.pass +
                  " đạt · " +
                  data.qc.hold +
                  " cách ly · " +
                  data.qc.unknown +
                  " chưa đánh giá theo ngày nhận"
                }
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
            </div>
          </section>

          {/* Purchases List Table */}
          <section aria-label="Lịch sử đơn nhập hàng gần đây">
            <div className="card p-0 overflow-hidden">
              <div className="py-3 px-5 border-b border-[var(--border)] flex items-center justify-between">
                <h3 className="text-[15px] font-bold text-[var(--text)] mb-0">
                  Danh Sách Đơn Đặt Hàng (PO) Trong Kỳ
                </h3>
              <span className="badge badge-gray">Theo dõi hóa đơn điện tử &amp; phiếu PO</span>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Mã PO &amp; Ngày đặt</th>
                      <th>Nhà Cung Cấp</th>
                      <th className="text-right">Tổng Tiền</th>
                      <th className="text-center">Thanh Toán</th>
                      <th className="text-center">ATVSTP</th>
                      <th className="!text-center report-controls whitespace-nowrap">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!count && (
                      <tr>
                        <td colSpan={6} className="text-center py-6 text-[var(--muted)]">Không có dữ liệu trong kỳ.</td>
                      </tr>
                    )}
                    {data.orders.map(po => {
                      const vendor = vendors.get(po.supplierId);
                      return (
                        <tr key={po.id}>
                          <td>
                            <button
                              type="button"
                              className="font-bold text-[var(--primary)] hover:underline text-left"
                              disabled={detailLoadingId === po.id}
                              onClick={() => void showDetail(po.id)}
                            >
                              {po.code}
                            </button>
                            <div className="text-xs text-[var(--muted)]">{formatDate(po.orderDate)}</div>
                          </td>
                          <td>
                            <div className="font-semibold text-[var(--text)]">
                              {vendor?.name ?? po.supplierId}
                            </div>
                            <div className="text-xs text-[var(--muted)]">{vendor?.category || "—"}</div>
                          </td>
                          <td className="text-right font-bold text-[var(--text)] tabular-nums">
                            {money(po.netTotalVnd)}
                          </td>
                          <td className="text-center">
                            <Badge
                              variant={
                                Number(po.debtVnd) || Number(po.refundDueVnd) ? "warning" : "success"
                              }
                            >
                              {Number(po.debtVnd)
                                ? "Nợ " + money(po.debtVnd)
                                : Number(po.refundDueVnd)
                                  ? "Cần hoàn " + money(po.refundDueVnd)
                                  : "Đã thanh toán"}
                            </Badge>
                          </td>
                          <td className="text-center">
                            <Badge variant="gray">
                              {vendor?.foodSafetyStandard || "—"}
                            </Badge>
                          </td>
                          <td className="text-center report-controls">
                            <RowActions
                              label={`Thao tác ${po.code}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                            >
                              <button
                                type="button"
                                className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)]"
                                disabled={detailLoadingId === po.id}
                                onClick={() => void showDetail(po.id)}
                              >
                                {detailLoadingId === po.id ? "Đang tải..." : "Xem chi tiết"}
                              </button>
                            </RowActions>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
          {detail && (
            <DetailModal
              isOpen
              onClose={() => setDetail(null)}
              title={`Hóa đơn PO · ${detail.order.code}`}
              subtitle={`${formatDate(detail.order.orderDate)} · ${detail.warehouseName}`}
              badge={
                <Badge variant={Number(detail.order.debtVnd) || Number(detail.order.refundDueVnd) ? "warning" : "success"}>
                  {Number(detail.order.debtVnd)
                    ? "Còn nợ " + money(detail.order.debtVnd)
                    : Number(detail.order.refundDueVnd)
                      ? "Cần hoàn " + money(detail.order.refundDueVnd)
                      : "Đã thanh toán"}
                </Badge>
              }
              size="md"
              footer={
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn btn-secondary" onClick={() => setDetail(null)}>
                    Đóng
                  </button>
                </div>
              }
            >
              {detail.check === "unavailable" && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  Chưa đối chiếu được phiếu trả hàng và tiền hoàn cho đơn PO này.
                </p>
              )}
              {detail.check === "mismatch" && (
                <p className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]">
                  Số liệu trả hàng và hoàn tiền chưa khớp. Hãy tải lại báo cáo để đối chiếu lại.
                </p>
              )}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-[var(--muted)]">Nhà cung cấp</dt>
                  <dd className="font-semibold">{detail.supplierName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Kho tiếp nhận</dt>
                  <dd className="font-medium">{detail.warehouseName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Nhóm nguyên liệu</dt>
                  <dd>{detail.category}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Tiêu chuẩn ATVSTP</dt>
                  <dd>{detail.foodSafety}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Tổng đơn</dt>
                  <dd className="font-bold tabular-nums">{money(detail.order.total)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Giảm trừ trả hàng</dt>
                  <dd className="font-semibold tabular-nums">{money(detail.order.creditVnd)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Giá trị sau giảm trừ</dt>
                  <dd className="font-bold tabular-nums">{money(detail.order.netTotalVnd)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">NCC đã hoàn</dt>
                  <dd className="font-semibold tabular-nums">{money(detail.order.refundedVnd)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Thực trả sau hoàn</dt>
                  <dd className="font-bold text-[var(--primary)] tabular-nums">{money(detail.order.netPaidVnd)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">Còn nợ NCC</dt>
                  <dd className="font-semibold tabular-nums">{money(detail.order.debtVnd)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--muted)]">NCC cần hoàn</dt>
                  <dd className="font-semibold tabular-nums">{money(detail.order.refundDueVnd)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-[var(--muted)]">Phiếu nhận trong kỳ</dt>
                  <dd className="font-mono text-xs">{detail.documents || "—"}</dd>
                </div>
              </dl>
            </DetailModal>
          )}
        </>
      )}
    </div>
  );
}

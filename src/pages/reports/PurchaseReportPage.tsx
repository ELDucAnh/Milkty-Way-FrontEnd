import { useEffect, useRef } from "react";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import StatCard from "../../components/common/StatCard";
import Badge from "../../components/common/Badge";
import { useWarehouseReport } from "./inventory-report-ui";
import { ReportStatus } from "./report-ui";
import { useToast } from "../../components/common/useToast";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { stockError } from "../inventory/stock-api";
import { listSuppliers, money } from "../purchases/purchase-api";
import { purchaseDetail, purchaseReport, numberText } from "./inventory-report-api";
import { formatDate } from "../shared/formatters";

export default function PurchaseReportPage() {
  const { query, warehouses } = useWarehouseReport(purchaseReport);
  const suppliers = useInventoryQuery(listSuppliers, stockError);
  const toast = useToast();
  const data = query.data;
  const count = data?.orders.length ?? 0;
  const vendors = new Map(suppliers.data?.map((s) => [s.id, s]));
  const locations = new Map(warehouses.data?.map((w) => [w.id, w.name]));
  const ready = data && suppliers.data && warehouses.data;
  const pending = useRef<{ id: string } | null>(null);
  useEffect(() => () => { pending.current = null; }, [data]);

  async function showDetail(id: string) {
    if (!data || pending.current?.id === id) return;
    const request = { id };
    pending.current = request;
    try {
      const { order, check } = await purchaseDetail(id);
      if (pending.current !== request) return;
      const documents = data.receipts.filter(r => r.purchaseOrderId === id).map(r => r.code).join(", ");
      const warning = check === "unavailable" ? " Chưa đối chiếu được phiếu trả và tiền hoàn."
        : check === "mismatch" ? " Số liệu trả hàng và hoàn tiền chưa khớp. Hãy tải lại báo cáo." : "";
      const notify = warning ? toast.warning : toast.info;
      notify(
        `Tổng đơn ${money(order.total)} · Đã trả ${money(order.netPaidVnd)} · Còn nợ ${money(order.debtVnd)}. Phiếu nhận trong kỳ: ${documents || "—"}${warning}`,
        { title: `Hóa Đơn PO · ${order.code}` },
      );
    } catch (error) {
      if (pending.current === request) toast.error(stockError(error));
    } finally {
      if (pending.current === request) pending.current = null;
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
                Lịch Sử Nhập Hàng Gần Đây (Theo Lô &amp; Hạn Dùng)
                </h3>
              <span className="badge badge-gray">Theo dõi hóa đơn điện tử &amp; phiếu PO</span>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                          <th>Mã Đơn PO</th>
                          <th>Ngày đặt</th>
                          <th>Nhà Cung Cấp</th>
                          <th>Kho Tiếp Nhận</th>
                          <th>Nhóm Nguyên Liệu</th>
                          <th className="text-right">Tổng Tiền (VNĐ)</th>
                          <th className="text-center">Thanh Toán</th>
                          <th className="text-center">ATVSTP</th>
                      <th className="text-center report-controls">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!count && (
                      <tr>
                        <td colSpan={9}>Không có dữ liệu trong kỳ.</td>
                      </tr>
                    )}
                    {data.orders.map(po => (
                      <tr key={po.id}>
                            <td className="font-bold text-[var(--primary)]">{po.code}</td>
                            <td>{formatDate(po.orderDate)}</td>
                            <td className="font-semibold text-[var(--text)]">
                              {vendors.get(po.supplierId)?.name ?? po.supplierId}
                            </td>
                            <td>{locations.get(po.warehouseId) ?? po.warehouseId}</td>
                            <td>{vendors.get(po.supplierId)?.category || "—"}</td>
                            <td className="text-right font-bold text-[var(--text)]">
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
                                {vendors.get(po.supplierId)?.foodSafetyStandard || "—"}
                              </Badge>
                            </td>
                            <td className="text-center report-controls">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => showDetail(po.id)}
                              >
                                Chi Tiết
                              </button>
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

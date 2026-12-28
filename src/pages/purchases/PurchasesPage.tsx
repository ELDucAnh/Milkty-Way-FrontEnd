import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import RowActions from "../../components/common/RowActions";
import PurchaseDetails from "./PurchaseDetails";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import StatCard from "../../components/common/StatCard";
import KpiIcon from "../shared/KpiIcon";
import { useInventoryQuery, InventoryError } from "../inventory/inventory-ui";
import { stockError } from "../inventory/stock-api";
import { vietnamToday as getTodayISO } from "../reports/report-api";
import { formatDate } from "../shared/formatters";
import {
  loadOrders,
  placeOrder,
  purchaseRights,
  statuses as STATUS_LABEL,
  usePurchaseAction,
  money as formatCurrency,
} from "./purchase-api";

export default function PurchasesPage() {
  const navigate = useNavigate();
  const query = useInventoryQuery(loadOrders, stockError);
  const data = query.data ?? { purchaseOrders: [], ingredients: [], lots: [] };
  const { busy, run } = usePurchaseAction(query.reload);
  const { receive, manage } = purchaseRights();
  const [detailId, setDetailId] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [applied, setApplied] = useState({ search: "", status: "all" });
  const rows = useMemo(
    () =>
      data.purchaseOrders.filter((order) => {
        const query = applied.search.trim().toLocaleLowerCase("vi-VN");
        return (
          (!query ||
            `${order.code} ${order.supplier} ${order.lines.map((line) => data.ingredients.find((i) => i.id === line.ingredientId)?.name).join(" ")}`
              .toLocaleLowerCase("vi-VN")
              .includes(query)) &&
          (applied.status === "all" || order.status === applied.status)
        );
      }),
    [data.purchaseOrders, data.ingredients, applied],
  );
  const totalOrdered = data.purchaseOrders.filter(
    (order) => order.status !== "DRAFT" && order.status !== "CANCELLED",
  ).length;
  const awaiting = data.purchaseOrders.filter(
    (order) => order.status === "PLACED" || order.status === "PARTIAL",
  ).length;
  const receivedCount = data.purchaseOrders.filter((order) => order.status === "RECEIVED").length;
  const today = getTodayISO();
  const sevenDays = new Date(new Date(`${today}T00:00:00Z`).getTime() + 7 * 86400000)
    .toISOString()
    .slice(0, 10);
  const expiringLots = data.lots.filter(
    (lot) =>
      lot.quality === "PASS" && lot.expiryDate && lot.expiryDate >= today && lot.expiryDate <= sevenDays,
  ).length;

  function applyFilters() {
    setApplied({ search, status });
  }
  function clearFilters() {
    setSearch("");
    setStatus("all");
    setApplied({ search: "", status: "all" });
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Đơn mua nguyên liệu</h1>
          <p className="page-subtitle">
            Đơn mua từ nhà cung cấp đều nhận tại kho tổng; kiểm nhận và nhập lô ở bước riêng.
          </p>
        </div>
      </div>
      {query.error && <InventoryError message={query.error} retry={query.reload} />}
      {query.loading && <p role="status">Đang tải dữ liệu…</p>}{" "}
      <section className="mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Đơn đã đặt"
            value={String(totalOrdered)}
            subLabel="Nguồn cung toàn chuỗi"
            tone="info"
            icon={<KpiIcon kind="cart" />}
          />
          <StatCard
            label="Chờ nhận"
            value={String(awaiting)}
            subLabel="Còn lượng chưa kiểm nhận"
            tone="warning"
            icon={<KpiIcon kind="clock" />}
          />
          <StatCard
            label="Đã nhận đủ"
            value={String(receivedCount)}
            subLabel="Theo số lượng thực nhận"
            tone="success"
            icon={<KpiIcon kind="document-check" />}
          />
          <StatCard
            label="Lô kho tổng cận hạn"
            value={String(expiringLots)}
            subLabel="Trong 7 ngày tới"
            tone="warning"
            icon={<KpiIcon kind="clock" />}
          />
        </div>
      </section>
      <section className="card mb-6 border-l-4 border-[var(--warning)]">
        <h2 className="text-sm font-bold mb-1">Tách đơn mua và phiếu nhận</h2>
        <p className="text-sm text-[var(--muted)]">
          Đơn mua chỉ ghi số lượng đặt, nhà cung cấp và lịch giao. Số lượng thực nhận, lô, hạn dùng và chất
          lượng được ghi tại Phiếu nhận hàng.
        </p>
      </section>
      <PageFilter onClear={clearFilters} onApply={applyFilters}>
          <PageFilterField label="Tìm kiếm" htmlFor="purchase-search">
              <input id="purchase-search" className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Mã PO, nhà cung cấp, nguyên liệu..." />
          </PageFilterField>
          <PageFilterField label="Trạng thái" htmlFor="purchase-status">
              <PageFilterSelect id="purchase-status" value={status} onChange={(event) => setStatus(event.target.value)}>
                  <option value="all">Tất cả</option>
                  {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </PageFilterSelect>
          </PageFilterField>
      </PageFilter>
      <section className="card p-0 overflow-hidden">
        <div className="p-4 md:p-5 border-b border-[var(--border)] flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="font-bold">Đơn mua nguyên liệu</h2>
            <p className="text-sm text-[var(--muted)] mt-1">Kho nhận cố định: kho tổng.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {receive && (
              <button className="btn btn-secondary" onClick={() => navigate("/purchases/receipts")}>
                Phiếu nhận hàng
              </button>
            )}
            <button className="btn btn-primary" disabled={!manage} onClick={() => navigate("/purchases/new")}>
              + Lập đơn mua
            </button>
          </div>
        </div>
        <DataTable>
          <table className="w-full text-sm text-left">
            <thead className="bg-[var(--background)] text-[var(--muted)]">
              <tr>
                {[
                  "Mã PO",
                  "Nhà cung cấp",
                  "Ngày đặt / Dự kiến",
                  "Tổng tiền",
                  "Trạng thái",
                  "Thao tác",
                ].map((label) => (
                  <th key={label} className={`px-3 py-3 font-semibold whitespace-nowrap${label === "Thao tác" ? " text-center w-20" : ""}`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--muted)]">
                    Không có đơn mua phù hợp.
                  </td>
                </tr>
              ) : (
                rows.map((order) => {
                  const receivedStatus = order.status;
                  const menuItem = "w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)] disabled:opacity-50";
                  return (
                    <tr key={order.id} className="border-t border-[var(--border)]">
                      <td className="px-3 py-3">
                        <button type="button" className="font-semibold text-[var(--primary)] hover:underline" disabled={busy} onClick={() => setDetailId(order.id)}>
                          {order.code}
                        </button>
                        <div className="text-xs text-[var(--muted)]">{order.lines.length} dòng · Kho tổng</div>
                      </td>
                      <td className="px-3 py-3">{order.supplier}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div>{formatDate(order.orderDate)}</div>
                        <div className="text-xs text-[var(--muted)]">Giao: {formatDate(order.expectedDelivery)}</div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap font-semibold">{formatCurrency(order.total)}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <Badge
                          variant={
                            receivedStatus === "RECEIVED"
                              ? "success"
                              : receivedStatus === "PARTIAL"
                                ? "info"
                                : receivedStatus === "CANCELLED"
                                  ? "danger"
                                  : receivedStatus === "DRAFT"
                                    ? "gray"
                                    : "warning"
                          }
                        >
                          {STATUS_LABEL[receivedStatus]}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <RowActions
                          label={`Thao tác ${order.code}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                        >
                          <button type="button" className={menuItem} disabled={busy} onClick={() => setDetailId(order.id)}>
                            Xem chi tiết
                          </button>
                          {manage && receivedStatus === "DRAFT" && (
                            <button
                              type="button"
                              disabled={busy}
                              className={`${menuItem} text-[var(--primary)]`}
                              onClick={() => run(() => placeOrder(order.source), "Đã đặt hàng")}
                            >
                              Xác nhận đặt
                            </button>
                          )}
                          {receive && ["PLACED", "PARTIAL"].includes(receivedStatus) && (
                            <button
                              type="button"
                              className={`${menuItem} text-[var(--primary)]`}
                              onClick={() => navigate("/purchases/receipts?order=" + order.id)}
                            >
                              Kiểm nhận hàng
                            </button>
                          )}
                        </RowActions>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </DataTable>
      </section>
      {detailId && <PurchaseDetails id={detailId} close={() => setDetailId("")} refresh={query.reload} />}
    </div>
  );
}

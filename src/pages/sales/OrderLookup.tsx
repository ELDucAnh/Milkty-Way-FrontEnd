import { useCallback, useEffect, useState } from "react";
import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import RowActions from "../../components/common/RowActions";
import Badge from "../../components/common/Badge";
import { DetailModal } from "../../components/shared/ui-kit";
import { Link, useNavigate } from "react-router-dom";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import DataTable, { type DataTableColumn } from "../../components/common/DataTable";
import StatCard from "../../components/common/StatCard";
import Modal from "../../components/common/Modal";
import { isCashier } from "../../utils/auth";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { reportBranches, useCsvExport } from "../reports/report-ui";
import { canOperate } from "../shared/operations-api";
import KpiIcon from "../shared/KpiIcon";
import {
    countOrdersByPayment, getOrder, listOrders, orderBillPath, orderChannels, orderPaymentStatuses,
    orderReadError, orderStatuses, paymentCountStatuses, type OrderSummary,
} from "./order-api";
import { formatCurrency, formatDateTime } from "./sales-support";
import PaymentDialog from "./PaymentDialog";

const pageSize = 10;
const menuItem = "w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)] disabled:opacity-50";
const paymentVariants = { UNPAID: "warning", PAID: "success", VOIDED: "danger", PARTIALLY_REFUNDED: "warning", REFUNDED: "info" } as const;
const channelVariants = { COUNTER: "gray", TAKEAWAY: "info", ONLINE: "purple" } as const;

function RefundDetails({ id, close, refresh }: { id: string; close: () => void; refresh: () => void }) {
    const load = useCallback(() => getOrder(id), [id]);
    const order = useInventoryQuery(load, orderReadError, true);
    if (!order.data) return <Modal open title="Giao dịch của đơn" onClose={close}>
        {order.loading && <p role="status">Đang tải đơn hàng…</p>}
        <InventoryError message={order.error} retry={order.reload} />
    </Modal>;
    return <PaymentDialog refundOnly order={order.data} onClose={close} onRefresh={() => {
        order.reload();
        refresh();
    }} />;
}

export default function OrderLookup({ returns = false }: { returns?: boolean }) {
    const navigate = useNavigate();
    const [search, setSearch] = useState("");
    const [filters, setFilters] = useState({ q: "", branchId: "", channel: "", paymentStatus: "" });
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState("");
    const [detailRow, setDetailRow] = useState<OrderSummary | null>(null);
    const branches = useInventoryQuery(reportBranches);
    const { exporting, exportCsv } = useCsvExport();
    const showStats = !isCashier();

    function filter(key: keyof typeof filters, value: string) {
        setPage(1);
        setFilters(current => ({ ...current, [key]: value }));
    }
    useEffect(() => {
        if (search.trim() === filters.q) return;
        const timer = window.setTimeout(() => filter("q", search.trim()), 300);
        return () => window.clearTimeout(timer);
    }, [search, filters.q]);

    const load = useCallback(() => listOrders(page, filters, pageSize), [page, filters]);
    const orders = useInventoryQuery(load, orderReadError);
    const total = orders.data?.meta?.total;
    useEffect(() => {
        if (total !== undefined) setPage(current => Math.min(current, Math.max(1, Math.ceil(total / pageSize))));
    }, [total]);

    const count = useCallback(() => showStats ? countOrdersByPayment(filters) : Promise.resolve(null), [filters, showStats]);
    const counts = useInventoryQuery(count, orderReadError);
    function refresh() {
        orders.reload();
        counts.reload();
    }

    const columns: DataTableColumn<OrderSummary>[] = [
        {
            id: "code", header: "Mã đơn", className: "whitespace-nowrap",
            render: row => (
                <div>
                    <span className="font-mono font-bold text-[var(--primary)]">{row.code}</span>
                    <div className="text-xs text-[var(--muted)]">{orderStatuses[row.status]}</div>
                </div>
            ),
        },
        { id: "branch", header: "Chi nhánh", render: row => row.branch.code },
        {
            id: "customer", header: "Khách hàng",
            render: row => (
                <div>
                    <div className="font-semibold text-sm">{row.customerName || row.recipientName || "Khách vãng lai"}</div>
                    {row.customerPhone && <div className="text-xs text-[var(--muted)]">{row.customerPhone}</div>}
                </div>
            ),
        },
        { id: "total", header: "Tổng tiền", className: "whitespace-nowrap", render: row => <strong>{formatCurrency(row.totalVnd)}</strong> },
        {
            id: "payment", header: "Thanh toán",
            render: row => <Badge variant={paymentVariants[row.paymentStatus]}>{orderPaymentStatuses[row.paymentStatus]}</Badge>,
        },
        {
            id: "action", header: "Thao tác", className: "text-center w-20 whitespace-nowrap",
            render: row => (
                <RowActions
                    label={`Thao tác ${row.code}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                >
                    <button type="button" className={menuItem} onClick={() => setDetailRow(row)}>Xem chi tiết</button>
                    <button type="button" className={`${menuItem} text-[var(--primary)]`} onClick={() => navigate(orderBillPath(row.code))}>
                        Xem Bill / Hóa đơn
                    </button>
                    {returns && canOperate("payments.read") && row.paymentStatus !== "UNPAID" && (
                        <button type="button" className={menuItem} onClick={() => setSelected(row.id)}>Giao dịch</button>
                    )}
                </RowActions>
            ),
        },
    ];
    return <>
        <div className="page-header">
            <div>
                <ManagementBreadcrumb groupTo={returns ? "/sales" : undefined} />
                <h1 className="page-title">{returns ? "Khiếu nại và hoàn tiền" : "Hóa Đơn & Chứng Từ"}</h1>
                <p className="page-subtitle">{returns
                    ? "Xem giao dịch để kiểm tra và hoàn tiền theo đơn."
                    : "Tra cứu Bill theo đơn hàng và mở trang phát hành hóa đơn chứng từ."}</p>
            </div>
            <div className="page-header-actions">
                {!returns && <Link className="btn btn-primary" to="/invoices?issued=1">Hóa đơn đã phát hành</Link>}
                {!returns && canOperate("reports.read") && <button type="button" className="btn btn-secondary"
                    disabled={exporting || !orders.data || search.trim() !== filters.q} onClick={() => exportCsv("orders", filters)}>Xuất CSV đơn hàng</button>}
            </div>
        </div>
        {showStats && <section aria-label="Thống kê đơn hàng">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
                <StatCard label="Tổng đơn hàng" tone="info" icon={<KpiIcon kind="clipboard" />}
                    value={total?.toLocaleString("vi-VN") ?? "—"} subLabel="Theo bộ lọc" />
                {paymentCountStatuses.map((status, index) => {
                    const value = filters.paymentStatus ? (filters.paymentStatus === status ? total : 0) : counts.data?.[index];
                    return <StatCard key={status} label={orderPaymentStatuses[status]} tone={status === "PAID" ? "primary" : status === "REFUNDED" ? "danger" : "warning"}
                        icon={<KpiIcon kind={status === "PAID" ? "document-check" : status === "REFUNDED" ? "transfer" : "clock"} />}
                        value={orders.data ? value?.toLocaleString("vi-VN") ?? "—" : "—"} subLabel="Số đơn theo bộ lọc" />;
                })}
            </div>
            <InventoryError message={counts.error} retry={counts.reload} />
        </section>}
        <PageFilter className="lookup-filters">
          <PageFilterField label="Tìm đơn" htmlFor="lookup-search">
            <div className="search-box">
          <svg className="search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
                <input id="lookup-search" type="search" className="form-input" maxLength={100}
                    aria-label="Tìm đơn" placeholder="Mã đơn, tên khách hoặc SĐT..." value={search} onChange={e => setSearch(e.target.value)} />
            </div>
          </PageFilterField>
          <PageFilterField label="Chi nhánh" htmlFor="lookup-branch">
            <PageFilterSelect id="lookup-branch" aria-label="Lọc theo chi nhánh"
                disabled={!branches.data?.length || branches.data.length === 1} value={filters.branchId}
                onChange={e => filter("branchId", e.target.value)}>
                <option value="">{branches.data?.length === 1 ? branches.data[0].code : "Tất cả chi nhánh được phép"}</option>
                {branches.data?.length !== 1 && branches.data?.map(branch => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
            </PageFilterSelect>
          </PageFilterField>
          <PageFilterField label="Kênh bán" htmlFor="lookup-channel">
            <PageFilterSelect id="lookup-channel" aria-label="Lọc theo kênh"
                value={filters.channel} onChange={e => filter("channel", e.target.value)}>
                <option value="">Tất cả kênh</option>
                {Object.entries(orderChannels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </PageFilterSelect>
          </PageFilterField>
          <PageFilterField label="Trạng thái" htmlFor="lookup-status">
            <PageFilterSelect id="lookup-status" aria-label="Lọc theo trạng thái"
                value={filters.paymentStatus} onChange={e => filter("paymentStatus", e.target.value)}>
                <option value="">Tất cả trạng thái</option>
                {Object.entries(orderPaymentStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </PageFilterSelect>
          </PageFilterField>
          <button type="button" className="btn btn-secondary" disabled={orders.loading} onClick={refresh}>Tải lại</button>
        </PageFilter>
        <InventoryError message={branches.error} retry={branches.reload} />
        <section className="card p-0 overflow-hidden">
            <InventoryError message={orders.error} retry={refresh} />
            <DataTable loading={orders.loading} pagination={!orders.error} serverPagination={{ page, total: total ?? 0, onPageChange: setPage }}
                pageSize={pageSize} columns={columns} data={orders.data?.data} rowKey={row => row.id} caption="Tra cứu đơn hàng"
                emptyMessage={orders.error ? "Chưa tải được đơn hàng." : "Không có đơn hàng phù hợp."} />
        </section>
        {detailRow && (
            <DetailModal
                isOpen
                title={`Tóm tắt đơn ${detailRow.code}`}
                subtitle={`${detailRow.branch.code} · ${detailRow.branch.name}`}
                onClose={() => setDetailRow(null)}
                footer={
                    <div className="flex justify-end gap-2">
                        <button type="button" className="btn btn-secondary" onClick={() => setDetailRow(null)}>Đóng</button>
                        <button type="button" className="btn btn-primary" onClick={() => { const code = detailRow.code; setDetailRow(null); navigate(orderBillPath(code)); }}>
                            Xem Bill / Hóa đơn
                        </button>
                    </div>
                }
            >
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div><dt className="text-xs text-[var(--muted)]">Khách hàng</dt><dd className="font-semibold">{detailRow.customerName || detailRow.recipientName || "Khách vãng lai"}</dd></div>
                    <div><dt className="text-xs text-[var(--muted)]">Số điện thoại</dt><dd className="font-mono">{detailRow.customerPhone || "—"}</dd></div>
                    <div><dt className="text-xs text-[var(--muted)]">Kênh bán</dt><dd><Badge variant={channelVariants[detailRow.channel]}>{orderChannels[detailRow.channel]}</Badge></dd></div>
                    <div><dt className="text-xs text-[var(--muted)]">Thời gian tạo</dt><dd>{formatDateTime(detailRow.createdAt)}</dd></div>
                    <div><dt className="text-xs text-[var(--muted)]">Trạng thái đơn</dt><dd>{orderStatuses[detailRow.status]}</dd></div>
                    <div><dt className="text-xs text-[var(--muted)]">Thanh toán</dt><dd><Badge variant={paymentVariants[detailRow.paymentStatus]}>{orderPaymentStatuses[detailRow.paymentStatus]}</Badge></dd></div>
                    <div className="sm:col-span-2"><dt className="text-xs text-[var(--muted)]">Tổng tiền</dt><dd className="text-base font-bold text-[var(--primary)]">{formatCurrency(detailRow.totalVnd)}</dd></div>
                </dl>
            </DetailModal>
        )}
        {selected && canOperate("payments.read") && <RefundDetails key={selected} id={selected} close={() => setSelected("")} refresh={refresh} />}
    </>;
}

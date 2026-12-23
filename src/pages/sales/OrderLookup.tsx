import { useCallback, useEffect, useState } from "react";
import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import { Link } from "react-router-dom";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import DataTable, { type DataTableColumn } from "../../components/common/DataTable";
import StatCard from "../../components/common/StatCard";
import Modal from "../../components/common/Modal";
import { isCashier } from "../../utils/auth";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { reportBranches, useCsvExport } from "../reports/report-ui";
import { canOperate } from "../shared/operations-api";
import KpiIcon from "../shared/KpiIcon";
import { countOrdersByPayment, getOrder, listOrders, orderBillPath, orderChannels, orderPaymentStatuses,
    orderReadError, paymentCountStatuses, type OrderSummary } from "./order-api";
import { orderColumns } from "./OrderColumns";
import PaymentDialog from "./PaymentDialog";

const pageSize = 10;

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
    const [search, setSearch] = useState("");
    const [filters, setFilters] = useState({ q: "", branchId: "", channel: "", paymentStatus: "" });
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState("");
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
        ...orderColumns,
        {
            id: "action", header: "Thao tác", className: "whitespace-nowrap",
            render: row => <div className="flex gap-2">
                <Link className="btn btn-secondary btn-sm" to={orderBillPath(row.code)}>Xem Bill</Link>
                {returns && canOperate("payments.read") && row.paymentStatus !== "UNPAID" &&
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(row.id)}>
                        Giao dịch
                    </button>}
            </div>,
        },
    ];
    return <>
        <div className="page-header">
            <div>
                <ManagementBreadcrumb groupTo={returns ? "/sales" : undefined} />
                <h1 className="page-title">{returns ? "Khiếu nại và hoàn tiền" : "Hóa Đơn & Chứng Từ"}</h1>
                <p className="page-subtitle">{returns
                    ? "Xem giao dịch để kiểm tra và hoàn tiền theo đơn. Chưa hỗ trợ đổi món hoặc nhập lại kho."
                    : "Tra cứu Bill theo đơn hàng. Chưa hỗ trợ phát hành hóa đơn điện tử hoặc ghi công nợ."}</p>
            </div>
            <div className="page-header-actions">
                {!returns && canOperate("reports.read") && <button type="button" className="btn btn-secondary"
                    disabled={exporting || !orders.data || search.trim() !== filters.q} onClick={() => exportCsv("orders", filters)}>Xuất CSV đơn hàng</button>}
                <Link className="btn btn-secondary" to="?history=1">{returns ? "Phiếu cũ trên máy" : "Chứng từ cũ trên máy"}</Link>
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
        {selected && canOperate("payments.read") && <RefundDetails key={selected} id={selected} close={() => setSelected("")} refresh={refresh} />}
    </>;
}

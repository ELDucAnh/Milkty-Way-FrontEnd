import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Badge, { type BadgeVariant } from "../../components/common/Badge";
import DataTable, { type DataTableColumn } from "../../components/common/DataTable";
import StatCard from "../../components/common/StatCard";
import { can, currentStaff, isCashier } from "../../utils/auth";
import { listScopedBranches, listManagedBranches } from "../inventory/inventory-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import KpiIcon from "../shared/KpiIcon";
import { allOperationRows, canOperate, inBranchScope, operationPage } from "../shared/operations-api";
import { getOrderCounts, listOrders, orderBillPath, orderChannels, orderPaymentStatuses, orderReadError, orderStatuses, type OrderSummary } from "./order-api";
import SalesOrderDetails from "./SalesOrderDetails";
import SalesCancelRequests from "./SalesCancelRequests";
import { SalesPageHeader, deliveryStatuses, formatCurrency, formatDateTime, preparationStatuses } from "./sales-support";

const pageSize = 10;
const emptyFilters = {
    q: "", branchId: "", shift: "", channel: "", preparation: "", paymentStatus: "", delivery: "", from: "", to: "",
};
type Filters = typeof emptyFilters;
type ShiftOption = { id: string; terminalCode: string; openedAt: string };
const preparationOptions = Object.entries(preparationStatuses).map(([key, status]): [string, string] => [key.toUpperCase(), status.label]);
const deliveryOptions = Object.entries(deliveryStatuses).map(([key, status]): [string, string] => [key.toUpperCase(), status.label]);
async function loadBranches() {
    if (canOperate("branches.manage")) return listManagedBranches();
    return listScopedBranches();
}
const channelVariants = { COUNTER: "gray", TAKEAWAY: "info", ONLINE: "purple" } as const;
const paymentVariants: Record<OrderSummary["paymentStatus"], BadgeVariant> = {
    UNPAID: "warning", PAID: "success", VOIDED: "gray", PARTIALLY_REFUNDED: "warning", REFUNDED: "info",
};

function FilterSelect({ name, label, value, options, onChange, disabled, placeholder = "Tất cả" }: {
    name: string; label: string; value: string; options: Array<[string, string]>;
    onChange: (value: string) => void; disabled?: boolean; placeholder?: string;
}) {
    return (
        <div className="min-w-0">
            <label className="form-label" htmlFor={`sale-${name}`}>{label}</label>
            <select id={`sale-${name}`} className="form-input form-select w-full h-11" value={value}
                onChange={event => onChange(event.target.value)} disabled={disabled}>
                <option value="">{placeholder}</option>
                {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select>
        </div>
    );
}

export default function SalesListPage() {
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const orderId = params.get("orderId");
    const canReviewCancellation = canOperate("orders.cancel");
    const cancelRequestsOpen = canReviewCancellation && params.get("cancelRequests") === "1";
    const [filters, setFilters] = useState<Filters>(emptyFilters);
    const [applied, setApplied] = useState<Filters>(emptyFilters);
    const [page, setPage] = useState(1);
    const [cancelRequestsPage, setCancelRequestsPage] = useState(1);
    const branchQuery = useInventoryQuery(loadBranches);
    const branches = branchQuery.data?.filter(branch => inBranchScope(branch.id)) ?? [];
    const shiftBranchId = filters.branchId || (branches.length === 1 ? branches[0].id : "");
    const loadShifts = useCallback(() => shiftBranchId
        ? allOperationRows<ShiftOption>((page, size) => operationPage("/cash-shifts", page, { branchId: shiftBranchId }, size))
        : Promise.resolve([]), [shiftBranchId]);
    const shifts = useInventoryQuery(loadShifts);
    const loadOrders = useCallback(() => {
        const { shift, ...otherFilters } = applied;
        return listOrders(page, { ...otherFilters, shiftId: shift }, pageSize);
    }, [page, applied]);
    const loadCounts = useCallback(() => getOrderCounts(applied.branchId), [applied.branchId]);
    const orders = useInventoryQuery(loadOrders, orderReadError);
    const { reload: reloadCounts, ...counts } = useInventoryQuery(loadCounts, orderReadError, true);
    const total = orders.data?.meta?.total ?? orders.data?.data.length ?? 0;
    const lastPage = Math.max(1, Math.ceil(total / pageSize));

    useEffect(() => {
        if (orders.data && page > lastPage) setPage(lastPage);
    }, [orders.data, page, lastPage]);

    useEffect(() => {
        const timer = window.setInterval(() => { if (!document.hidden) reloadCounts(); }, 15_000);
        return () => window.clearInterval(timer);
    }, [reloadCounts]);

    function changeFilter(name: keyof Filters, value: string) {
        setFilters(current => name === "branchId"
            ? { ...current, branchId: value, shift: "" }
            : { ...current, [name]: value });
    }

    function applyFilters(next: Filters) {
        setApplied(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
        setPage(1);
        if (applied.branchId !== next.branchId) setCancelRequestsPage(1);
    }

    function detailLink(code: string) {
        const next = new URLSearchParams(params);
        next.set("orderId", code);
        return `?${next}`;
    }

    function toggleCancelRequests(open: boolean) {
        const next = new URLSearchParams(params);
        if (open) next.set("cancelRequests", "1");
        else next.delete("cancelRequests");
        setParams(next, { replace: !open });
    }

    const groups = [
        { name: "branchId", label: "Chi nhánh", options: branches.map(branch => [branch.id, `${branch.code} · ${branch.name}`] as [string, string]) },
        { name: "shift", label: "Ca làm việc", options: (shifts.data ?? []).map(shift =>
            [shift.id, `${shift.terminalCode} · ${formatDateTime(shift.openedAt)}`] as [string, string]) },
        { name: "channel", label: "Kênh bán", options: Object.entries(orderChannels) },
        { name: "preparation", label: "Pha chế", options: preparationOptions },
        { name: "paymentStatus", label: "Thanh toán", options: Object.entries(orderPaymentStatuses) },
        { name: "delivery", label: "Giao nhận", options: deliveryOptions },
    ] as const;

    const columns: DataTableColumn<OrderSummary>[] = [
        {
            id: "code", header: "Mã đơn", className: "whitespace-nowrap",
            render: row => <div>
                <span className="font-mono font-bold text-[var(--primary)]">{row.code}</span>
                <div className="text-xs text-[var(--muted)]">{orderStatuses[row.status]}</div>
            </div>,
        },
        { id: "branch", header: "Chi nhánh", render: row => row.branch.code },
        {
            id: "customer", header: "Khách hàng",
            render: row => <div>
                <div className="font-semibold text-sm">{row.customerName || row.recipientName || "Khách vãng lai"}</div>
                {row.customerPhone && <div className="text-xs text-[var(--muted)]">{row.customerPhone}</div>}
            </div>,
        },
        { id: "channel", header: "Kênh bán", render: row => <Badge variant={channelVariants[row.channel]}>{orderChannels[row.channel]}</Badge> },
        { id: "time", header: "Thời gian", render: row => formatDateTime(row.createdAt) },
        { id: "total", header: "Tổng tiền", className: "whitespace-nowrap", render: row => <strong>{formatCurrency(row.totalVnd)}</strong> },
        {
            id: "payment", header: "Thanh toán",
            render: row => <Badge variant={paymentVariants[row.paymentStatus]}>{orderPaymentStatuses[row.paymentStatus]}</Badge>,
        },
        {
            id: "preparation", header: "Pha chế", render: row => {
                const status = row.preparation ? preparationStatuses[row.preparation.toLowerCase() as Lowercase<NonNullable<OrderSummary["preparation"]>>] : undefined;
                return status ? <Badge variant={status.variant}>{status.label}</Badge> : "—";
            },
        },
        {
            id: "delivery", header: "Giao nhận", render: row => {
                const status = row.delivery ? deliveryStatuses[row.delivery.toLowerCase() as Lowercase<NonNullable<OrderSummary["delivery"]>>] : undefined;
                return status ? <Badge variant={status.variant}>{status.label}</Badge> : "—";
            },
        },
        {
            id: "action", header: "Thao tác", className: "whitespace-nowrap",
            render: row => <Link className="btn btn-secondary btn-sm" to={orderBillPath(row.code)}
                aria-label={`Xem hóa đơn của đơn ${row.code}`}>Xem Bill</Link>,
        },
    ];

    const pending = counts.data?.PENDING_CONFIRMATION;
    const pendingCancellations = counts.data?.pendingCancelRequests ?? "—";
    const preparing = counts.data ? counts.data.CONFIRMED + counts.data.PREPARING : "—";

    return (
        <>
            <SalesPageHeader
                title="Quản lý đơn hàng đa kênh"
                breadcrumb="Tất cả đơn bán"
                parent={{ label: "Bán hàng", to: "/sales" }}
                description="Tra cứu đơn hàng tại quầy, mang đi và trực tuyến theo phạm vi chi nhánh."
                actions={<>
                    <Badge variant="warning">Đơn chờ tiếp nhận · {pending ?? "—"}</Badge>
                    {canReviewCancellation ? <button type="button" className="btn btn-secondary"
                        onClick={() => toggleCancelRequests(true)}>Yêu cầu hủy · {pendingCancellations}</button>
                        : <Badge variant="gray">Yêu cầu hủy đang chờ · {pendingCancellations}</Badge>}
                    {!isCashier() && <button type="button" className="btn btn-secondary" disabled title="Chưa hỗ trợ xuất danh sách từ máy chủ">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4m4-7 5 5 5-5m-5 5V3" />
                        </svg>
                        Xuất dữ liệu
                    </button>}
                    {can("pos.use") && currentStaff()?.branchId && currentStaff()?.counterId && (
                        <button type="button" className="btn btn-primary" onClick={() => navigate("/sales/pos")}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                                <path d="M12 5v14M5 12h14" />
                            </svg>
                            Tạo đơn mới (POS)
                        </button>
                    )}
                </>}
            />

            <InventoryError message={counts.error} retry={reloadCounts} />
            {!isCashier() && <section aria-label="Thống kê đơn hàng">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
                    <StatCard label="Tổng đơn hàng" value={orders.data ? total.toLocaleString("vi-VN") : "—"}
                        subLabel="Theo bộ lọc đơn hàng" tone="primary" icon={<KpiIcon kind="clipboard" />} />
                    <StatCard label="Doanh thu tích lũy" value="—" subLabel="Chưa có số liệu từ BE" tone="info" icon={
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="12" y1="1" x2="12" y2="23" />
                            <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
                        </svg>
                    } />
                    <StatCard label="Lợi nhuận ròng" value="—" subLabel="Chưa có số liệu từ BE" tone="success" icon={
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
                            <polyline points="22 4 12 14.01 9 11.01" />
                        </svg>
                    } />
                    <StatCard label="Chờ hoặc đang pha chế" value={preparing}
                        subLabel="Trong phạm vi chi nhánh" tone="warning" icon={<KpiIcon kind="cup" />} />
                </div>
            </section>}

            <section className="card mb-6" aria-labelledby="sales-filter-title">
                <h2 id="sales-filter-title" className="card-title mb-4">Bộ lọc đơn hàng</h2>
                <form className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-end" onSubmit={event => {
                    event.preventDefault();
                    applyFilters({ ...filters, q: filters.q.trim() });
                }}>
                    <div className="min-w-0">
                        <label className="form-label" htmlFor="sale-search">Tìm đơn</label>
                        <input id="sale-search" type="search" className="form-input w-full h-11" maxLength={100}
                            placeholder="Mã đơn, tên khách hoặc SĐT..." value={filters.q} onChange={event => changeFilter("q", event.target.value)} />
                    </div>
                    {groups.map(group => <FilterSelect key={group.name} name={group.name} label={group.label} options={group.options}
                        value={filters[group.name]} onChange={value => changeFilter(group.name, value)}
                        placeholder={group.name === "shift" && !shiftBranchId ? "Chọn chi nhánh trước" : undefined}
                        disabled={(group.name === "branchId" && !branches.length) ||
                            (group.name === "shift" && (!shiftBranchId || shifts.loading || !!shifts.error))} />)}
                    <div className="min-w-0">
                        <label className="form-label" htmlFor="sale-from">Từ ngày</label>
                        <input id="sale-from" type="date" className="form-input w-full h-11" value={filters.from}
                            max={filters.to || undefined} onChange={event => changeFilter("from", event.target.value)} />
                    </div>
                    <div className="min-w-0">
                        <label className="form-label" htmlFor="sale-to">Đến ngày</label>
                        <input id="sale-to" type="date" className="form-input w-full h-11" value={filters.to}
                            min={filters.from || undefined} onChange={event => changeFilter("to", event.target.value)} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-4 sm:col-span-2 xl:col-span-4">
                        <button type="submit" className="btn btn-primary h-11">Áp dụng bộ lọc</button>
                        <button type="button" className="btn btn-secondary h-11" onClick={() => {
                            setFilters(emptyFilters);
                            applyFilters(emptyFilters);
                        }}>Xóa bộ lọc</button>
                    </div>
                </form>
                <InventoryError message={branchQuery.error} retry={branchQuery.reload} />
                <InventoryError message={shifts.error} retry={shifts.reload} />
            </section>

            <section className="card p-0 overflow-hidden">
                <InventoryError message={orders.error} retry={orders.reload} />
                <DataTable
                    loading={orders.loading || (!!orders.data && page > lastPage)}
                    pagination={!orders.error}
                    serverPagination={{ page, total, onPageChange: setPage }}
                    pageSize={pageSize}
                    columns={columns}
                    data={orders.data?.data}
                    rowKey={row => row.id}
                    caption="Danh sách đơn hàng chuỗi MilktyWay"
                    emptyMessage={orders.error ? "Chưa tải được danh sách đơn hàng." : "Không có đơn hàng phù hợp."}
                />
            </section>
            {cancelRequestsOpen && !orderId && <SalesCancelRequests branchId={applied.branchId} page={cancelRequestsPage}
                onPageChange={setCancelRequestsPage} onOpenOrder={code => navigate(detailLink(code), { preventScrollReset: true })}
                onClose={() => toggleCancelRequests(false)} />}
            {orderId && <SalesOrderDetails key={orderId} identifier={orderId} onOrderChange={() => {
                orders.reload();
                reloadCounts();
            }} onClose={() => {
                const next = new URLSearchParams(params);
                next.delete("orderId");
                setParams(next, { replace: true });
            }} />}
        </>
    );
}

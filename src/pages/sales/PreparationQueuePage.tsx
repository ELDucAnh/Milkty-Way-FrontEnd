import { can, homePath, currentStaff } from "../../utils/auth";
import { getBackendBranchId } from "../../utils/backend-auth";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Badge, { type BadgeVariant } from "../../components/common/Badge";
import type { DataTableColumn } from "../../components/common/DataTable";
import { useToast } from "../../components/common/useToast";
import { formatDateTime } from "../../utils/format";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate } from "../shared/operations-api";
import PreparationQueueWorkspace, { PreparationQueueSummary } from "./PreparationQueueWorkspace";
import { getPreparationQueue, type KdsOrder } from "./preparation-api";
import { orderBillPath, orderChannels, orderReadError, orderStatuses, progressOrder, type OrderProgress } from "./order-api";

const statusDisplay = {
    CONFIRMED: { label: "Chờ pha chế", variant: "warning" },
    PREPARING: { label: "Đang pha chế", variant: "info" },
    READY: { label: "Sẵn sàng", variant: "success" },
} satisfies Record<KdsOrder["status"], { label: string; variant: BadgeVariant }>;
const channelVariants = { COUNTER: "gray", TAKEAWAY: "info", ONLINE: "purple" } as const;

export default function PreparationQueuePage() {
    const toast = useToast();
    const [pageSize, setPageSize] = useState(10);
    const [viewMode, setViewMode] = useState<"table" | "cards">("cards");
    const [statusFilter, setStatusFilter] = useState("");
    const [search, setSearch] = useState("");
    const [savingOrder, setSavingOrder] = useState("");
    const inFlight = useRef(false);
    const branchId = getBackendBranchId();
    const branchCode = currentStaff()?.branchId ?? "";
    const load = useCallback(() => branchId ? getPreparationQueue(branchId, branchCode) : Promise.resolve([]), [branchId, branchCode]);
    const { data, error: loadError, loading, reload } = useInventoryQuery(load, orderReadError, true);

    useEffect(() => {
        const timer = window.setInterval(() => {
            if (!document.hidden && !inFlight.current) reload();
        }, 15_000);
        return () => window.clearInterval(timer);
    }, [reload]);

    const orders = data ?? [];
    const query = search.trim().toLocaleLowerCase("vi-VN");
    const visibleOrders = orders.filter(order =>
        (!statusFilter || (statusFilter === "overdue" ? order.waitingMinutes > 10 : order.status === statusFilter)) &&
        (!query || order.code.toLocaleLowerCase("vi-VN").includes(query) ||
            order.groups.some(group => group.item.productName.toLocaleLowerCase("vi-VN").includes(query)))
    );
    const counters = [
        { value: "", label: "Tất cả", count: orders.length },
        ...(["CONFIRMED", "PREPARING", "READY"] as const).map(status => ({
            value: status, label: statusDisplay[status].label, count: orders.filter(order => order.status === status).length,
        })),
        { value: "overdue", label: "Quá 10 phút", count: orders.filter(order => order.waitingMinutes > 10).length },
    ];

    async function handlePreparationAction(order: KdsOrder, action: OrderProgress) {
        if (inFlight.current || loading || loadError || !canOperate("orders.kitchen")) return;
        inFlight.current = true;
        setSavingOrder(order.id);
        try {
            const changed = await progressOrder(order.id, action, order.status);
            toast.success(changed.status === "DELIVERING"
                ? `Đơn ${order.code} đang giao. Xác nhận giao xong trong chi tiết đơn hàng.`
                : `Đơn ${order.code} · ${orderStatuses[changed.status]}`, { title: "Pha chế" });
        } catch (error) {
            toast.error(orderReadError(error), { title: "Pha chế" });
        } finally {
            reload();
            inFlight.current = false;
            setSavingOrder("");
        }
    }

    const columns: readonly DataTableColumn<KdsOrder>[] = [
        {
            id: "id",
            header: "Đơn hàng",
            render: order => (
                <div className="min-w-[150px] space-y-1 text-xs">
                    <Link to={orderBillPath(order.code)} className="font-mono font-bold text-[var(--primary)] hover:underline">{order.code}</Link>
                    <div>{order.branchCode} · <Badge variant={channelVariants[order.channel]}>{orderChannels[order.channel]}</Badge></div>
                    <time dateTime={order.confirmedAt}>{formatDateTime(order.confirmedAt)}</time>
                    <div className={order.waitingMinutes > 10 ? "font-bold text-amber-700" : "text-[var(--muted)]"}>{order.waitingMinutes} phút chờ</div>
                </div>
            ),
        },
        {
            id: "itemSummary",
            header: "Nhóm ly / tùy chọn",
            render: order => <PreparationQueueSummary order={order} />,
        },
        {
            id: "status",
            header: "Trạng thái",
            render: (order) => {
                const display = statusDisplay[order.status];
                return (
                    <Badge variant={display.variant}>
                        {display.label}
                    </Badge>
                );
            },
        },
        {
            id: "actions", header: "Thao tác quầy",
            render: (order) => {
                const editable = !loadError && canOperate("orders.kitchen");
                const disabled = loading || !!savingOrder;
                const action = order.status === "CONFIRMED" ? "START" : order.status === "PREPARING" ? "READY"
                    : order.channel === "ONLINE" ? "DISPATCH" : "COMPLETE";
                const label = { START: "Pha chế", READY: "Món đã sẵn sàng", DISPATCH: "Giao đi", COMPLETE: "Bàn giao" }[action];

                return (
                    <div className="flex flex-wrap gap-1.5">
                        {editable ? (
                            <button type="button"
                                className={action === "READY" ? "btn btn-success btn-sm !bg-emerald-600 !text-white" : "btn btn-primary btn-sm"}
                                disabled={disabled} onClick={() => void handlePreparationAction(order, action)}>
                                {savingOrder === order.id ? "Đang lưu…" : label}
                            </button>
                        ) : <span className="text-xs text-[var(--muted)]">Chỉ xem</span>}

                        {editable &&
                            can("order.reportShortage") &&
                            order.status !== "READY" && (
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm !text-rose-600"
                                    onClick={() =>
                                        toast.warning(
                                            `Đơn ${order.code} tại ${order.branchCode}: ` +
                                            "hãy liên hệ thu ngân/quản lý để xử lý thiếu nguyên liệu. " +
                                            "Ứng dụng chưa có kênh gửi cảnh báo được lưu.",
                                            { title: "Thiếu nguyên liệu" },
                                        )
                                    }
                                >
                                    Báo thiếu
                                </button>
                            )}
                    </div>
                );
            },
        },
    ];

    return (
        <div className="space-y-6">
            <div className="page-header">
                <div>
                    <nav className="breadcrumb" aria-label="Đường dẫn trang">
                        <Link to={homePath()}>Trang chủ</Link>
                        <span className="sep">/</span>
                        <Link to="/sales">Bán hàng</Link>
                        <span className="sep">/</span>
                        <span className="current">Hàng đợi pha chế (KDS)</span>
                    </nav>
                    <div className="flex items-center gap-3 mt-1">
                        <h1 className="page-title mb-0">Hàng Đợi Pha Chế (KDS - Kitchen Display System)</h1>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            Quầy bar
                        </span>
                    </div>
                    <p className="page-subtitle">
                        Màn hình điều phối thứ tự pha chế cho Barista quầy bar, theo dõi trạng thái và công thức pha chế.
                    </p>
                </div>
                <div className="page-header-actions" style={{ alignSelf: "center" }}>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={reload}
                        disabled={loading || !!savingOrder}
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="23 4 23 10 17 10" />
                            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                        </svg>
                        Làm mới hàng đợi
                    </button>
                    {can("pos.use") && <Link to="/sales/pos" className="btn btn-primary">
                        Về quầy POS
                    </Link>}
                </div>
            </div>

            <section
                className="card overflow-hidden !p-0"
                aria-label="Bộ lọc hàng đợi"
            >
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-5">
                    <div
                        className="flex flex-wrap gap-2"
                        aria-label="Trạng thái pha chế"
                    >
                        {counters.map(counter => (
                            <button
                                key={counter.value}
                                type="button"
                                aria-pressed={statusFilter === counter.value}
                                className={`btn btn-sm ${statusFilter === counter.value
                                        ? "btn-primary"
                                        : "btn-secondary"
                                    }`}
                                onClick={() => setStatusFilter(counter.value)}
                            >
                                {counter.label}

                                <span
                                    className={`inline-flex min-w-5 items-center justify-center rounded px-1.5 py-0.5 text-[11px] ${statusFilter === counter.value
                                            ? "bg-white/20"
                                            : "bg-[var(--border)]"
                                        }`}
                                >
                                    {counter.count}
                                </span>
                            </button>
                        ))}
                    </div>

                    <div
                        className="flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] p-1"
                        aria-label="Cách xem hàng đợi"
                    >
                        <button
                            type="button"
                            className={`btn btn-sm ${viewMode === "table"
                                    ? "btn-primary"
                                    : "btn-secondary"
                                }`}
                            aria-pressed={viewMode === "table"}
                            onClick={() => setViewMode("table")}
                        >
                            Bảng gọn
                        </button>

                        <button
                            type="button"
                            className={`btn btn-sm ${viewMode === "cards"
                                    ? "btn-primary"
                                    : "btn-secondary"
                                }`}
                            aria-pressed={viewMode === "cards"}
                            onClick={() => setViewMode("cards")}
                        >
                            Thẻ KDS gọn
                        </button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] bg-[var(--background)] px-4 py-3 md:px-5">
                    <div className="search-box min-w-0 flex-[1_1_240px]">
                        <svg
                            className="search-icon"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                        >
                            <circle cx="11" cy="11" r="7" />
                            <path d="m16 16 4 4" />
                        </svg>

                        <input
                            aria-label="Tìm mã đơn hoặc tên món"
                            placeholder="Tìm mã đơn / tên món"
                            className="form-input"
                            type="search"
                            value={search}
                            onChange={event => setSearch(event.target.value)}
                        />
                    </div>

                    <select
                        aria-label="Chi nhánh"
                        disabled
                        className="form-input form-select !w-auto max-w-full flex-[1_1_220px] md:flex-none"
                        value={branchId ?? ""}
                    >
                        <option value={branchId ?? ""}>{branchCode || "Chưa được phân công chi nhánh"}</option>
                    </select>

                    <select
                        aria-label="Số dòng hiển thị"
                        className="form-input form-select !w-auto"
                        value={pageSize}
                        onChange={event =>
                            setPageSize(Number(event.target.value))
                        }
                    >
                        <option value={5}>5 đơn/trang</option>
                        <option value={10}>10 đơn/trang</option>
                        <option value={20}>20 đơn/trang</option>
                    </select>
                </div>
            </section>
            {loadError && (<div
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
            >
                Không cập nhật được hàng đợi. {loadError}
            </div>
            )}

            {loading && !data && <p role="status">Đang tải hàng đợi pha chế…</p>}
            <PreparationQueueWorkspace
                orders={visibleOrders}
                columns={columns}
                viewMode={viewMode}
                pageSize={pageSize}
                filterKey={JSON.stringify([
                    branchId,
                    statusFilter,
                    search,
                ])}
            />

        </div>
    );
}

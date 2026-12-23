import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { isCashier, scopedBranch } from "../../utils/auth";
import { Link, useSearchParams } from "react-router-dom";
import OrderLookup from "./OrderLookup";
import { useEffect, useState } from "react";
import Modal from "../../components/common/Modal";
import { formatCurrency } from "../../utils/format";
import {
    loadOrders,
    loadReturns,
} from "../shared/sales-orders-store";
import type { ReturnRequest } from "../shared/sales-orders-store";
import { RETURNS_CHANGED } from "../shared/sales-returns-store";
import { ReturnCostBox } from "./SalesReturnForm";

type RequestStatus = ReturnRequest["status"];
const statusLabels: Record<RequestStatus, string> = {
    Pending: "Chờ duyệt",
    Approved: "Đã duyệt",
    Rejected: "Từ chối"
};

const statusClasses: Record<RequestStatus, string> = {
    Pending: "badge-warning",
    Approved: "badge-success",
    Rejected: "badge-danger"
};

function displayTime(value: string) {
    try {
        return new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    } catch {
        return value;
    }
}

export default function SalesReturnsPage() {
    const [params] = useSearchParams();
    return params.get("history") === "1" ? <ReturnHistory /> : <OrderLookup returns />;
}

function ReturnHistory() {
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("");
    const [requests, setRequests] = useState<ReturnRequest[]>([]);
    const [orders, setOrders] = useState<ReturnType<typeof loadOrders>>([]);
    const [loadError, setLoadError] = useState("");
    const [selectedId, setSelectedId] = useState<string | null>(null);
    function refresh() {
        try {
            const nextRequests = loadReturns();
            const nextOrders = loadOrders();
            setRequests(nextRequests);
            setOrders(nextOrders);
            setLoadError("");
        } catch (error) {
            setLoadError(error instanceof Error ? error.message : "Không đọc được dữ liệu.");
        }
    }

    useEffect(() => {
        refresh();
        window.addEventListener("storage", refresh);
        window.addEventListener("focus", refresh);
        window.addEventListener(RETURNS_CHANGED, refresh);

        return () => {
            window.removeEventListener("storage", refresh);
            window.removeEventListener("focus", refresh);
            window.removeEventListener(RETURNS_CHANGED, refresh);
        };
    }, []);

    const branch = scopedBranch();
    const branchRequests = requests.filter(request => {
        const order = orders.find(value => value.id === request.orderId);
        return !!order && (!branch || order.branchId === branch);
    });

    const visibleRequests = branchRequests.filter(request =>
        (!status || request.status === status) &&
        `${request.id} ${request.orderId} ${request.customer}`
            .toLocaleLowerCase("vi-VN")
            .includes(query.trim().toLocaleLowerCase("vi-VN")),
    );

    const selected = branchRequests.find(request => request.id === selectedId);
    const selectedOrder = orders.find(order => order.id === selected?.orderId);
    const reviewState = {
        requests: branchRequests,
        history: branchRequests
            .filter(request => request.status === "Approved")
            .map(request => ({
                refundedAmount: request.preview?.autoRefundAmount ?? (request.resolution === "Hoàn tiền" ? request.amount : 0),
            })),
    };

    return (
        <>
            <div className="page-header">
                <div>
                    <ManagementBreadcrumb groupTo="/sales" />
                    <h1 className="page-title">Khiếu nại và hoàn tiền</h1>
                    <p className="page-subtitle">Phiếu cũ trên máy này · Chỉ xem, không dùng để hoàn tiền.</p>
                </div>
                <Link className="btn btn-secondary" to="/sales/returns">Tra cứu đơn hàng</Link>
            </div>

            {loadError && (
                <div role="alert" className="card mb-4 text-red-600">
                    {loadError} Các thao tác ghi đang bị khóa.
                </div>
            )}

            {!isCashier() && (<div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                <div className="card p-4">
                    <div className="text-[11px] text-[var(--muted)] font-semibold uppercase tracking-wider">Tổng yêu cầu</div>
                    <div className="text-[26px] font-extrabold text-[var(--text)] mt-1">{reviewState.requests.length}</div>
                </div>
                <div className="card p-4">
                    <div className="text-[11px] text-[var(--muted)] font-semibold uppercase tracking-wider">Số tiền đã hoàn</div>
                    <div className="text-[26px] font-extrabold text-red-500 mt-1">
                        {formatCurrency(reviewState.history.reduce((sum, entry) => sum + entry.refundedAmount, 0))}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5">Đã hoàn lại cho khách hàng</div>
                </div>
                <div className="card p-4">
                    <div className="text-[11px] text-[var(--muted)] font-semibold uppercase tracking-wider">Số lượng đổi món / bù</div>
                    <div className="text-[26px] font-extrabold text-[var(--primary)] mt-1">
                        {reviewState.requests.filter(r => r.status === "Approved" && (r.resolution === "Đổi món" || r.resolution === "Bù voucher")).length} <span className="text-[13px] font-medium text-[var(--muted)]">Trường hợp</span>
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5">Đã xử lý tại quầy bar</div>
                </div>
                <div className="card p-4">
                    <div className="text-[11px] text-[var(--muted)] font-semibold uppercase tracking-wider">Chờ phê duyệt</div>
                    <div className="text-[26px] font-extrabold text-amber-500 mt-1">
                        {reviewState.requests.filter(request => request.status === "Pending").length}
                    </div>
                </div>
            </div>)}

            <PageFilter label="Bộ lọc yêu cầu đổi trả">
                <PageFilterField label="Tìm yêu cầu" htmlFor="return-request-search">
                    <input
                        id="return-request-search"
                        type="search"
                        className="form-input"
                        placeholder="Mã yêu cầu, mã đơn hoặc khách hàng..."
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                    />
                </PageFilterField>
                <PageFilterField label="Trạng thái" htmlFor="return-request-status">
                    <PageFilterSelect
                        id="return-request-status"
                        value={status}
                        onChange={e => setStatus(e.target.value)}
                    >
                        <option value="">Tất cả trạng thái</option>
                        <option value="Pending">Chờ duyệt</option>
                        <option value="Approved">Đã duyệt</option>
                        <option value="Rejected">Từ chối</option>
                    </PageFilterSelect>
                </PageFilterField>
            </PageFilter>

            <section className="card p-0 overflow-hidden mb-8">
                <div className="overflow-x-auto">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Mã Yêu Cầu</th>
                                <th>Mã Đơn</th>
                                <th>Khách Hàng</th>
                                <th>Thời Gian</th>
                                <th>Hướng Xử Lý</th>
                                <th>Lý Do</th>
                                <th className="text-right">Số Tiền Hoàn</th>
                                <th>Trạng Thái</th>
                                <th>Thao Tác</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleRequests.length === 0 ? (
                                <tr>
                                    <td colSpan={9} className="text-center py-8 text-[var(--muted)]">
                                        Không có yêu cầu khiếu nại nào phù hợp.
                                    </td>
                                </tr>
                            ) : (
                                visibleRequests.map(r => (
                                    <tr key={r.id}>
                                        <td className="font-mono font-bold text-[var(--primary)]">{r.id}</td>
                                        <td className="font-mono">{r.orderId}</td>
                                        <td className="font-medium">{r.customer}</td>
                                        <td className="text-xs text-[var(--muted)]">{displayTime(r.createdAt)}</td>
                                        <td>
                                            <span className="font-semibold text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                                                {r.resolution}
                                            </span>
                                        </td>
                                        <td className="text-xs">{r.reason}</td>
                                        <td className="text-right font-bold text-red-600">
                                            {r.amount > 0 ? formatCurrency(r.amount) : "—"}
                                        </td>
                                        <td>
                                            <span className={`badge ${statusClasses[r.status]}`}>
                                                {statusLabels[r.status]}
                                            </span>
                                        </td>
                                        <td>
                                    <button className="btn btn-secondary btn-sm" onClick={() => setSelectedId(r.id)}>
                                        Chi tiết
                                    </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            <Modal
                open={!!selected}
                onClose={() => setSelectedId(null)}
                title={`Chi Tiết Yêu Cầu ${selected?.id || ""}`}
                size="lg"
            >
                {selected && (
                    <div className="space-y-4">
                        <div className="bg-[var(--background)] p-4 rounded-xl space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-[var(--muted)]">Đơn hàng gốc:</span>
                                <span className="font-mono font-bold text-[var(--primary)]">{selected.orderId}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-[var(--muted)]">Khách hàng:</span>
                                <span className="font-bold">{selected.customer}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-[var(--muted)]">Lý do khiếu nại:</span>
                                <span className="font-medium text-amber-700">{selected.reason}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-[var(--muted)]">Hướng giải quyết đề xuất:</span>
                                <span className="font-bold">{selected.resolution}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-[var(--muted)]">Số tiền đề nghị hoàn:</span>
                                <span className="font-bold text-red-600 text-base">{formatCurrency(selected.amount)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-[var(--muted)]">Trạng thái hiện tại:</span>
                                <span className={`badge ${statusClasses[selected.status]}`}>{statusLabels[selected.status]}</span>
                            </div>
                        </div>

                        {selected.details && (
                            <div className="rounded-lg border border-[var(--border)] p-3 text-sm space-y-2">
                                <p>
                                    <strong>Phạm vi:</strong>{" "}
                                    {selected.details.scope === "full-order"
                                        ? "Toàn bộ số ly còn được xử lý"
                                        : "Một hoặc vài món"}
                                </p>

                                <p>
                                    <strong>Ghi nhận:</strong>{" "}
                                    {selected.details.recordMode === "amend-original"
                                        ? "Điều chỉnh đơn và hóa đơn gốc"
                                        : "Tạo đơn thay thế liên kết đơn gốc"}
                                </p>

                                <ul className="space-y-1">
                                    {selected.details.selectedLines.map(line => {
                                        const item = selectedOrder?.items.find(
                                            value => value.id === line.itemId,
                                        );

                                        return (
                                            <li key={line.itemId}>
                                                {item?.name ?? line.itemId}
                                                {" · "}{line.quantity} ly
                                                {selected.details?.resolutionType === "exchange" && (
                                                    <>
                                                        {" → "}
                                                        {line.replacementSku
                                                            ? `${line.replacementSku}, M, không topping`
                                                            : "Làm lại đúng món và tùy chọn cũ"}
                                                    </>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        )}

                        {selected.preview && (
                            <ReturnCostBox preview={selected.preview} />
                        )}

                        {selected.reviewedAt && (
                            <div className="text-sm text-[var(--muted)] space-y-1">
                                <p>
                                    Người xử lý: {selected.reviewer}
                                    {" · "}{displayTime(selected.reviewedAt)}
                                </p>
                                <p>{selected.reviewNote}</p>

                                {selected.newCreatedOrderId && (
                                    <Link
                                        className="text-[var(--primary)] underline"
                                        to={`/invoices/invoice-details?orderId=${encodeURIComponent(
                                            selected.newCreatedOrderId,
                                        )}`}
                                    >
                                        Xem đơn thay thế {selected.newCreatedOrderId}
                                    </Link>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </Modal>


        </>
    );
}

import { useEffect,useCallback, useRef, useState } from "react";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { ApiError, getBackendStaff } from "../../utils/backend-auth";
import PaymentDialog from "./PaymentDialog";
import { checkPaymentShift, listCurrentOpenShifts } from "./payment-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate } from "../shared/operations-api";
import { acceptOnlineOrder, cancelOrder, getOrder, orderCancelReasons, orderChannels, orderPaymentMethods, orderPaymentStatuses,
    orderReadError, orderStatuses, progressOrder, rejectOnlineOrder, reviewCancelRequest, staffCancelReasons,
    orderDiscountVnd, requiredCodShifts, type CodShift, type OrderDetail, type OrderStatus, type StaffCancelReason } from "./order-api";
import { formatCurrency, formatDateTime } from "./sales-support";

const paymentResults = {
    PENDING: "Đang chờ",
    SUCCEEDED: "Đã ghi nhận",
    FAILED: "Thất bại",
    CANCELLED: "Đã hủy",
    VOIDED: "Đã hủy khoản thu",
} as const;

type OrderAction = "reject" | "complete" | "cancel" | "approveRequest" | "rejectRequest";

function reasonsForCancellation(status: OrderStatus): StaffCancelReason[] {
    if (!canOperate("orders.cancel")) return [];
    const manager = getBackendStaff()?.role === "BRANCH_MANAGER";
    const ordinary: StaffCancelReason[] = ["STORE_CANCELLED", "OUT_OF_STOCK"];
    switch (status) {
        case "CONFIRMED": return ordinary;
        case "PENDING_CONFIRMATION":
        case "PREPARING":
        case "READY": return manager ? ordinary : [];
        case "DELIVERING": return manager ? [...ordinary, "DELIVERY_FAILED"] : ["DELIVERY_FAILED"];
        default: return [];
    }
}

function orderActions(order: OrderDetail | null) {
    return {
        canReview: order?.channel === "ONLINE" && order.status === "PENDING_CONFIRMATION" && canOperate("orders.online"),
        canComplete: order?.channel === "ONLINE" && order.status === "DELIVERING" && canOperate("orders.kitchen"),
        reasons: order ? reasonsForCancellation(order.status) : [],
        canReviewRequest: !!order?.pendingCancelRequest && canOperate("orders.cancel"),
    };
}

export function canProcessOrder(order: OrderDetail) {
    const { canReview, canComplete, reasons, canReviewRequest } = orderActions(order);
    return canReview || canComplete || reasons.length > 0 || canReviewRequest || canOperate("payments.read");
}

export default function SalesOrderDetails({ identifier, onClose, onOrderChange }: {
    identifier: string; onClose: () => void; onOrderChange: () => void;
}) {
    const load = useCallback(() => getOrder(identifier), [identifier]);
    const detail = useInventoryQuery(load, orderReadError, true);
    return <SalesOrderDialog detail={detail} onClose={onClose} onOrderChange={onOrderChange} />;
}

export function SalesOrderDialog({ detail, onClose, onOrderChange, actionsOnly = false }: {
    detail: { data: OrderDetail | null; loading: boolean; error: string; reload: () => void };
    onClose: () => void; onOrderChange?: () => void; actionsOnly?: boolean;
}) {
    const toast = useToast();
    const [editor, setEditor] = useState<{ action: OrderAction; status: OrderStatus; requestId?: string }>();
    const [codShifts, setCodShifts] = useState<CodShift[]>([]);
    const [codShiftId, setCodShiftId] = useState("");
    const [note, setNote] = useState("");
    const [reason, setReason] = useState<StaffCancelReason>("STORE_CANCELLED");
    const [actionError, setActionError] = useState("");
    const [showPayment, setShowPayment] = useState(false);
    const [saving, setSaving] = useState(false);
    const activeRequest = useRef(false);
    const order = detail.data;
const deadline=order?.status==="PENDING_CONFIRMATION"&&order.confirmDueAt?Date.parse(order.confirmDueAt):0;
const [,tick]=useState(0);
const expired=!!deadline&&deadline<=Date.now();
useEffect(()=>{
if(!deadline||deadline<=Date.now())return;
const timer=setTimeout(()=>{tick(t=>t+1);detail.reload()},deadline-Date.now()+50);
return ()=>clearTimeout(timer);
},[deadline,detail.reload]);
    const customer = order?.customer ? [order.customer.name, order.customer.phone].filter(Boolean).join(" · ") : "";
    const recipient = order?.recipient ? [order.recipient.name, order.recipient.phone, order.recipient.address].filter(Boolean).join(" · ") : "";
    const { canReview, canComplete, reasons, canReviewRequest } = orderActions(order);
    const collectCod = order?.paymentMethod === "COD" && order.paymentStatus === "UNPAID" && order.totalVnd > 0;
    const disabled = saving || detail.loading || !!detail.error;
    const request = order?.pendingCancelRequest;
    const canApproveRequest = canReviewRequest && (order?.status === "PENDING_CONFIRMATION" || order?.status === "CONFIRMED");
    const mode = editor && editor.status === order?.status && (!editor.requestId || editor.requestId === request?.id)
        ? editor.action : undefined;

    function begin(action: OrderAction, requestId?: string) {
        if (!order || disabled) return;
        setActionError("");
        setCodShifts([]);
        setCodShiftId("");
        setNote("");
        if (action === "cancel" && reasons.length) setReason(reasons[0]);
        setEditor({ action, status: order.status, requestId });
    }

    async function completeOrder(row: OrderDetail) {
        if (row.paymentMethod !== "COD" || row.paymentStatus !== "UNPAID" || row.totalVnd === 0) {
            return progressOrder(row.id, "COMPLETE", row.status);
        }
        const open = await listCurrentOpenShifts(row.branch.id);
        const assignment = getBackendStaff()?.assignments.find(item => item.branchId === row.branch.id);
        const selected = codShiftId ? open.find(shift => shift.id === codShiftId)
            : open.find(shift => shift.terminalId === assignment?.terminalId) ?? (open.length === 1 ? open[0] : undefined);
        if (!selected) {
            if (!codShiftId && open.length > 1) {
                throw new ApiError(409, "OR_SHIFT_REQUIRED", "Chọn ca đang mở để ghi nhận tiền COD.", { shifts: open });
            }
            throw new ApiError(409, "OR_SHIFT_NOT_OPEN", "Ca nhận tiền COD không còn mở tại quầy hiện hành.");
        }
        try { await checkPaymentShift(selected); }
        catch (error) {
            if (error instanceof ApiError && error.code === "PA_SHIFT_CLOSED") {
                throw new ApiError(409, "OR_SHIFT_NOT_OPEN", error.message);
            }
            throw error;
        }
        return progressOrder(row.id, "COMPLETE", row.status, selected.id);
    }

    async function changeOrder(run: () => Promise<OrderDetail>, success?: string) {
        if (disabled || activeRequest.current) return;
        activeRequest.current = true;
        setSaving(true);
        setActionError("");
        try {
            const result = await run();
            toast.success(success ?? `Đơn ${result.code} · ${orderStatuses[result.status]}`);
            setEditor(undefined);
            setNote("");
        } catch (error) {
            setActionError(orderReadError(error));
            if (mode === "complete" && error instanceof ApiError) {
                const choices = requiredCodShifts(error);
                if (choices || error.code === "OR_SHIFT_NOT_OPEN") {
                    setCodShifts(choices ?? []);
                    setCodShiftId("");
                    if (error.code === "OR_SHIFT_NOT_OPEN" && codShiftId) {
                        setActionError("Ca đã chọn không còn mở. Bấm xác nhận lại để dùng ca hiện tại hoặc chọn ca khác.");
                    }
                }
            }
            if (error instanceof ApiError && error.code === "OR_REFUND_REQUIRED" && canOperate("payments.refund")) {
                setEditor(undefined);
                setShowPayment(true);
            }
        } finally {
            detail.reload();
            onOrderChange?.();
            activeRequest.current = false;
            setSaving(false);
        }
    }

    const trimmedNote = note.trim();
    const dialogLabel = actionsOnly ? "Xử lý đơn" : "Chi tiết đơn";
    const showPaymentHistory = canOperate("payments.read") && !mode;
    const noteAction = !order ? null : mode === "reject" && canReview ? {
        label: "Lý do từ chối", button: "Xác nhận từ chối", required: true,
        run: () => rejectOnlineOrder(order.id, order.status, trimmedNote),
    } : mode === "cancel" && reasons.includes(reason) ? {
        label: "Ghi chú hủy đơn", button: "Xác nhận hủy đơn", required: true,
        run: () => cancelOrder(order.id, order.status, reason, trimmedNote),
    } : mode === "approveRequest" && request && canApproveRequest ? {
        label: "Ghi chú duyệt yêu cầu (không bắt buộc)", button: "Xác nhận duyệt hủy", required: false,
        run: () => reviewCancelRequest(request.id, "approve", trimmedNote),
        success: `Đã duyệt yêu cầu hủy đơn ${order.code}.`,
    } : mode === "rejectRequest" && request && canReviewRequest ? {
        label: "Lý do từ chối yêu cầu hủy", button: "Xác nhận từ chối yêu cầu", required: true,
        run: () => reviewCancelRequest(request.id, "reject", trimmedNote),
        success: `Đã từ chối yêu cầu hủy đơn ${order.code}.`,
    } : null;

    return (
        <Modal isOpen title={order ? `${dialogLabel} ${order.code}` : `${dialogLabel} hàng`} size={actionsOnly ? "lg" : "xl"} onClose={() => { if (!activeRequest.current) onClose(); }}>
            <InventoryError message={detail.error} retry={detail.reload} />
            {detail.loading && !order && <p role="status">Đang tải chi tiết đơn hàng…</p>}
            {order && <div className="space-y-4">
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                    <p><strong>Chi nhánh</strong> {order.branch.code} · {order.branch.name}</p>
                    <p><strong>Thời gian</strong> {formatDateTime(order.createdAt)}</p>
{order.status==="PENDING_CONFIRMATION"&&order.confirmDueAt&&<p><strong>Hạn tiếp nhận</strong> {formatDateTime(order.confirmDueAt)} {expired&&"· Đã hết hạn"}</p>}
                    <p><strong>Kênh bán</strong> {orderChannels[order.channel]}</p>
                    <p><strong>Số thứ tự</strong> {order.queueNumber}</p>
                    <p><strong>Trạng thái</strong> {orderStatuses[order.status]}</p>
                    <p><strong>Thanh toán</strong> {orderPaymentStatuses[order.paymentStatus]} · {orderPaymentMethods[order.paymentMethod]}</p>
                    <p><strong>Khách hàng</strong> {customer || order.recipient?.name || "Khách vãng lai"}</p>
                    {recipient && <p><strong>Người nhận</strong> {recipient}</p>}
                    {order.note && <p className="whitespace-pre-wrap sm:col-span-2"><strong>Ghi chú</strong> {order.note}</p>}
                    {order.cancelReason && <p><strong>Lý do hủy</strong> {orderCancelReasons[order.cancelReason]}</p>}
                    {order.cancelNote && <p className="whitespace-pre-wrap sm:col-span-2"><strong>Ghi chú hủy</strong> {order.cancelNote}</p>}
                    {order.pendingCancelRequest && <p className="whitespace-pre-wrap sm:col-span-2"><strong>Yêu cầu hủy đang chờ</strong> {order.pendingCancelRequest.reason} · {formatDateTime(order.pendingCancelRequest.createdAt)}</p>}
                </div>

                {actionError && <p role="alert" className="text-sm text-[var(--danger)]">{actionError}</p>}
                {showPayment && <PaymentDialog key={order.id} order={order} onClose={() => setShowPayment(false)}
                    onRefresh={() => {
                        detail.reload();
                        setActionError("");
                        setEditor(undefined);
                        onOrderChange?.();
                    }} />}
                {noteAction ? (
                    <form className="space-y-2" onSubmit={event => {
                        event.preventDefault();
                        if (!noteAction.required || trimmedNote.length >= 3) void changeOrder(noteAction.run, noteAction.success);
                    }}>
                        {mode === "cancel" && <label className="form-label">Lý do hủy đơn
                            <select className="form-input form-select" disabled={disabled} value={reason}
                                onChange={event => setReason(event.target.value as StaffCancelReason)}>
                                {reasons.map(value => <option key={value} value={value}>{staffCancelReasons[value]}</option>)}
                            </select>
                        </label>}
                        {(mode === "cancel" || mode === "approveRequest") && order.paymentStatus === "PAID" &&
                            <p className="text-sm">Khi hủy đơn, khoản thu sẽ được hủy nếu ca thu còn mở.</p>}
                        <label className="form-label">{noteAction.label}
                            <textarea className="form-input" required={noteAction.required} minLength={noteAction.required ? 3 : undefined} maxLength={500} disabled={disabled}
                                value={note} onChange={event => setNote(event.target.value)} />
                        </label>
                        <div className="flex flex-wrap gap-2">
                            <button className="btn btn-secondary btn-sm" type="button" disabled={saving} onClick={() => setEditor(undefined)}>Quay lại</button>
                            <button className="btn btn-danger btn-sm" type="submit" disabled={disabled || (noteAction.required && trimmedNote.length < 3)}>{noteAction.button}</button>
                        </div>
                    </form>
                ) : canComplete && mode === "complete" ? <div className="space-y-2">
                    <p className="text-sm">{collectCod
                        ? `Xác nhận đơn đã giao và đã thu ${formatCurrency(order.totalVnd)} COD.` : "Xác nhận khách đã nhận đơn."}</p>
                    {codShifts.length > 0 && <label className="form-label">Ca nhận tiền COD
                        <select className="form-input form-select" value={codShiftId} disabled={disabled}
                            onChange={event => setCodShiftId(event.target.value)}>
                            <option value="">Chọn ca đang mở</option>
                            {codShifts.map(shift => <option key={shift.id} value={shift.id}>{shift.terminalCode}</option>)}
                        </select>
                    </label>}
                    <div className="flex flex-wrap gap-2">
                        <button className="btn btn-secondary btn-sm" type="button" disabled={saving} onClick={() => { setEditor(undefined); setActionError(""); }}>Quay lại</button>
                        <button className="btn btn-primary btn-sm" type="button" disabled={disabled || (codShifts.length > 0 && !codShiftId)}
                            onClick={() => void changeOrder(() => completeOrder(order))}>
                            {collectCod ? "Đã giao và thu tiền" : "Hoàn tất giao hàng"}
                        </button>
                    </div>
                </div> : (showPaymentHistory || canReview || canComplete || reasons.length > 0 || canReviewRequest) && <div className="flex flex-wrap gap-2">
                    {showPaymentHistory && <button type="button" className="btn btn-secondary btn-sm" disabled={disabled}
                        onClick={() => setShowPayment(true)}>Lịch sử thanh toán</button>}
                    {canReview && <>
                        <button className="btn btn-primary btn-sm" type="button" disabled={disabled||expired}
                            onClick={() => void changeOrder(() => acceptOnlineOrder(order.id, order.status))}>Tiếp nhận đơn</button>
                        <button className="btn btn-secondary btn-sm" type="button" disabled={disabled} onClick={() => begin("reject")}>Từ chối đơn</button>
                    </>}
                    {canComplete && <button className="btn btn-primary btn-sm" type="button" disabled={disabled}
                        onClick={() => begin("complete")}>Xác nhận đã giao</button>}
                    {reasons.length > 0 && <button className="btn btn-secondary btn-sm text-[var(--danger)]" type="button" disabled={disabled}
                        onClick={() => begin("cancel")}>{reasons.length === 1 && reasons[0] === "DELIVERY_FAILED" ? "Báo giao thất bại" : "Hủy đơn"}</button>}
                    {canApproveRequest && request && <button className="btn btn-secondary btn-sm" type="button" disabled={disabled}
                        onClick={() => begin("approveRequest", request.id)}>Duyệt yêu cầu hủy</button>}
                    {canReviewRequest && request && <button className="btn btn-secondary btn-sm" type="button" disabled={disabled}
                        onClick={() => begin("rejectRequest", request.id)}>Từ chối yêu cầu hủy</button>}
                </div>}

                {!actionsOnly && <>
                <DataTable caption="Món trong đơn" data={order.items} rowKey={item => item.id} pagination={false} columns={[
                    { id: "product", header: "Món", render: item => (
                        <div>
                            <strong>{item.productName}</strong> · {item.sizeCode === "ONE" ? "Một phần" : item.sizeCode}
                            {item.options.length > 0 && <p className="text-sm">{item.options.map(option =>
                                option.quantity > 1 ? `${option.name} ×${option.quantity}` : option.name).join(" · ")}</p>}
                            {item.note && <p className="whitespace-pre-wrap text-sm text-[var(--muted)]">{item.note}</p>}
                        </div>
                    ) },
                    { id: "quantity", header: "SL", render: item => item.quantity },
                    { id: "price", header: "Đơn giá", render: item => formatCurrency(item.unitPriceVnd), className: "whitespace-nowrap" },
                    { id: "total", header: "Thành tiền", render: item => formatCurrency(item.lineTotalVnd), className: "whitespace-nowrap" },
                ]} />

                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                    <div><dt>Tạm tính</dt><dd>{formatCurrency(order.subtotalVnd)}</dd></div>
                    <div><dt>{order.promotionDiscountVnd || order.manualDiscountVnd ? "Ưu đãi chiết khấu" : "Ưu đãi hội viên"}</dt>
                        <dd>{formatCurrency(orderDiscountVnd(order))}
                            {order.manualDiscount && <small className="block break-words">Giảm thủ công {order.manualDiscount.percent}% · {order.manualDiscount.reason}</small>}
                        </dd>
                    </div>
                    <div><dt>Phí giao hàng</dt><dd>{formatCurrency(order.shippingFeeVnd)}</dd></div>
                    <div className="font-bold"><dt>Tổng tiền</dt><dd>{formatCurrency(order.totalVnd)}</dd></div>
                </dl>

                <section aria-label="Khoản thu">
                    <h3 className="font-bold">Khoản thu</h3>
                    {order.payments.length === 0 ? <p className="text-sm text-[var(--muted)]">Chưa có khoản thu được ghi nhận.</p> : (
                        <ul className="space-y-1 text-sm">
                            {order.payments.map(payment => (
                                <li key={payment.id}>
                                    {orderPaymentMethods[payment.method]} · {paymentResults[payment.status]} · {formatCurrency(payment.amountVnd)}
                                    {payment.tenderedVnd !== null && <> · Tiền nhận {formatCurrency(payment.tenderedVnd)}</>}
                                    {payment.changeVnd !== null && <> · Tiền thối {formatCurrency(payment.changeVnd)}</>}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                {order.timeline.length > 0 && <section aria-label="Lịch sử trạng thái">
                    <h3 className="font-bold">Lịch sử trạng thái</h3>
                    <ol className="list-decimal space-y-1 pl-5 text-sm">
                        {order.timeline.map((event, index) => (
                            <li key={`${event.at}-${index}`}>
                                {formatDateTime(event.at)} · {event.fromStatus && `${orderStatuses[event.fromStatus]} → `}{orderStatuses[event.toStatus]}
                                {event.note && <> · {event.note}</>}
                            </li>
                        ))}
                    </ol>
                </section>}
                </>}
            </div>}
        </Modal>
    );
}

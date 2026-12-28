import { useCallback, useEffect, useRef, useState } from "react";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { ApiError, getBackendStaff } from "../../utils/backend-auth";
import { formatCurrency, formatDateTime } from "../../utils/format";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate } from "../shared/operations-api";
import { orderPaymentMethods, orderPaymentStatuses, type OrderDetail } from "./order-api";
import {
  canUsePaymentShift, cancelPayment, cashMethod, checkPaymentShift, createPayment, getPayment, listCurrentOpenShifts, listPayments, paymentError,
  pendingCreation, pendingRefund, refundable, refundPayment, settlePayment, type PaymentHistory,
} from "./payment-api";

const labels = {
  PENDING: "Đang chờ", SUCCEEDED: "Đã ghi nhận", CANCELLED: "Đã hủy",
  FAILED: "Thất bại", VOIDED: "Đã hủy khoản thu",
};
const actions = {
  create: "Tạo phiên thanh toán", cancel: "Hủy lần thanh toán", confirm: "Xác nhận thu tiền",
  verify: "Xác minh", refund: "Hoàn tiền",
};
type Action = keyof typeof actions;
type Editor = { action: Action; payment?: PaymentHistory };
type Props = {
  order: OrderDetail; onClose: () => void; onRefresh: () => void | Promise<void>;
  initialKey?: string; onPark?: () => void; refundOnly?: boolean;
};

export default function PaymentDialog({ order, onClose, onRefresh, initialKey, onPark, refundOnly }: Props) {
  const toast = useToast();
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const initial = useRef(initialKey);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const startAtCheckout = Boolean(initialKey && order.status === "AWAITING_PAYMENT");
  const load = useCallback(async () => {
    const actor = getBackendStaff()?.id;
    const rows = await listPayments(order.id);
    // Only the POS checkout that created the order may start the first attempt automatically.
    if (initial.current && mounted.current && actor === getBackendStaff()?.id && !rows.length &&
        startAtCheckout && canOperate("payments.collect")) {
      const key = initial.current;
      initial.current = undefined;
      try {
        const payment = await createPayment(order.id, order.paymentMethod, undefined, key);
        return [{ ...payment, refunds: [] }];
      } catch (cause) {
        if (cause instanceof ApiError && cause.code === "PA_PENDING_EXISTS") return listPayments(order.id);
        throw cause;
      }
    }
    initial.current = undefined;
    return rows;
  }, [order.id, order.paymentMethod, startAtCheckout]);
  const history = useInventoryQuery(load, paymentError);
  const pending = history.data?.find(row => row.status === "PENDING");
  const [current, setCurrent] = useState<PaymentHistory>();
  const [pollError, setPollError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const latestUpdate = useRef(onRefresh);
  latestUpdate.current = onRefresh;
  const refresh = useCallback(async (keepEditor = false) => {
    setRefreshing(true);
    if (!keepEditor) setEditor(undefined);
    setCurrent(undefined);
    setPollError("");
    history.reload();
    try { await latestUpdate.current(); }
    catch (cause) { setError(paymentError(cause)); }
    finally { setRefreshing(false); }
  }, [history.reload]);

  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!order.paymentDueAt || order.status !== "AWAITING_PAYMENT") return;
    // The order sweeper runs separately from payment expiration.
    const delay = Math.max(0, Date.parse(order.paymentDueAt) - Date.now());
    const deadline = window.setTimeout(() => setExpired(true), delay);
    const timer = expired ? window.setInterval(() => {
      if (!document.hidden && !busy.current) void refresh();
    }, 8000) : undefined;
    return () => { window.clearTimeout(deadline); window.clearInterval(timer); };
  }, [order.paymentDueAt, order.status, expired, refresh]);

  useEffect(() => {
    if (!pending || saving || refreshing) return;
    let active = true;
    let timer: number;
    let polling = false;
    async function poll() {
      if (!active || polling || document.hidden) return;
      polling = true;
      window.clearTimeout(timer);
      try {
        const result = await getPayment(pending!.id);
        if (!active || busy.current) return;
        setPollError("");
        if (result.status !== "PENDING") {
          await refresh();
          return;
        }
        setCurrent(result);
      } catch (cause) {
        if (!active) return;
        setPollError(paymentError(cause));
        if (cause instanceof ApiError && [401, 403, 404, 429].includes(cause.status)) return;
      } finally { polling = false; }
      if (active) timer = window.setTimeout(poll, 4000);
    }
    void poll();
    document.addEventListener("visibilitychange", poll);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [pending, saving, refreshing, refresh]);

  const disabled = saving || refreshing || history.loading;
  async function submit(run: () => Promise<string>) {
    if (busy.current || disabled) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const message = await run();
      toast.info(message);
      await refresh();
    } catch (cause) {
      setError(paymentError(cause));
      // Keep the form open so user inputs are preserved on errors.
      if (!(cause instanceof ApiError && cause.status === 422)) await refresh(true);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  const staff = getBackendStaff();
  const canCollect = !refundOnly && canOperate("payments.collect") &&
    !!staff && (staff.role === "ADMIN" || staff.assignments.some(a => a.branchId === order.branch.id));
  const canStart = !expired && canCollect && !pending && order.totalVnd > 0 && order.paymentStatus === "UNPAID" &&
    !["COMPLETED", "CANCELLED"].includes(order.status);
  const open = (action: Action, payment?: PaymentHistory) => {
    setError("");
    setEditor({ action, payment });
  };
  // Only a single transaction can share its action row with order-wide controls.
  // The POS checkout keeps its separate parking controls.
  const inlineActions = !onPark && history.data?.length === 1;
  const orderActions = <>
    {history.data && canStart && <button type="button" disabled={disabled} className="btn btn-primary btn-sm" onClick={() => open("create")}>{actions.create}</button>}
    <button type="button" disabled={disabled} className="btn btn-secondary btn-sm" onClick={() => { setError(""); void refresh(); }}>Tải lại</button>
    {onPark && <button type="button" disabled={disabled} className="btn btn-secondary btn-sm" onClick={onPark}>Để đơn chờ và bán đơn khác</button>}
  </>;
  return <Modal open size="lg" title={`Thanh toán · ${order.code}`} onClose={() => { if (!busy.current) onClose(); }}>
    <div className="space-y-3 text-sm">
      <p><strong>{formatCurrency(order.totalVnd)}</strong> · {orderPaymentStatuses[order.paymentStatus]} · Mô phỏng, không chuyển tiền thật.</p>
      {order.paymentDueAt && order.status === "AWAITING_PAYMENT" && <p>Hạn thanh toán {formatDateTime(order.paymentDueAt)}</p>}
      {expired && order.status === "AWAITING_PAYMENT" && <p role="status">Đã đến hạn thanh toán. Đang kiểm tra lại đơn…</p>}
      <InventoryError message={history.error || pollError} retry={() => void refresh()} />
      {error && <p role="alert" className="text-[var(--danger)]">{error}</p>}
      {history.loading && <p role="status">Đang tải giao dịch…</p>}
      {history.data?.length === 0 && <p>Chưa có giao dịch.</p>}
      {editor ? <PaymentForm order={order} editor={editor} disabled={disabled} submit={submit}
        back={() => { setEditor(undefined); setError(""); }} /> : <>
        {history.data?.map(row => {
          const payment = current?.id === row.id ? current : row;
          const waiting = payment.status === "PENDING";
          const remaining = refundable(payment);
          return <section key={payment.id} className="space-y-2 border-t border-[var(--border)] pt-3">
            <p><strong>{orderPaymentMethods[payment.method]} · {labels[payment.status]} · {formatCurrency(payment.amountVnd)}</strong></p>
            <p>{formatDateTime(payment.createdAt)}
              {payment.tenderedVnd !== null && <> · Tiền nhận {formatCurrency(payment.tenderedVnd)}</>}
              {payment.changeVnd !== null && <> · Tiền thối {formatCurrency(payment.changeVnd)}</>}
              {payment.failureReason && <> · {payment.failureReason === "PAYMENT_EXPIRED" ? "Quá hạn thanh toán" : payment.failureReason}</>}
            </p>
            {payment.refunds.map(r => <p key={r.id} className="break-words">Đã hoàn {formatCurrency(r.amountVnd)} · {formatDateTime(r.createdAt)} · {r.reason}</p>)}
            {payment.status === "SUCCEEDED" && <p>Còn có thể hoàn {formatCurrency(remaining)}</p>}
            {waiting && payment.expiresAt && <p>Phiên hết hạn {formatDateTime(payment.expiresAt)}</p>}
            {waiting && (payment.qrDataUrl || payment.checkoutUrl) && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                {payment.qrDataUrl && (
                  <img src={payment.qrDataUrl} alt="Mã QR thanh toán" className="h-28 w-28 rounded-lg border border-[var(--border)] bg-white p-1" />
                )}
                {payment.checkoutUrl && (
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold">Trang thanh toán mô phỏng</div>
                    <a href={payment.checkoutUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                      Mở trang thanh toán QR
                    </a>
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {!refundOnly && waiting && (["confirm", "verify", "cancel"] as const).map(action =>
                (action === "verify" ? canOperate("payments.verify") : canCollect) &&
                <button type="button" className="btn btn-secondary btn-sm" key={action} disabled={disabled}
                  onClick={() => open(action, payment)}>{actions[action]}</button>)}
              {payment.status === "SUCCEEDED" && canOperate("payments.refund") &&
                <RefundButton payment={payment} disabled={disabled} onClick={() => open("refund", payment)} />}
              {inlineActions && orderActions}
            </div>
          </section>;
        })}
        {!inlineActions && <div className="flex flex-wrap gap-2">{orderActions}</div>}
      </>}
    </div>
  </Modal>;
}

function RefundButton({ payment, disabled, onClick }: { payment: PaymentHistory; disabled: boolean; onClick: () => void }) {
  try {
    const retry = pendingRefund(payment.id);
    if (!retry && refundable(payment) <= 0) return null;
    return <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={onClick}>
      {retry ? "Kiểm tra yêu cầu hoàn" : actions.refund}
    </button>;
  } catch (cause) { return <p role="alert">{paymentError(cause)}</p>; }
}

function PaymentForm({ order, editor, disabled, submit, back }: {
  order: OrderDetail; editor: Editor; disabled: boolean;
  submit: (run: () => Promise<string>) => Promise<void>; back: () => void;
}) {
  const { action, payment } = editor;
  const refund = action === "refund";
  const creating = action === "create";
  const settling = action === "confirm" || action === "verify";
  const cash = cashMethod(payment?.method ?? order.paymentMethod);
  const needsShift = creating || (refund && cash);
  const fullOnly = refund && !["COMPLETED", "CANCELLED"].includes(order.status);
  const remaining = payment ? refundable(payment) : 0;
  const [retry] = useState(() => refund && payment ? pendingRefund(payment.id)?.input : undefined);
  const [retryCreate] = useState(() => creating ? pendingCreation(order.id)?.input : undefined);
  const [amount, setAmount] = useState(refund ? String(retry?.amountVnd ?? remaining) : "");
  const [note, setNote] = useState(retry?.reason ?? "");
  const [shiftId, setShiftId] = useState("");
  const [outcome, setOutcome] = useState<"SUCCEEDED" | "FAILED" | "CANCELLED">("SUCCEEDED");
  const loadShifts = useCallback(async () => {
    if (!needsShift || retry || retryCreate) return [];
    return (await listCurrentOpenShifts(order.branch.id)).filter(row => canUsePaymentShift(row));
  }, [needsShift, retry, retryCreate, order.branch.id]);
  const shifts = useInventoryQuery(loadShifts, paymentError);
  const selected = shifts.data?.find(row => row.id === shiftId) ?? (shifts.data?.length === 1 ? shifts.data[0] : undefined);
  const tender = settling && cash && outcome === "SUCCEEDED";
  const min = tender ? payment!.amountVnd : 1;
  const max = refund ? remaining : 2_000_000_000;
  const invalidAmount = (refund || tender) && (!Number.isSafeInteger(Number(amount)) || Number(amount) < min || Number(amount) > max);
  const invalid = !retry && !retryCreate && (invalidAmount || (needsShift && !selected) || ((action === "verify" || refund) && !note.trim()));

  async function save() {
    if (needsShift && !retry && !retryCreate && selected) {
      try { await checkPaymentShift(selected); }
      catch (error) { shifts.reload(); throw error; }
    }
    if (creating) {
      const result = await createPayment(order.id, order.paymentMethod, retryCreate ? retryCreate.shiftId : selected!.id);
      return labels[result.status];
    }
    if (refund) {
      const result = await refundPayment(payment!.id, retry ?? {
        amountVnd: Number(amount), reason: note.trim(), ...(selected && { shiftId: selected.id }),
      });
      return `Đã hoàn ${formatCurrency(result.amountVnd)} (mô phỏng).`;
    }
    if (settling && outcome === "SUCCEEDED" && payment?.shiftId) {
      const open = (await listCurrentOpenShifts(order.branch.id))
        .find(row => row.id === payment.shiftId && canUsePaymentShift(row));
      if (!open) throw new ApiError(409, "PA_SHIFT_CLOSED", "Giao dịch gắn với ca không còn mở tại quầy hiện hành.");
      await checkPaymentShift(open);
    }
    const result = action === "cancel" ? await cancelPayment(payment!.id) :
      await settlePayment(payment!.id, action, { outcome, note: note.trim(), ...(tender && { tenderedVnd: Number(amount) }) });
    return labels[result.status] + (result.changeVnd === null ? "" : " · Tiền thối " + formatCurrency(result.changeVnd));
  }

  return <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (!invalid) void submit(save); }}>
    <strong>{actions[action]} · {orderPaymentMethods[payment?.method ?? order.paymentMethod]}</strong>
    {action === "cancel" && <p>Chỉ hủy lần thanh toán đang chờ. Đơn vẫn có thể thanh toán lại trước hạn.</p>}
    {retry ? <p>Gửi lại đúng yêu cầu hoàn {formatCurrency(retry.amountVnd)} · {retry.reason}. Hệ thống dùng lại mã yêu cầu cũ để tránh hoàn hai lần.</p> : <>
      {fullOnly && <p role="alert">Hoàn toàn bộ số còn lại sẽ đồng thời hủy đơn đang xử lý.</p>}
      {retryCreate && <p>Kiểm tra lại yêu cầu tạo phiên trước đó bằng cùng mã yêu cầu.</p>}
      {needsShift && !retryCreate && <>
        <InventoryError message={shifts.error} retry={shifts.reload} />
        <label className="form-label">Ca đang mở
          <select className="form-input form-select" value={selected?.id ?? ""} disabled={disabled} required onChange={e => setShiftId(e.target.value)}>
            <option value="">{shifts.loading ? "Đang tải ca…" : shifts.data?.length ? "Chọn ca" : "Chưa có ca phù hợp"}</option>
            {shifts.data?.map(row => <option value={row.id} key={row.id}>{row.terminalCode} · {formatDateTime(row.openedAt)}</option>)}
          </select>
        </label>
      </>}
      {settling && <label className="form-label">Kết quả
        <select className="form-input form-select" disabled={disabled} value={outcome} onChange={e => setOutcome(e.target.value as typeof outcome)}>
          <option value="SUCCEEDED">Thành công</option><option value="FAILED">Thất bại</option><option value="CANCELLED">Đã hủy</option>
        </select>
      </label>}
      {(refund || tender) && <label className="form-label">{refund ? "Số tiền hoàn" : "Tiền khách đưa"}
        <input type="number" className="form-input" min={min} max={max} required readOnly={fullOnly} disabled={disabled}
          value={amount} onChange={e => setAmount(e.target.value)} />
        {amount && invalidAmount && <span role="alert">{refund ? "Số tiền hoàn vượt giới hạn." : "Tiền khách đưa chưa đủ hoặc không hợp lệ."}</span>}
      </label>}
      {(settling || refund) && <label className="form-label">{refund ? "Lý do hoàn" : "Ghi chú"}
        <textarea className="form-input" required={refund || action === "verify"} maxLength={300} disabled={disabled}
          value={note} onChange={e => setNote(e.target.value)} />
      </label>}
    </>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={back}>Quay lại</button>
      <button type="submit" className={`btn btn-sm ${refund || action === "cancel" ? "btn-danger" : "btn-primary"}`} disabled={disabled || invalid}>
        {disabled ? "Đang xử lý…" : retry ? "Gửi lại yêu cầu hoàn" : refund ? "Xác nhận hoàn tiền" : "Xác nhận"}
      </button>
    </div>
  </form>;
}

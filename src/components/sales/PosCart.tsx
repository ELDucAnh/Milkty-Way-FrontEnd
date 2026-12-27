import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PosDraftDialog from "./PosDraftDialog";
import Modal from "../common/Modal";
import ConfirmDialog from "../common/ConfirmDialog";
import { formatCurrency } from "../../utils/format";
import { MAX_LINE_QUANTITY, type CartLine } from "../../pages/sales/pos-catalog-api";
import { MAX_POS_MONEY, appliedPromotionNotice, posOrderResultLabel, promotionNotice, type CartQuote, type ManualDiscount, type PosChannel, type PosPayment, type ResumedDraft } from "../../pages/sales/pos-order-api";
import { orderDiscountVnd, orderPaymentMethods, type OrderDetail } from "../../pages/sales/order-api";
import { canOperate } from "../../pages/shared/operations-api";
import { getBackendBranchId } from "../../utils/backend-auth";
import { useInventoryQuery } from "../../pages/inventory/inventory-ui";
import { availableCounterPromotions, promotionError } from "../../pages/sales/promotions-api";

const paymentMethods = ["CASH", "BANK_TRANSFER", "CARD"] as const;

function VoucherSuggestions({ branchId, channel, codes, disabled, onPick }: {
    branchId: string; channel: PosChannel; codes: string[]; disabled: boolean; onPick: (code: string) => void;
}) {
    const load = useCallback(() => availableCounterPromotions(branchId, channel), [branchId, channel]);
    const suggestions = useInventoryQuery(load, promotionError);
    if (suggestions.loading) return <p className="text-xs mt-2" role="status">Đang tải mã gợi ý…</p>;
    if (suggestions.error) return <p className="text-xs mt-2" role="alert">
        Chưa tải được gợi ý. Bạn vẫn có thể nhập mã.{" "}
        <button type="button" className="btn btn-ghost btn-sm" onClick={suggestions.reload}>Thử lại</button>
    </p>;
    if (!suggestions.data?.length) return <p className="text-xs text-[var(--muted)] mt-2">Chưa có mã gợi ý tại quầy.</p>;
    return <div className="flex flex-wrap gap-2 mt-2 max-h-32 overflow-y-auto" role="group" aria-label="Mã gợi ý tại quầy">
        {suggestions.data.map(({ code, name, benefit, naturalRuleText }) => (
            <button type="button" key={code} className="btn btn-secondary btn-sm max-w-full"
                title={[name, benefit, naturalRuleText].filter(Boolean).join("\n")}
                aria-description={[benefit, naturalRuleText].filter(Boolean).join(". ") || undefined}
                disabled={disabled || codes.includes(code)} onClick={() => onPick(code)}>
                <span className="truncate">{code} · {name}</span>
            </button>
        ))}
    </div>;
}

export default function PosCart({ items, quote, quoteError, busy, branchId, counterId, onChange, pendingTakeaway, awaitingPayment,
    note, setNote, onHold, retryHold, onRestore, terminalId, draftCount, reloadDrafts, activeDraftId,
    customerPhone, onMemberLookup, promotionCodes, onApplyCodes, manualDiscount, manualLimit, onManualDiscount, checkoutError, checkingOut, pending, checkoutBlocked, activeShift, shiftLoading,
    onReloadShift, needsPriceReview, onAcceptPrices, onCheckout, lastOrder }: {
  items: CartLine[]; quote: CartQuote | null; quoteError: string; busy: boolean;
  branchId: string; counterId: string; onChange: (items: CartLine[]) => void;
  pendingTakeaway: boolean;
  terminalId: string; draftCount?: number; reloadDrafts: () => void; activeDraftId?: string;
  note: string; setNote: (note: string) => void; retryHold: boolean;
  onHold: () => Promise<void>; onRestore: (result: ResumedDraft) => void;
  awaitingPayment?: OrderDetail["paymentMethod"];
  customerPhone: string; onMemberLookup: (phone: string) => Promise<string | undefined>;
  promotionCodes: string[]; onApplyCodes: (codes: string[]) => Promise<string | undefined>;
  manualDiscount?: ManualDiscount; manualLimit: number; onManualDiscount: (discount: ManualDiscount | null) => Promise<string | undefined>;
  checkoutError: string; checkingOut: boolean; pending: boolean; checkoutBlocked: boolean;
  activeShift: boolean; shiftLoading: boolean; onReloadShift: () => void;
  needsPriceReview: boolean; onAcceptPrices: () => void;
  onCheckout: (payment?: PosPayment, note?: string) => Promise<void>;
  lastOrder?: OrderDetail;
}) {
    const [panel, setPanel] = useState<"member" | "voucher" | "drafts" | null>(null);
    const [clearOpen, setClearOpen] = useState(false);
    const [confirmPayment, setConfirmPayment] = useState<Exclude<PosPayment["method"], "CASH">>();
    const [selectedMethod, setPaymentMethod] = useState<PosPayment["method"]>("CASH");
    const [paidInput, setPaidInput] = useState("");

    const [memberPhone, setMemberPhone] = useState("");
    const [memberError, setMemberError] = useState("");
    const [codeInput, setCodeInput] = useState("");
    const [manualPercent, setManualPercent] = useState("");
    const [manualReason, setManualReason] = useState("");
    const [manualError, setManualError] = useState("");
    function openVoucher() {
        setCodeInput(promotionCodes.join(", "));
        setManualPercent(manualDiscount ? String(manualDiscount.percent) : "");
        setManualReason(manualDiscount?.reason ?? "");
        setManualError("");
        setPanel("voucher");
    }
    async function applyManual(discount: ManualDiscount | null) {
        const error = await onManualDiscount(discount);
        setManualError(error ?? "");
        if (!error && !discount) {
            setManualPercent("");
            setManualReason("");
        }
    }
    const branchUuid = getBackendBranchId();
    const codes = [...new Set(codeInput.toUpperCase().split(/[,;\s]+/).filter(Boolean))];
    const codeError = codes.length > 5 ? "Chỉ được dùng tối đa 5 mã." :
        codes.some(code => code.length > 30) ? "Mỗi mã tối đa 30 ký tự." : "";
    const codesChanged = codes.join(",") !== promotionCodes.join(",");
    function applyCodes(next: string[]) {
        if (busy || !items.length || codeError || next.length > 5) return;
        setCodeInput(next.join(", "));
        void onApplyCodes(next);
    }
    const total = quote?.isValid && !quoteError ? quote.totalVnd : null;
    const freeOrder = total === 0;
    const paymentMethod = freeOrder ? "CASH" : awaitingPayment ?? selectedMethod;
    const tendered = freeOrder ? 0 : Number(paidInput);
    const validTender = freeOrder || (!!paidInput && Number.isSafeInteger(tendered) && tendered >= 0 && tendered <= MAX_POS_MONEY);
    const canPay = !busy && items.length > 0 && activeShift && !needsPriceReview &&
        total !== null && total <= MAX_POS_MONEY && (paymentMethod !== "CASH" || (validTender && tendered >= total));
    const checkoutDisabled = checkingOut || checkoutBlocked || (!pending && !canPay);
    const receipt = items.length === 0 ? lastOrder : undefined;
    const cashPayment = receipt?.status !== "CANCELLED" && receipt?.paymentStatus === "PAID"
        ? receipt.payments.find(payment => payment.method === "CASH" && payment.status === "SUCCEEDED") : undefined;
    const change = cashPayment?.changeVnd ?? (total !== null && !freeOrder && validTender ? Math.max(0, tendered - total) : null);
    const canHold = !!items.length && (!busy || retryHold) && !checkoutBlocked && canOperate("orders.pos");
    const startCheckout = useCallback(() => {
        if (checkoutDisabled) return;
        if (pending) { void onCheckout(); return; }
        if (paymentMethod === "CASH") void onCheckout({ method: "CASH", tenderedVnd: tendered }, note.trim());
        else if (paymentMethod === "BANK_TRANSFER" || paymentMethod === "CARD") setConfirmPayment(paymentMethod);
    }, [checkoutDisabled, pending, onCheckout, paymentMethod, tendered, note]);

    useEffect(() => {
        if (items.length === 0) {
            setPaidInput("");
            setPaymentMethod("CASH");
        }
    }, [items.length]);

    useEffect(() => {
        function shortcuts(event: KeyboardEvent) {
            if (event.repeat || event.isComposing || event.metaKey || document.querySelector('[role="dialog"]')) return;
            if (event.altKey && !event.ctrlKey && event.key.toLowerCase() === "d" && paymentMethod === "CASH") {
                event.preventDefault(); if (!busy && total !== null && !freeOrder) setPaidInput(String(total));
            } else if (event.altKey && !event.ctrlKey && event.key.toLowerCase() === "h") {
                event.preventDefault(); if (canHold) void onHold();
            } else if (event.ctrlKey && !event.altKey && event.key === "Enter") {
                event.preventDefault(); startCheckout();
            }
        }
        window.addEventListener("keydown", shortcuts);
        return () => window.removeEventListener("keydown", shortcuts);
    }, [busy, total, freeOrder, paymentMethod, canHold, onHold, startCheckout]);
    function changeQuantity(id: string, quantity: number) {
        if (quantity < 1 || quantity > MAX_LINE_QUANTITY || busy) return;
        onChange(items.map((item) => item.id === id ? { ...item, quantity } : item));
    }
    async function lookupMember(phone: string) {
        setMemberError("");
        const failure = await onMemberLookup(phone);
        if (failure) setMemberError(failure);
        else setMemberPhone(phone);
    }
    return (
      <div className="pos-cart-shell">
        <div className="pos-cart-header">
          <div><strong>Đơn hiện tại <span className="pos-cup-count">{items.reduce((n, item) => n + item.quantity, 0)} ly</span></strong>
            <div className="pos-cart-context">{branchId} · {counterId} · {pendingTakeaway ? "Mang đi" : "Bán trực tiếp tại quầy"}</div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm text-[var(--danger)]" disabled={!items.length || busy} onClick={() => setClearOpen(true)}>Xóa giỏ</button>
        </div>
        <div className="pos-cart-scroll pos-line-items">
          {!items.length && <p className="pos-empty-cart">Chưa có món trong giỏ. Chọn món bên trái để bắt đầu.</p>}
          {items.map((item, index) => { const line = quote?.lines[index]; return <div key={item.id} className="pos-line-item">
            <div className="flex justify-between gap-3"><strong>{item.productName}</strong><strong className="whitespace-nowrap">{line?.lineTotalVnd == null ? "—" : formatCurrency(line.lineTotalVnd)}</strong></div>
            <p className="pos-line-options">{item.variantLabel}</p>
            {!!item.options.length && <p className="pos-line-options">{item.options.map((option) => option.name + (option.quantity > 1 ? " × " + option.quantity : "")).join(", ")}</p>}
              {line?.status === "INVALID" && line.errors.map(({ code, message }, errorIndex) => <p className="pos-line-options" role="alert" key={code + errorIndex}>{message}</p>)}
              {line?.priceChanged && <p className="pos-line-options">Đơn giá đã thay đổi.</p>}
            {item.note && <p className="pos-line-options">{item.note}</p>}
            <div className="pos-line-bottom"><span>{line?.snapshot ? formatCurrency(line.snapshot.unitPriceVnd) + " / ly" : "—"}</span><div className="pos-line-controls">
              <div className="pos-quantity-stepper"><button type="button" aria-label={`Giảm ${item.productName}`} disabled={busy || item.quantity <= 1} onClick={() => changeQuantity(item.id, item.quantity - 1)}>−</button><strong>{item.quantity}</strong><button type="button" aria-label={`Tăng ${item.productName}`} disabled={busy || item.quantity >= MAX_LINE_QUANTITY} onClick={() => changeQuantity(item.id, item.quantity + 1)}>+</button></div>
              <button type="button" className="btn btn-ghost btn-sm pos-remove-item" aria-label={`Xóa ${item.productName}`} disabled={busy} onClick={() => onChange(items.filter((entry) => entry.id !== item.id))}>×</button>
            </div></div>
          </div>; })}
        </div>
        <div className="pos-cart-extras">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setMemberPhone(customerPhone); setMemberError(""); setPanel("member"); }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/></svg><span>Hội viên</span></button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={openVoucher}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4Z"/><path d="M13 5v14" strokeDasharray="2 2"/></svg><span>Mã giảm giá</span></button>
          <button type="button" className="btn btn-secondary" disabled={busy || checkoutBlocked} onClick={() => setPanel("drafts")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg><span>Đơn giữ ({draftCount ?? "—"})</span></button>
        </div>
        <div className="pos-cart-footer">
          {quoteError && <p role="alert" className="text-sm text-[var(--danger)]">{quoteError} <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onChange(items)}>Thử lại</button></p>}
          {checkoutError && <p role="alert" className="text-sm text-[var(--danger)]">{checkoutError}</p>}
          {needsPriceReview && quote?.isValid && !pending && <div className="flex flex-wrap items-center gap-2 text-sm">
              <span aria-live="polite">Kiểm tra đơn giá và tổng mới trước khi thanh toán.</span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={onAcceptPrices}>Dùng giá mới</button>
          </div>}
          {items.length > 0 && !activeShift && !pending && <p className="text-sm text-[var(--muted)]">
              {shiftLoading ? "Đang kiểm tra ca…" : <>Quầy cần có ca mở để thanh toán. Nếu chi nhánh đã mở ca, hãy nhờ quản lý kiểm tra phân công quầy. <button type="button" className="btn btn-ghost btn-sm" onClick={onReloadShift}>Kiểm tra lại ca</button></>}
          </p>}
          {total !== null && total > MAX_POS_MONEY && <p role="alert" className="text-sm text-[var(--danger)]">Tổng tiền vượt mức cho phép.</p>}
          {receipt && <div role="status" className="text-sm">
              {posOrderResultLabel(receipt)} <Link className="font-semibold underline" to={`/sales?orderId=${encodeURIComponent(receipt.code)}`}>{receipt.code}</Link> · {formatCurrency(receipt.totalVnd)}
          </div>}
          <div className="pos-summary-lines"><div><span>Tạm tính</span><span>{quote ? formatCurrency(quote.subtotalVnd) : "—"}</span></div><div className="text-[var(--primary)]"><span>Ưu đãi / giảm giá</span><span>{quote ? formatCurrency(orderDiscountVnd(quote)) : "—"}</span></div><div><span>VAT</span><span>—</span></div></div>
          <div className="pos-total-line"><strong>Tổng thanh toán</strong><strong>{total === null ? "—" : formatCurrency(total)}</strong></div>
          <div className="pos-payment-tabs">{paymentMethods.map(method => <button key={method} type="button" disabled={busy || freeOrder} aria-pressed={paymentMethod === method} className={`btn ${paymentMethod === method ? "btn-primary" : "btn-secondary"}`} onClick={() => setPaymentMethod(method)}>{orderPaymentMethods[method]}</button>)}</div>
          {paymentMethod === "CASH" && <>
            <div className="pos-cash-row"><label className="form-label" htmlFor="pos-paid-amount">Tiền khách đưa<input id="pos-paid-amount" type="number" min="0" max={MAX_POS_MONEY} step="1" disabled={busy || freeOrder} className="form-input" placeholder="Nhập số tiền" value={freeOrder ? "0" : paidInput} onChange={e => setPaidInput(e.target.value)} /></label><div><span>Tiền trả lại</span><output id="pos-change">{change === null ? "—" : formatCurrency(change)}</output></div></div>
            {paidInput && total !== null && !pending && (!validTender || tendered < total) && <p className="text-sm text-[var(--danger)]">{validTender ? "Tiền khách đưa chưa đủ." : "Nhập số tiền VND hợp lệ."}</p>}
            <div className="pos-quick-cash"><button type="button" className="btn btn-secondary" disabled={busy || freeOrder || total === null || total > MAX_POS_MONEY} onClick={() => setPaidInput(String(total))}>Đưa đủ</button>{[50000,100000,200000,500000].map(amount => <button type="button" key={amount} className="btn btn-secondary" disabled={busy || freeOrder} onClick={() => setPaidInput(String(amount))}>{amount.toLocaleString("vi-VN")}</button>)}</div>
          </>}
          <div className="pos-checkout-actions"><button type="button" className="btn btn-secondary" disabled={!canHold} onClick={() => void onHold()}><strong>Giữ đơn</strong></button><button id="pos-complete-btn" type="button" className="btn btn-primary" onClick={startCheckout} disabled={checkoutDisabled}><strong>{checkingOut ? "Đang xác nhận…" : awaitingPayment ? "Tiếp tục thanh toán" : pending ? "Gửi lại yêu cầu" : "Thanh toán"}</strong><span aria-hidden="true">→</span></button></div>
        </div>
        <Modal open={panel === "member"} onClose={() => setPanel(null)} title="Hội viên">
                <form className="px-5 py-4 border-b border-[var(--border)]" onSubmit={event => {
                    event.preventDefault();
                    void lookupMember(memberPhone.trim());
                }}>
                    <label className="form-label" htmlFor="member-phone">
                        Số điện thoại hội viên
                    </label>
                    <div className="flex gap-2">
                        <input
                            id="member-phone"
                            type="tel"
                            inputMode="tel"
                            className="form-input"
                            placeholder="Ví dụ: 0903 123 456"
                            maxLength={20}
                            required
                            value={memberPhone}
                            disabled={busy}
                            onChange={event => setMemberPhone(event.target.value)}
                        />
                        <button
                            type="submit"
                            className="btn btn-secondary shrink-0"
                            disabled={busy || !items.length || !memberPhone.trim()}
                        >
                            Tra cứu
                        </button>
                    </div>
                    {!items.length && <p className="text-xs text-[var(--muted)] mt-2">Thêm món để tra cứu hội viên và tính ưu đãi.</p>}
                    {memberError && <p role="alert" className="text-sm text-[var(--danger)]">{memberError}</p>}
                    {customerPhone && quote && <p role="status" className="text-sm mt-2">{quote.member
                      ? `${quote.member.name ?? customerPhone} · ${quote.member.tier} · ${quote.member.points} điểm` : "Khách vãng lai"}</p>}
                    {customerPhone && <button type="button" className="btn btn-ghost btn-sm mt-2" disabled={busy} onClick={() => void lookupMember("")}>Bỏ hội viên</button>}
                </form>

</Modal>
        <Modal open={panel === "voucher"} onClose={() => setPanel(null)} title="Ưu đãi và ghi chú">
                <form className="mb-4" onSubmit={event => {
                    event.preventDefault();
                    if (busy || !items.length || codeError || (!codesChanged && !quoteError)) return;
                    applyCodes(codes);
                }}>
                    <label className="form-label" htmlFor="pos-voucher-code">
                        Mã ưu đãi
                    </label>
                    <div className="flex gap-2">
                        <input
                            id="pos-voucher-code"
                            className="form-input uppercase font-mono"
                            placeholder="Nhập mã; dùng dấu phẩy để nhập nhiều mã"
                            value={codeInput}
                            onChange={event => setCodeInput(event.target.value)}
                            disabled={busy}
                        />
                        <button
                            type="submit"
                            className="btn btn-secondary shrink-0"
                            disabled={busy || !items.length || !!codeError || (!codesChanged && !quoteError)}
                        >
                            Áp dụng
                        </button>
                    </div>
                    <p className="text-xs text-[var(--muted)] mt-2" aria-live="polite">
                        {!items.length ? "Thêm món để áp dụng mã." : busy ? "Đang báo giá…" : codeError ||
                            (!codesChanged && quoteError) ||
                            (!codesChanged && quote && codes.length > 0
                                ? [`Giảm theo mã ${formatCurrency(quote.promotionDiscountVnd ?? 0)}.`, appliedPromotionNotice(quote), promotionNotice(quote)].filter(Boolean).join(" ")
                                : "Tối đa 5 mã. Để trống rồi bấm Áp dụng để bỏ mã.")}
                    </p>
                    {panel === "voucher" && branchUuid && canOperate("promotions.read") &&
                        <VoucherSuggestions branchId={branchUuid} channel={pendingTakeaway ? "TAKEAWAY" : "COUNTER"} codes={codes}
                            disabled={busy || !items.length || !!codeError || codes.length >= 5}
                            onPick={code => applyCodes([...codes, code])} />}
                </form>

                <form className="grid grid-cols-2 gap-3 mb-4" onSubmit={event => {
                    event.preventDefault();
                    if (!busy && items.length && manualLimit) {
                        void applyManual({ percent: Number(manualPercent), reason: manualReason.trim() });
                    }
                }}>
                    <div>
                        <label className="form-label" htmlFor="pos-discount-input">
                            Giảm giá (%)
                        </label>
                        <input
                            id="pos-discount-input"
                            className="form-input"
                            type="number"
                            min="1" max={manualLimit || 100} step="1"
                            value={manualPercent}
                            required={!!manualLimit}
                            readOnly={!manualLimit}
                            disabled={busy}
                            onChange={event => setManualPercent(event.target.value)}
                        />
                    </div>
                    <div>
                        <label className="form-label" htmlFor="pos-tax-input">
                            Thuế VAT (%)
                        </label>
                        <input
                            id="pos-tax-input"
                            className="form-input"
                            type="number"
                            min="0"
                            max="100"
                            readOnly
                        />
                    </div>
                    {(!!manualLimit || manualDiscount) && <div className="col-span-2 space-y-2">
                        {!!manualLimit && <label className="form-label">Lý do giảm thủ công
                            <input className="form-input" value={manualReason} minLength={3} maxLength={200}
                                required disabled={busy} onChange={event => setManualReason(event.target.value)} />
                        </label>}
                        <div className="flex flex-wrap gap-2 items-center">
                            {!!manualLimit && <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || !items.length}>Áp dụng giảm thủ công</button>}
                            {manualDiscount && <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !items.length} onClick={() => void applyManual(null)}>Bỏ giảm thủ công</button>}
                            {manualDiscount && quote && <span className="text-xs">Đang áp dụng {manualDiscount.percent}% · {formatCurrency(quote.manualDiscountVnd ?? 0)}</span>}
                        </div>
                        {manualError && <p role="alert" className="text-sm text-[var(--danger)]">{manualError}</p>}
                    </div>}
                </form>

<label className="form-label">Ghi chú đơn<textarea className="form-input" maxLength={300} disabled={busy} value={note} onChange={event => setNote(event.target.value)} /></label></Modal>
        {panel === "drafts" && branchUuid && <PosDraftDialog branchId={branchUuid} terminalId={terminalId}
          cartOccupied={!!items.length || busy} activeDraftId={activeDraftId} reloadCount={reloadDrafts}
          onRestore={onRestore} onClose={() => setPanel(null)} />}
        <ConfirmDialog
                open={clearOpen}
                title="Xóa toàn bộ giỏ hàng?"
                message="Các món và tùy chọn trong giỏ hàng hiện tại sẽ bị xóa."
                confirmText="Xóa giỏ hàng"
                onCancel={() => setClearOpen(false)}
                onConfirm={() => {
                  onChange([]); setClearOpen(false);
              }}
            />
        <ConfirmDialog open={!!confirmPayment} title="Xác nhận đã nhận thanh toán"
            message={confirmPayment && total !== null
                ? <>Xác nhận đã nhận {formatCurrency(total)} bằng {orderPaymentMethods[confirmPayment].toLocaleLowerCase("vi-VN")}.</> : ""}
            variant="primary" confirmText="Đã nhận tiền"
            onCancel={() => setConfirmPayment(undefined)}
            onConfirm={() => {
                if (confirmPayment && canPay) void onCheckout({ method: confirmPayment }, note.trim());
                setConfirmPayment(undefined);
            }} />
      </div>
    );
}

import { useEffect, useState } from "react";
import Modal from "../common/Modal";
import ConfirmDialog from "../common/ConfirmDialog";
import { useToast } from "../common/useToast";
import { formatCurrency } from "../../utils/format";
import { MAX_LINE_QUANTITY, type CartLine, type CartQuote } from "../../pages/sales/pos-catalog-api";

export default function PosCart({ items, quote, quoteError, busy, branchId, counterId, onChange }: {
  items: CartLine[]; quote: CartQuote | null; quoteError: string; busy: boolean;
  branchId: string; counterId: string; onChange: (items: CartLine[]) => void;
}) {
    const toast = useToast();
    const [panel, setPanel] = useState<"member" | "voucher" | "drafts" | null>(null);
    const [channel, setChannel] = useState<"counter" | "takeaway">("counter");
    const [clearOpen, setClearOpen] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState("cash");
    const [paidInput, setPaidInput] = useState("");
    const total = quote?.subtotalVnd ?? 0;
    const change = quote && Number.isSafeInteger(Number(paidInput)) ? Math.max(0, Number(paidInput) - total) : 0;
    const unavailable = (action: string) => toast.warning("Chưa có API " + action + ".");
    useEffect(() => {
        function shortcuts(event: KeyboardEvent) {
            if (event.repeat || event.isComposing || event.metaKey || document.querySelector('[role="dialog"]')) return;
            if (event.altKey && !event.ctrlKey && event.key.toLowerCase() === "d" && paymentMethod === "cash") {
                event.preventDefault(); if (quote) setPaidInput(String(total));
            } else if (event.altKey && !event.ctrlKey && event.key.toLowerCase() === "h") {
                event.preventDefault(); if (items.length) toast.warning("Chưa có API giữ đơn.");
            } else if (event.ctrlKey && !event.altKey && event.key === "Enter") {
                event.preventDefault(); if (items.length) toast.warning("Chưa có API tạo đơn và thanh toán.");
            }
        }
        window.addEventListener("keydown", shortcuts);
        return () => window.removeEventListener("keydown", shortcuts);
    }, [quote, total, paymentMethod, items.length, toast]);
    function changeQuantity(id: string, quantity: number) {
        if (quantity < 1 || quantity > MAX_LINE_QUANTITY || busy) return;
        onChange(items.map((item) => item.id === id ? { ...item, quantity } : item));
    }
    return (
      <div className="pos-cart-shell">
        <div className="pos-cart-header">
          <div><strong>Đơn hiện tại <span className="pos-cup-count">{items.reduce((n, item) => n + item.quantity, 0)} ly</span></strong>
            <div className="pos-cart-context">{branchId} · {counterId} · <select aria-label="Loại đơn" value={channel} onChange={e => setChannel(e.target.value as "counter" | "takeaway")}><option value="counter">Bán trực tiếp tại quầy</option><option value="takeaway">Mang đi</option></select></div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm text-[var(--danger)]" disabled={!items.length || busy} onClick={() => setClearOpen(true)}>Xóa giỏ</button>
        </div>
        <div className="pos-cart-scroll pos-line-items">
          {!items.length && <p className="pos-empty-cart">Chưa có món trong giỏ. Chọn món bên trái để bắt đầu.</p>}
          {items.map((item, index) => { const line = quote?.lines[index]; return <div key={item.id} className="pos-line-item">
            <div className="flex justify-between gap-3"><strong>{item.productName}</strong><strong className="whitespace-nowrap">{line?.lineTotalVnd == null ? "—" : formatCurrency(line.lineTotalVnd)}</strong></div>
            <p className="pos-line-options">{item.variantLabel}</p>
            {!!item.options.length && <p className="pos-line-options">{item.options.map((option) => option.name + (option.quantity > 1 ? " × " + option.quantity : "")).join(", ")}</p>}
            {line?.errors.map(({ code, message }, errorIndex) => <p className="pos-line-options" role="alert" key={code + errorIndex}>{message}</p>)}
            {line?.priceChanged && <p className="pos-line-options">Giá đã cập nhật theo báo giá.</p>}
            {item.note && <p className="pos-line-options">{item.note}</p>}
            <div className="pos-line-bottom"><span>{line?.snapshot ? formatCurrency(line.snapshot.unitPriceVnd) + " / ly" : "—"}</span><div className="pos-line-controls">
              <div className="pos-quantity-stepper"><button type="button" aria-label={`Giảm ${item.productName}`} disabled={busy || item.quantity <= 1} onClick={() => changeQuantity(item.id, item.quantity - 1)}>−</button><strong>{item.quantity}</strong><button type="button" aria-label={`Tăng ${item.productName}`} disabled={busy || item.quantity >= MAX_LINE_QUANTITY} onClick={() => changeQuantity(item.id, item.quantity + 1)}>+</button></div>
              <button type="button" className="btn btn-ghost btn-sm pos-remove-item" aria-label={`Xóa ${item.productName}`} disabled={busy} onClick={() => onChange(items.filter((entry) => entry.id !== item.id))}>×</button>
            </div></div>
          </div>; })}
        </div>
        <div className="pos-cart-extras">
          <button type="button" className="btn btn-secondary" onClick={() => setPanel("member")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/></svg><span>Hội viên</span></button>
          <button type="button" className="btn btn-secondary" onClick={() => setPanel("voucher")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4Z"/><path d="M13 5v14" strokeDasharray="2 2"/></svg><span>Mã giảm giá</span></button>
          <button type="button" className="btn btn-secondary" onClick={() => setPanel("drafts")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg><span>Đơn giữ (0)</span></button>
        </div>
        <div className="pos-cart-footer">
          {quoteError && <p role="alert" className="text-sm text-[var(--danger)]">{quoteError} <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onChange(items)}>Thử lại</button></p>}
          <div className="pos-summary-lines"><div><span>Tạm tính</span><span>{items.length && !quote ? "—" : formatCurrency(total)}</span></div><div className="text-[var(--primary)]"><span>Ưu đãi / giảm giá</span><span>—</span></div><div><span>VAT</span><span>—</span></div></div>
          <div className="pos-total-line"><strong>Tổng thanh toán</strong><strong>—</strong></div>
          <div className="pos-payment-tabs">{[["cash", "Tiền mặt"], ["transfer", "Chuyển khoản"], ["card", "Thẻ ngân hàng"]].map(([value,label]) => <button key={value} type="button" aria-pressed={paymentMethod === value} className={`btn ${paymentMethod === value ? "btn-primary" : "btn-secondary"}`} onClick={() => setPaymentMethod(value)}>{label}</button>)}</div>
          {paymentMethod === "cash" && <>
            <div className="pos-cash-row"><label className="form-label" htmlFor="pos-paid-amount">Tiền khách đưa<input id="pos-paid-amount" type="number" min="0" step="1000" className="form-input" placeholder="Nhập số tiền" value={paidInput} onChange={e => setPaidInput(e.target.value)} /></label><div><span>Tiền trả lại</span><output id="pos-change">{formatCurrency(change)}</output></div></div>
            <div className="pos-quick-cash"><button type="button" className="btn btn-secondary" onClick={() => setPaidInput(String(total))}>Đưa đủ</button>{[50000,100000,200000,500000].map(amount => <button type="button" key={amount} className="btn btn-secondary" onClick={() => setPaidInput(String(amount))}>{amount.toLocaleString("vi-VN")}</button>)}</div>
          </>}
          <div className="pos-checkout-actions"><button type="button" className="btn btn-secondary" disabled={!items.length || busy} onClick={() => unavailable("giữ đơn")}><strong>Giữ đơn</strong></button><button id="pos-complete-btn" type="button" className="btn btn-primary" onClick={() => unavailable("tạo đơn và thanh toán")} disabled={!items.length || busy}><strong>Thanh toán</strong><span aria-hidden="true">→</span></button></div>
        </div>
        <Modal open={panel === "member"} onClose={() => setPanel(null)} title="Hội viên">                <div className="px-5 py-4 border-b border-[var(--border)]">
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
                            readOnly
                        />
                        <button
                            type="button"
                            className="btn btn-secondary shrink-0"
                            disabled
                        >
                            Tra cứu
                        </button>
                    </div>
                    <p className="text-xs text-[var(--muted)] mt-2">Chưa có API tra cứu hội viên tại POS.</p>
                </div>

</Modal>
        <Modal open={panel === "voucher"} onClose={() => setPanel(null)} title="Ưu đãi và ghi chú">                <div className="mb-4">
                    <label className="form-label" htmlFor="pos-voucher-code">
                        Mã ưu đãi
                    </label>
                    <div className="flex gap-2">
                        <input
                            id="pos-voucher-code"
                            className="form-input uppercase font-mono"
                            placeholder="Nhập mã; dùng dấu phẩy để nhập nhiều mã"
                            readOnly
                        />
                        <button
                            type="button"
                            className="btn btn-secondary shrink-0"
                            disabled
                        >
                            Áp dụng
                        </button>
                    </div>
<p className="text-xs text-[var(--muted)] mt-2">Chưa có API tính khuyến mãi và VAT tại POS.</p>

                </div>

                <div className="grid grid-cols-2 gap-3 mb-4">
                    <div>
                        <label className="form-label" htmlFor="pos-discount-input">
                            Giảm giá (%)
                        </label>
                        <input
                            id="pos-discount-input"
                            className="form-input"
                            type="number"
                            min="0"
                            max="100"
                            readOnly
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
                </div>

<label className="form-label">Ghi chú đơn<textarea className="form-input" readOnly /></label></Modal>
        <Modal open={panel === "drafts"} onClose={() => setPanel(null)} title="Đơn đang giữ">
          <div className="space-y-3"><label className="form-label" htmlFor="pos-draft-search">Tìm đơn giữ</label><input id="pos-draft-search" type="search" className="form-input" placeholder="Tìm mã đơn, tên khách, SĐT hoặc tên món…" readOnly />
          <div className="pos-draft-results"><p className="text-sm text-[var(--muted)]">Chưa có API lưu và khôi phục đơn giữ.</p></div>
          <button type="button" className="btn btn-primary" disabled>Khôi phục</button><p className="text-sm text-[var(--muted)]">Giữ hoặc xóa giỏ hiện tại trước khi khôi phục đơn.</p></div>
        </Modal>
        <ConfirmDialog
                open={clearOpen}
                title="Xóa toàn bộ giỏ hàng?"
                message="Các món và tùy chọn trong giỏ hàng hiện tại sẽ bị xóa."
                confirmText="Xóa giỏ hàng"
                onCancel={() => setClearOpen(false)}
                onConfirm={() => {
                  onChange([]); setPaidInput(""); setChannel("counter"); setClearOpen(false);
              }}
            />
      </div>
    );
}

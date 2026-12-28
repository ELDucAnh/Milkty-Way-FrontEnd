import { getGeneral } from "../settings/chain-settings";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import "./invoice-print.css";
import { useCallback, useRef, useState } from "react";
import { canIssue, issueInvoice, loadBill, loadIssuedInvoice, type InvoiceBuyerInput } from "./invoice-api";
import Modal from "../../components/common/Modal";
import { Link, useParams, useSearchParams } from "react-router-dom";
import Badge, { type BadgeVariant } from "../../components/common/Badge";
import { useToast } from "../../components/common/useToast";
import { formatCurrency, formatDateTime } from "../../utils/format";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { SalesOrderDialog, canProcessOrder } from "../sales/SalesOrderDetails";
import { orderDiscountVnd, orderPaymentMethods, orderPaymentStatuses, orderReadError, orderStatuses } from "../sales/order-api";

const billPreviewNotice = "Bản xem trước từ đơn hàng. Hóa đơn chưa được phát hành.";

export default function InvoiceDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const orderCode = searchParams.get("orderCode");
  const issuedId = !orderCode ? id : undefined;
  const fromBackend = orderCode !== null || !!issuedId;
  const loadOrder = useCallback(async () => {
    if (issuedId) return loadIssuedInvoice(issuedId);
    return orderCode?.trim() ? loadBill(orderCode.trim()) : null;
  }, [issuedId, orderCode]);
  const backendBill = useInventoryQuery(loadOrder, orderReadError, true);
  const backendOrder = backendBill.data?.order ?? null;
  const invoice = backendBill.data?.invoice;
  const [processingCode, setProcessingCode] = useState<string>();
  const toast = useToast();
  const issueLock = useRef(false);
  const [issuing, setIssuing] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueError, setIssueError] = useState("");
  const [buyerForm, setBuyerForm] = useState({ name: "", taxCode: "", address: "", email: "" });

  async function issue(buyer?: InvoiceBuyerInput) {
    if (issueLock.current || !backendOrder || invoice || backendBill.loading || !canIssue(backendOrder)) return;
    const taxCode = buyer?.taxCode?.trim() || "";
    if (taxCode && !/^[0-9]{10}([0-9]{3})?$/.test(taxCode)) {
      setIssueError("Mã số thuế phải gồm 10 hoặc 13 chữ số.");
      return;
    }
    issueLock.current = true;
    setIssuing(true);
    setIssueError("");
    try {
      const saved = await issueInvoice(backendOrder.id, {
        name: buyer?.name?.trim() || null,
        taxCode: taxCode || null,
        address: buyer?.address?.trim() || null,
        email: buyer?.email?.trim() || null,
      });
      setIssueOpen(false);
      toast.success(`Đã phát hành hóa đơn ${saved.code}.`);
      backendBill.reload();
    } catch (error) {
      setIssueError(orderReadError(error));
    } finally {
      setIssuing(false);
      issueLock.current = false;
    }
  }

  const general = useInventoryQuery(getGeneral).data?.value;
  const [chosenFormat, setPrintFormat] = useState<"k80" | "k57">();
  const printFormat = chosenFormat ?? general?.paperSize ?? "k80";
  const handlePrint = (format: "k80" | "k57") => {
    setPrintFormat(format);
    if (format === "k57") {
      document.body.classList.add("print-k57");
      toast.info("Đang chuẩn bị bản in theo khổ K57 (57mm)...", { title: "In Bill K57" });
    } else {
      document.body.classList.remove("print-k57");
      toast.info("Đang chuẩn bị bản in theo khổ K80 (80mm)...", { title: "In Bill K80" });
    }
    try {
      window.print();
    } finally {
      document.body.classList.remove("print-k57");
    }
  };

  if (!fromBackend) {
    return (
      <div className="card space-y-3">
        <h1 className="page-title">Không tìm thấy hóa đơn</h1>
        <p className="text-sm text-[var(--muted)]">
          Mã không tồn tại hoặc chưa có mã đơn để xem Bill.
        </p>
        <Link to="/invoices" className="btn btn-secondary">
          Danh sách hóa đơn
        </Link>
      </div>
    );
  }

  if (!backendOrder) {
    return (
      <div className="card space-y-3">
        <h1 className="page-title">{issuedId ? "Không tìm thấy hóa đơn" : "Xem Bill"}</h1>
        {backendBill.loading ? <p role="status">Đang tải thông tin đơn hàng…</p>
          : backendBill.error ? <InventoryError message={backendBill.error} retry={backendBill.reload} />
          : <p>Chưa có mã đơn để xem Bill.</p>}
        <Link to={issuedId ? "/invoices?issued=1" : "/sales"} className="btn btn-secondary">
          {issuedId ? "Danh sách hóa đơn" : "Danh sách đơn"}
        </Link>
      </div>
    );
  }

  const invoiceId = invoice?.code || "—";
  const orderId = backendOrder.code;
  const customerName = invoice?.buyer.name || invoice?.customer.name || backendOrder.customer?.name || backendOrder.recipient?.name || "Khách vãng lai";
  const customerPhone = invoice?.customer.phone || backendOrder.customer?.phone || backendOrder.recipient?.phone || "—";
  const branchName = `${backendOrder.branch.code} · ${backendOrder.branch.name}`;
  const branchAddress = invoice?.branch.address || "—";
  const invoiceStatus = backendOrder.status === "CANCELLED" && backendOrder.paymentStatus !== "REFUNDED"
    ? orderStatuses.CANCELLED
    : orderPaymentStatuses[backendOrder.paymentStatus];
  const invoiceStatusVariant: BadgeVariant = backendOrder.status === "CANCELLED" || backendOrder.paymentStatus === "VOIDED"
    ? "danger"
    : backendOrder.paymentStatus === "PAID"
      ? "success"
      : "warning";
  const stampColor =
    invoiceStatusVariant === "danger"
      ? "border-[var(--danger)] text-[var(--danger)]"
      : invoiceStatusVariant === "warning"
        ? "border-[var(--warning)] text-[var(--warning)]"
        : "border-[var(--primary)] text-[var(--primary)]";
  const invoiceDate = formatDateTime(invoice?.issuedAt ?? backendOrder.createdAt);

  const items = backendOrder.items.map(item => ({
    id: item.id,
    name: item.productName,
    quantity: item.quantity,
    unitPrice: item.unitPriceVnd,
    lineTotal: item.lineTotalVnd,
    note: item.note,
    options: [
      item.sizeCode === "ONE" ? "Một phần" : `Cỡ ${item.sizeCode}`,
      ...item.options.map(option => option.quantity === 1 ? option.name : `${option.name} ×${option.quantity}`),
    ].join(" · "),
  }));
  const computedSubtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const subtotal = invoice?.subtotalVnd ?? backendOrder.subtotalVnd ?? computedSubtotal;
  const discount = invoice?.discountVnd ?? orderDiscountVnd(backendOrder);
  const total = invoice?.totalVnd ?? backendOrder.totalVnd;
  const cash = backendOrder.status !== "CANCELLED" && backendOrder.paymentStatus === "PAID"
    ? backendOrder.payments.find(payment => payment.method === "CASH" && payment.status === "SUCCEEDED")
    : undefined;
  const paid = cash?.tenderedVnd ?? null;
  const change = cash?.changeVnd ?? null;
  const balanceDue = backendOrder.status !== "CANCELLED" && backendOrder.paymentStatus === "UNPAID" ? total : 0;
  const paymentMethod = orderPaymentMethods[backendOrder.paymentMethod];

  return (
    <div className="space-y-6">
      <div className="page-header no-print">
        <div>
          <ManagementBreadcrumb label={!invoice ? "Xem Bill" : `Chi tiết ${invoiceId}`} parent={{ label: "Hóa đơn", to: "/invoices" }} />
          <div className="flex items-center gap-3 mt-1">
            <h1 className="page-title mb-0">{!invoice ? `Xem Bill ${orderId}` : `Hóa Đơn ${invoiceId}`}</h1>
            <Badge variant={invoiceStatusVariant}>{invoiceStatus.toUpperCase()}</Badge>
          </div>
        </div>
        <div className="flex gap-2.5 flex-wrap">
          <Link to={issuedId ? "/invoices?issued=1" : "/sales"} className="btn btn-secondary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            {issuedId ? "Danh sách hóa đơn" : "Danh sách đơn"}
          </Link>
          {!invoice && !backendBill.loading && canIssue(backendOrder) && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={issuing}
              onClick={() => {
                setIssueError("");
                setBuyerForm({
                  name: backendOrder.customer?.name || backendOrder.recipient?.name || "",
                  taxCode: "",
                  address: backendOrder.recipient?.address || "",
                  email: "",
                });
                setIssueOpen(true);
              }}
            >
              {issuing ? "Đang phát hành…" : "Phát hành hóa đơn"}
            </button>
          )}
          <div className="inline-flex rounded-lg shadow-sm border border-[var(--border)] overflow-hidden">
            <button
              type="button"
              className={`btn btn-secondary border-none rounded-none text-xs px-3 ${printFormat === "k80" ? "bg-[var(--surface)]" : ""}`}
              onClick={() => handlePrint("k80")}
              disabled={!invoice}
              title={!invoice ? billPreviewNotice : "In khổ tiêu chuẩn K80 (80mm)"}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" />
              </svg>
              In Bill K80
            </button>
            <button
              type="button"
              className="btn btn-secondary border-none border-l border-[var(--border)] rounded-none text-xs px-2.5 bg-[var(--background)] hover:bg-[var(--border)]"
              onClick={() => handlePrint("k57")}
              disabled={!invoice}
              title={!invoice ? billPreviewNotice : "In khổ nhỏ K57 (57mm)"}
            >
              In K57
            </button>
          </div>
          {canProcessOrder(backendOrder) && (
            <button type="button" className="btn btn-secondary" disabled={backendBill.loading} onClick={() => {
              setProcessingCode(orderId);
              backendBill.reload();
            }}>Xử lý đơn</button>
          )}
        </div>
      </div>

      {!invoice && <p className="text-sm text-[var(--muted)] no-print">{billPreviewNotice}</p>}
      <InventoryError message={backendBill.error} retry={backendBill.reload} />

      <div className="no-print mb-4">
        <div className="card p-4 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-4 text-[13px] flex-wrap">
            <div>
              <span className="text-[var(--muted)]">Chi nhánh: </span>
              <span className="font-semibold text-[var(--text)]">{branchName}</span>
            </div>
            <div className="h-4 w-px bg-[var(--border)] hidden sm:block" />
            <div>
              <span className="text-[var(--muted)]">{invoice ? "Người phát hành" : "Thu ngân"}: </span>
              <span className="font-semibold text-[var(--text)]">
                {invoice ? invoice.issuedBy.fullName : "—"}
              </span>
            </div>
            <div className="h-4 w-px bg-[var(--border)] hidden sm:block" />
            <div>
              <span className="text-[var(--muted)]">Ca: </span>
              <span className="font-semibold text-[var(--text)] font-mono">
                {backendOrder.shiftId ? `#${backendOrder.shiftId.slice(0, 8)}` : "—"}
              </span>
            </div>
            <div className="h-4 w-px bg-[var(--border)] hidden sm:block" />
            <div>
              <span className="text-[var(--muted)]">Mã đơn gốc: </span>
              <span className="font-semibold text-[var(--primary)] font-mono">{orderId}</span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {invoice ? "Hóa đơn đã phát hành" : "Đơn hàng trên hệ thống"}
          </span>
        </div>
      </div>

      <div className="card printable-card max-w-4xl mx-auto p-6 md:p-10 relative shadow-md">
        {!invoice && <p className="hidden print:block mb-4 text-sm font-semibold">{billPreviewNotice}</p>}
        <div className={`absolute top-[24px] right-[20px] md:right-[190px] z-0 pointer-events-none select-none border-[3px] ${stampColor} font-black text-xl px-[18px] py-1 rounded-lg rotate-[8deg] tracking-[2px] uppercase opacity-75 no-print`}>
          {invoiceStatus.toUpperCase()}
        </div>

        <div className="relative z-10 flex justify-between items-start flex-wrap gap-5 mb-8 pb-6 border-b border-[var(--border)]">
          <div className="flex items-center gap-3">
            <div className="w-[48px] h-[48px] rounded-xl bg-gradient-to-br from-[var(--primary)] to-[var(--primary-dark)] flex items-center justify-center shadow-md">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" fill="white" fillOpacity="0.2" />
                <circle cx="12" cy="12" r="3" fill="white" />
              </svg>
            </div>
            <div className="border-l border-[var(--border)] pl-3">
              <div className="text-[24px] font-extrabold text-[var(--text)] leading-tight tracking-tight">{general?.companyName || "MilktyWay"}</div>
              <div className="text-[11px] text-[var(--primary)] font-bold tracking-wider uppercase mt-0.5">
                Chuỗi Cửa Hàng Trà Sữa Chuẩn Vị
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold text-[var(--text)]">{branchName}</div>
            <div className="text-xs text-[var(--muted)] mt-0.5">{branchAddress}</div>
            <div className="text-xs text-[var(--muted)]">MST: {general?.taxVat || "—"}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <div>
            <div className="text-[11px] font-bold text-[var(--muted)] uppercase tracking-wider mb-2">
              Thông Tin Khách Hàng:
            </div>
            <div className="text-[16px] font-bold text-[var(--text)]">{customerName}</div>
            <div className="text-[13px] text-[var(--muted)] mt-0.5">SĐT: {customerPhone}</div>
            {invoice?.buyer.taxCode && <div className="text-[13px]">MST người mua: {invoice.buyer.taxCode}</div>}
            {invoice?.buyer.address && <div className="text-[13px]">{invoice.buyer.address}</div>}
            {backendOrder.customer?.tier && <div className="text-[13px] text-[var(--muted)]">Hạng thành viên: {backendOrder.customer.tier}</div>}
          </div>
          <div className="bg-[var(--background)] p-4 rounded-xl flex flex-col gap-2">
            <div className="flex justify-between text-[13px]">
              <span className="text-[var(--muted)]">Mã Hóa Đơn:</span>
              <span className="font-bold font-mono text-[var(--text)]">{invoiceId}</span>
            </div>
            <div className="flex justify-between text-[13px]">
              <span className="text-[var(--muted)]">Mã Đơn Bán:</span>
              <span className="font-bold font-mono text-[var(--primary)]">{orderId}</span>
            </div>
            <div className="flex justify-between text-[13px]">
              <span className="text-[var(--muted)]">Thời gian:</span>
              <span className="font-semibold text-[var(--text)]">{invoiceDate}</span>
            </div>
            <div className="flex justify-between text-[13px]">
              <span className="text-[var(--muted)]">Hình thức thanh toán:</span>
              <span className="font-semibold text-[var(--text)]">{paymentMethod}</span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto mb-6">
          <table className="data-table w-full">
            <thead>
              <tr>
                <th className="w-[40px]">#</th>
                <th>Tên Món &amp; Tùy Chọn</th>
                <th className="text-right">Đơn Giá</th>
                <th className="text-center w-[60px]">SL</th>
                <th className="text-right">Thành Tiền</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={item.id || index}>
                  <td className="text-xs text-[var(--muted)]">{index + 1}</td>
                  <td>
                    <div className="font-bold text-[var(--text)] text-sm">{item.name}</div>
                    <div className="text-[12px] text-[var(--muted)]">{item.options}</div>
                    {item.note && (
                      <div className="text-[11px] text-amber-700 italic">
                        Ghi chú: {item.note}
                      </div>
                    )}
                  </td>
                  <td className="text-right text-[13px]">{formatCurrency(item.unitPrice)}</td>
                  <td className="text-center font-bold">{item.quantity}</td>
                  <td className="text-right font-bold text-[var(--text)]">{formatCurrency(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end">
          <div className="w-[340px] flex flex-col gap-2.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-[var(--muted)]">Tạm tính:</span>
              <span className="font-semibold text-[var(--text)]">{formatCurrency(subtotal)}</span>
            </div>
            {discount > 0 && (
              <div className="space-y-0.5">
                <div className="flex justify-between text-[13px] text-emerald-600 font-semibold">
                  <span>Ưu đãi chiết khấu:</span>
                  <span>−{formatCurrency(discount)}</span>
                </div>
                {backendOrder.manualDiscount && (
                  <div className="text-[11px] text-[var(--muted)] text-right break-words">
                    Giảm thủ công {backendOrder.manualDiscount.percent}% · {backendOrder.manualDiscount.reason}
                  </div>
                )}
              </div>
            )}
            {backendOrder.channel === "ONLINE" && <div className="flex justify-between text-[13px]">
              <span className="text-[var(--muted)]">Phí giao hàng:</span>
              <span className="font-semibold text-[var(--text)]">{formatCurrency(invoice?.shippingFeeVnd ?? backendOrder.shippingFeeVnd)}</span>
            </div>}
            <div className="flex justify-between text-lg font-extrabold border-t-2 border-[var(--border)] pt-2.5 mt-1">
              <span className="text-[var(--text)]">Tổng Thanh Toán:</span>
              <span className="text-[var(--primary)] text-xl">{formatCurrency(total)}</span>
            </div>
            {invoice && invoice.refundedVnd > 0 && <>
              <div className="flex justify-between text-[13px]"><span>Đã hoàn</span><span>{formatCurrency(invoice.refundedVnd)}</span></div>
              <div className="flex justify-between font-bold"><span>Sau hoàn</span><span>{formatCurrency(invoice.netTotalVnd)}</span></div>
            </>}
            <div className="flex justify-between text-[13px] text-[var(--primary)] font-semibold bg-emerald-50 py-2 px-3 rounded-lg mt-1">
              <span>Tiền khách đưa:</span>
              <span>{paid === null ? "—" : formatCurrency(paid)}</span>
            </div>
            <div className="flex justify-between text-[13px] font-semibold px-3">
              <span className="text-[var(--muted)]">Tiền thừa trả lại:</span>
              <span className="text-[var(--text)]">{change === null ? "—" : formatCurrency(change)}</span>
            </div>
            {balanceDue > 0 && (
              <div className="flex justify-between text-[13px] font-semibold text-amber-700 bg-amber-50 py-2 px-3 rounded-lg">
                <span>Còn phải thu:</span>
                <span>{formatCurrency(balanceDue)}</span>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-[var(--border)] pt-5 flex justify-between items-end flex-wrap gap-5 mt-6">
          <div className="max-w-[420px]">
            <div className="text-xs font-bold text-[var(--text)] mb-1">{general?.billFooter ?? "Cảm ơn quý khách!"}</div>
            <div className="text-[11px] text-[var(--muted)] leading-relaxed">
              {[general?.businessPhone, general?.supportEmail].filter(Boolean).join(" · ")}
            </div>
            <div className="text-[11px] text-[var(--muted)] mt-1">
              Mã tra cứu hóa đơn: <strong>{invoiceId}</strong>
            </div>
          </div>
        </div>
      </div>
      {processingCode === orderId && <SalesOrderDialog key={orderId} detail={{ ...backendBill, data: backendOrder }} actionsOnly
        onClose={() => setProcessingCode(undefined)} />}
      {issueOpen && (
        <Modal isOpen title={`Phát hành hóa đơn · ${backendOrder.code}`} onClose={() => !issuing && setIssueOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void issue(buyerForm);
            }}
          >
            <p className="text-xs text-[var(--muted)]">Thông tin người mua không bắt buộc (chỉ điền nếu khách cần xuất theo tên công ty / mã số thuế).</p>
            <fieldset className="space-y-3" disabled={issuing}>
              <label className="form-label">
                Tên người mua / Công ty
                <input className="form-input mt-1" maxLength={200} value={buyerForm.name} onChange={(e) => setBuyerForm((cur) => ({ ...cur, name: e.target.value }))} />
              </label>
              <label className="form-label">
                Mã số thuế (10 hoặc 13 chữ số)
                <input className="form-input mt-1" maxLength={13} placeholder="VD: 0312345678" value={buyerForm.taxCode} onChange={(e) => setBuyerForm((cur) => ({ ...cur, taxCode: e.target.value }))} />
              </label>
              <label className="form-label">
                Địa chỉ
                <input className="form-input mt-1" maxLength={300} value={buyerForm.address} onChange={(e) => setBuyerForm((cur) => ({ ...cur, address: e.target.value }))} />
              </label>
              <label className="form-label">
                Email nhận thông tin
                <input type="email" className="form-input mt-1" maxLength={254} value={buyerForm.email} onChange={(e) => setBuyerForm((cur) => ({ ...cur, email: e.target.value }))} />
              </label>
              {issueError && <p role="alert" className="text-xs text-[var(--danger)]">{issueError}</p>}
            </fieldset>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn btn-secondary" disabled={issuing} onClick={() => setIssueOpen(false)}>Hủy</button>
              <button type="submit" className="btn btn-primary" disabled={issuing}>{issuing ? "Đang phát hành…" : "Xác nhận phát hành"}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

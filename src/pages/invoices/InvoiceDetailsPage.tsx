import {getGeneral} from "../settings/chain-settings";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import "./invoice-print.css";
import OrderReturnHistory from "../sales/OrderReturnHistory";
import { RETURNS_CHANGED } from "../shared/sales-returns-store";
import { findStaff, scopedBranch } from "../../utils/auth";
import { shiftLabels } from "../sales/sales-support";
import { useCallback, useEffect, useState, useMemo, useRef } from "react";
import { canIssue, issueInvoice, loadBill, loadIssuedInvoice } from "./invoice-api";
import { ConfirmInline } from "../../components/shared/ui-kit";
import { Link, useParams, useSearchParams } from "react-router-dom";
import Badge, { type BadgeVariant } from "../../components/common/Badge";
import { useToast } from "../../components/common/useToast";
import { formatCurrency, formatDateTime } from "../../utils/format";
import { loadInvoices, loadOrders } from "../shared/sales-orders-store";
import type { InvoiceRecord, SalesOrder } from "../shared/sales-orders-store";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { SalesOrderDialog, canProcessOrder } from "../sales/SalesOrderDetails";
import { orderDiscountVnd, orderPaymentMethods, orderPaymentStatuses, orderReadError, orderStatuses } from "../sales/order-api";

const billPreviewNotice = "Bản xem trước từ đơn hàng. Hóa đơn chưa được phát hành.";

export default function InvoiceDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const orderIdParam = searchParams.get("orderId");
  const orderCode = searchParams.get("orderCode");
  const issuedId = !orderIdParam && !orderCode && !searchParams.has("local") ? id : undefined;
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
  async function issue() {
    if (issueLock.current || !backendOrder || invoice || backendBill.loading || !canIssue(backendOrder)) return;
    issueLock.current = true;
    setIssuing(true);
    try {
      const saved = await issueInvoice(backendOrder.id);
      toast.success(`Đã phát hành hóa đơn ${saved.code}.`);
    } catch (error) {
      toast.error(orderReadError(error));
    } finally {
      backendBill.reload();
      setIssuing(false);
      issueLock.current = false;
    }
  }
const general=useInventoryQuery(getGeneral).data?.value;
const [chosenFormat,setPrintFormat]=useState<"k80"|"k57">();
const printFormat=chosenFormat??general?.paperSize??"k80";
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

  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (fromBackend) return;
    const refresh = () => setRevision(value => value + 1);
    for (const event of ["storage", "focus", RETURNS_CHANGED]) window.addEventListener(event, refresh);
    return () => {
      for (const event of ["storage", "focus", RETURNS_CHANGED]) window.removeEventListener(event, refresh);
    };
  }, [fromBackend]);
  const branchScope = scopedBranch();
  const { invoices, orders, loadError } = useMemo(() => {
    if (fromBackend) return { invoices: [], orders: [], loadError: "" };
    try {
      return {
        invoices: loadInvoices().filter(i => !branchScope || i.branch.startsWith(branchScope)),
        orders: loadOrders().filter(o => !branchScope || o.branchId === branchScope),
        loadError: "",
      };
    } catch (error) {
      return {
        invoices: [] as InvoiceRecord[],
        orders: [] as SalesOrder[],
        loadError: error instanceof Error ? error.message : "Không đọc được dữ liệu hóa đơn.",
      };
    }
  }, [branchScope, revision, fromBackend]);

  const effectiveId = id && id !== "invoice-details" ? id : null;

  // Tìm hóa đơn hoặc đơn hàng tương ứng
  const matchedOrder = useMemo(() => {
    if (orderIdParam) {
      const byOrder = orders.find(o => o.id === orderIdParam);
      if (byOrder) return byOrder;
    }
    if (effectiveId) {
      const byId = orders.find(o => o.id === effectiveId);
      if (byId) return byId;
      const inv = invoices.find(i => i.id === effectiveId || i.orderId === effectiveId);
      if (inv?.orderId) {
        const byInv = orders.find(o => o.id === inv.orderId);
        if (byInv) return byInv;
      }
    }
    return undefined;
  }, [effectiveId, orderIdParam, orders, invoices]);

  const matchedInvoice = useMemo(() => {
    if (effectiveId) {
      const byId = invoices.find(inv => inv.id === effectiveId || inv.orderId === effectiveId);
      if (byId) return byId;
    }
    if (orderIdParam) {
      const byOrder = invoices.find(inv => inv.orderId === orderIdParam || inv.id === orderIdParam);
      if (byOrder) return byOrder;
    }
    if (matchedOrder) {
      const byMatchedOrder = invoices.find(inv => inv.orderId === matchedOrder.id);
      if (byMatchedOrder) return byMatchedOrder;
      return undefined;
    }
    return undefined;
  }, [effectiveId, orderIdParam, invoices, matchedOrder]);

  if (loadError) {
    return (
      <div className="card space-y-3" role="alert">
        <h1 className="page-title">Lỗi đọc dữ liệu hóa đơn</h1>
        <p className="text-sm text-red-600">{loadError}</p>
        <Link to="/invoices" className="btn btn-secondary">
          Danh sách hóa đơn
        </Link>
      </div>
    );
  }

  if (fromBackend && !backendOrder) {
    return <div className="card space-y-3">
      <h1 className="page-title">Xem Bill</h1>
      {backendBill.loading ? <p role="status">Đang tải thông tin đơn hàng…</p>
        : backendBill.error ? <InventoryError message={backendBill.error} retry={backendBill.reload} />
        : <p>Chưa có mã đơn để xem Bill.</p>}
        <Link to={issuedId ? "/invoices?issued=1" : "/sales"} className="btn btn-secondary">{issuedId ? "Danh sách hóa đơn" : "Danh sách đơn"}</Link>
    </div>;
  }

  if (!fromBackend && !matchedInvoice && !matchedOrder) {
    return (
      <div className="card space-y-3">
        <h1 className="page-title">Không tìm thấy hóa đơn</h1>
        <p className="text-sm text-[var(--muted)]">
          Mã không tồn tại hoặc không thuộc phạm vi chi nhánh được phép xem.
        </p>
        <Link to="/invoices" className="btn btn-secondary">
          Danh sách hóa đơn
        </Link>
      </div>
    );
  }

  const invoiceId = invoice?.code || matchedInvoice?.id || "—";
  const orderId = backendOrder?.code || matchedInvoice?.orderId || matchedOrder?.id || orderIdParam || "—";
  const customerName = backendOrder ? invoice?.buyer.name || invoice?.customer.name || backendOrder.customer?.name || backendOrder.recipient?.name || "Khách vãng lai"
    : matchedInvoice?.customerName || matchedOrder?.customer || "Khách vãng lai";
  const customerPhone = backendOrder ? invoice?.customer.phone || backendOrder.customer?.phone || backendOrder.recipient?.phone || "—"
    : matchedInvoice?.customerPhone || matchedOrder?.phone || "—";
  const branchName = backendOrder ? `${backendOrder.branch.code} · ${backendOrder.branch.name}`
    : matchedInvoice?.branch || matchedOrder?.branchId || "—";
  const branchAddress = fromBackend ? invoice?.branch.address || "—" : matchedInvoice?.branchAddress || "—";
  const invoiceStatus = backendOrder
    ? (backendOrder.status === "CANCELLED" && backendOrder.paymentStatus !== "REFUNDED" ? orderStatuses.CANCELLED : orderPaymentStatuses[backendOrder.paymentStatus])
    : matchedInvoice?.status ||
    (
      matchedOrder?.payment === "refunded"
        ? "Đã Hoàn Tiền"
        : matchedOrder?.payment === "partially-refunded"
          ? "Hoàn Một Phần / Đã Điều Chỉnh"
          : matchedOrder?.payment === "unpaid"
            ? "Chờ Thanh Toán"
            : "Đã Thanh Toán"
    );
  const invoiceStatusVariant: BadgeVariant = backendOrder
    ? (backendOrder.status === "CANCELLED" || backendOrder.paymentStatus === "VOIDED" ? "danger" : backendOrder.paymentStatus === "PAID" ? "success" : "warning")
    : matchedInvoice?.statusVariant || (invoiceStatus === "Đã Hoàn Tiền" ? "danger" : invoiceStatus === "Đã Thanh Toán" ? "success" : "warning");
  const memberTier = matchedInvoice?.tier || "Member";
  const invoiceDate = backendOrder ? formatDateTime(invoice?.issuedAt ?? backendOrder.createdAt) : matchedInvoice?.date || (matchedOrder?.createdAt
    ? new Date(matchedOrder.createdAt).toLocaleDateString("vi-VN") + " — " + new Date(matchedOrder.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
    : new Date().toLocaleDateString("vi-VN") + " — " + new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }));

  const items = backendOrder ? backendOrder.items.map(item => ({
    id: item.id, name: item.productName, quantity: item.quantity, unitPrice: item.unitPriceVnd, lineTotal: item.lineTotalVnd,
    note: item.note, returnedQty: undefined, options: [item.sizeCode === "ONE" ? "Một phần" : `Cỡ ${item.sizeCode}`,
      ...item.options.map(option => option.quantity === 1 ? option.name : `${option.name} ×${option.quantity}`)].join(" · "),
  })) : (matchedInvoice?.items ?? matchedOrder?.items ?? []).map(item => ({
    ...item, lineTotal: item.unitPrice * item.quantity,
    options: `Cỡ ${item.size} · Đường ${item.sugar} · Đá ${item.ice}${item.toppings?.length ? ` · +${item.toppings.join(", ")}` : ""}`,
  }));
  const computedSubtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const subtotal = invoice?.subtotalVnd ?? backendOrder?.subtotalVnd ?? matchedInvoice?.subtotal ?? matchedOrder?.subtotal ?? computedSubtotal;
  const discount = backendOrder ? invoice?.discountVnd ?? orderDiscountVnd(backendOrder) : matchedInvoice?.discount ?? matchedOrder?.discount ?? 0;
  const tax = fromBackend ? null : matchedInvoice?.tax ?? matchedOrder?.tax ?? 0;
  const total = invoice?.totalVnd ?? backendOrder?.totalVnd ?? matchedInvoice?.total ?? matchedOrder?.total ?? (subtotal - discount + (tax ?? 0));
  const cash = backendOrder?.status !== "CANCELLED" && backendOrder?.paymentStatus === "PAID"
    ? backendOrder.payments.find(payment => payment.method === "CASH" && payment.status === "SUCCEEDED") : undefined;
  const paid = fromBackend ? cash?.tenderedVnd ?? null : matchedInvoice?.paid ?? total;
  const change = fromBackend ? cash?.changeVnd ?? null : matchedInvoice?.change ?? Math.max(0, (paid ?? 0) - total);
  const balanceDue = backendOrder ? (backendOrder.status !== "CANCELLED" && backendOrder.paymentStatus === "UNPAID" ? total : 0)
    : Math.max(0, total - (paid ?? 0));
  const paymentMethod = backendOrder ? orderPaymentMethods[backendOrder.paymentMethod]
    : matchedInvoice?.paymentMethod || (matchedOrder?.paymentMethod === "cash" ? "Tiền mặt" : "Chuyển khoản QR");
  const staffId = backendOrder?.createdById ?? matchedOrder?.createdByStaffId;



  return (
    <div className="space-y-6">
      {/* Tiêu đề trang với nút thao tác */}
      <div className="page-header no-print">
        <div>
          <ManagementBreadcrumb label={fromBackend && !invoice ? "Xem Bill" : `Chi tiết ${invoiceId}`} parent={{ label: "Hóa đơn", to: "/invoices" }} />
          <div className="flex items-center gap-3 mt-1">
            <h1 className="page-title mb-0">{fromBackend && !invoice ? `Xem Bill ${orderId}` : `Hóa Đơn ${invoiceId}`}</h1>
            <Badge variant={invoiceStatusVariant}>{invoiceStatus.toUpperCase()}</Badge>
          </div>
        </div>
        <div className="flex gap-2.5 flex-wrap">
          <Link to={issuedId ? "/invoices?issued=1" : fromBackend ? "/sales" : "/invoices?history=1"} className="btn btn-secondary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            {!issuedId && fromBackend ? "Danh sách đơn" : "Danh sách hóa đơn"}
          </Link>
          {backendOrder && !invoice && !backendBill.loading && canIssue(backendOrder) && (
            issuing ? <button className="btn btn-primary" disabled>Đang phát hành…</button> :
              <ConfirmInline key={backendOrder.id} triggerLabel="Phát hành hóa đơn"
                triggerClassName="btn btn-primary" confirmText={`Phát hành cho ${backendOrder.code}?`}
                onConfirm={issue} />
          )}
          <div className="inline-flex rounded-lg shadow-sm border border-[var(--border)] overflow-hidden">
            <button
              type="button"
              className={`btn btn-secondary border-none rounded-none text-xs px-3 ${printFormat === "k80" ? "bg-[var(--surface)]" : ""
                }`}
              onClick={() => handlePrint("k80")}
              disabled={fromBackend && !invoice}
            title={fromBackend && !invoice ? billPreviewNotice : "In khổ tiêu chuẩn K80 (80mm)"}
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
              disabled={fromBackend && !invoice}
            title={fromBackend && !invoice ? billPreviewNotice : "In khổ nhỏ K57 (57mm)"}
            >
              In K57
            </button>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            disabled title="Chưa hỗ trợ in phiếu pha"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 11l3 3L22 4" />
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
            </svg>
            In Phiếu Pha (KOT)
          </button>
              <button
            type="button"
            className="btn btn-primary"
            disabled title="Chưa hỗ trợ gửi hóa đơn điện tử"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
              <polyline points="22,6 12,13 2,6" />
            </svg>
            Gửi Cho Khách
          </button>
          {backendOrder && canProcessOrder(backendOrder) && (
            <button type="button" className="btn btn-secondary" disabled={backendBill.loading} onClick={() => {
              setProcessingCode(orderId);
              backendBill.reload();
            }}>Xử lý đơn</button>
          )}
        </div>
      </div>

      {fromBackend && !invoice && <p className="text-sm text-[var(--muted)] no-print">{billPreviewNotice}</p>}
      {fromBackend && <InventoryError message={backendBill.error} retry={backendBill.reload} />}

      {/* Thông tin POS (Thông tin ca, quầy) — không in */}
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
                {invoice ? invoice.issuedBy.fullName : staffId ? (findStaff(staffId)?.name ?? (fromBackend ? "—" : staffId)) : "—"}
              </span>
            </div>
            <div className="h-4 w-px bg-[var(--border)] hidden sm:block" />
            <div>
              <span className="text-[var(--muted)]">Ca: </span>
              <span className="font-semibold text-[var(--text)]">
                {backendOrder?.shiftId ?? (matchedOrder?.shift ? (shiftLabels[matchedOrder.shift] ?? matchedOrder.shift) : "—")}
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
            {invoice ? "Hóa đơn đã phát hành" : fromBackend ? "Đơn hàng trên hệ thống" : "Chứng từ cục bộ"}
          </span>
        </div>
      </div>

      {/* Hóa đơn có thể in */}
      <div className="card printable-card max-w-4xl mx-auto p-6 md:p-10 relative shadow-md">
        {!fromBackend && <p className="mb-4 text-sm font-semibold">Bản lưu trên máy · Chỉ tham khảo</p>}
        {fromBackend && !invoice && <p className="hidden print:block mb-4 text-sm font-semibold">{billPreviewNotice}</p>}
        {/* Dấu trạng thái thanh toán (watermark nằm dưới chữ, opacity thấp) */}
        <div className="absolute top-[30px] right-[40px] z-0 pointer-events-none select-none border-[3px] border-[var(--primary)] text-[var(--primary)] font-black text-xl px-[18px] py-1 rounded-lg rotate-[8deg] tracking-[2px] uppercase opacity-65 no-print">
          {invoiceStatus.toUpperCase()}
        </div>

        {/* Header hóa đơn */}
        <div className="relative z-10 flex justify-between items-start flex-wrap gap-5 mb-8 pb-6 border-b border-[var(--border)]">
          <div className="flex items-center gap-3">
            <div className="w-[48px] h-[48px] rounded-xl bg-gradient-to-br from-[var(--primary)] to-[var(--primary-dark)] flex items-center justify-center shadow-md">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" fill="white" fillOpacity="0.2" />
                <circle cx="12" cy="12" r="3" fill="white" />
              </svg>
            </div>
            <div className="border-l border-[var(--border)] pl-3">
              <div className="text-[24px] font-extrabold text-[var(--text)] leading-tight tracking-tight">{general?.companyName||"MilktyWay"}</div>
              <div className="text-[11px] text-[var(--primary)] font-bold tracking-wider uppercase mt-0.5">
                Chuỗi Cửa Hàng Trà Sữa Chuẩn Vị
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold text-[var(--text)]">{branchName}</div>
            <div className="text-xs text-[var(--muted)] mt-0.5">{branchAddress}</div>
            {fromBackend && <div className="text-xs text-[var(--muted)]">MST: {general?.taxVat || "—"}</div>}
          </div>
        </div>

        {/* Thông tin khách & hóa đơn */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <div>
            <div className="text-[11px] font-bold text-[var(--muted)] uppercase tracking-wider mb-2">
              Thông Tin Khách Hàng:
            </div>
            <div className="text-[16px] font-bold text-[var(--text)]">{customerName}</div>
            <div className="text-[13px] text-[var(--muted)] mt-0.5">SĐT: {customerPhone}</div>
            {invoice?.buyer.taxCode && <div className="text-[13px]">MST người mua: {invoice.buyer.taxCode}</div>}
            {invoice?.buyer.address && <div className="text-[13px]">{invoice.buyer.address}</div>}
            {backendOrder?.customer?.tier && <div className="text-[13px] text-[var(--muted)]">Hạng thành viên: {backendOrder.customer.tier}</div>}
          {!fromBackend && matchedInvoice?.tier && (
              <>
                <div className="text-[13px] text-[var(--muted)]">
                  Hạng thành viên:{" "}
                  <span className="font-semibold text-emerald-600">
                    {memberTier === "VIP"
                      ? "VIP (Giảm 10% / đơn)"
                      : memberTier === "Gold"
                        ? "Gold (Giảm 5% / đơn)"
                        : memberTier === "Silver"
                          ? "Silver (Giảm 5.000 ₫ / đơn)"
                          : "Member (Giảm 2.000 ₫ / đơn)"}
                  </span>
                </div>
                <div className="text-[13px] text-[var(--muted)] mt-1">
                Điểm tích lũy đơn này: —
                </div>
              </>
            )}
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

        {/* Bảng các món */}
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
                    {!!item.returnedQty && <div className="text-xs text-[var(--muted)]">Đã xử lý {item.returnedQty}/{item.quantity} ly</div>}
                    <div className="text-[12px] text-[var(--muted)]">
                      {item.options}
                    </div>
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

        {/* Tổng cộng */}
        <div className="flex justify-end">
          <div className="w-[340px] flex flex-col gap-2.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-[var(--muted)]">Tạm tính:</span>
              <span className="font-semibold text-[var(--text)]">{formatCurrency(subtotal)}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-[13px] text-emerald-600 font-semibold">
                <span>Ưu đãi chiết khấu:</span>
                <span>−{formatCurrency(discount)}</span>
              </div>
            )}
            {backendOrder?.channel === "ONLINE" && <div className="flex justify-between text-[13px]">
              <span className="text-[var(--muted)]">Phí giao hàng:</span>
              <span className="font-semibold text-[var(--text)]">{formatCurrency(invoice?.shippingFeeVnd ?? backendOrder.shippingFeeVnd)}</span>
            </div>}
            <div className="flex justify-between text-[13px]">
              <span className="text-[var(--muted)]">Thuế VAT:</span>
              <span className="font-semibold text-[var(--text)]">{tax === null ? "—" : tax > 0 ? formatCurrency(tax) : "0 ₫ (Đã bao gồm)"}</span>
            </div>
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

        {!fromBackend && <OrderReturnHistory
          amendments={matchedInvoice?.amendments ?? matchedOrder?.amendments}
          refundedAmount={matchedInvoice?.refundedAmount ?? matchedOrder?.refundedAmount}
          netTotal={matchedInvoice?.netTotal ?? matchedOrder?.netTotal}
          parentOrderId={matchedInvoice?.parentOrderId ?? matchedOrder?.parentOrderId}
          replacedByOrderId={matchedInvoice?.replacedByOrderId ?? matchedOrder?.replacedByOrderId}
        />}
        {/* Footer hóa đơn */}
        <div className="border-t border-[var(--border)] pt-5 flex justify-between items-end flex-wrap gap-5">
          <div className="max-w-[420px]">
            <div className="text-xs font-bold text-[var(--text)] mb-1">{general?.billFooter??"Cảm ơn quý khách!"}</div>
            <div className="text-[11px] text-[var(--muted)] leading-relaxed">
{[general?.businessPhone,general?.supportEmail].filter(Boolean).join(" · ")}
            </div>
            <div className="text-[11px] text-[var(--muted)] mt-1">
              Mã tra cứu hóa đơn: <strong>{invoiceId}</strong>
            </div>
          </div>
          {!fromBackend && <div className="text-center">
            <div className="text-[11px] text-[var(--muted)] mb-1.5 font-medium">Quét QR tích điểm & nhận voucher</div>
            <div className="w-[68px] h-[68px] bg-[var(--background)] border border-[var(--border)] rounded-lg flex items-center justify-center mx-auto">
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-[var(--muted)]">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
                <path d="M14 14h3v3h-3z" />
                <path d="M17 17h4v4h-4z" />
              </svg>
            </div>
            <div className="text-[10px] text-[var(--muted)] mt-1 font-mono">MilktyWay.vn/loyalty</div>
          </div>}
        </div>
      </div>
      {backendOrder && processingCode === orderId && <SalesOrderDialog key={orderId} detail={{ ...backendBill, data: backendOrder }} actionsOnly
        onClose={() => setProcessingCode(undefined)} />}
    </div>
  );
}

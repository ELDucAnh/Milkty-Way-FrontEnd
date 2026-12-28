import {getSales} from "../settings/chain-settings";
import { useShortage } from "../inventory/useShortage";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import PosCart from "../../components/sales/PosCart";
import { useToast } from "../../components/common/useToast";
import Modal from "../../components/common/Modal";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import { canAtBranch, checkLogin, currentStaff } from "../../utils/auth";
import { ApiError, getBackendBranchId, getBackendStaff, getBackendTerminalId } from "../../utils/backend-auth";
import { canOperate, inBranchScope } from "../shared/operations-api";
import { counterLabel } from "../../utils/counters";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { getTerminalStatus, terminalStatusLabel } from "./cash-handover-api";
import PosProductOptions from "./PosProductOptions";
import { loadPosMenu, loadPosMenuProduct, MAX_CART_LINES, posApiError, type CartLine, type MenuProduct } from "./pos-catalog-api";
import { MAX_POS_MONEY, POS_CHANNEL, posOrderError, posOrderResultLabel, preparePosCheckout, promotionNotice, promotionRejection, quotePosCart, readPosAttempt, submitPosCheckout,
  checkPosTerminal, listDrafts, prepareHold, readPendingHold, saveDraft, uncertainHold, restoredLines, type PendingHold, type ResumedDraft, type DraftRef, type PosChannel,
  type CartQuote, type ManualDiscount, type PosPayment } from "./pos-order-api";
import { getOrder, type OrderDetail } from "./order-api";
import PaymentDialog from "./PaymentDialog";
import { formatCurrency } from "./sales-support";
import "./pos-template.css";

const unavailableLabels = {
  LOCKED: "Tạm khóa tại chi nhánh",
  VARIANTS_UNAVAILABLE: "Tạm hết size",
  COMPONENT_UNAVAILABLE: "Thành phần combo tạm hết",
  PRICE_MISSING: "Chưa có giá",
};
const unresolvedMessage = "Chưa xác nhận được kết quả thanh toán. Hãy gửi lại yêu cầu cũ để kiểm tra, giữ nguyên khoản đã nhận.";
const checkoutRejections = new Set([
  "OR_DRAFT_CLOSED", "OR_DRAFT_CLAIMED", "OR_VERSION_CONFLICT",
  "OR_TOTAL_CHANGED", "OR_LINES_INVALID", "OR_SHIFT_NOT_OPEN", "OR_TERMINAL_MISMATCH", "OR_PAYMENT_INSUFFICIENT", "PM_PROMOTION_REJECTED",
  "OR_MANUAL_DISCOUNT_LIMIT",
]);

export default function PosTerminalPage() {
  const staff = currentStaff();
  const branchId = getBackendBranchId();
  const terminalId = getBackendTerminalId();
  if (!staff?.loginRole) return <Navigate to="/login" replace />;

  if (!branchId || !terminalId || !staff.branchId || !staff.counterId || !canAtBranch("pos.use", staff.branchId)) {
    return (
      <section className="card">
        <h1 className="card-title">Không thể mở POS</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Tài khoản cần có quyền POS và được phân công chi nhánh, quầy.</p>
        <Link to="/sales/shifts" className="btn btn-secondary mt-4">Xem ca làm việc</Link>
      </section>
    );
  }

  const checkoutKey = `milktyway.pos.checkout.v1:${staff.staffId}:${terminalId}`;
  return <AssignedPosTerminal key={checkoutKey} checkoutKey={checkoutKey} terminalId={terminalId}
    branchId={branchId} branchCode={staff.branchId} counterId={staff.counterId} />;
}

function AssignedPosTerminal({ branchId, branchCode, counterId, terminalId, checkoutKey }: {
  branchId: string;
  branchCode: string;
  counterId: string;
  terminalId: string;
  checkoutKey: string;
}) {
const salesPolicy=useInventoryQuery(getSales); const salesSettings=salesPolicy.data?.value;
  const loadMenu = useCallback(() => loadPosMenu(branchId), [branchId]);
  const { data: menu, error: menuError } = useInventoryQuery(loadMenu, posApiError);
  const toast = useToast();
  const [openingProduct, setOpeningProduct] = useState(false);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [customizer, setCustomizer] = useState<MenuProduct>();
  const shortage = useShortage();
  const [helpOpen, setHelpOpen] = useState(false);
  const holdKey = checkoutKey + ":hold";
  const [recovery] = useState(() => {
    try {
      const pending = readPosAttempt(checkoutKey);
      const hold = readPendingHold(holdKey, terminalId);
      if (hold && pending) throw new Error();
      return { pending, hold, error: "" };
    } catch {
      return { pending: null, hold: null, error: "Không đọc được yêu cầu POS đã lưu. Kiểm tra đơn bán và đơn giữ trước khi tiếp tục." };
    }
  });
  const recoveredCart = recovery.pending ?? recovery.hold;
  const [pending, setPending] = useState(recovery.pending);
  const [checkoutError, setCheckoutError] = useState(recovery.error || (recovery.pending ? unresolvedMessage : ""));
  const [cart, setCart] = useState<{ items: CartLine[]; quote: CartQuote | null }>(() => ({
    items: recoveredCart?.items ?? [], quote: recovery.pending?.quote ?? null,
  }));
  const [customerPhone, setCustomerPhone] = useState(recoveredCart?.customerPhone ?? "");
  const [promotionCodes, setPromotionCodes] = useState<string[]>(() =>
    recovery.hold?.promotionCodes ?? recovery.pending?.quote.promotions?.map(item => item.code) ?? []);
  const [manualDiscount, setManualDiscount] = useState(recovery.pending?.manualDiscount);
  const [confirmHold, setConfirmHold] = useState(false);
  const role = getBackendStaff()?.role;
  const manualLimit = canOperate("orders.manualDiscount") && inBranchScope(branchId)
    ? role === "POS_STAFF" ? 10 : role === "ADMIN" || role === "BRANCH_MANAGER" ? 100 : 0 : 0;
  const [draft, setDraft] = useState<DraftRef | undefined>(recoveredCart?.draft);
  const [channel, setChannel] = useState<PosChannel>(recoveredCart?.channel ?? POS_CHANNEL);
  const [note, setNote] = useState(recoveredCart?.note ?? "");
  const [holding, setHolding] = useState(false);
  const [retryHold, setRetryHold] = useState<PendingHold | null>(recovery.hold);
  const loadDrafts = useCallback(() => listDrafts(branchId), [branchId]);
  const drafts = useInventoryQuery(loadDrafts, posOrderError, true);
  useEffect(() => {
    const refresh = () => drafts.reload();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [drafts.reload]);
  function resetDraft() {
    setDraft(undefined);
    setNote("");
    setChannel(POS_CHANNEL);
    setRetryHold(null);
    setManualDiscount(undefined);
  }

  const [priceReview, setPriceReview] = useState(false);
  const [lastOrder, setLastOrder] = useState<OrderDetail>();
  const [awaiting, setAwaiting] = useState<OrderDetail>();
  const [showPayment, setShowPayment] = useState(false);
  const checkoutInFlight = useRef(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const quoteInFlight = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const loadShift = useCallback(() => terminalId ? getTerminalStatus(terminalId) : Promise.resolve(null), [terminalId]);
  const shifts = useInventoryQuery(loadShift, undefined, true);
  const terminalState = shifts.data?.status;
  const activeShift = terminalState === "OPEN" ? shifts.data?.shift : null;
  const reloadShift = shifts.reload;
  useEffect(() => {
    if (!terminalId) return;
    const refresh = () => { if (!document.hidden) reloadShift(); };
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [terminalId, reloadShift]);
  const needsPriceReview = priceReview || Boolean(cart.quote?.lines.some(line => line.priceChanged));
  const promotionError = promotionRejection(cart.quote);
  const cartLocked = Boolean(pending || retryHold) || checkingOut || holding;
  const busy = quoting || cartLocked;

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (event.repeat || event.isComposing || event.altKey || event.metaKey || document.querySelector('[role="dialog"]')) return;
      const editing = event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input, textarea, select"));
      if (!editing && !event.ctrlKey && event.key === "?") setHelpOpen(true);
      if ((!editing && !event.ctrlKey && event.key === "/") || (event.ctrlKey && event.key.toLowerCase() === "k")) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    }
    window.addEventListener("keydown", shortcuts);
    return () => window.removeEventListener("keydown", shortcuts);
  }, []);

  async function updateCart(items: CartLine[], options: {
    adding?: boolean; customerPhone?: string; promotionCodes?: string[]; manualDiscount?: ManualDiscount | null;
  } = {}): Promise<string | undefined> {
    if (cartLocked || checkoutInFlight.current) return unresolvedMessage;
    if (quoteInFlight.current) return "Đang cập nhật báo giá. Vui lòng thử lại.";
    if (items.length > MAX_CART_LINES) return `Giỏ hàng chỉ nhận tối đa ${MAX_CART_LINES} dòng.`;
    const { adding = false, customerPhone: nextPhone = items.length ? customerPhone : "" } = options;
    const changingMember = options.customerPhone !== undefined;
    const nextCodes = options.promotionCodes ?? promotionCodes;
    const changingManual = options.manualDiscount !== undefined;
    const nextManual = changingManual ? options.manualDiscount ?? undefined : manualDiscount;
    if (changingManual && nextManual && (!Number.isInteger(nextManual.percent) || nextManual.percent < 1 ||
      nextManual.percent > manualLimit || nextManual.reason.length < 3 || nextManual.reason.length > 200)) {
      return manualLimit ? `Nhập tỷ lệ 1–${manualLimit}% và lý do từ 3 đến 200 ký tự.` : "Bạn không có quyền giảm giá thủ công.";
    }
    setQuoteError("");
    if (!recovery.error) setCheckoutError("");
    if (items.length === 0) {
      resetDraft();
      setCart({ items, quote: null });
      setCustomerPhone(nextPhone);
      setPromotionCodes([]);
      setPriceReview(false);
      return;
    }
    quoteInFlight.current = true;
    setQuoting(true);
    if (!adding && !changingManual && !changingMember) {
      setCart({ items, quote: null });
      setPromotionCodes(nextCodes);
    }
    try {
      const quote = await quotePosCart(branchId, items, nextPhone, nextCodes, channel, nextManual);
      const candidate = adding ? quote.lines[quote.lines.length - 1] : undefined;
      if (candidate?.status === "INVALID") {
        // The server's subtotal already excludes the rejected line.
        const retained = items.slice(0, -1);
        const lines = quote.lines.slice(0, -1);
        setCart({ items: retained, quote: retained.length ? { ...quote, lines, isValid: lines.every(line => line.status === "OK") } : null });
        return [...new Set(candidate.errors.map(({ message }) => message))].join(" ") || "Món không thể thêm vào giỏ.";
      }
      setCustomerPhone(nextPhone);
      if (changingManual) setManualDiscount(nextManual);
      setCart({ items, quote });
      const notice = promotionNotice(quote);
      if (!options.promotionCodes && notice && notice !== (cart.quote && promotionNotice(cart.quote))) toast.info(notice);
    } catch (error) {
      const message = posOrderError(error);
      if (adding || changingManual || changingMember) return message;
      setQuoteError(message);
      return message;
    } finally {
      quoteInFlight.current = false;
      setQuoting(false);
    }
  }

  async function holdCart(confirmed = false) {
    if (pending || checkingOut || holding || !cart.items.length || recovery.error || checkoutInFlight.current || quoteInFlight.current) return;
    if (manualDiscount && !confirmed && !retryHold) {
      setConfirmHold(true);
      return;
    }
    checkoutInFlight.current = true;
    setHolding(true);
    try {
      let attempt = retryHold;
      if (!attempt || attempt.draft) await checkPosTerminal(branchId, terminalId);
      if (!attempt) {
        const input = { terminalId, channel, note: note.trim(), customerPhone, promotionCodes, items: cart.items, draft };
        attempt = { ...input, body: prepareHold(input), key: crypto.randomUUID() };
        try { sessionStorage.setItem(holdKey, JSON.stringify(attempt)); }
        catch {
          setCheckoutError("Không lưu được yêu cầu giữ đơn trên trình duyệt. Chưa gửi đơn đến máy chủ.");
          return;
        }
      }
      let saved;
      try {
        saved = await saveDraft(attempt, !!retryHold);
      } catch (error) {
        if (uncertainHold(error) || (retryHold && error instanceof ApiError && [401, 403, 429].includes(error.status))) {
          setRetryHold(attempt);
          toast.warning(posOrderError(error));
          return;
        }
        sessionStorage.removeItem(holdKey);
        setRetryHold(null);
        if (!cart.quote) setQuoteError("Cần lấy lại báo giá cho giỏ này.");
        throw error;
      }
      try { sessionStorage.removeItem(holdKey); }
      catch {
        setRetryHold(attempt);
        toast.warning("Không xóa được yêu cầu đã lưu trên trình duyệt. Thử lại cùng yêu cầu.");
        return;
      }
      resetDraft();
      setCart({ items: [], quote: null });
      setLastOrder(undefined);
      setCustomerPhone("");
      setPromotionCodes([]);
      setQuoteError("");
      setCheckoutError("");
      setPriceReview(false);
      if (saved?.status === "HELD") toast.success("Đã giữ đơn " + saved.code);
      else toast.warning("Đơn đã được giữ và chuyển sang người khác hoặc đã đổi trạng thái. Kiểm tra danh sách đơn giữ.");
    } catch (error) {
      toast.warning(posOrderError(error));
    } finally {
      drafts.reload();
      checkoutInFlight.current = false;
      setHolding(false);
    }
  }

  function restoreCart(result: ResumedDraft) {
    const { draft: saved, quote } = result;
    setCart({ items: restoredLines(result), quote });
    setDraft({ id: saved.id, lockVersion: saved.lockVersion });
    setChannel(saved.channel);
    setNote(saved.note);
    setCustomerPhone(saved.customerPhone ?? "");
    setPromotionCodes(saved.promotionCodes);
    setManualDiscount(undefined);
    setLastOrder(undefined);
    setQuoteError("");
    setCheckoutError("");
    setPriceReview(quote.isValid && saved.subtotalVnd !== quote.subtotalVnd);
    drafts.reload();
  }

  async function addToCart(line: CartLine) {
    const failure = await updateCart([...cart.items, line], { adding: true });
    if (!failure) setCustomizer(undefined);
    return failure;
  }

  function acceptPrices() {
    const { quote, items } = cart;
    if (busy || !quote?.isValid) return;
    setCart({
      items: items.map((item, index) => ({
        ...item, clientUnitPriceVnd: quote.lines[index].snapshot?.unitPriceVnd ?? item.clientUnitPriceVnd,
      })),
      quote: { ...quote, lines: quote.lines.map(line => ({ ...line, priceChanged: false, errors: [] })) },
    });
    setPriceReview(false);
    setCheckoutError("");
  }

  function clearAttempt() {
    try {
      sessionStorage.removeItem(checkoutKey);
      setPending(null);
      return true;
    } catch {
      setCheckoutError("Không xóa được yêu cầu đã lưu. Giữ nguyên giỏ và thử lại cùng yêu cầu.");
      return false;
    }
  }

  function finish(order: OrderDetail) {
    if (!clearAttempt()) return;
    resetDraft();
    setLastOrder(order);
    setAwaiting(undefined);
    setShowPayment(false);
    setCart({ items: [], quote: null });
    setPriceReview(false);
    setCustomerPhone("");
    setPromotionCodes([]);
    setCheckoutError("");
    const message = `Đơn ${order.code} · ${posOrderResultLabel(order)}`;
    if (order.status === "CANCELLED" || order.paymentStatus !== "PAID") toast.info(message);
    else toast.success(message);
  }

  function resume(order: OrderDetail) {
    if (order.status !== "AWAITING_PAYMENT" || order.paymentStatus !== "UNPAID") {
      finish(order);
      return;
    }
    setAwaiting(order);
    setShowPayment(true);
    setCheckoutError("");
  }

  useEffect(() => {
    const id = recovery.pending?.orderId;
    if (!id) return;
    let active = true;
    setCheckingOut(true);
    void getOrder(id).then(order => { if (active) resume(order); }, error => {
      if (active) setCheckoutError(posOrderError(error));
    }).finally(() => { if (active) setCheckingOut(false); });
    return () => { active = false; };
  }, [recovery]);

  async function checkout(payment?: PosPayment, note = "") {
    if (retryHold || checkoutInFlight.current || quoteInFlight.current || recovery.error) return;
    const { items, quote } = cart;
    let attempt = pending;
    if (!attempt) {
      if (!activeShift || !items.length || !quote?.isValid || promotionError || needsPriceReview || !payment) return;
      if (quote.totalVnd === 0 && (payment.method !== "CASH" || payment.tenderedVnd !== 0)) return;
      if (quote.totalVnd > MAX_POS_MONEY || (payment.method === "CASH" &&
        (!Number.isSafeInteger(payment.tenderedVnd) || payment.tenderedVnd < quote.totalVnd || payment.tenderedVnd > MAX_POS_MONEY))) return;
      checkoutInFlight.current = true;
      setCheckingOut(true);
      try {
        const current = await checkPosTerminal(branchId, terminalId);
        if (current.status !== "OPEN" || current.shift?.id !== activeShift.id) {
          reloadShift();
          setCheckoutError("Ca đã thay đổi. Kiểm tra trạng thái quầy trước khi thanh toán.");
          return;
        }
      } catch (error) {
        reloadShift();
        setCheckoutError(posOrderError(error));
        return;
      } finally {
        checkoutInFlight.current = false;
        setCheckingOut(false);
      }
      try {
        attempt = {
          ...preparePosCheckout({ terminalId, expectedShiftId: activeShift.id, channel, draft, lines: items, customerPhone, promotionCodes, manualDiscount, note, payment, expectedTotalVnd: quote.totalVnd }),
          items, quote, channel, customerPhone, draft, note, manualDiscount,
        };
      } catch (error) { setCheckoutError(posOrderError(error)); return; }
      try { sessionStorage.setItem(checkoutKey, JSON.stringify(attempt)); }
      catch { setCheckoutError("Không lưu được yêu cầu thanh toán. Chưa gửi đơn đến máy chủ."); return; }
      setPending(attempt);
    }

    checkoutInFlight.current = true;
    setCheckingOut(true);
    setCheckoutError("");
    try {
      if (attempt.orderId) {
        resume(await getOrder(attempt.orderId));
        return;
      }
      const order = await submitPosCheckout(attempt);
      if (attempt.draft) drafts.reload();
      if (order.status === "AWAITING_PAYMENT" && order.paymentStatus === "UNPAID") {
        const saved = { ...attempt, orderId: order.id, paymentKey: crypto.randomUUID() };
        sessionStorage.setItem(checkoutKey, JSON.stringify(saved));
        setPending(saved);
      }
      resume(order);
    } catch (error) {
      if (attempt.draft) drafts.reload();
      const known = error instanceof ApiError && error.code && (checkoutRejections.has(error.code) ||
        (!pending && (error.status === 401 || error.status === 403 ||
          error.code === "VALIDATION_ERROR" || error.code === "OR_IDEMPOTENCY_KEY_REQUIRED" ||
          error.status === 413)));
      if (!known) {
        setCheckoutError(error instanceof ApiError && error.status < 500
          ? `${posOrderError(error)} ${unresolvedMessage}` : unresolvedMessage);
        return;
      }
      if (!clearAttempt()) return;
      if (error.code === "PM_PROMOTION_REJECTED") {
        setCart({ items: attempt.items, quote: null });
        setQuoteError(posOrderError(error));
        return;
      }
      setCheckoutError(posOrderError(error));
      if (error.code === "OR_SHIFT_NOT_OPEN") shifts.reload();
      if (error.code === "OR_MANUAL_DISCOUNT_LIMIT" || (manualDiscount && error.status === 403)) {
        setCart({ items: attempt.items, quote: null });
        setQuoteError("Áp dụng lại hoặc bỏ giảm giá thủ công để lấy báo giá mới.");
      }
      if (error.code === "OR_TOTAL_CHANGED") {
        const quote = error.details?.quote as CartQuote | undefined;
        setCart({ items: attempt.items, quote: Array.isArray(quote?.lines) ? quote : null });
        if (!Array.isArray(quote?.lines)) setQuoteError("Cần lấy lại báo giá mới.");
        setPriceReview(true);
      }
      if (error.code === "OR_LINES_INVALID") {
        const lines = error.details?.lines as CartQuote["lines"] | undefined;
        setCart({ items: attempt.items, quote: Array.isArray(lines) ? { ...attempt.quote, lines, isValid: false } : null });
        if (!Array.isArray(lines)) setQuoteError("Cần kiểm tra lại các món trong giỏ.");
      }
    } finally {
      checkoutInFlight.current = false;
      setCheckingOut(false);
    }
  }

  async function openProduct(product: MenuProduct) {
    setOpeningProduct(true);
    try {
      const fresh = await loadPosMenuProduct(branchId, product.id);
      if (!fresh.isAvailable) { toast.warning(fresh.unavailableReason ? unavailableLabels[fresh.unavailableReason] : "Món tạm hết."); return; }
      setCustomizer(fresh);
    } catch (error) { toast.warning(posApiError(error)); }
    finally { setOpeningProduct(false); }
  }
  const products = menu?.products ?? [];
  const categories = [["", "Tất cả"], ["hot", "Hot Sale"], ...(menu?.categories ?? []).map(({ id, name }) => [id, name])];
  const inCategory = (product: MenuProduct, selected: string) => !selected || (selected === "hot" ? product.tags.includes("BEST_SELLER") : product.categoryId === selected);
  const visible = products.filter((product) => inCategory(product, category) &&
    (product.name + " " + product.code + " " + product.variants.map(({ sku }) => sku).join(" ")).toLocaleLowerCase("vi-VN").includes(search.trim().toLocaleLowerCase("vi-VN")));
  const changeCart = (next: CartLine[]) => { void updateCart(next).then((error) => { if (error) toast.warning(error); }); };
  return <div className="pos-page">
    <div className="page-header pos-page-header">
      <div>
        <ManagementBreadcrumb groupTo="/sales" />
        <div className="flex items-center gap-3 mt-1">
          <h1 className="page-title mb-0">Bán hàng tại quầy (POS)</h1>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            {counterLabel(counterId)}{terminalState ? " · " + terminalStatusLabel[terminalState] : ""}
          </span>
        </div>
      </div>
      <div className="flex gap-2.5 items-center">
        <button type="button" className="btn btn-secondary" onClick={() => window.dispatchEvent(new Event("milktyway:toggle-pos-focus"))}>Hiện khung / Tập trung · ~</button>
        <button type="button" className="btn btn-secondary" onClick={() => setHelpOpen(true)}>Phím tắt [?]</button>
        <Link to="/sales" className="btn btn-secondary">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="15 18 9 12 15 6" /></svg>
          Danh sách đơn
        </Link>
        <Link to="/sales/shifts" className="btn btn-secondary">{checkLogin() === "cashier" ? "Bàn giao ca" : "Quản lý ca"}</Link>
        <button className="btn btn-secondary" onClick={() => toast.info("Chưa kết nối thiết bị ngăn kéo tiền.")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="4" width="20" height="16" rx="2" /><line x1="6" y1="12" x2="18" y2="12" /><circle cx="12" cy="16" r="1" /></svg>
          Mở ngăn kéo tiền
        </button>

      </div>
    </div>

    <div className="card pos-session" role="status">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <span className="badge badge-gray">{menu ? "Đã kết nối" : menuError ? "Mất kết nối" : "Chưa xác định kết nối"}</span>
          <span className="text-sm text-[var(--muted)]">
            {branchCode} · {counterLabel(counterId)} · {terminalState ? terminalStatusLabel[terminalState] : "—"}
          </span>
        </div>
      </div>
    </div>

    <div className="pos-workspace">
      <div className="pos-catalog">
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-3"><div className="flex flex-wrap gap-3 items-end">
          <div className="relative flex-1 min-w-0">
            <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            <input ref={searchRef} id="pos-search" aria-label="Tìm món" className="w-full h-11 pl-11 pr-10 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--text)] text-sm font-medium placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/10 transition-all" placeholder="Quét mã hoặc nhập tên / mã món..." value={search} onChange={e => setSearch(e.target.value)} />
            <kbd className="absolute right-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-[10px] font-mono text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)]">/</kbd>
          </div>
          <div className="pos-category-tabs" aria-label="Nhóm món">{categories.map(([value, label]) => <button key={value} type="button" aria-pressed={category === value} className={`btn ${category === value ? "btn-primary" : "btn-secondary"}`} onClick={() => setCategory(value)}>{label}<small className="pos-filter-count">{products.filter(p => p.isAvailable && inCategory(p, value)).length}</small></button>)}</div>
        </div></section>
        {menuError ? <p role="alert" className="card">{menuError}</p> : !menu ? <p role="status" className="card">Đang tải menu chi nhánh…</p> : null}
        <div className="pos-product-grid grid grid-cols-2 sm:grid-cols-3 gap-3">{visible.map(p => <button key={p.id} type="button" aria-pressed={customizer?.id === p.id} className={`pos-product-card min-w-0 text-left ${customizer?.id === p.id ? "in-cart" : ""}`} disabled={!p.isAvailable || openingProduct || busy} onClick={() => void openProduct(p)}><span className="flex items-center justify-center h-[100px] rounded-[10px] mb-2.5 bg-[var(--background)]"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M7 7h10l-1 14H8L7 7ZM6 7h12M14 7l2-6" /><circle cx="11" cy="17" r="1" /><circle cx="14" cy="14" r="1" /></svg></span>{p.tags.includes("BEST_SELLER") && <span className="pos-hot-badge">🔥 HOT SALE</span>}<span className="block truncate text-xs font-semibold mb-1">{p.name}</span><span className="block text-[11px] text-[var(--muted)] mb-1.5">{p.code}</span><span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1"><span className="text-[13px] font-bold text-[var(--primary)]">{p.priceFromVnd === null ? "—" : formatCurrency(p.priceFromVnd)}</span><span className="text-[10px] whitespace-nowrap">{p.isAvailable ? "Còn: —" : p.unavailableReason ? unavailableLabels[p.unavailableReason] : "Tạm hết"}</span></span></button>)}</div>
      </div>
      <PosCart items={cart.items} quote={cart.quote} quoteError={quoteError || promotionError} busy={busy}
        branchId={branchCode} counterId={counterId} onChange={changeCart}
        pendingTakeaway={channel === "TAKEAWAY"}
        note={note} setNote={setNote} onHold={() => holdCart()} onRestore={restoreCart} activeDraftId={draft?.id}
        terminalId={terminalId} draftCount={drafts.data?.meta?.total} reloadDrafts={drafts.reload} awaitingPayment={awaiting?.paymentMethod}
        customerPhone={customerPhone} onMemberLookup={phone => updateCart(cart.items, { customerPhone: phone })}
        promotionCodes={promotionCodes} onApplyCodes={codes => updateCart(cart.items, { promotionCodes: codes })}
        manualDiscount={manualDiscount} manualLimit={manualLimit}
        onManualDiscount={discount => updateCart(cart.items, { manualDiscount: discount })}
        retryHold={!!retryHold && !holding}
        checkoutError={retryHold ? "Chưa xác nhận được kết quả giữ đơn. Bấm Giữ đơn để gửi lại cùng yêu cầu." : checkoutError} checkingOut={checkingOut} pending={Boolean(pending)}
        checkoutBlocked={Boolean(recovery.error)} activeShift={Boolean(activeShift)} shiftLoading={shifts.loading}
        onReloadShift={shifts.reload} needsPriceReview={needsPriceReview} onAcceptPrices={acceptPrices}
        onCheckout={checkout} lastOrder={lastOrder} />
      <ConfirmDialog open={confirmHold} title="Giữ đơn?"
        message="Đơn giữ không lưu giảm giá thủ công. Hãy áp dụng lại sau khi khôi phục đơn."
        confirmText="Giữ đơn" onCancel={() => setConfirmHold(false)} onConfirm={() => {
          setConfirmHold(false);
          void holdCart(true);
        }} />
      {showPayment && awaiting && <PaymentDialog key={awaiting.id} order={awaiting}
        initialKey={pending?.paymentKey} onRefresh={async () => resume(await getOrder(awaiting.id))} onClose={() => setShowPayment(false)}
        onPark={() => finish(awaiting)} />}
      {customizer && !salesPolicy.loading && menu && <PosProductOptions defaultPercent={salesSettings?.defaultSugarIcePercent} key={customizer.id} product={customizer} groups={menu.optionGroups}
        busy={busy || shortage.busy} onClose={() => setCustomizer(undefined)} onAdd={addToCart}
      onReportShortage={canAtBranch("order.reportShortage", branchCode) ? () => {
        void shortage.send(branchId, { productId: customizer.id }, `POS báo hết nguyên liệu cho món ${customizer.name}`);
      } : undefined} />}
      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Phím tắt bán hàng">
        <div className="space-y-4">{[["Tìm món", "/ hoặc Ctrl+K"], ["Hiện khung / Tập trung", "~ hoặc Ctrl+B"], ["Đưa đủ tiền mặt", "Alt+D"], ["Giữ đơn", "Alt+H"], ["Hoàn tất bán hàng", "Ctrl+Enter"]].map(([label, key]) => <div key={key} className="flex justify-between gap-4"><span>{label}</span><kbd>{key}</kbd></div>)}</div>
      </Modal>
    </div>
  </div>;
}


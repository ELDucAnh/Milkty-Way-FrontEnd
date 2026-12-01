import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import PosCart from "../../components/sales/PosCart";
import { useToast } from "../../components/common/useToast";
import Modal from "../../components/common/Modal";
import { canAtBranch, checkLogin, currentStaff } from "../../utils/auth";
import { getBackendBranchId } from "../../utils/backend-auth";
import { counterLabel } from "../../utils/counters";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { allOperationRows, operationPage } from "../shared/operations-api";
import PosProductOptions from "./PosProductOptions";
import { loadPosMenu, loadPosMenuProduct, MAX_CART_LINES, posApiError, quotePosCart, type CartLine, type CartQuote, type MenuProduct, type PosMenu } from "./pos-catalog-api";
import { formatCurrency } from "./sales-support";
import "./pos-template.css";

const unavailableLabels = {
  LOCKED: "Tạm khóa tại chi nhánh",
  VARIANTS_UNAVAILABLE: "Tạm hết size",
  COMPONENT_UNAVAILABLE: "Thành phần combo tạm hết",
  PRICE_MISSING: "Chưa có giá",
};

export default function PosTerminalPage() {
  const staff = currentStaff();
  const branchId = getBackendBranchId();
  if (!staff?.loginRole) return <Navigate to="/login" replace />;

  if (!branchId || !staff.branchId || !staff.counterId || !canAtBranch("pos.use", staff.branchId)) {
    return (
      <section className="card">
        <h1 className="card-title">Không thể mở POS</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Tài khoản cần có quyền POS và được phân công chi nhánh, quầy.</p>
        <Link to="/sales/shifts" className="btn btn-secondary mt-4">Xem ca làm việc</Link>
      </section>
    );
  }

  return <AssignedPosTerminal key={`${staff.staffId}:${branchId}:${staff.counterId}`}
    branchId={branchId} branchCode={staff.branchId} counterId={staff.counterId} />;
}

function AssignedPosTerminal({ branchId, branchCode, counterId }: {
  branchId: string;
  branchCode: string;
  counterId: string;
}) {
  const [menu, setMenu] = useState<PosMenu | null>(null);
  const [menuError, setMenuError] = useState("");
  const toast = useToast();
  const [openingProduct, setOpeningProduct] = useState(false);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [customizer, setCustomizer] = useState<MenuProduct>();
  const [helpOpen, setHelpOpen] = useState(false);
  const [cart, setCart] = useState<{ items: CartLine[]; quote: CartQuote | null }>({ items: [], quote: null });
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const quoteInFlight = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const loadShift = useCallback(() => allOperationRows<{ id: string; terminalCode: string }>((page, size) =>
    operationPage("/cash-shifts", page, { branchId, status: "OPEN" }, size)), [branchId]);
  const shifts = useInventoryQuery(loadShift);
  const activeShift = shifts.data?.find((shift) => shift.terminalCode === counterId);

  useEffect(() => {
    let current = true;
    void loadPosMenu(branchId).then(
      (data) => { if (current) setMenu(data); },
      (error: unknown) => { if (current) setMenuError(posApiError(error)); },
    );
    return () => { current = false; };
  }, [branchId]);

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

  async function updateCart(items: CartLine[], adding = false): Promise<string | undefined> {
    if (quoteInFlight.current) return "Đang cập nhật báo giá. Vui lòng thử lại.";
    if (items.length > MAX_CART_LINES) return `Giỏ hàng chỉ nhận tối đa ${MAX_CART_LINES} dòng.`;
    setQuoteError("");
    if (items.length === 0) {
      setCart({ items, quote: null });
      return;
    }
    quoteInFlight.current = true;
    setQuoting(true);
    if (!adding) setCart({ items, quote: null });
    try {
      const quote = await quotePosCart(branchId, items);
      const candidate = adding ? quote.lines[quote.lines.length - 1] : undefined;
      if (candidate?.status === "INVALID") {
        // The server's subtotal already excludes the rejected line.
        const retained = items.slice(0, -1);
        setCart({ items: retained, quote: retained.length ? { ...quote, lines: quote.lines.slice(0, -1) } : null });
        return [...new Set(candidate.errors.map(({ message }) => message))].join(" ") || "Món không thể thêm vào giỏ.";
      }
      setCart({ items, quote });
    } catch (error) {
      const message = posApiError(error);
      if (adding) return message;
      setQuoteError(message);
    } finally {
      quoteInFlight.current = false;
      setQuoting(false);
    }
  }

  async function addToCart(line: CartLine) {
    const failure = await updateCart([...cart.items, line], true);
    if (!failure) setCustomizer(undefined);
    return failure;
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
        <nav className="breadcrumb" aria-label="Đường dẫn trang">
          <Link to={checkLogin() === "cashier" ? "/sales/pos" : "/dashboard"}>Trang chủ</Link>
          <span className="sep">/</span>
          <Link to="/sales">Bán hàng</Link>
          <span className="sep">/</span>
          <span className="current">Điểm bán hàng (POS)</span>
        </nav>
        <div className="flex items-center gap-3 mt-1">
          <h1 className="page-title mb-0">Bán hàng tại quầy (POS)</h1>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            {counterLabel(counterId)}{activeShift ? " đang hoạt động" : ""}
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
        <Link to="/sales/shifts" className="btn btn-secondary">{checkLogin() === "cashier" ? "Chốt ca" : "Quản lý ca"}</Link>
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
            {branchCode} · {counterLabel(counterId)} · {activeShift?.id ?? (shifts.loading || shifts.error ? "—" : "Chưa mở ca")}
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
        <div className="pos-product-grid grid grid-cols-2 sm:grid-cols-3 gap-3">{visible.map(p => <button key={p.id} type="button" aria-pressed={customizer?.id === p.id} className={`pos-product-card min-w-0 text-left ${customizer?.id === p.id ? "in-cart" : ""}`} disabled={!p.isAvailable || openingProduct || quoting} onClick={() => void openProduct(p)}><span className="flex items-center justify-center h-[100px] rounded-[10px] mb-2.5 bg-[var(--background)]"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M7 7h10l-1 14H8L7 7ZM6 7h12M14 7l2-6" /><circle cx="11" cy="17" r="1" /><circle cx="14" cy="14" r="1" /></svg></span>{p.tags.includes("BEST_SELLER") && <span className="pos-hot-badge">🔥 HOT SALE</span>}<span className="block truncate text-xs font-semibold mb-1">{p.name}</span><span className="block text-[11px] text-[var(--muted)] mb-1.5">{p.code}</span><span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1"><span className="text-[13px] font-bold text-[var(--primary)]">{p.priceFromVnd === null ? "—" : formatCurrency(p.priceFromVnd)}</span><span className="text-[10px] whitespace-nowrap">{p.isAvailable ? "Còn: —" : p.unavailableReason ? unavailableLabels[p.unavailableReason] : "Tạm hết"}</span></span></button>)}</div>
      </div>
      <PosCart items={cart.items} quote={cart.quote} quoteError={quoteError} busy={quoting}
        branchId={branchCode} counterId={counterId} onChange={changeCart} />
      {customizer && menu && <PosProductOptions key={customizer.id} product={customizer} groups={menu.optionGroups}
        busy={quoting} onClose={() => setCustomizer(undefined)} onAdd={addToCart}
        onReportShortage={canAtBranch("order.reportShortage", branchCode) ? () => toast.warning("Chưa có API báo hết nguyên liệu.") : undefined} />}
      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Phím tắt bán hàng">
        <div className="space-y-4">{[["Tìm món", "/ hoặc Ctrl+K"], ["Hiện khung / Tập trung", "~ hoặc Ctrl+B"], ["Đưa đủ tiền mặt", "Alt+D"], ["Giữ đơn", "Alt+H"], ["Hoàn tất bán hàng", "Ctrl+Enter"]].map(([label, key]) => <div key={key} className="flex justify-between gap-4"><span>{label}</span><kbd>{key}</kbd></div>)}</div>
      </Modal>
    </div>
  </div>;
}


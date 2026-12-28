import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import DatePicker from "../../components/common/DatePicker";
import Modal from "../../components/common/Modal";
import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import RowActions from "../../components/common/RowActions";
import { useToast } from "../../components/common/useToast";
import { ApiError } from "../../utils/backend-auth";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import type { BranchRef } from "../reports/report-api";
import { formatQuantity } from "../shared/formatters";
import { canOperate, inBranchScope, readOperation } from "../shared/operations-api";
import { getOrder, orderBillPath, orderPaymentMethods, type OrderSummary } from "./order-api";
import { canUsePaymentShift, cashMethod, checkPaymentShift, listCurrentOpenShifts, refundable, type PaymentHistory } from "./payment-api";
import { loadPosMenu, loadPosMenuProduct, MAX_CART_LINES, type CartLine, type MenuProduct } from "./pos-catalog-api";
import PosProductOptions from "./PosProductOptions";
import { formatCurrency, formatDateTime } from "./sales-support";
import {
  completeSalesReturn, createSalesReturn, decideSalesReturn, dispositions, getReturnableItems, getSalesReturn,
  listReturns, pendingSalesReturn, replacementError, restockError, returnError, returnStatuses, type CompleteReturnInput, type ReturnInput, type SalesReturn,
} from "./sales-return-api";

const PAGE_SIZE = 10;
const outcomeUncertain = (error: unknown) => !(error instanceof ApiError) || error.status === 408 || error.status >= 500;
const modeLabel = (mode: SalesReturn["mode"]) => mode === "EXCHANGE" ? "Đổi món" : "Trả hàng";

export function SalesReturnPanel({ branches, selectedId, relatedOrderId, open }: {
  branches: BranchRef[]; selectedId?: string; relatedOrderId?: string; open: (id: string) => void;
}) {
  const navigate = useNavigate();
  const menuItem = "w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)] disabled:opacity-50";
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: "", branchId: "", status: "", from: "", to: "" });
  const [search, setSearch] = useState("");
  const invalidDates = !!filters.from && !!filters.to && filters.from > filters.to;
  const load = useCallback(() => invalidDates
    ? Promise.resolve({ data: [], meta: { page: 1, pageSize: PAGE_SIZE, total: 0 } })
    : listReturns(page, { ...filters, orderId: relatedOrderId ?? "" }, PAGE_SIZE), [page, filters, relatedOrderId, invalidDates]);
  const query = useInventoryQuery(load, returnError);
  function filter(change: Partial<typeof filters>) {
    setPage(1);
    setFilters(current => ({ ...current, ...change }));
  }
  return <>
    <PageFilter className="sales-return-filters" label="Lọc phiếu đổi trả">
      <form className="grid grid-cols-[1fr_auto] gap-2 items-end" onSubmit={event => { event.preventDefault(); filter({ q: search.trim() }); }}>
        <PageFilterField label="Mã phiếu hoặc đơn" htmlFor="sales-return-search">
          <input id="sales-return-search" className="form-input" maxLength={100} value={search} onChange={event => setSearch(event.target.value)} />
        </PageFilterField>
        <button className="btn btn-secondary" type="submit">Tìm</button>
      </form>
      <PageFilterField label="Chi nhánh" htmlFor="sales-return-branch">
        <PageFilterSelect id="sales-return-branch" value={filters.branchId} onChange={event => filter({ branchId: event.target.value })}>
          <option value="">Tất cả</option>
          {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
        </PageFilterSelect>
      </PageFilterField>
      <PageFilterField label="Trạng thái" htmlFor="sales-return-status">
        <PageFilterSelect id="sales-return-status" value={filters.status} onChange={event => filter({ status: event.target.value })}>
          <option value="">Tất cả</option>
          {Object.entries(returnStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </PageFilterSelect>
      </PageFilterField>
      <div className="grid grid-cols-2 gap-2">
        <PageFilterField label="Từ ngày" htmlFor="sales-return-from">
          <DatePicker id="sales-return-from" value={filters.from} max={filters.to || undefined} onChange={event => filter({ from: event.target.value })} />
        </PageFilterField>
        <PageFilterField label="Đến ngày" htmlFor="sales-return-to">
          <DatePicker id="sales-return-to" value={filters.to} min={filters.from || undefined} onChange={event => filter({ to: event.target.value })} />
        </PageFilterField>
      </div>
    </PageFilter>
    <InventoryError message={invalidDates ? "Từ ngày phải trước hoặc trùng Đến ngày." : query.error} retry={query.error ? query.reload : undefined} />
    <section className="card sales-return-table p-0 overflow-hidden">
      <DataTable stackOnMobile caption="Phiếu đổi trả" rowKey={row => row.id} pageSize={PAGE_SIZE}
        data={query.data?.data} loading={query.loading} pagination
        serverPagination={{ page, total: query.data?.meta?.total ?? 0, onPageChange: setPage }}
        columns={[
          {
            id: "code", header: "Mã phiếu",
            render: row => (
              <div>
                <strong>{row.code}</strong>
                <div className="text-xs text-[var(--muted)]">{formatDateTime(row.createdAt)}</div>
              </div>
            ),
          },
          {
            id: "order", header: "Đơn hàng & CN",
            render: row => (
              <div>
                <Link className="font-semibold text-[var(--primary)] hover:underline" to={orderBillPath(row.order.code)}>{row.order.code}</Link>
                <div className="text-xs text-[var(--muted)]">{row.branch.code}</div>
              </div>
            ),
          },
          { id: "mode", header: "Loại phiếu", render: row => modeLabel(row.mode) },
          { id: "amount", header: "Tiền hoàn", render: row => formatCurrency(row.refundVnd) },
          { id: "status", header: "Trạng thái", render: row => <Badge variant={row.status === "COMPLETED" ? "success" : row.status === "PENDING" ? "warning" : row.status === "APPROVED" ? "info" : "danger"}>{returnStatuses[row.status]}</Badge> },
          {
            id: "actions", header: "Thao tác", className: "text-center w-20",
            render: row => (
              <RowActions
                label={`Thao tác ${row.code}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
              >
                <button type="button" className={`${menuItem} text-[var(--primary)]`} onClick={() => open(row.id)}>Chi tiết &amp; Xử lý</button>
                <button type="button" className={menuItem} onClick={() => navigate(orderBillPath(row.order.code))}>Xem Bill đơn gốc</button>
              </RowActions>
            ),
          },
        ]} />
    </section>
    {selectedId && <ReturnDetails key={selectedId} id={selectedId} close={() => open("")} refresh={query.reload} />}
  </>;
}

export function CreateSalesReturn({ order, close, onCreated, onCheck, refreshOrders }: {
  order: OrderSummary; close: () => void; onCreated: (row: SalesReturn) => void; onCheck: () => void;
  refreshOrders: () => void;
}) {
  const toast = useToast();
  const load = useCallback(() => getReturnableItems(order.id), [order.id]);
  const query = useInventoryQuery(load, returnError);
  const [mode, setMode] = useState<ReturnInput["mode"]>("REFUND");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<Record<string, {
    quantity: string; disposition: ReturnInput["lines"][number]["disposition"]; stockItems?: NonNullable<ReturnInput["lines"][number]["stockItems"]>;
  }>>({});
  const [replacements, setReplacements] = useState<CartLine[]>([]);
  const [product, setProduct] = useState<MenuProduct | null>(null);
  const [productBusy, setProductBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(() => pendingSalesReturn(order.id));
  const [error, setError] = useState("");
  const saving = useRef(false);
  const loadMenu = useCallback(() => mode === "EXCHANGE" ? loadPosMenu(order.branch.id) : Promise.resolve(null), [order.branch.id, mode]);
  const menu = useInventoryQuery(loadMenu, returnError);
  const lots = query.data?.canRestock ? (query.data.restockableLots ?? []).filter(lot => Number(lot.maxQuantity) > 0) : [];
  const requested = (query.data?.items ?? []).flatMap(item => {
    const line = lines[item.orderItemId];
    const quantity = Number(line?.quantity);
    return quantity > 0 ? [{
      orderItemId: item.orderItemId, quantity, disposition: line.disposition,
      ...(line.disposition === "RESTOCK" && { stockItems: line.stockItems }),
    }] : [];
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current || !canOperate("returns.create") || !inBranchScope(order.branch.id)) return;
    const note = reason.trim();
    if (!pending && !query.data?.eligible) return;
    if (!pending && (note.length < 3 || note.length > 300 || !requested.length || (mode === "EXCHANGE" && !replacements.length))) {
      setError("Chọn món trả, nhập lý do từ 3 đến 300 ký tự và chọn món thay nếu đổi món.");
      return;
    }
    const stockError = pending ? "" : restockError(requested, lots);
    if (stockError) {
      setError(stockError);
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const row = await createSalesReturn(pending?.input ?? {
        orderId: order.id, mode, reason: note, lines: requested,
        ...(mode === "EXCHANGE" ? { replacementLines: replacements.map(line => ({
          variantId: line.variantId, quantity: line.quantity,
          options: line.options.map(({ optionValueId, quantity }) => ({ optionValueId, quantity })),
        })) } : {}),
      });
      toast.success(`Đã lập phiếu ${row.code}.`);
      onCreated(row);
    } catch (failure) {
      const unresolved = pendingSalesReturn(order.id);
      setPending(unresolved);
      if (unresolved) {
        setError(`${failure instanceof ApiError ? returnError(failure) : "Chưa xác nhận được kết quả."} Kiểm tra danh sách phiếu hoặc gửi lại đúng yêu cầu đã lưu.`);
      } else {
        setError(returnError(failure, query.data?.restockableLots));
        if (failure instanceof ApiError && failure.status === 409) refreshOrders();
        query.reload();
      }
    } finally {
      setBusy(false);
      saving.current = false;
    }
  }
  return <>
    <Modal open title={`Lập phiếu đổi trả · ${order.code}`} size="lg" onClose={() => { if (!saving.current && !productBusy) close(); }}>
      <InventoryError message={query.error} retry={query.reload} />
      {query.loading && <p role="status">Đang kiểm tra các dòng có thể trả…</p>}
      {!pending && !error && query.data && !query.data.eligible && <InventoryError message="Chỉ lập phiếu cho đơn đã hoàn tất và đã thanh toán hoặc hoàn một phần." />}
      {!pending && query.data?.eligible && <form className="space-y-3" onSubmit={submit}>
        <fieldset className="space-y-3" disabled={busy || productBusy}>
          <p className="text-sm">Còn có thể hoàn qua thanh toán {formatCurrency(query.data.refundableVnd)}.</p>
          {query.data.items.map(item => {
            const line = lines[item.orderItemId] ?? { quantity: "", disposition: "NO_RESTOCK" };
            const update = (change: Partial<typeof line>) => setLines(current => ({ ...current, [item.orderItemId]: { ...line, ...change } }));
            return <div className="grid gap-2 sm:grid-cols-3 border-b border-[var(--border)] pb-2" key={item.orderItemId}>
              <div className="text-sm"><strong>{item.productName}</strong> · {item.sku}
                <p className="text-xs">Mua {item.quantity} · Đã trả {item.returnedQuantity} · Đang giữ {item.heldQuantity} · Còn {item.remainingQuantity}</p>
                <p className="text-xs">Tối đa {formatCurrency(item.maxRefundVnd)}
                  {item.returnedVnd !== undefined && <> · Đã hoàn {formatCurrency(item.returnedVnd)} · Đang giữ {formatCurrency(item.heldVnd ?? 0)}</>}
                </p>
              </div>
              <label className="form-label">Số lượng trả
                <input className="form-input" type="number" step={1} min={0} max={Math.min(99, item.remainingQuantity)}
                  value={line.quantity} disabled={!item.remainingQuantity} onChange={event => update({ quantity: event.target.value })} />
              </label>
              <label className="form-label">Xử lý món
                <select className="form-input form-select" value={line.disposition} disabled={!item.remainingQuantity}
                  onChange={event => update({ disposition: event.target.value as typeof line.disposition, stockItems: undefined })}>
                  <option value="NO_RESTOCK">Giữ riêng</option><option value="DISCARD">Hủy bỏ</option>
                  {(lots.length > 0 || line.disposition === "RESTOCK") && <option value="RESTOCK" disabled={!lots.length}>Nhập lại kho</option>}
                </select>
              </label>
              {line.disposition === "RESTOCK" && <div className="min-w-0 sm:col-span-3 space-y-2">
                {(line.stockItems ?? []).map((stock, index) => {
                  const selected = query.data?.restockableLots?.find(lot => lot.lotId === stock.lotId);
                  const hintId = `restock-${item.orderItemId}-${index}`;
                  const changeStock = (change: Partial<typeof stock>) => update({
                    stockItems: line.stockItems?.map((entry, i) => i === index ? { ...entry, ...change } : entry),
                  });
                  return <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] items-end">
                    <label className="form-label min-w-0 col-span-2 sm:col-span-1">Lô nhập lại
                      <select className="form-input form-select" required value={stock.lotId} aria-describedby={selected ? hintId : undefined}
                        onChange={event => changeStock({ lotId: event.target.value })}>
                        <option value="">Chọn lô</option>
                        {stock.lotId && !lots.some(lot => lot.lotId === stock.lotId) && <option value={stock.lotId} disabled>Lô không còn khả dụng</option>}
                        {lots.map(lot => <option key={lot.lotId} value={lot.lotId}>
                          {lot.lotCode}{lot.lotId !== stock.lotId && ` · ${lot.itemName} · ${formatQuantity(lot.maxQuantity)} ${lot.unitCode}`}
                        </option>)}
                      </select>
                    </label>
                    <label className="form-label">Lượng nhập lại
                      <input className="form-input" inputMode="decimal" value={stock.quantity} required aria-describedby={selected ? hintId : undefined}
                        onChange={event => changeStock({ quantity: event.target.value.replace(",", ".") })} />
                    </label>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() =>
                      update({ stockItems: line.stockItems?.filter((_, i) => i !== index) })}>Bỏ lô</button>
                    {selected && <p id={hintId} className="col-span-full min-w-0 [overflow-wrap:anywhere] text-xs text-[var(--muted)]">
                      {selected.itemName} · Tối đa {formatQuantity(selected.maxQuantity)} {selected.unitCode} · Lô {selected.lotCode}
                    </p>}
                  </div>;
                })}
                <button type="button" className="btn btn-secondary btn-sm" disabled={!lots.length || (line.stockItems?.length ?? 0) >= 20}
                  onClick={() => update({ stockItems: [...(line.stockItems ?? []), { lotId: "", quantity: "" }] })}>Thêm lô</button>
              </div>}
            </div>;
          })}
          <label className="form-label">Loại phiếu
            <select className="form-input form-select" value={mode} onChange={event => setMode(event.target.value === "EXCHANGE" ? "EXCHANGE" : "REFUND")}>
              <option value="REFUND">Trả hàng</option><option value="EXCHANGE">Đổi món</option>
            </select>
          </label>
          {mode === "EXCHANGE" && <>
            <InventoryError message={menu.error} retry={menu.reload} />
            <label className="form-label">Thêm món thay thế
              <select className="form-input form-select" value="" disabled={menu.loading || replacements.length >= MAX_CART_LINES} onChange={event => {
                if (!event.target.value) return;
                setProductBusy(true);
                void loadPosMenuProduct(order.branch.id, event.target.value)
                  .then(setProduct).catch(failure => setError(returnError(failure))).finally(() => setProductBusy(false));
              }}>
                <option value="">{menu.loading ? "Đang tải menu…" : "Chọn món"}</option>
                {menu.data?.products.filter(item => item.isAvailable).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            {replacements.map(line => <div key={line.id} className="flex flex-wrap items-center gap-2 text-sm">
              {line.quantity} × {line.productName} · {line.variantLabel}{line.options.length > 0 && ` · ${line.options.map(option => option.name).join(", ")}`}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReplacements(current => current.filter(item => item.id !== line.id))}>Bỏ món</button>
            </div>)}
          </>}
          <label className="form-label">Lý do
            <textarea className="form-input" rows={2} required minLength={3} maxLength={300} value={reason} onChange={event => setReason(event.target.value)} />
          </label>
        </fieldset>
        <button type="submit" className="btn btn-primary" disabled={busy || productBusy || !requested.length}>Lập phiếu</button>
      </form>}
      {error && <div className="mt-3 [overflow-wrap:anywhere]"><InventoryError message={error} /></div>}
      {pending && <form className="flex flex-wrap gap-2 mt-2" onSubmit={submit}>
        <p className="w-full text-sm">Đang chờ xác nhận phiếu đã gửi. Gửi lại sẽ dùng đúng nội dung và mã yêu cầu đã lưu.</p>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Gửi lại yêu cầu lập phiếu</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={onCheck}>Kiểm tra phiếu của đơn</button>
      </form>}
    </Modal>
    {product && menu.data && <PosProductOptions hidePreparationNote product={product} groups={menu.data.optionGroups} busy={busy}
      onClose={() => setProduct(null)} onAdd={async line => {
        setReplacements(current => [...current, line]);
        setProduct(null);
        return undefined;
      }} />}
  </>;
}

function ReturnDetails({ id, close, refresh }: { id: string; close: () => void; refresh: () => void }) {
  const toast = useToast();
  const load = useCallback(() => getSalesReturn(id), [id]);
  const query = useInventoryQuery(load, returnError);
  const row = query.data;
  const stockOrderId = row?.lines.some(line => line.stockItems?.length) ? row.order.id : undefined;
  const loadLots = useCallback(async () => stockOrderId ? (await getReturnableItems(stockOrderId)).restockableLots : undefined, [stockOrderId]);
  const lots = useInventoryQuery(loadLots, returnError);
  const canDecide = !!row && row.status === "PENDING" && canOperate("returns.approve") && inBranchScope(row.branch.id);
  const canRelease = !!row && row.status === "APPROVED" && !row.refunds.length && !(row.refundedVnd ?? 0) &&
    canOperate("returns.approve") && inBranchScope(row.branch.id);
  const canComplete = !!row && row.status === "APPROVED" && canOperate("payments.refund") && inBranchScope(row.branch.id);
  const branchId = row?.branch.id;
  const loadShifts = useCallback(() => branchId && canComplete ? listCurrentOpenShifts(branchId) : Promise.resolve([]), [branchId, canComplete]);
  const shifts = useInventoryQuery(loadShifts, returnError);
  const exchange = row?.mode === "EXCHANGE";
  const loadMenu = useCallback(() => exchange && branchId ? loadPosMenu(branchId) : Promise.resolve(null), [exchange, branchId]);
  const menu = useInventoryQuery(loadMenu, returnError);
  const [shiftId, setShiftId] = useState("");
  const [replacementCode, setReplacementCode] = useState("");
  const [decision, setDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const busyRef = useRef(false);
  const allowedShifts = (shifts.data ?? []).filter(shift => canUsePaymentShift(shift));

  async function releaseApproved() {
    if (!row || busyRef.current || !canRelease) return;
    if (note.trim().length < 3) {
      setError("Nhập lý do giải phóng phiếu từ 3 đến 300 ký tự.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await decideSalesReturn(row, "REJECT", note);
      toast.success("Đã giải phóng phiếu đổi trả.");
      setReleasing(false);
      setNote("");
      query.reload();
      refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? returnError(failure) : failure instanceof Error ? failure.message : returnError(failure));
      query.reload();
      refresh();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!row || busyRef.current || (!canDecide && !canComplete)) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    let submitted: CompleteReturnInput | undefined;
    try {
      if (canDecide) {
        if ((decision === "REJECT" || note.trim()) && note.trim().length < 3) throw new Error("Nhập lý do từ 3 đến 300 ký tự.");
        await decideSalesReturn(row, decision, note);
        toast.success(decision === "APPROVE" ? "Đã duyệt phiếu." : "Đã từ chối phiếu.");
      } else {
        const pendingParts = row.refundPlan?.filter(part => part.status === "PENDING") ?? [];
        const pendingVnd = row.pendingRefundVnd ?? row.refundVnd;
        const hasPlan = row.pendingRefundVnd !== undefined &&
          pendingParts.reduce((sum, part) => sum + part.amountVnd - part.refundedVnd, 0) === pendingVnd;
        const payments = row.refundVnd > 0 && canOperate("payments.read")
          ? await readOperation<PaymentHistory[]>(`/orders/${encodeURIComponent(row.order.id)}/payments`) : null;
        const knownRefunds = new Set(row.refunds.map(refund => refund.id));
        if (payments?.some(payment => payment.refunds.some(refund =>
          !knownRefunds.has(refund.id) && refund.reason.startsWith(`Trả hàng ${row.code}:`)))) {
          query.reload();
          refresh();
          throw new Error("Có giao dịch hoàn chưa được liên kết với phiếu. Cần đối soát trước khi tiếp tục.");
        }
        if (!hasPlan && !payments && pendingVnd > 0) {
          throw new Error("Phiếu thiếu kế hoạch hoàn. Cần người có quyền xem giao dịch kiểm tra trước khi tiếp tục.");
        }
        const shift = allowedShifts.find(item => item.id === shiftId);
        if (shiftId && !shift) throw new Error("Ca không còn khả dụng. Chọn lại ca đang mở.");
        if (shift) await checkPaymentShift(shift);
        if (!shift && pendingVnd > 0) {
          let left = pendingVnd;
          const requiresCash = hasPlan ? pendingParts.some(part => part.method === "CASH" || part.method === "COD") :
            [...(payments ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).some(payment => {
              const part = Math.min(left, Math.max(0, refundable(payment)));
              left -= part;
              return part > 0 && cashMethod(payment.method);
            });
          if (requiresCash) throw new Error("Chọn ca đang mở để hoàn tiền mặt.");
        }
        if (row.mode === "EXCHANGE" && !replacementCode.trim()) throw new Error("Nhập mã đơn POS thay thế đã thanh toán.");
        const replacement = row.mode === "EXCHANGE" ? await getOrder(replacementCode.trim().toUpperCase()) : undefined;
        if (replacement) {
          const mismatch = replacementError(row, replacement);
          if (mismatch) throw new Error(mismatch);
        }
        submitted = { lockVersion: row.lockVersion, shiftId: shift?.id, replacementOrderId: replacement?.id };
        await completeSalesReturn(id, submitted);
        setRetry(false);
        toast.success("Đã hoàn tất phiếu.");
      }
      query.reload();
      refresh();
    } catch (failure) {
      if (submitted && outcomeUncertain(failure)) {
        setRetry(true);
        setError("Chưa xác nhận được kết quả hoàn tất. Đang kiểm tra lại phiếu trước khi cho phép gửi lại.");
        query.reload();
        refresh();
      } else {
        setError(failure instanceof ApiError ? returnError(failure, lots.data ?? undefined) : failure instanceof Error ? failure.message : returnError(failure));
        if (failure instanceof ApiError && ([403, 404, 409].includes(failure.status) || canComplete || failure.code?.startsWith("OR_RETURN_"))) {
          query.reload();
          shifts.reload();
          refresh();
        }
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  return <Modal open title={row ? `Phiếu ${row.code}` : "Chi tiết phiếu đổi trả"} size="lg" onClose={() => { if (!busyRef.current) close(); }}>
    <InventoryError message={query.error} retry={query.reload} />
    {query.loading && <p role="status">Đang tải phiếu…</p>}
    {row && <div className="space-y-3 text-sm">
      <p><Badge variant={row.status === "COMPLETED" ? "success" : row.status === "PENDING" ? "warning" : row.status === "APPROVED" ? "info" : "danger"}>{returnStatuses[row.status]}</Badge> · {modeLabel(row.mode)} · <Link to={orderBillPath(row.order.code)}>{row.order.code}</Link> · {row.branch.code}</p>
      <p className="break-words">{row.reason}</p>
      <ul className="space-y-1">{row.lines.map(line => <li key={line.id}>
        {line.quantity} × {line.productName} · {line.sku} · {dispositions[line.disposition]} · {formatCurrency(line.amountVnd)}
        {line.stockItems?.map((item, index) => {
          const lot = lots.data?.find(entry => entry.lotId === item.lotId);
          return <div key={index} className="break-words text-xs text-[var(--muted)]">
            {lot ? `Lô ${lot.lotCode} · ${lot.itemName}` : lots.loading ? "Đang tải lô…" : "Chưa có mã lô"} · {formatQuantity(item.quantity)} {lot?.unitCode}
          </div>;
        })}
      </li>)}</ul>
      <InventoryError message={lots.error} retry={lots.reload} />
      <p className="font-semibold">Tiền hoàn {formatCurrency(row.refundVnd)}</p>
      {row.mode === "EXCHANGE" && <>
        <p>Đơn thay thế {row.replacementOrder ? <Link to={orderBillPath(row.replacementOrder.code)}>{row.replacementOrder.code}</Link> : "chưa liên kết"}
          {row.replacementSubtotalVnd != null && <> · Tạm tính {formatCurrency(row.replacementSubtotalVnd)}</>}
          {row.replacementTotalVnd != null && <> · Tổng theo báo giá {formatCurrency(row.replacementTotalVnd)}</>}
        </p>
        <ul>
          {row.replacementLines.map((line, index) => {
            const product = menu.data?.products.find(item => item.variants.some(variant => variant.id === line.variantId));
            const variant = product?.variants.find(item => item.id === line.variantId);
            const optionNames = (line.options ?? []).map(option => {
              const value = menu.data?.optionGroups.flatMap(group => group.values).find(item => item.id === option.optionValueId);
              return `${value?.name ?? option.code ?? "Tùy chọn ngoài menu"} × ${option.quantity ?? 1}${option.isDefaultApplied ? " (mặc định)" : ""}`;
            });
            return <li key={index}>{line.quantity} × {line.productName ?? product?.name ?? (menu.loading ? "Đang tải món thay thế…" : "Món ngoài menu")}
              {line.sku || variant ? ` · ${line.sku ?? variant?.displayName}` : ""}{optionNames.length ? ` · ${optionNames.join(", ")}` : ""}
              {line.lineTotalVnd != null && ` · ${formatCurrency(line.lineTotalVnd)}`}
            </li>;
          })}
        </ul>
        {row.differenceVnd !== null && <p>Chênh lệch theo báo giá {formatCurrency(row.differenceVnd)}{row.differenceVnd > 0 ? " · Khách trả thêm" : row.differenceVnd < 0 ? " · Trả lại khách" : ""}</p>}
      </>}
      {!!row.refunds.length && <p>Đã ghi nhận {row.refunds.length} giao dịch hoàn · {formatCurrency(row.refundedVnd ?? row.refunds.reduce((sum, refund) => sum + refund.amountVnd, 0))}</p>}
      {row.status === "APPROVED" && row.pendingRefundVnd !== undefined && <p>Còn phải hoàn {formatCurrency(row.pendingRefundVnd)}</p>}
      {!!row.refundPlan?.length && (row.status === "APPROVED" || row.status === "COMPLETED") && <ul className="space-y-1">
        {row.refundPlan.map(part => <li key={part.paymentId}>
          {orderPaymentMethods[part.method as keyof typeof orderPaymentMethods] ?? part.method} · Đã hoàn {formatCurrency(part.refundedVnd)}
          {" · Còn "}{formatCurrency(Math.max(0, part.amountVnd - part.refundedVnd))}
        </li>)}
      </ul>}
      <ul className="space-y-1 border-t border-[var(--border)] pt-2">
        {row.history.map(entry => <li className="break-words" key={entry.action}>
          {entry.action === "CREATED" ? "Đã lập" : returnStatuses[entry.action]} · {entry.by?.name || "—"} · {formatDateTime(entry.at)}
          {entry.note && (entry.action !== "CREATED" || entry.note !== row.reason) && ` · ${entry.note}`}
        </li>)}
      </ul>
      {canRelease && !releasing && (
        <div className="pt-2 border-t border-[var(--border)]">
          <button type="button" className="btn btn-secondary btn-sm text-[var(--danger)]" disabled={busy} onClick={() => { setError(""); setReleasing(true); }}>
            Hủy duyệt / Giải phóng phiếu
          </button>
        </div>
      )}
      {canRelease && releasing && (
        <div className="space-y-2 rounded-xl border border-[var(--border)] p-3">
          <p className="text-xs text-[var(--muted)]">Phiếu chưa ghi nhận hoàn tiền. Giải phóng sẽ hoàn tác giữ chỗ hạn mức hoàn và đơn thay thế.</p>
          <label className="form-label">Lý do giải phóng *
            <textarea className="form-input" rows={2} minLength={3} maxLength={300} value={note} disabled={busy}
              onChange={event => setNote(event.target.value)} />
          </label>
          <div className="flex gap-2">
            <button type="button" className="btn btn-danger btn-sm" disabled={busy || note.trim().length < 3} onClick={() => void releaseApproved()}>
              {busy ? "Đang xử lý…" : "Xác nhận giải phóng"}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setReleasing(false)}>Hủy</button>
          </div>
        </div>
      )}
      {(canDecide || canComplete) && !releasing && <form className="space-y-3" onSubmit={submit}>
        <fieldset className="space-y-3" disabled={busy}>
          {canDecide ? <>
            <label className="form-label">Quyết định
              <select className="form-input form-select" value={decision} onChange={event => setDecision(event.target.value === "REJECT" ? "REJECT" : "APPROVE")}>
                <option value="APPROVE">Duyệt</option><option value="REJECT">Từ chối</option>
              </select>
            </label>
            <label className="form-label">Ghi chú duyệt
              <textarea className="form-input" rows={2} minLength={3} maxLength={300} required={decision === "REJECT"} value={note}
                onChange={event => setNote(event.target.value)} />
            </label>
          </> : <>
            <p>Hoàn tất phiếu sẽ tự ghi nhận hoàn tiền.</p>
            {row.refundVnd > 0 && <label className="form-label">Ca hoàn tiền mặt
              <select className="form-input form-select" value={shiftId} onChange={event => setShiftId(event.target.value)}>
                <option value="">Chọn ca nếu hoàn tiền mặt</option>
                {allowedShifts.map(shift => <option key={shift.id} value={shift.id}>{shift.terminalCode} · {formatDateTime(shift.openedAt)}</option>)}
              </select>
            </label>}
            <InventoryError message={shifts.error} retry={shifts.reload} />
            {row.mode === "EXCHANGE" && <label className="form-label">Mã đơn POS thay thế đã thanh toán
              <input className="form-input" required value={replacementCode} onChange={event => setReplacementCode(event.target.value)} />
            </label>}
          </>}
        </fieldset>
        <button type="submit" className="btn btn-primary" disabled={busy || (canComplete && shifts.loading)}>
          {busy ? "Đang xử lý…" : canDecide ? decision === "REJECT" ? "Từ chối phiếu" : "Duyệt phiếu" : retry ? "Gửi lại yêu cầu hoàn tất" : "Hoàn tất phiếu"}
        </button>
      </form>}
    </div>}
    {error && row?.status !== "COMPLETED" && <div className="mt-3 [overflow-wrap:anywhere]"><InventoryError message={error} /></div>}
  </Modal>;
}

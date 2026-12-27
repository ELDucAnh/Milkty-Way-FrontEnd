import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import { useToast } from "../../components/common/useToast";
import { ApiError } from "../../utils/backend-auth";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import type { BranchRef } from "../reports/report-api";
import { canOperate, inBranchScope, readOperation } from "../shared/operations-api";
import { getOrder, orderBillPath, type OrderSummary } from "./order-api";
import { canUsePaymentShift, cashMethod, checkPaymentShift, listCurrentOpenShifts, refundable, type PaymentHistory } from "./payment-api";
import { loadPosMenu, loadPosMenuProduct, MAX_CART_LINES, type CartLine, type MenuProduct } from "./pos-catalog-api";
import PosProductOptions from "./PosProductOptions";
import { formatCurrency, formatDateTime } from "./sales-support";
import {
  completeSalesReturn, createSalesReturn, decideSalesReturn, dispositions, getReturnableItems, getSalesReturn,
  listReturns, matchesReplacement, returnError, returnStatuses, type CompleteReturnInput, type ReturnInput, type SalesReturn,
} from "./sales-return-api";

const PAGE_SIZE = 10;
const outcomeUncertain = (error: unknown) => !(error instanceof ApiError) || error.status === 408 || error.status >= 500;
const modeLabel = (mode: SalesReturn["mode"]) => mode === "EXCHANGE" ? "Đổi món" : "Trả hàng";

export function SalesReturnPanel({ branches, selectedId, relatedOrderId, open }: {
  branches: BranchRef[]; selectedId?: string; relatedOrderId?: string; open: (id: string) => void;
}) {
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
          <input id="sales-return-from" className="form-input" type="date" value={filters.from} onChange={event => filter({ from: event.target.value })} />
        </PageFilterField>
        <PageFilterField label="Đến ngày" htmlFor="sales-return-to">
          <input id="sales-return-to" className="form-input" type="date" value={filters.to} onChange={event => filter({ to: event.target.value })} />
        </PageFilterField>
      </div>
    </PageFilter>
    <InventoryError message={invalidDates ? "Từ ngày phải trước hoặc trùng Đến ngày." : query.error} retry={query.error ? query.reload : undefined} />
    <section className="card sales-return-table p-0 overflow-hidden">
      <DataTable stackOnMobile caption="Phiếu đổi trả" rowKey={row => row.id} pageSize={PAGE_SIZE}
        data={query.data?.data} loading={query.loading} pagination
        serverPagination={{ page, total: query.data?.meta?.total ?? 0, onPageChange: setPage }}
        columns={[
          { id: "code", header: "Mã phiếu", render: row => <strong>{row.code}</strong> },
          { id: "order", header: "Đơn hàng", render: row => <Link to={orderBillPath(row.order.code)}>{row.order.code}</Link> },
          { id: "branch", header: "Chi nhánh", render: row => row.branch.code },
          { id: "mode", header: "Loại phiếu", render: row => modeLabel(row.mode) },
          { id: "amount", header: "Tiền hoàn", render: row => formatCurrency(row.refundVnd) },
          { id: "status", header: "Trạng thái", render: row => <Badge variant={row.status === "COMPLETED" ? "success" : row.status === "PENDING" ? "warning" : "gray"}>{returnStatuses[row.status]}</Badge> },
          { id: "createdAt", header: "Ngày lập", render: row => formatDateTime(row.createdAt) },
          { id: "actions", header: "Thao tác", render: row => <button className="btn btn-secondary btn-sm" aria-label={`Chi tiết ${row.code}`} onClick={() => open(row.id)}>Chi tiết</button> },
        ]} />
    </section>
    {selectedId && <ReturnDetails key={selectedId} id={selectedId} close={() => open("")} refresh={query.reload} />}
  </>;
}

export function CreateSalesReturn({ order, close, onCreated, onCheck }: {
  order: OrderSummary; close: () => void; onCreated: (row: SalesReturn) => void; onCheck: () => void;
}) {
  const toast = useToast();
  const load = useCallback(() => getReturnableItems(order.id), [order.id]);
  const query = useInventoryQuery(load, returnError);
  const [mode, setMode] = useState<ReturnInput["mode"]>("REFUND");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<Record<string, { quantity: string; disposition: "NO_RESTOCK" | "DISCARD" }>>({});
  const [replacements, setReplacements] = useState<CartLine[]>([]);
  const [product, setProduct] = useState<MenuProduct | null>(null);
  const [productBusy, setProductBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const loadMenu = useCallback(() => mode === "EXCHANGE" ? loadPosMenu(order.branch.id) : Promise.resolve(null), [order.branch.id, mode]);
  const menu = useInventoryQuery(loadMenu, returnError);
  const requested = (query.data?.items ?? []).flatMap(item => {
    const line = lines[item.orderItemId];
    const quantity = Number(line?.quantity);
    return quantity > 0 ? [{ orderItemId: item.orderItemId, quantity, disposition: line.disposition }] : [];
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current || uncertain || !query.data?.eligible || !canOperate("returns.create") || !inBranchScope(order.branch.id)) return;
    const note = reason.trim();
    if (note.length < 3 || note.length > 300 || !requested.length || (mode === "EXCHANGE" && !replacements.length)) {
      setError("Chọn món trả, nhập lý do từ 3 đến 300 ký tự và chọn món thay nếu đổi món.");
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const row = await createSalesReturn({
        orderId: order.id, mode, reason: note, lines: requested,
        ...(mode === "EXCHANGE" ? { replacementLines: replacements.map(line => ({
          variantId: line.variantId, quantity: line.quantity,
          options: line.options.map(({ optionValueId, quantity }) => ({ optionValueId, quantity })),
        })) } : {}),
      });
      toast.success(`Đã lập phiếu ${row.code}.`);
      onCreated(row);
    } catch (failure) {
      if (outcomeUncertain(failure)) {
        setUncertain(true);
        setError("Chưa xác nhận được kết quả. Kiểm tra danh sách phiếu của đơn trước khi lập lại.");
      } else {
        setError(returnError(failure));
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
      {query.data && !query.data.eligible && <InventoryError message="Chỉ lập phiếu cho đơn đã hoàn tất và đã thanh toán hoặc hoàn một phần." />}
      {query.data?.eligible && <form className="space-y-3" onSubmit={submit}>
        <fieldset className="space-y-3" disabled={busy || uncertain || productBusy}>
          <p className="text-sm">Còn có thể hoàn qua thanh toán {formatCurrency(query.data.refundableVnd)}.</p>
          {query.data.items.map(item => {
            const line = lines[item.orderItemId] ?? { quantity: "", disposition: "NO_RESTOCK" };
            const update = (change: Partial<typeof line>) => setLines(current => ({ ...current, [item.orderItemId]: { ...line, ...change } }));
            return <div className="grid gap-2 sm:grid-cols-3 border-b border-[var(--border)] pb-2" key={item.orderItemId}>
              <div className="text-sm"><strong>{item.productName}</strong> · {item.sku}
                <p className="text-xs">Mua {item.quantity} · Đã trả {item.returnedQuantity} · Đang giữ {item.heldQuantity} · Còn {item.remainingQuantity}</p>
                <p className="text-xs">Tối đa {formatCurrency(item.maxRefundVnd)}</p>
              </div>
              <label className="form-label">Số lượng trả
                <input className="form-input" type="number" step={1} min={0} max={Math.min(99, item.remainingQuantity)}
                  value={line.quantity} disabled={!item.remainingQuantity} onChange={event => update({ quantity: event.target.value })} />
              </label>
              <label className="form-label">Xử lý món
                <select className="form-input form-select" value={line.disposition} disabled={!item.remainingQuantity}
                  onChange={event => update({ disposition: event.target.value === "DISCARD" ? "DISCARD" : "NO_RESTOCK" })}>
                  <option value="NO_RESTOCK">Giữ riêng</option><option value="DISCARD">Hủy bỏ</option>
                </select>
              </label>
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
        <button type="submit" className="btn btn-primary" disabled={busy || uncertain || productBusy || !requested.length}>Lập phiếu</button>
      </form>}
      <InventoryError message={error} />
      {uncertain && <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={onCheck}>Kiểm tra phiếu của đơn</button>}
    </Modal>
    {product && menu.data && <PosProductOptions product={product} groups={menu.data.optionGroups} busy={busy}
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
  const canDecide = !!row && row.status === "PENDING" && canOperate("returns.approve") && inBranchScope(row.branch.id);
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
  const [retry, setRetry] = useState<CompleteReturnInput>();
  const busyRef = useRef(false);
  const allowedShifts = (shifts.data ?? []).filter(shift => canUsePaymentShift(shift));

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
        if (retry && retry.lockVersion !== row.lockVersion) throw new Error("Phiếu đã thay đổi. Kiểm tra giao dịch trước khi tiếp tục.");
        const payments = row.refundVnd > 0 && canOperate("payments.read")
          ? await readOperation<PaymentHistory[]>(`/orders/${encodeURIComponent(row.order.id)}/payments`) : null;
        if (payments?.some(payment => payment.refunds.some(refund => refund.reason.startsWith(`Trả hàng ${row.code}:`)))) {
          const latest = await getSalesReturn(id);
          query.reload();
          refresh();
          if (latest.status === "COMPLETED") return;
          throw new Error("Đã có giao dịch hoàn cho phiếu này. Cần đối soát trước khi gửi lại.");
        }
        if (retry && row.refundVnd > 0 && !payments) throw new Error("Cần kiểm tra lịch sử giao dịch trước khi gửi lại.");
        if (!retry) {
          const shift = allowedShifts.find(item => item.id === shiftId);
          if (shiftId && !shift) throw new Error("Ca không còn khả dụng. Chọn lại ca đang mở.");
          if (shift) await checkPaymentShift(shift);
          if (!shift && row.refundVnd > 0) {
            // Verify cash legs before sending a write that may settle several payments.
            if (payments) {
              let left = row.refundVnd;
              for (const payment of [...payments].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
                const part = Math.min(left, Math.max(0, refundable(payment)));
                if (part > 0 && cashMethod(payment.method)) throw new Error("Chọn ca đang mở để hoàn tiền mặt.");
                left -= part;
              }
            } else {
              const order = await getOrder(row.order.id);
              if (order.payments.some(payment => payment.status === "SUCCEEDED" && cashMethod(payment.method))) {
                throw new Error("Chọn ca đang mở để hoàn tiền mặt.");
              }
            }
          }
          if (row.mode === "EXCHANGE" && !replacementCode.trim()) throw new Error("Nhập mã đơn POS thay thế đã thanh toán.");
          const replacement = row.mode === "EXCHANGE" ? await getOrder(replacementCode.trim().toUpperCase()) : undefined;
          if (replacement && !matchesReplacement(row, replacement)) {
            throw new Error("Đơn POS thay thế cần cùng chi nhánh, đã thanh toán và khớp món, tùy chọn, số lượng và tổng tiền trên phiếu.");
          }
          submitted = { lockVersion: row.lockVersion, shiftId: shift?.id, replacementOrderId: replacement?.id };
        } else submitted = retry;
        await completeSalesReturn(id, submitted);
        setRetry(undefined);
        toast.success("Đã hoàn tất phiếu.");
      }
      query.reload();
      refresh();
    } catch (failure) {
      if (submitted && outcomeUncertain(failure)) {
        setRetry(submitted);
        setError("Chưa xác nhận được kết quả hoàn tất. Đang kiểm tra lại phiếu trước khi cho phép gửi lại.");
        query.reload();
        refresh();
      } else {
        setError(failure instanceof ApiError ? returnError(failure) : failure instanceof Error ? failure.message : returnError(failure));
        if (failure instanceof ApiError && ([403, 404, 409].includes(failure.status) || canComplete)) {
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
      <p><Badge variant="info">{returnStatuses[row.status]}</Badge> · {modeLabel(row.mode)} · <Link to={orderBillPath(row.order.code)}>{row.order.code}</Link> · {row.branch.code}</p>
      <p className="break-words">{row.reason}</p>
      <ul className="space-y-1">{row.lines.map(line => <li key={line.id}>
        {line.quantity} × {line.productName} · {line.sku} · {dispositions[line.disposition]} · {formatCurrency(line.amountVnd)}
        {line.stockItems?.map(item => <div key={item.lotId}>Lô {item.lotId} · {item.quantity}</div>)}
      </li>)}</ul>
      <p className="font-semibold">Tiền hoàn {formatCurrency(row.refundVnd)}</p>
      {row.mode === "EXCHANGE" && <>
        <p>Đơn thay thế {row.replacementOrder ? <Link to={orderBillPath(row.replacementOrder.code)}>{row.replacementOrder.code}</Link> : "chưa liên kết"} · Tổng {formatCurrency(row.replacementTotalVnd ?? 0)}</p>
        <ul>
          {row.replacementLines.map((line, index) => {
            const product = menu.data?.products.find(item => item.variants.some(variant => variant.id === line.variantId));
            const variant = product?.variants.find(item => item.id === line.variantId);
            const optionNames = (line.options ?? []).map(option => {
              const value = menu.data?.optionGroups.flatMap(group => group.values).find(item => item.id === option.optionValueId);
              return `${value?.name ?? "Tùy chọn ngoài menu"} × ${option.quantity ?? 1}`;
            });
            return <li key={index}>{line.quantity} × {product?.name ?? (menu.loading ? "Đang tải món thay thế…" : "Món ngoài menu")}
              {variant ? ` · ${variant.displayName}` : ""}{optionNames.length ? ` · ${optionNames.join(", ")}` : ""}
            </li>;
          })}
        </ul>
        {row.differenceVnd !== null && <p>{row.differenceVnd > 0 ? "Khách trả thêm " : row.differenceVnd < 0 ? "Trả lại khách " : "Chênh lệch "}{formatCurrency(Math.abs(row.differenceVnd))}</p>}
      </>}
      {!!row.refunds.length && <p>Đã ghi nhận {row.refunds.length} giao dịch hoàn · {formatCurrency(row.refunds.reduce((sum, refund) => sum + refund.amountVnd, 0))}</p>}
      <ul className="space-y-1 border-t border-[var(--border)] pt-2">
        {row.history.map(entry => <li className="break-words" key={entry.action}>
          {entry.action === "CREATED" ? "Đã lập" : returnStatuses[entry.action]} · {entry.by?.name || "—"} · {formatDateTime(entry.at)}
          {entry.note && (entry.action !== "CREATED" || entry.note !== row.reason) && ` · ${entry.note}`}
        </li>)}
      </ul>
      {(canDecide || canComplete) && <form className="space-y-3" onSubmit={submit}>
        <fieldset className="space-y-3" disabled={busy || !!retry}>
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
        <button type="submit" className="btn btn-primary" disabled={busy || (canComplete && !retry && shifts.loading)}>
          {busy ? "Đang xử lý…" : canDecide ? decision === "REJECT" ? "Từ chối phiếu" : "Duyệt phiếu" : retry ? "Gửi lại yêu cầu hoàn tất" : "Hoàn tất phiếu"}
        </button>
      </form>}
    </div>}
    {row?.status !== "COMPLETED" && <InventoryError message={error} />}
  </Modal>;
}

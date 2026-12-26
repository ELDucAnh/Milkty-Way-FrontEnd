import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, getBackendStaff } from "../../utils/backend-auth";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate, listStaff } from "../shared/operations-api";
import { uuidPattern } from "../shared/operations-ui";
import { formatCurrency, formatDateTime } from "./sales-support";
import { shiftLabel } from "./CashShiftActions";
import {
  canReviewHandovers, confirmHandover, getHandoverPreview, handoverError, handoverMode, handoverTitles,
  requestHandover, shiftStatus, withdrawHandover,
  type HandoverCount,
} from "./cash-handover-api";

export default function ShiftHandoverForm({ shiftId, onSaved, onConflict, onReady, showTitle, children }: {
  onReady?: () => void;
  shiftId: string; onSaved: (message: string) => void; onConflict?: () => void; showTitle?: boolean; children?: ReactNode;
}) {
  const actor = getBackendStaff();
  const load = useCallback(() => getHandoverPreview(shiftId), [shiftId]);
  const preview = useInventoryQuery(load, handoverError);
  useEffect(() => {
    if (!preview.loading) onReady?.();
  }, [preview.loading, onReady]);
  const result = preview.data;
  const shift = result?.shift;
  const status = shift && shiftStatus(shift);
  const handover = shift?.handover;
  const mode = shift ? handoverMode(shift, actor) : "view";
  const canRequest = mode === "send";
  const branchId = shift?.branchId;
  const canListReviewers = canRequest && canOperate("users.read");
  const loadReviewers = useCallback(async () => canListReviewers
    ? (await listStaff()).filter(person => person.id !== actor?.id && person.status === "ACTIVE" &&
      person.role === "BRANCH_MANAGER" && person.assignments.some(a => a.branchId === branchId))
    : [], [canListReviewers, actor?.id, branchId]);
  const reviewers = useInventoryQuery(loadReviewers, handoverError);
  const canConfirm = mode === "review";
  const canWithdraw = mode === "sent";
  const needsRecount = !!handover && Math.abs(handover.expectedCashVnd - handover.closingCashVnd) > 20000;
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counts, setCounts] = useState<HandoverCount[]>([]);
  const [confirmCash, setConfirmCash] = useState(false);
  const [confirmInventory, setConfirmInventory] = useState(false);
  const [recount, setRecount] = useState(false);

  async function run(action: () => Promise<unknown>, message: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      preview.reload();
      onSaved(message);
    } catch (failure) {
      setError(handoverError(failure));
      if (failure instanceof ApiError && failure.status === 409) onConflict?.();
      if (!(failure instanceof ApiError) || failure.status >= 500 || failure.status === 409) {
        preview.reload();
        setConfirmCash(false);
        setConfirmInventory(false);
        setRecount(false);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRequest || !result || result.pendingCount) return;
    const form = new FormData(event.currentTarget);
    const cash = String(form.get("cash") ?? "").trim();
    const reviewerId = String(form.get("reviewerId") ?? "").trim();
    const note = String(form.get("note") ?? "").trim() || null;
    const inventory = counts.map(line => ({ lotId: line.lotId.trim(), countedQuantity: line.countedQuantity.trim() }));
    const uuid = new RegExp("^" + uuidPattern + "$");
    if (!/^\d+$/.test(cash) || Number(cash) > 2_000_000_000) return setError("Nhập số tiền thực đếm hợp lệ.");
    if (!uuid.test(reviewerId) || reviewerId.toLowerCase() === actor?.id.toLowerCase())
      return setError("Chọn một quản lý khác người gửi.");
    if (inventory.some(line => !uuid.test(line.lotId) || !/^\d{1,9}(\.\d{1,3})?$/.test(line.countedQuantity)) ||
      new Set(inventory.map(line => line.lotId.toLowerCase())).size !== inventory.length)
      return setError("Nhập mã lô hợp lệ và lượng đếm cho mỗi dòng. Mỗi lô chỉ nhập một lần.");
    void run(() => requestHandover(result, { closingCashVnd: Number(cash), reviewerId, note, inventory }),
      "Đã gửi bàn giao, đang chờ quản lý xác nhận.");
  }

  return <div className="space-y-4">
    <InventoryError message={preview.error} retry={preview.reload} />
    <InventoryError message={error} />
    {preview.loading && <p role="status">Đang tải biên bản ca…</p>}
    {result && shift && <>
      {showTitle && <h2 className="card-title">{handoverTitles[mode]} · {shift.terminalCode} · {shiftLabel(shift)}</h2>}
      <div className="text-sm space-y-1">
        <p>Quầy {shift.terminalCode} · Người mở {shift.openedByName || "—"}</p>
        <p>Tiền đầu ca {formatCurrency(shift.openingCashVnd)}</p>
        <p>Tiền nhận {formatCurrency(result.cashReceivedVnd)} · Hoàn {formatCurrency(result.cashRefundedVnd)}</p>
        <p>Tiền mặt dự kiến {formatCurrency(result.expectedCashVnd)}</p>
        {result.pendingCount > 0 && <p role="status">Còn {result.pendingCount} giao dịch đang chờ. Xử lý giao dịch trước khi chốt ca.</p>}
      </div>
      {children}
      {actor && canReviewHandovers(actor) && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Mã xác nhận của tôi</summary>
          <input className="form-input mt-2" aria-label="Mã xác nhận của tôi" readOnly value={actor.id}
            onFocus={event => event.currentTarget.select()} />
        </details>
      )}
      {canRequest && <form onSubmit={request}>
        <fieldset disabled={busy} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="form-label">Tiền thực đếm (đ)
              <input name="cash" type="number" min={0} max={2000000000} required className="form-input" />
            </label>
            <label className="form-label">Quản lý xác nhận
              {reviewers.data?.length ? <select name="reviewerId" className="form-input form-select" required defaultValue="">
                <option value="">Chọn quản lý</option>
                {reviewers.data.map(person => <option key={person.id} value={person.id}>{person.fullName} · {person.employeeCode}</option>)}
              </select> : <input name="reviewerId" className="form-input" required pattern={uuidPattern}
                placeholder="Dán mã xác nhận do quản lý cung cấp" />}
            </label>
            <label className="form-label sm:col-span-2">{actor?.id === shift.openedById ? "Ghi chú" : "Lý do đóng thay"}
              <textarea name="note" className="form-input" rows={2} maxLength={1000} required={actor?.id !== shift.openedById} />
            </label>
          </div>
          {counts.map((line, index) => <div key={index} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="form-label">Mã định danh lô
              <input className="form-input" required pattern={uuidPattern} value={line.lotId}
                onChange={e => setCounts(items => items.map((row, i) => i === index ? { ...row, lotId: e.target.value } : row))} />
            </label>
            <label className="form-label">Lượng thực đếm
              <input className="form-input" type="number" min={0} step="0.001" required value={line.countedQuantity}
                onChange={e => setCounts(items => items.map((row, i) => i === index ? { ...row, countedQuantity: e.target.value } : row))} />
            </label>
            <button className="btn btn-secondary btn-sm justify-self-start" type="button"
              onClick={() => setCounts(items => items.filter((_, i) => i !== index))}>Bỏ dòng kiểm đếm</button>
          </div>)}
          <div className="flex flex-wrap gap-2 justify-end">
            <button className="btn btn-secondary" type="button" disabled={counts.length >= 100}
              onClick={() => setCounts(items => [...items, { lotId: "", countedQuantity: "" }])}>Thêm lô kiểm đếm</button>
            <button className="btn btn-primary" disabled={result.pendingCount > 0 || (canListReviewers && reviewers.loading)}>Gửi bàn giao</button>
          </div>
        </fieldset>
      </form>}
      {handover && <div className="space-y-2 text-sm">
        <p>Người gửi {handover.requesterName} · {formatDateTime(handover.requestedAt)}</p>
        <p>Quản lý xác nhận {handover.reviewerName}{canConfirm && " (bạn)"}{handover.confirmedAt && " · " + formatDateTime(handover.confirmedAt)}</p>
        <p>Tiền thực đếm {formatCurrency(handover.closingCashVnd)} · Chênh lệch {formatCurrency(handover.closingCashVnd - handover.expectedCashVnd)}</p>
        {handover.note && <p>{handover.note}</p>}
        {handover.inventory.length > 0 && <ul>{handover.inventory.map(line =>
          <li key={line.lotId}>Lô {line.lotId} · Thực đếm {line.countedQuantity}</li>)}</ul>}
        {canConfirm && <fieldset className="space-y-2" disabled={busy}>
          <label className="flex gap-2"><input type="checkbox" checked={confirmCash} onChange={e => setConfirmCash(e.target.checked)} />Đã kiểm tra tiền mặt</label>
          <label className="flex gap-2"><input type="checkbox" checked={confirmInventory} onChange={e => setConfirmInventory(e.target.checked)} />Đã kiểm tra bàn giao kho</label>
          {needsRecount && <label className="flex gap-2"><input type="checkbox" checked={recount} onChange={e => setRecount(e.target.checked)} />Đã đếm lại tiền mặt chênh lệch trên 20.000 đ</label>}
          <button className="btn btn-primary" disabled={!confirmCash || !confirmInventory || (needsRecount && !recount) || result.pendingCount > 0}
            onClick={() => void run(() => confirmHandover(shiftId, handover.id, recount), "Đã xác nhận bàn giao và đóng ca.")}>Xác nhận và đóng ca</button>
        </fieldset>}
        {canWithdraw && <button className="btn btn-secondary" disabled={busy}
          onClick={() => void run(() => withdrawHandover(shiftId, handover.id), "Đã rút yêu cầu bàn giao.")}>Rút yêu cầu</button>}
        {canWithdraw && <p role="status">Ca sẽ đóng khi quản lý xác nhận. Nếu cần sửa, hãy rút yêu cầu và gửi lại.</p>}
        {status === "HANDOVER_PENDING" && mode === "view" && <p role="status">
          {handover.reviewerId === actor?.id
            ? "Bạn chưa có quyền xác nhận bàn giao tại chi nhánh này."
            : "Yêu cầu này đang chờ tài khoản quản lý được chỉ định xác nhận."}
        </p>}
      </div>}
      {status === "CLOSED" && <p>Ca đã đóng{shift.closedAt && " · " + formatDateTime(shift.closedAt)}.</p>}
    </>}
  </div>;
}

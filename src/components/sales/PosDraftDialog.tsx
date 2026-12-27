import { useCallback, useEffect, useState } from "react";
import Modal from "../common/Modal";
import { formatCurrency } from "../../utils/format";
import { useInventoryQuery } from "../../pages/inventory/inventory-ui";
import { canOperate } from "../../pages/shared/operations-api";
import {
  discardDraft, draftPageSize, getDraft, listDrafts, posOrderError, resumeDraft,
  type ResumedDraft,
} from "../../pages/sales/pos-order-api";

export default function PosDraftDialog({ branchId, terminalId, cartOccupied, activeDraftId, reloadCount, onRestore, onClose }: {
  branchId: string; terminalId: string; cartOccupied: boolean; activeDraftId?: string;
  reloadCount: () => void; onRestore: (result: ResumedDraft) => void; onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(() => listDrafts(branchId, query, page), [branchId, query, page]);
  const list = useInventoryQuery(load, posOrderError);
  const loadDetail = useCallback(async () => selected ? getDraft(selected) : null, [selected]);
  const detail = useInventoryQuery(loadDetail, posOrderError);
  const draft = detail.data;
  const pages = Math.max(1, Math.ceil((list.data?.meta?.total ?? 0) / draftPageSize));
  const isPos = canOperate("orders.pos");
  const disabled = !draft || saving || draft.status === "DISCARDED" || draft.status === "CONVERTED";
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => { if (list.data && page > pages) setPage(pages); }, [list.data, page, pages]);


  function select(id: string) {
    setSelected(id);
    setReason(null);
    setError("");
  }
  async function submit() {
    if (!draft || disabled) return;
    setSaving(true);
    setError("");
    try {
      if (reason === null) {
        if (cartOccupied || !isPos) return;
        onRestore(await resumeDraft(draft, branchId, terminalId));
        onClose();
      } else {
        if (!reason.trim() || draft.id === activeDraftId) return;
        await discardDraft(draft, reason.trim());
        select("");
        list.reload();
        reloadCount();
      }
    } catch (e) {
      setError(posOrderError(e));
      setReason(null);
      detail.reload();
      list.reload();
      reloadCount();
    } finally { setSaving(false); }
  }

  return <Modal open title="Đơn đang giữ" onClose={() => { if (!saving) { reloadCount(); onClose(); } }}>
    <div className="space-y-3">
      <label className="form-label" htmlFor="pos-draft-search">Tìm đơn giữ</label>
      <input id="pos-draft-search" type="search" className="form-input" maxLength={60} disabled={saving}
        placeholder="Tìm mã đơn, tên gợi nhớ, SĐT hoặc tên món…" value={search}
        onChange={event => { setSearch(event.target.value); setPage(1); select(""); }} />
      <div className="pos-draft-results">
        {list.loading || search.trim() !== query ? <p role="status">Đang tải…</p> :
          list.error ? <p role="alert">{list.error} <button className="btn btn-secondary btn-sm" onClick={list.reload}>Thử lại</button></p> :
          !list.data?.data.length ? <p className="text-sm text-[var(--muted)]">Không có đơn giữ phù hợp.</p> :
          list.data.data.map(row => <label key={row.id} className="pos-draft-option">
            <input type="radio" style={{ accentColor: "var(--primary)" }} name="held-cart" disabled={saving} checked={selected === row.id} onChange={() => select(row.id)} />
            <span className="min-w-0 flex-1 break-words"><strong>{row.code}</strong> {row.label}
              <small>{row.cupCount} ly · {row.status === "CLAIMED" ? "Đang xử lý" : "Đang giữ"}</small>
            </span>
            <strong>{row.subtotalVnd === null ? "—" : formatCurrency(row.subtotalVnd)}</strong>
          </label>)}
      </div>
      {pages > 1 && <div className="flex items-center justify-end gap-2 text-sm">
        <button className="btn btn-secondary btn-sm" disabled={saving || page === 1} onClick={() => { select(""); setPage(page - 1); }} aria-label="Trang trước">‹</button>
        {page} / {pages}
        <button className="btn btn-secondary btn-sm" disabled={saving || page >= pages} onClick={() => { select(""); setPage(page + 1); }} aria-label="Trang sau">›</button>
      </div>}
      {selected && detail.loading && <p role="status">Đang tải chi tiết…</p>}
      {detail.error && <p role="alert">{detail.error} <button className="btn btn-secondary btn-sm" onClick={detail.reload}>Thử lại</button></p>}
      {draft && <div className="text-sm space-y-1 break-words">
        {draft.lines.map((line, i) => <p key={i}>{line.quantity} × {line.display?.productName ?? "Món chưa báo giá được"} {line.display?.sizeCode}
          {line.note && " · " + line.note}</p>)}
        {draft.promotionCodes.length > 0 && <p>Mã giảm giá · {draft.promotionCodes.join(", ")}</p>}
        {draft.note && <p>Ghi chú · {draft.note}</p>}
        {draft.claimExpiresAt && <p>Quyền xử lý đến {new Date(draft.claimExpiresAt).toLocaleTimeString("vi-VN")}</p>}
      </div>}
      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      {cartOccupied && <p className="text-sm text-[var(--muted)]">Giữ hoặc xóa giỏ hiện tại trước khi khôi phục đơn.</p>}
      {reason !== null && <label className="form-label">Lý do hủy đơn giữ
        <input className="form-input" value={reason} maxLength={300} disabled={saving} onChange={event => setReason(event.target.value)} />
      </label>}
      <div className="flex flex-wrap justify-end gap-2">
        {reason === null ? <>
          {(isPos || canOperate("orders.cancel")) && <button className="btn btn-secondary text-[var(--danger)]"
            disabled={disabled || draft?.id === activeDraftId} onClick={() => setReason("")}>Hủy đơn giữ</button>}
          <button className="btn btn-primary" disabled={disabled || cartOccupied || !isPos} onClick={submit}>Khôi phục</button>
        </> : <>
          <button className="btn btn-secondary" disabled={saving} onClick={() => setReason(null)}>Quay lại</button>
          <button className="btn btn-danger" disabled={disabled || !reason.trim()} onClick={submit}>Xác nhận hủy</button>
        </>}
      </div>
    </div>
  </Modal>;
}

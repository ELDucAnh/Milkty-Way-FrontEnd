import { useCallback, useState, type FormEvent } from "react";
import Badge from "../../components/common/Badge";
import { useToast } from "../../components/common/useToast";
import { getBackendStaff } from "../../utils/backend-auth";
import { createProductLock, listBranches, listProductLocks, lockReasons, releaseProductLock, type LockReason } from "./inventory-api";
import { InventoryError, useInventoryQuery, useInventorySave } from "./inventory-ui";

const listActiveBranches = () => listBranches();

export default function ProductBranchAvailability({ productId, isActive }: { productId: string; isActive: boolean }) {
  const { data, error, loading, reload } = useInventoryQuery(listActiveBranches);
  const [branchId, setBranchId] = useState("");
  const scopes = getBackendStaff()?.scopes ?? [];
  const chain = scopes.some((scope) => scope.kind === "CHAIN");
  const assignedIds = new Set(scopes.flatMap((scope) => scope.kind === "BRANCH" ? scope.branchIds : []));
  const branches = data?.filter((branch) => chain || assignedIds.has(branch.id)) ?? [];
  const selected = branchId || (branches.length === 1 ? branches[0].id : "");

  return (
    <section className="card space-y-3 p-4 md:p-5">
      <h2 className="text-base font-semibold">Khóa bán theo chi nhánh</h2>
      <InventoryError message={error} retry={reload} />
      {loading && <p role="status">Đang tải chi nhánh…</p>}
      {data && (branches.length > 0 ? (
        <label className="form-label max-w-sm">Chi nhánh
          <select className="form-input form-select" aria-label="Chi nhánh" value={selected} onChange={(event) => setBranchId(event.target.value)}>
            <option value="">Chọn chi nhánh</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
          </select>
        </label>
      ) : <p>Chưa có chi nhánh hoạt động trong phạm vi được phân công.</p>)}
      {branches.some(({ id }) => id === selected) && (
        <BranchLock key={selected} branchId={selected} productId={productId} canLock={isActive} />
      )}
    </section>
  );
}

function BranchLock({ branchId, productId, canLock }: { branchId: string; productId: string; canLock: boolean }) {
  const load = useCallback(() => listProductLocks(branchId), [branchId]);
  const query = useInventoryQuery(load);
  const { saving, error, run } = useInventorySave();
  const toast = useToast();
  const [reason, setReason] = useState<LockReason>("OUT_OF_STOCK");
  const lock = query.data?.find((entry) => entry.target.type === "PRODUCT" && entry.target.productId === productId);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    void run(async () => {
      await createProductLock(branchId, productId, reason, note);
      query.reload();
      toast.success("Đã khóa bán tại chi nhánh.");
    });
  }
  return (
    <div className="space-y-3">
      <InventoryError message={query.error} retry={query.reload} />
      <InventoryError message={error} />
      {query.loading && <p role="status">Đang kiểm tra khóa bán…</p>}
      {query.data && (lock ? (
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="warning">Đang khóa</Badge><span>{lockReasons[lock.reason]}{lock.note && ` · ${lock.note}`}</span>
          <button className="btn btn-secondary" disabled={saving} onClick={() => void run(async () => {
            await releaseProductLock(lock.id);
            query.reload();
            toast.success("Đã gỡ khóa bán tại chi nhánh.");
          })}>Gỡ khóa</button>
        </div>
      ) : canLock ? (
        <form className="flex flex-wrap items-end gap-3" onSubmit={submit}>
          <label className="form-label">Lý do khóa
            <select className="form-input form-select" aria-label="Lý do khóa" value={reason} disabled={saving} onChange={(event) => setReason(event.target.value as LockReason)}>
              {Object.entries(lockReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="form-label">Ghi chú<input name="note" className="form-input" maxLength={500} required={reason === "OTHER"} disabled={saving} /></label>
          <button className="btn btn-secondary" type="submit" disabled={saving}>Khóa bán</button>
        </form>
      ) : <p className="text-sm text-[var(--muted)]">Sản phẩm chưa bán tại chi nhánh.</p>)}
    </div>
  );
}

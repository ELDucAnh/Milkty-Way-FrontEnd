import { useCallback, useState, type FormEvent } from "react";
import Badge from "../../components/common/Badge";
import { useToast } from "../../components/common/useToast";
import { inBranchScope } from "../shared/operations-api";
import { createProductLock, listProductLocks, lockReasons, releaseProductLock, type Branch, type LockReason, type ProductLock } from "./inventory-api";
import { InventoryError, useInventoryQuery, useInventorySave } from "./inventory-ui";

const findProductLock = (locks: ProductLock[], productId: string) => locks.find(
  (entry) => entry.target.type === "PRODUCT" && entry.target.productId === productId,
) ?? null;

export default function ProductBranchAvailability({ productId, isActive, branches, branchLocks, editedLocks, onChanged }: {
  productId: string; isActive: boolean; branches: Branch[]; branchLocks: Map<string, ProductLock[]>;
  editedLocks?: Map<string, ProductLock | null>; onChanged: (branchCode: string, lock: ProductLock | null) => void;
}) {
  const [branchId, setBranchId] = useState("");
  const activeBranches = branches.filter((branch) => branch.isActive && inBranchScope(branch.id));
  const selected = branchId || (activeBranches.length === 1 ? activeBranches[0].id : "");
  const branch = activeBranches.find(({ id }) => id === selected);
  const loadedLocks = branch ? branchLocks.get(branch.code) : undefined;
  const initial = loadedLocks ? findProductLock(loadedLocks, productId) : undefined;

  return (
    <section className="card space-y-3 p-4 md:p-5">
      <h2 className="text-base font-semibold">Khóa bán theo chi nhánh</h2>
      {activeBranches.length > 0 ? (
        <label className="form-label max-w-sm">Chi nhánh
          <select className="form-input form-select" aria-label="Chi nhánh" value={selected} onChange={(event) => setBranchId(event.target.value)}>
            <option value="">Chọn chi nhánh</option>
            {activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
          </select>
        </label>
      ) : <p>Chưa có chi nhánh hoạt động trong phạm vi được phân công.</p>}
      {branch && (
        <BranchLock key={branch.id} branchId={branch.id} productId={productId} canLock={isActive}
          knownLock={editedLocks?.has(branch.code) ? editedLocks.get(branch.code) : initial}
          onChanged={(lock) => onChanged(branch.code, lock)} />
      )}
    </section>
  );
}

function BranchLock({ branchId, productId, canLock, knownLock, onChanged }: {
  branchId: string; productId: string; canLock: boolean; knownLock?: ProductLock | null; onChanged: (lock: ProductLock | null) => void;
}) {
  const load = useCallback(() => knownLock === undefined ? listProductLocks(branchId) : Promise.resolve([]), [branchId, knownLock]);
  const query = useInventoryQuery(load);
  const { saving, error, run } = useInventorySave();
  const toast = useToast();
  const [reason, setReason] = useState<LockReason>("OUT_OF_STOCK");
  const lock = knownLock !== undefined ? knownLock : query.data && findProductLock(query.data, productId);
  const ready = knownLock !== undefined || query.data !== null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    void run(async () => {
      onChanged(await createProductLock(branchId, productId, reason, note));
      toast.success("Đã khóa bán tại chi nhánh.");
    });
  }
  return (
    <div className="space-y-3">
      <InventoryError message={query.error} retry={query.reload} />
      <InventoryError message={error} />
      {!ready && query.loading && <p role="status">Đang kiểm tra khóa bán…</p>}
      {ready && (lock ? (
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="warning">Đang khóa</Badge><span>{lockReasons[lock.reason]}{lock.note && ` · ${lock.note}`}</span>
          <button className="btn btn-secondary" disabled={saving} onClick={() => void run(async () => {
            await releaseProductLock(lock.id);
            onChanged(null);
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

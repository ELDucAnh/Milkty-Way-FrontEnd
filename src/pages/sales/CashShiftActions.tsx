import { getSales, openingAmount } from "../settings/chain-settings";
import { inventoryError } from "../inventory/inventory-api";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { counterLabel } from "../../utils/counters";
import { ApiError, getBackendBranchId, getBackendStaff } from "../../utils/backend-auth";
import { branchTerminal } from "../../utils/branch-terminal";
import type { Terminal } from "../shared/operations-api";
import { useRef, useState, type FormEvent } from "react";
import { canAtBranch, currentStaff, displayName } from "../../utils/auth";
import { openCashShift, type terminalStatusLabel } from "./cash-handover-api";

export function shiftLabel(shift: { id: string }) {
  return `CA-${shift.id.slice(0, 8).toUpperCase()}`;
}

interface ActionProps {
  onSaved: (message: string) => void;
}

export function OpenCashShiftForm({ onSaved, onConflict, terminals }: ActionProps & {
  onConflict: () => void;
  terminals: Array<Terminal & { liveStatus?: keyof typeof terminalStatusLabel }>;
}) {
  const required = useInventoryQuery(getSales).data?.value.requireCashDeclaration !== false;
  const branchId = currentStaff()?.branchId ?? "";
  const backendBranchId = getBackendBranchId();
  const grantedId = getBackendStaff()?.assignments.find(item => item.branchId === backendBranchId)?.terminalId;
  const terminal = branchTerminal(backendBranchId, terminals, grantedId);
  const displayed = terminal ?? terminals.find(row => row.branchId === backendBranchId && (!grantedId || row.id === grantedId));
  const inactive = displayed && (!displayed.isActive || displayed.liveStatus === "INACTIVE");
  const available = terminal?.liveStatus === "AVAILABLE";
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [openingCash, setOpeningCash] = useState("");
  const [error, setError] = useState("");

  if (!branchId || !canAtBranch("shift.openBranch", branchId)) return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || savingRef.current || !terminal || !available) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await openCashShift(terminal, grantedId, openingAmount(openingCash, required));
      setOpeningCash(""); setError(""); onSaved("Đã mở ca tại quầy.");
    } catch (error) {
      setError(inventoryError(error));
      if (error instanceof ApiError && [403, 404, 409].includes(error.status)) onConflict();
    }
    finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  return (
    <section className="card mb-6">
      <h2 className="card-title mb-4">Thông tin mở ca</h2>

      <form onSubmit={submit}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="form-label">
            Chi nhánh
            <input className="form-input" readOnly value={branchId} />
          </label>

          <label className="form-label">
            Quầy
            <select id="cash-shift-terminal" className="form-input form-select" value={displayed?.code ?? ""} disabled>
              <option value={displayed?.code ?? ""}>{displayed ? counterLabel(displayed.code) : "Chưa có quầy"}{inactive && " · Tạm ngưng"}</option>
            </select>
          </label>

          <label className="form-label">
            Người mở
            <input
              className="form-input"
              readOnly
              value={currentStaff()
                ? displayName(currentStaff()!)
                : "Phiên không hợp lệ"}
            />
          </label>

          <label className="form-label">
            Tiền đầu ca (đ)
            <input
              className="form-input"
              type="number"
              min="0"
              max="2000000000"
              step="1"
required={required} placeholder={required?"":"Không bắt buộc"}
              value={openingCash}
              onChange={event => setOpeningCash(event.target.value)}
            />
          </label>
        </div>

        <p className="text-sm text-[var(--muted)] mt-3">Xác nhận quỹ tiền đầu ca. Mỗi quầy chỉ có một ca đang mở hoặc chờ chốt.</p>

        {error && <p role="alert" className="text-red-600 mt-3">{error}</p>}

        <button type="submit" className="btn btn-primary mt-4" disabled={saving || !available}>
          Mở ca
        </button>
      </form>
    </section>
  );
}

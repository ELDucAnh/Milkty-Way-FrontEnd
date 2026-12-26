import { getSales, openingAmount } from "../settings/chain-settings";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { counterLabel } from "../../utils/counters";
import { getBackendBranchId, getBackendTerminalId } from "../../utils/backend-auth";
import { branchTerminal } from "../../utils/branch-terminal";
import { writeOperation, type Terminal } from "../shared/operations-api";
import { useState, type FormEvent } from "react";
import { canAtBranch, currentStaff, displayName } from "../../utils/auth";
import type { terminalStatusLabel } from "./cash-handover-api";

export function shiftLabel(shift: { id: string }) {
  return `CA-${shift.id.slice(0, 8).toUpperCase()}`;
}

interface ActionProps {
  onSaved: (message: string) => void;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Không thực hiện được thao tác.";
}

export function OpenCashShiftForm({ onSaved, terminals }: ActionProps & {
  terminals: Array<Terminal & { liveStatus?: keyof typeof terminalStatusLabel }>;
}) {
const required=useInventoryQuery(getSales).data?.value.requireCashDeclaration!==false;
  const [branchId] = useState(() => currentStaff()?.branchId ?? "");
  const terminal = branchTerminal(getBackendBranchId(), terminals, getBackendTerminalId());
  const available = terminals.find(row => row.id === terminal?.id)?.liveStatus === "AVAILABLE";
  const [saving, setSaving] = useState(false);
  const [openingCash, setOpeningCash] = useState("");
  const [error, setError] = useState("");

  if (!branchId || !canAtBranch("shift.openBranch", branchId)) return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !terminal || !available) return;
    setSaving(true);
    try {
await writeOperation("/cash-shifts/open","POST",{terminalId:terminal.id,...openingAmount(openingCash,required)});
      setOpeningCash(""); setError(""); onSaved("Đã mở ca tại quầy.");
    } catch (error) { setError(message(error)); }
    finally { setSaving(false); }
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
            <select id="cash-shift-terminal" className="form-input form-select" value={terminal?.code ?? ""} disabled>{terminal ? <option value={terminal.code}>{counterLabel(terminal.code)}</option> : <option value="">Chưa có quầy</option>}</select>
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

import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import {getSales,openingAmount} from "../settings/chain-settings";
import { useCallback, useState } from "react";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { ApiError, getBackendStaff } from "../../utils/backend-auth";
import { branchTerminal } from "../../utils/branch-terminal";
import { listScopedBranches, listManagedBranches } from "../inventory/inventory-api";
import { InventoryError, InventoryHeader, SaveButtons, useInventoryQuery, useInventorySave } from "../inventory/inventory-ui";
import { formatCurrency } from "../shared/formatters";
import { canOperate, inBranchScope, listTerminals, operationPage, readOperation, writeOperation, type Terminal } from "../shared/operations-api";
import { fieldText, operationDate, OperationsPager, submitForm } from "../shared/operations-ui";
import ShiftHandoverForm from "./ShiftHandoverForm";
import { getTerminalStatus, handoverMode, handoverTitles, openCashShift, setTerminalStatus, shiftStatus, shiftStatusLabel, terminalStatusLabel, type ShiftRecord as CashShift } from "./cash-handover-api";

type Panel = { kind: "terminal" | "open" } | { kind: "handover" | "summary"; shift: CashShift }
  | { kind: "terminal-status"; terminal: Terminal };

export default function CashOperationsPage() {
  const actor = getBackendStaff();
  const isAdmin = actor?.role === "ADMIN";
  const branchQuery = useInventoryQuery(isAdmin ? listManagedBranches : listScopedBranches);
  const branches = branchQuery.data?.filter(({ id }) => inBranchScope(id)) ?? [];
  const [selectedBranch, setSelectedBranch] = useState("");
  const branch = branches.find(({ id }) => id === selectedBranch) ?? branches[0];
  const branchId = branch?.id ?? "";
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [panel, setPanel] = useState<Panel>();
  const toast = useToast();
  const loadTerminals = useCallback(() => branchId ? listTerminals(branchId) : Promise.resolve([]), [branchId]);
  const loadShifts = useCallback(() => branchId
    ? operationPage<CashShift>("/cash-shifts", page, { branchId, status })
    : Promise.resolve({ data: [], meta: undefined }), [branchId, page, status]);
  const terminals = useInventoryQuery(loadTerminals);
  const assignment = actor?.assignments.find(item => item.branchId === branchId);
  const terminal = branchTerminal(branchId, terminals.data ?? [], assignment?.terminalId);
  const displayedTerminal = terminal ?? terminals.data?.find(item => item.branchId === branchId);
  const displayedTerminalId = displayedTerminal?.id;
  const loadTerminalStatus = useCallback(() => displayedTerminalId
    ? getTerminalStatus(displayedTerminalId) : Promise.resolve(null), [displayedTerminalId]);
  const terminalState = useInventoryQuery(loadTerminalStatus);
  const shifts = useInventoryQuery(loadShifts);
  const canOpen = canOperate("shifts.open");
  const liveStatus = terminalState.data?.terminal.id === displayedTerminalId ? terminalState.data?.status : undefined;
  const terminalAvailable = !!branch?.isActive && !!terminal && liveStatus === "AVAILABLE";
  const canManageTerminal = !!displayedTerminal && canOperate("terminals.manage") && inBranchScope(branchId)
    && displayedTerminal.lockVersion !== undefined;
  const canChangeTerminal = canManageTerminal && !terminals.loading && !terminalState.loading && !!branch?.isActive
    && (displayedTerminal?.isActive ? liveStatus === "AVAILABLE" : liveStatus === "INACTIVE");
  const canClose = canOperate("shifts.close");
  const canSummary = canOperate("shifts.summary");
  const close = () => setPanel(undefined);
  function reloadTerminal() {
    terminals.reload();
    terminalState.reload();
    shifts.reload();
  }
  function saved(message: string) {
    close();
    if (panel?.kind === "terminal" || panel?.kind === "terminal-status") reloadTerminal();
    else {
      shifts.reload();
      terminalState.reload();
    }
    toast.success(message);
  }

  return <div className="space-y-5">
    <InventoryHeader title="Quầy và ca bán" subtitle="Ghi nhận ca và số tiền mặt đếm tại quầy.">
      <div className="flex flex-wrap gap-2">
        {canOperate("terminals.create") && <button className="btn btn-secondary" disabled={!branch?.isActive || terminals.data?.length !== 0} onClick={() => setPanel({ kind: "terminal" })}>Thêm quầy</button>}
        {canOpen && <button className="btn btn-primary" disabled={!terminalAvailable} onClick={() => setPanel({ kind: "open" })}>Mở ca</button>}
      </div>
    </InventoryHeader>
    <InventoryError message={branchQuery.error} retry={branchQuery.reload} />
    {branchQuery.loading && <p role="status">Đang tải phân công chi nhánh…</p>}
    {branchQuery.data && !branches.length && <p className="card">Chưa có chi nhánh trong phạm vi được phân công.</p>}
    {branch && <>
      <PageFilter label="Bộ lọc quầy và ca bán">
        <PageFilterField label="Chi nhánh" htmlFor="cash-list-branch">
          <PageFilterSelect id="cash-list-branch" value={branchId} onChange={(event) => {
            close(); setSelectedBranch(event.target.value); setPage(1);
          }}>{branches.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</PageFilterSelect>
        </PageFilterField>
        <PageFilterField label="Trạng thái ca" htmlFor="cash-list-status">
          <PageFilterSelect id="cash-list-status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">Tất cả</option><option value="OPEN">Chưa đóng</option><option value="CLOSED">Đã đóng</option>
            </PageFilterSelect>
        </PageFilterField>
      </PageFilter>
      <section className="card space-y-3 p-4">
        <InventoryError message={terminals.error} retry={terminals.reload} />
        <InventoryError message={terminalState.error} retry={terminalState.reload} />
        <h2 className="font-semibold">Quầy được phép xem</h2>
        {terminals.loading ? <p role="status">Đang tải quầy…</p> : displayedTerminal ?
          <ul className="flex flex-wrap gap-2"><li className="flex flex-wrap items-center gap-2">
            <Badge variant={liveStatus === "HANDOVER_PENDING" ? "warning" : displayedTerminal.isActive ? "success" : "gray"}>
              {displayedTerminal.code} · {liveStatus ? terminalStatusLabel[liveStatus] : "—"}
            </Badge>
            {canManageTerminal && <button className="btn btn-secondary btn-sm" disabled={!canChangeTerminal}
              title={!canChangeTerminal && displayedTerminal.isActive ? "Đóng ca và hoàn tất bàn giao trước khi tạm ngưng." : undefined}
              onClick={() => setPanel({ kind: "terminal-status", terminal: displayedTerminal })}>
              {displayedTerminal.isActive ? "Tạm ngưng" : "Kích hoạt lại"}
            </button>}
            {displayedTerminal.statusReason && <span className="text-xs text-[var(--muted)] break-all">
              {displayedTerminal.statusChangedAt ? operationDate(displayedTerminal.statusChangedAt) + " · " : ""}{displayedTerminal.statusReason}
            </span>}
          </li></ul> : <p className="text-sm text-[var(--muted)]">Chưa có quầy.</p>}
      </section>
      <InventoryError message={shifts.error} retry={shifts.reload} />
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4">
          <h2 className="font-semibold">Lịch sử ca bán</h2>
        </div>
        {!shifts.error && <DataTable<CashShift> data={shifts.data?.data} caption="Lịch sử ca bán" rowKey={(row) => row.id} loading={shifts.loading} pagination={false} columns={[
          { id: "terminal", header: "Quầy", render: (row) => row.terminalCode },
          { id: "status", header: "Trạng thái", render: (row) => {
            const state = shiftStatus(row);
            return <Badge variant={state === "OPEN" ? "success" : state === "HANDOVER_PENDING" ? "warning" : "gray"}>
              {handoverMode(row, actor) === "review" ? "Chờ tôi xác nhận" : shiftStatusLabel[state]}
            </Badge>;
          } },
          { id: "opened", header: "Mở ca", render: (row) => operationDate(row.openedAt) },
          { id: "opening", header: "Tiền đầu ca", render: (row) => formatCurrency(row.openingCashVnd) },
          { id: "closing", header: "Tiền cuối ca", render: (row) => row.closingCashVnd === null ? "—" : formatCurrency(row.closingCashVnd) },
          { id: "actions", header: "Thao tác", render: (row) => <div className="flex flex-wrap gap-2">
            {canSummary && <button className="btn btn-secondary btn-sm" onClick={() => setPanel({ kind: "summary", shift: row })}>Tóm tắt</button>}
            {(shiftStatus(row) === "HANDOVER_PENDING" || (canClose && shiftStatus(row) === "OPEN")) &&
              <button className="btn btn-secondary btn-sm" onClick={() => setPanel({ kind: "handover", shift: row })}>
                {handoverTitles[handoverMode(row, actor)]}
              </button>}
          </div> },
        ]} />}
        {shifts.data?.meta && <OperationsPager page={page} total={shifts.data.meta.total} onChange={setPage} />}
      </section>
      {panel?.kind === "summary" && <ShiftSummary shiftId={panel.shift.id} onClose={close} />}
      {panel?.kind === "handover" && <Modal isOpen title={`${handoverTitles[handoverMode(panel.shift, actor)]} · ${panel.shift.terminalCode}`} onClose={close}>
        <ShiftHandoverForm shiftId={panel.shift.id} onSaved={saved}
          onConflict={() => { shifts.reload(); terminalState.reload(); }} />
      </Modal>}
      {(panel?.kind === "terminal" || panel?.kind === "open") && <ShiftWriteDialog
        key={`${branchId}:${panel.kind}`} panel={panel} branchId={branchId} terminal={terminal}
        grantedId={assignment?.terminalId} onClose={close} onSaved={saved}
        reloadTerminals={reloadTerminal}
        canCreate={branch.isActive && !terminals.loading && terminals.data?.length === 0}
        canOpen={terminalAvailable}
      />}
      {panel?.kind === "terminal-status" && <TerminalStatusDialog terminal={panel.terminal}
        allowed={canChangeTerminal && displayedTerminal?.id === panel.terminal.id && displayedTerminal?.lockVersion === panel.terminal.lockVersion}
        onClose={close} onSaved={saved} reload={reloadTerminal} />}
    </>}
  </div>;
}

function TerminalStatusDialog({ terminal, allowed, onClose, onSaved, reload }: {
  terminal: Terminal; allowed: boolean; onClose: () => void; onSaved: (message: string) => void; reload: () => void;
}) {
  const { saving, error, run } = useInventorySave();
  const label = terminal.isActive ? "Tạm ngưng" : "Kích hoạt lại";
  return <Modal isOpen title={`${label} quầy ${terminal.code}`} onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-4" onSubmit={submitForm(form => void run(async () => {
      if (!allowed) return;
      const reason = fieldText(form, "reason");
      if (reason.length < 3 || reason.length > 300) throw new Error("Nhập lý do từ 3 đến 300 ký tự.");
      await setTerminalStatus(terminal, reason);
      onSaved(`Đã ${label.toLowerCase()} quầy ${terminal.code}.`);
    }, failure => {
      if (failure instanceof ApiError && [403, 404, 409].includes(failure.status)) reload();
    }))}>
      <label className="form-label">Lý do
        <textarea name="reason" className="form-input" rows={2} minLength={3} maxLength={300} required disabled={saving} />
      </label>
      <InventoryError message={error} />
      <SaveButtons label={label} busy={saving} disabled={!allowed} onCancel={onClose} />
    </form>
  </Modal>;
}

function ShiftWriteDialog({ panel, branchId, terminal, grantedId, onClose, onSaved, reloadTerminals, canCreate, canOpen }: {
  panel: { kind: "terminal" | "open" };
  branchId: string; terminal: Terminal | null; onClose: () => void; onSaved: (message: string) => void;
  grantedId?: string | null; reloadTerminals: () => void; canCreate: boolean; canOpen: boolean;
}) {
  const { saving, error, run } = useInventorySave();
  const required = useInventoryQuery(getSales).data?.value.requireCashDeclaration !== false;
  const title = panel.kind === "terminal" ? "Thêm quầy" : "Mở ca";
  return <Modal isOpen title={title} onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-4" onSubmit={submitForm((form) => void run(async () => {
      if (panel.kind === "terminal") {
        if (!canCreate) return;
        await writeOperation("/pos-terminals", "POST", { code: fieldText(form, "code"), branchId });
        onSaved("Đã tạo quầy.");
      } else if (panel.kind === "open") {
        if (!terminal || !canOpen) return;
        await openCashShift(terminal, grantedId, openingAmount(fieldText(form, "cash"), required));
        onSaved("Đã mở ca.");
      }
    }, failure => {
      if (failure instanceof ApiError && [403, 404, 409].includes(failure.status)) reloadTerminals();
    }))}>
      <fieldset disabled={saving} className="grid gap-3">
        {panel.kind === "terminal" ? <label className="form-label">Mã quầy<input className="form-input" name="code" required maxLength={40} pattern="[A-Za-z0-9_\-]+" /></label> : <>
          {panel.kind === "open" && <label className="form-label">Quầy
            <select aria-label="Quầy" className="form-input form-select" name="terminal" disabled>
              {terminal && <option value={terminal.id}>{terminal.code}</option>}
            </select>
          </label>}
          <label className="form-label">Tiền đếm đầu ca (đ)
            <input name="cash" type="number" min={0} max={2000000000} required={required} placeholder={required ? "" : "Không bắt buộc"} className="form-input" />
          </label>
        </>}
      </fieldset>
      <InventoryError message={error} />
      <SaveButtons busy={saving} disabled={panel.kind === "terminal" ? !canCreate : !canOpen} label={title} onCancel={onClose} />
    </form>
  </Modal>;
}

function ShiftSummary({ shiftId, onClose }: { shiftId: string; onClose: () => void }) {
  const load = useCallback(() => readOperation<CashShift>(`/cash-shifts/${shiftId}/summary`), [shiftId]);
  const query = useInventoryQuery(load);
  const data = query.data;
  return <Modal isOpen title="Tóm tắt ca" onClose={onClose}>
    <InventoryError message={query.error} retry={query.reload} />
    {query.loading && <p role="status">Đang tải tóm tắt…</p>}
    {data && <dl className="grid gap-3 sm:grid-cols-2">
      {[
        ["Quầy", data.terminalCode], ["Trạng thái", shiftStatusLabel[shiftStatus(data)]],
        ["Mở ca", operationDate(data.openedAt)], ["Đóng ca", data.closedAt ? operationDate(data.closedAt) : "—"],
        ["Tiền đầu ca", formatCurrency(data.openingCashVnd)], ["Tiền cuối ca", data.closingCashVnd === null ? "—" : formatCurrency(data.closingCashVnd)],
        ["Người mở ca", data.openedByName ?? "—"], [data.closedAt ? "Người đóng ca" : "Người duyệt bàn giao", data.handover?.reviewerName ?? "—"], ["Ghi chú", data.note || "—"],
      ].map(([label, value]) => <div key={label}><dt className="text-sm text-[var(--muted)]">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}
    </dl>}
  </Modal>;
}

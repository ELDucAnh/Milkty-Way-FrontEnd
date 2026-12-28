import { useCallback, useRef, useState } from "react";
import Modal from "../../components/common/Modal";
import DatePicker from "../../components/common/DatePicker";
import DataTable from "../../components/common/DataTable";
import Badge from "../../components/common/Badge";
import { useToast } from "../../components/common/useToast";
import { ApiError, getBackendStaff, type BackendStaff } from "../../utils/backend-auth";
import { formatDateTime } from "../../utils/format";
import { listScopedBranches } from "../inventory/inventory-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { vietnamToday } from "../reports/report-api";
import { listStaff, staffRoleLabels } from "../shared/operations-api";
import { submitForm, fieldText } from "../shared/operations-ui";
import { staffError, useStaffAction } from "../shared/useStaffAction";
import {
  actions,
  cancelShift,
  changeLabels,
  createShift,
  decideChange,
  decisions,
  future,
  loadRoster,
  pending,
  replacements,
  requestChange,
  shiftTimeError,
  vnTime,
  type Action,
  type Change,
  type WorkShift,
} from "./roster-api";

type Panel =
  | { kind: "create" }
  | { kind: "request"; shift: WorkShift }
  | { kind: "cancel"; shift: WorkShift }
  | { kind: "decision"; change: Change; action: Action };
const period = (s: WorkShift) => formatDateTime(s.startsAt) + " – " + formatDateTime(s.endsAt);
const inBranch = (user: Pick<BackendStaff, "assignments">, id: string) =>
  user.assignments.some((a) => a.branchId === id);
const hasPending = (rows: Change[], s: WorkShift) => rows.some((c) => c.shiftId === s.id && pending(c));
const loadPeople = () => Promise.all([listScopedBranches(), listStaff()]);
const loadBranchesOnly = () => Promise.all([listScopedBranches(), []]);

export default function RosterButton({ management = false }: { management?: boolean }) {
  const actor = getBackendStaff();
  const [open, setOpen] = useState(false);
  if (!actor?.permissions.includes("staffRoster.read")) return null;
  if (
    management
      ? !actor.permissions.includes("staffRoster.manage")
      : !actor.assignments.some((a) => a.branchId)
  )
    return null;
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        Lịch làm việc & đổi ca
      </button>
      {open && <Roster key={actor.id} actor={actor} management={management} close={() => setOpen(false)} />}
    </>
  );
}

function Roster({
  actor,
  management,
  close,
}: {
  actor: BackendStaff;
  management: boolean;
  close: () => void;
}) {
  const [day, setDay] = useState(() => vietnamToday());
  const [branch, setBranch] = useState("");
  const [changesTab, setChangesTab] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const [destination, setDestination] = useState("");
  const [message, setMessage] = useState("");
  const toast = useToast();
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const canList = actor.permissions.includes("users.read");
  const directory = useInventoryQuery(canList ? loadPeople : loadBranchesOnly, staffError);
  const branches = (directory.data?.[0] ?? []).filter(
    (b) => actor.role === "ADMIN" || inBranch(actor, b.id),
  );
  const listed = directory.data?.[1] ?? [];
  const staff =
    management && actor.role === "BRANCH_MANAGER" && !listed.some((s) => s.id === actor.id)
      ? [actor, ...listed]
      : listed;
  const people = staff.filter((s) => s.status === "ACTIVE" && s.role !== "ADMIN" && inBranch(s, destination));
  const name = (id: string, fallback = "—") =>
    id === actor.id
      ? actor.fullName
      : (staff.find((s) => s.id === id)?.fullName || fallback);
  const branchName = (id: string) => branches.find((b) => b.id === id)?.code ?? "—";
  const load = useCallback(
    () => loadRoster(day, branch, management ? "" : actor.id),
    [day, branch, management, actor.id],
  );
  const roster = useInventoryQuery(load, staffError);
  const shifts = roster.data?.shifts ?? [];
  const changes = roster.data?.changes ?? [];
  const sourceId = panel?.kind === "request" ? panel.shift.id : "";
  const options = useInventoryQuery(
    useCallback(() => (sourceId ? replacements(sourceId) : Promise.resolve([])), [sourceId]),
    staffError,
  );
  const show = (next?: Panel) => {
    setMessage("");
    setPanel(next);
  };
  const refresh = () => {
    show();
    roster.reload();
    directory.reload();
  };
  const { busy, run } = useStaffAction(refresh);
  const allowed = (c: Change) =>
    decisions(c, actor).filter((a) =>
      a === "APPROVE" || a === "REJECT"
        ? management && actor.permissions.includes("staffShiftChanges.approve")
        : actor.permissions.includes("staffShiftChanges.request"),
    );
  const canRequest = (s: WorkShift) =>
    actor.id === s.userId && actor.permissions.includes("staffShiftChanges.request");
  const changeDay = (value: string) => {
    if (value && value.length === 10) setDay(value);
  };
  const title = !panel
    ? "Lịch làm việc & đổi ca"
    : panel.kind === "create"
      ? "Tạo ca làm việc"
      : panel.kind === "request"
        ? "Xin đổi ca"
        : panel.kind === "cancel"
          ? "Hủy ca làm việc"
          : actions[panel.action];
  function submit(form: FormData) {
    if (!panel || busy || !roster.data) return;
    const reason = fieldText(form, "reason");
    if (panel.kind !== "create" && reason.length < 5) return setMessage("Nhập lý do từ 5 đến 500 ký tự.");
    let send: () => Promise<unknown>;
    let newDay = "";
    if (panel.kind === "create") {
      const userId = fieldText(form, "userId");
      const startsAt = vnTime(fieldText(form, "startsAt"));
      const endsAt = vnTime(fieldText(form, "endsAt"));
      const error = shiftTimeError(startsAt, endsAt);
      if (error) return setMessage(error);
      if (!management || !people.some((p) => p.id === userId))
        return setMessage("Chọn nhân viên thuộc chi nhánh.");
      if (
        shifts.some(
          (s) =>
            s.status === "SCHEDULED" &&
            s.userId === userId &&
            Date.parse(s.startsAt) < Date.parse(endsAt) &&
            Date.parse(s.endsAt) > Date.parse(startsAt),
        )
      )
        return setMessage("Nhân viên đã có lịch làm việc trong khoảng thời gian này.");
      newDay = fieldText(form, "startsAt").slice(0, 10);
      send = () =>
        createShift({ userId, branchId: destination, startsAt, endsAt, note: fieldText(form, "note") });
    } else if (panel.kind === "decision") {
      const { change, action } = panel;
      if (!allowed(change).includes(action)) return refresh();
      send = () => decideChange(change, action, reason);
    } else {
      const shift = panel.shift;
      if (!future(shift) || hasPending(changes, shift)) return refresh();
      if (panel.kind === "cancel") {
        if (!management) return;
        send = () => cancelShift(shift, reason);
      } else {
        const replacementId = fieldText(form, "replacementId");
        if (!canRequest(shift) || !options.data?.some((s) => s.id === replacementId)) return;
        const fingerprint = JSON.stringify([shift.id, shift.lockVersion, replacementId, reason]);
        if (
          request.current?.fingerprint !== fingerprint ||
          changes.some((c) => c.clientRequestId === request.current?.id)
        )
          request.current = { fingerprint, id: crypto.randomUUID() };
        const clientId = request.current.id;
        send = () => requestChange(shift, replacementId, reason, clientId);
      }
    }
    setMessage("");
    void run(async () => {
      try {
        await send();
      } catch (e) {
        if (!(e instanceof ApiError) || e.status >= 500) {
          toast.warning("Chưa xác định kết quả. Kiểm tra lịch và yêu cầu trước khi gửi lại.");
          refresh();
          return;
        }
        if (e.status === 403) {
          refresh();
          return toast.error(staffError(e));
        }
        if (e.status === 422) {
          setMessage(staffError(e));
          return;
        }
        throw e;
      }
      request.current = null;
      if (newDay) {
        const offset = (Date.parse(newDay) - Date.parse(day)) / 86400000;
        if (offset < 0 || offset >= 31) setDay(newDay);
        if (branch && branch !== destination) setBranch(destination);
      }
      setChangesTab(panel.kind === "request" || panel.kind === "decision");
      refresh();
      toast.success(
        panel.kind === "request" ? "Đã gửi yêu cầu đổi ca." : "Đã cập nhật lịch và yêu cầu đổi ca.",
      );
    });
  }
  const target =
    panel && (panel.kind === "decision" ? panel.change.shift : panel.kind === "create" ? null : panel.shift);
  return (
    <Modal
      isOpen
      title={title}
      size={panel ? "md" : "xl"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      {panel ? (
        <form onSubmit={submitForm(submit)} className="space-y-4 text-sm">
          <fieldset disabled={busy} className="space-y-3">
            {target && (
              <p className="font-semibold">
                {branchName(target.branchId)} · {period(target)}
              </p>
            )}
            {panel.kind === "create" ? (
              <>
                <label className="form-label">
                  Chi nhánh *
                  <select
                    name="branchId"
                    required
                    className="form-input form-select"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                  >
                    <option value="">Chọn chi nhánh</option>
                    {branches
                      .filter((b) => b.isActive)
                      .map((b) => (
                        <option value={b.id} key={b.id}>
                          {b.code} · {b.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="form-label">
                  Nhân viên *
                  <select
                    name="userId"
                    key={destination}
                    disabled={!destination}
                    required
                    className="form-input form-select"
                  >
                    <option value="">
                      {destination && !people.length ? "Không có nhân viên phù hợp" : "Chọn nhân viên"}
                    </option>
                    {people.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.employeeCode} · {p.fullName} · {staffRoleLabels[p.role]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-label">
                  Bắt đầu (giờ Việt Nam) *
                  <input type="datetime-local" name="startsAt" className="form-input" required />
                </label>
                <label className="form-label">
                  Kết thúc (giờ Việt Nam) *
                  <input type="datetime-local" name="endsAt" className="form-input" required />
                </label>
                <label className="form-label">
                  Ghi chú
                  <input name="note" className="form-input" maxLength={500} />
                </label>
              </>
            ) : (
              <>
                {panel.kind === "request" && (
                  <>
                    <InventoryError message={options.error} retry={options.reload} />
                    <label className="form-label">
                      Người nhận thay *
                      <select
                        name="replacementId"
                        key={sourceId}
                        required
                        className="form-input form-select"
                        disabled={!options.data?.length}
                      >
                        <option value="">
                          {options.loading
                            ? "Đang tải…"
                            : options.data?.length
                              ? "Chọn người nhận thay"
                              : "Không có người phù hợp"}
                        </option>
                        {options.data?.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.employeeCode} · {p.fullName}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                {panel.kind === "decision" && (
                  <p>
                    {name(panel.change.requesterId, "Người xin ca")} → {name(panel.change.replacementId, "Người nhận ca")} ·{" "}
                    {panel.change.reason}
                  </p>
                )}
                <label className="form-label">
                  Lý do *
                  <textarea
                    className="form-input"
                    name="reason"
                    required
                    minLength={5}
                    maxLength={500}
                    rows={3}
                  />
                </label>
              </>
            )}
            {message && (
              <p role="alert" className="text-[var(--danger)]">
                {message}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => show()}>
                Quay lại
              </button>
              <button
                className={panel.kind === "cancel" ? "btn btn-danger" : "btn btn-primary"}
                disabled={panel.kind === "request" && !options.data?.length}
              >
                {panel.kind === "create"
                  ? "Tạo ca"
                  : panel.kind === "request"
                    ? "Gửi yêu cầu"
                    : panel.kind === "cancel"
                      ? "Xác nhận hủy ca"
                      : actions[panel.action]}
              </button>
            </div>
          </fieldset>
        </form>
      ) : (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              className={changesTab ? "btn btn-secondary btn-sm" : "btn btn-primary btn-sm"}
              onClick={() => setChangesTab(false)}
            >
              Lịch làm việc
            </button>
            <button
              className={changesTab ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
              onClick={() => setChangesTab(true)}
            >
              Yêu cầu đổi ca
            </button>
            <button className="btn btn-secondary btn-sm last:col-span-full" onClick={refresh}>
              Tải lại
            </button>
            {management && !changesTab && (
              <button
                className="btn btn-primary btn-sm sm:ml-auto"
                disabled={!directory.data || !roster.data}
                onClick={() => {
                  setDestination(branch);
                  show({ kind: "create" });
                }}
              >
                + Tạo ca
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-3 items-end">
            {!changesTab && (
              <label className="form-label">
                31 ngày từ
                <DatePicker
                  wrapperClassName="mt-1"
                  value={day}
                  onChange={(e) => changeDay(e.target.value)}
                />
              </label>
            )}
            {management && (
              <label className="form-label">
                Chi nhánh
                <select
                  className="form-input form-select"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                >
                  <option value="">Tất cả chi nhánh</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <InventoryError message={directory.error} retry={directory.reload} />
          <InventoryError message={roster.error} retry={roster.reload} />
          {!roster.error &&
            (changesTab ? (
              <DataTable<Change>
                stackOnMobile
                key={"changes-" + branch}
                caption="Yêu cầu đổi ca"
                data={changes}
                rowKey={(c) => c.id}
                loading={roster.loading}
                emptyMessage="Chưa có yêu cầu đổi ca."
                columns={[
                  {
                    id: "shift",
                    header: "Ca làm việc",
                    render: (c) => (
                      <>
                        {branchName(c.shift.branchId)}
                        <p>{period(c.shift)}</p>
                      </>
                    ),
                  },
                  {
                    id: "people",
                    header: "Người xin → Người nhận",
                    render: (c) => (
                      <>
                        {name(c.requesterId, "Người xin ca")} → {name(c.replacementId, "Người nhận ca")}
                        <p
                          className="text-xs text-[var(--muted)]"
                          style={{ whiteSpace: "normal", overflowWrap: "anywhere", maxWidth: 280 }}
                        >
                          {c.reason}
                        </p>
                      </>
                    ),
                  },
                  {
                    id: "state",
                    header: "Trạng thái",
                    render: (c) => (
                      <>
                        <Badge
                          variant={pending(c) ? "warning" : c.status === "APPROVED" ? "success" : "gray"}
                        >
                          {changeLabels[c.status]}
                        </Badge>
                        {c.decisionReason && (
                          <p style={{ whiteSpace: "normal", overflowWrap: "anywhere", maxWidth: 240 }}>
                            {c.decisionReason}
                          </p>
                        )}
                      </>
                    ),
                  },
                  {
                    id: "actions",
                    header: "Thao tác",
                    render: (c) => allowed(c).length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {allowed(c).map((action) => (
                          <button
                            key={action}
                            className="btn btn-secondary btn-sm"
                            onClick={() => show({ kind: "decision", change: c, action })}
                          >
                            {actions[action]}
                          </button>
                        ))}
                      </div>
                    ),
                  },
                ]}
              />
            ) : (
              <DataTable<WorkShift>
                stackOnMobile
                key={day + branch}
                caption="Lịch làm việc"
                data={shifts}
                rowKey={(s) => s.id}
                loading={roster.loading}
                emptyMessage="Chưa có lịch trong khoảng này."
                columns={[
                  {
                    id: "time",
                    header: "Thời gian",
                    render: (s) => (
                      <>
                        {period(s)}
                        {s.note && (
                          <p
                            className="text-xs text-[var(--muted)]"
                            style={{ whiteSpace: "normal", overflowWrap: "anywhere", maxWidth: 260 }}
                          >
                            {s.note}
                          </p>
                        )}
                      </>
                    ),
                  },
                  { id: "branch", header: "Chi nhánh", render: (s) => branchName(s.branchId) },
                  ...(management
                    ? [{ id: "user", header: "Nhân viên", render: (s: WorkShift) => name(s.userId) }]
                    : []),
                  {
                    id: "state",
                    header: "Trạng thái",
                    render: (s) => (
                      <Badge
                        variant={
                          s.status === "CANCELLED" ? "danger" : hasPending(changes, s) ? "warning" : "success"
                        }
                      >
                        {s.status === "CANCELLED"
                          ? "Đã hủy"
                          : hasPending(changes, s)
                            ? "Chờ đổi ca"
                            : "Đã xếp lịch"}
                      </Badge>
                    ),
                  },
                  {
                    id: "actions",
                    header: "Thao tác",
                    render: (s) =>
                      future(s) &&
                      !hasPending(changes, s) && (
                        <div className="flex flex-wrap gap-2">
                          {canRequest(s) && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => show({ kind: "request", shift: s })}
                            >
                              Xin đổi ca
                            </button>
                          )}
                          {management && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => show({ kind: "cancel", shift: s })}
                            >
                              Hủy ca
                            </button>
                          )}
                        </div>
                      ),
                  },
                ]}
              />
            ))}
        </div>
      )}
    </Modal>
  );
}

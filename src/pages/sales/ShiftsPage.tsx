import PageFilter, { PageFilterSelect } from "../../components/common/PageFilter";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ApiError, getBackendStaff } from "../../utils/backend-auth";
import {
    can, canVisit, isCashier, scopedBranch, currentStaff,
} from "../../utils/auth";
import { inventoryError, listScopedBranches, listManagedBranches } from "../inventory/inventory-api";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate, inBranchScope, listTerminals, writeOperation, type Terminal } from "../shared/operations-api";
import { canUsePaymentShift, listShifts } from "./payment-api";
import { ShiftPayments, useReconciliation } from "./ShiftPayments";
import ShiftHandoverForm from "./ShiftHandoverForm";
import {
    canReviewHandovers, getTerminalStatus, handoverMode, setTerminalStatus,
    shiftStatus, shiftStatusLabel, terminalStatusLabel,
} from "./cash-handover-api";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import type { DataTableColumn } from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import RowActions from "../../components/common/RowActions";
import { useToast } from "../../components/common/useToast";
import {
    formatCurrency,
    formatDateTime,
    SalesPageHeader,
} from "./sales-support";
import {
    shiftLabel,
    OpenCashShiftForm,
} from "./CashShiftActions";

async function loadShiftSnapshot() {
  const branches = (await (canOperate("branches.manage") ? listManagedBranches() : listScopedBranches())).filter(({ id }) => inBranchScope(id));
  const actor = getBackendStaff();
  const data = await Promise.all(branches.map(async ({ id, code, name }) => {
    const [terminals, shifts] = await Promise.all([
      listTerminals(id),
      listShifts(id),
    ]);
    const grantedId = actor?.assignments.find(a => a.branchId === id && a.terminalId)?.terminalId;
    const branchTerminals = isCashier() && grantedId ? terminals.filter(t => t.id === grantedId) : terminals;
    const terminalStates = await Promise.all(branchTerminals.map(async terminal => ({
      ...terminal, branchCode: code, branchName: name,
      liveStatus: await getTerminalStatus(terminal.id).then(state => state.status, () => undefined),
    })));
    return {
      id,
      code,
      name,
      terminals: terminalStates,
      shifts,
    };
  }));
  return {
    defaultBranch: branches[0]?.code ?? "",
    branches: data.map(({ id, code, name }) => ({ id, code, name })),
    terminals: new Map(data.map(({ code, terminals }) => [code, terminals])),
    allTerminals: data.flatMap(({ terminals }) => terminals),
    shifts: data.flatMap(({ code, shifts }) => shifts.map(row => ({
      ...row, branchCode: code, status: shiftStatus(row),
      staffName: row.openedByName?.trim() || "—",
    }))).sort((left, right) => right.openedAt.localeCompare(left.openedAt)),
  };
}
type CashShift = Awaited<ReturnType<typeof loadShiftSnapshot>>["shifts"][number];
type HandoverFilter = "ALL" | "mine" | CashShift["status"];

export default function ShiftsPage() {
    const toast = useToast();
    const [pageSize, setPageSize] = useState(10);
    const shiftSnapshot = useInventoryQuery(loadShiftSnapshot, undefined, true);
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const [selectedId, setSelectedId] = useState(() => searchParams.get("shiftId") ?? "");
    const handoverPanel = useRef<HTMLDivElement>(null);
    const scrollAfterLoad = useRef(!!selectedId);
    const [posBranchFilter, setPosBranchFilter] = useState(() => scopedBranch() || "ALL");
    const [handoverSearch, setHandoverSearch] = useState("");
    const [handoverBranch, setHandoverBranch] = useState(() => scopedBranch() || "ALL");
    const [handoverStatus, setHandoverStatus] = useState<HandoverFilter>("ALL");
    const [createTerminalOpen, setCreateTerminalOpen] = useState(false);
    const [newTerminalBranchId, setNewTerminalBranchId] = useState("");
    const [newTerminalCode, setNewTerminalCode] = useState("");
    const [terminalBusy, setTerminalBusy] = useState(false);
    const [terminalError, setTerminalError] = useState("");
    const [statusTerminal, setStatusTerminal] = useState<(Terminal & { branchCode: string; branchName: string; liveStatus?: keyof typeof terminalStatusLabel }) | null>(null);
    const [statusReason, setStatusReason] = useState("");
    const reloadSnapshot = shiftSnapshot.reload;

    useEffect(() => {
        if (!location.state?.fromShiftNotification) return;
        setSelectedId("");
        setHandoverSearch("");
        setHandoverBranch(scopedBranch() || "ALL");
        setHandoverStatus("ALL");
        scrollAfterLoad.current = true;
        reloadSnapshot();
    }, [location.key, location.state, reloadSnapshot]);

    const staff = currentStaff();
    const actor = getBackendStaff();
    const canReview = canReviewHandovers(actor);

    const shifts = !staff?.loginRole
        ? []
        : staff.loginRole === "owner"
            ? (shiftSnapshot.data?.shifts ?? [])
            : (
                staff.loginRole === "cashier" ||
                staff.loginRole === "manager"
            ) && staff.branchId
                ? (shiftSnapshot.data?.shifts ?? []).filter(
                    shift => shift.branchCode === staff.branchId,
                )
                : [];

    const isMine = (shift: CashShift) => handoverMode(shift, actor) === "review";
    const unclosedShifts = shifts.filter(shift => shift.status !== "CLOSED");
    const pendingReviews = shifts.filter(isMine);
    const search = handoverSearch.trim().toLocaleLowerCase("vi-VN");
    const handoverFilteredShifts = shifts.filter(shift => {
        if (handoverBranch !== "ALL" && shift.branchCode !== handoverBranch) return false;
        if (handoverStatus === "mine" ? !isMine(shift) : handoverStatus !== "ALL" && shift.status !== handoverStatus) return false;
        if (!search) return true;
        return [shiftLabel(shift), shift.branchCode, shift.terminalCode, shift.staffName, shift.handover?.requesterName]
            .join(" ").toLocaleLowerCase("vi-VN").includes(search);
    });
    const selectedShift = selectedId
        ? handoverFilteredShifts.find(shift => shift.id === selectedId)
        : handoverFilteredShifts.find(isMine)
            ?? handoverFilteredShifts.find(shift => handoverMode(shift, actor) === "sent")
            ?? handoverFilteredShifts.find(shift => shift.status === "OPEN" && shift.lastRejection?.requesterId === actor?.id && !!shift.lastRejection)
            ?? handoverFilteredShifts.find(shift => shift.status !== "CLOSED")
            ?? handoverFilteredShifts[0];

    const reconciliation = useReconciliation(
        selectedShift?.id,
        !!selectedShift && canUsePaymentShift(selectedShift, actor),
    );

    const scrollToHandover = useCallback(() => {
        if (!scrollAfterLoad.current) return;
        scrollAfterLoad.current = false;
        handoverPanel.current?.scrollIntoView({ block: "start" });
    }, []);

    useEffect(() => {
        if (shiftSnapshot.data && !selectedShift) scrollToHandover();
    }, [shiftSnapshot.data, selectedShift, scrollToHandover]);

    function resetFilters(status: HandoverFilter = "ALL") {
        setHandoverSearch("");
        setHandoverBranch(scopedBranch() || "ALL");
        setHandoverStatus(status);
        setSelectedId("");
    }

    function onSaved(message: string, shift?: CashShift) {
        resetFilters();
        if (shift && (!isMine(shift) || pendingReviews.length === 1)) {
            setSelectedId(shift.id);
        }
        scrollAfterLoad.current = !!shift;
        shiftSnapshot.reload();
        reconciliation.reload();
        toast.success(message);
    }

    function showHandover(shift?: CashShift) {
        resetFilters(shift ? "ALL" : "mine");
        if (shift) {
            scrollAfterLoad.current = true;
            setSelectedId(shift.id);
            if (shift.id === selectedShift?.id) scrollToHandover();
        } else {
            reloadHandovers();
        }
    }

    function reloadHandovers() {
        scrollAfterLoad.current = true;
        shiftSnapshot.reload();
    }

    const branchScope = scopedBranch();
    const availableBranches = shiftSnapshot.data?.branches ?? [];
    const targetCounterBranch = branchScope || (posBranchFilter === "ALL" ? "" : posBranchFilter);
    const terminals: Array<Terminal & { branchCode: string; branchName: string; liveStatus?: keyof typeof terminalStatusLabel }> = branchScope
        ? (shiftSnapshot.data?.terminals.get(branchScope) ?? [])
        : posBranchFilter === "ALL"
            ? (shiftSnapshot.data?.allTerminals ?? [])
            : (shiftSnapshot.data?.terminals.get(posBranchFilter) ?? []);
    const totals = reconciliation.data;
    const effectiveExpectedCash = totals?.expectedCashVnd ?? null;
    const cashFromSales = totals ? totals.expectedCashVnd - totals.openingCashVnd : null;
    const columns: readonly DataTableColumn<CashShift>[] = [
        {
            id: "id",
            header: "Mã ca & Quầy",
            render: (shift) => (
                <div>
                    <button
                        type="button"
                        className="text-[var(--primary)] font-semibold hover:underline"
                        title={shift.id}
                        aria-label={`Chọn ca ${shiftLabel(shift)}`}
                        aria-pressed={selectedShift?.id === shift.id}
                        onClick={() => showHandover(shift)}
                    >
                        {shiftLabel(shift)}
                    </button>
                    <div className="text-[11px] text-[var(--muted)]">{shift.branchCode} / {shift.terminalCode}</div>
                </div>
            ),
        },
        {
            id: "staff",
            header: "Nhân viên",
            render: (shift) => (
                <span className="name-ellipsis" title={shift.staffName}>
                    {shift.staffName}
                </span>
            ),
        },
        {
            id: "opened",
            header: "Thời gian ca",
            className: "whitespace-nowrap",
            render: (shift) => (
                <div>
                    <div className="text-xs">Mở: {formatDateTime(shift.openedAt)}</div>
                    <div className="text-[11px] text-[var(--muted)]">
                        Đóng: {shift.closedAt ? formatDateTime(shift.closedAt) : "Chưa đóng"}
                    </div>
                </div>
            ),
        },
        {
            id: "cash",
            header: "Tiền đầu ca",
            render: (shift) => formatCurrency(shift.openingCashVnd),
        },
        {
            id: "status",
            header: "Trạng thái",
            render: (shift) => (
                <Badge variant={
                    shift.status === "OPEN"
                        ? "success"
                        : shift.status === "HANDOVER_PENDING" ? "warning" : "gray"
                }>
                    {isMine(shift) ? "Chờ tôi xác nhận" : shiftStatusLabel[shift.status]}
                </Badge>
            ),
        },
        {
            id: "actions",
            header: "Thao tác",
            className: "text-center w-20",
            render: (shift) => (
                <RowActions
                    label={`Thao tác ca ${shiftLabel(shift)}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                >
                    <button
                        type="button"
                        className="w-full rounded-lg px-2.5 py-2 text-left text-[var(--primary)] hover:bg-[var(--background)]"
                        onClick={() => showHandover(shift)}
                    >
                        {isMine(shift) ? "Xác nhận bàn giao" : "Xem đối soát ca"}
                    </button>
                </RowActions>
            ),
        },
    ];

    return (
        <>
            <SalesPageHeader
                title="Mở, đóng ca và bàn giao"
                breadcrumb="Ca làm việc"
                parent={{ label: "Bán hàng", to: "/sales" }}
                description="Theo dõi quầy, nhân viên, tiền mặt và các nội dung cần bàn giao."
                actions={<>
                    {canVisit("/sales/shifts/operations") && (
                        <Link to="/sales/shifts/operations" className="btn btn-secondary">
                            Vận hành quầy &amp; ca
                        </Link>
                    )}
                    {canReview && shiftSnapshot.data && (
                        <button type="button" className={pendingReviews.length ? "btn btn-primary" : "btn btn-secondary"}
                            onClick={() => showHandover()}>
                            Chờ tôi xác nhận ({pendingReviews.length})
                        </button>
                    )}
                    {can("pos.use") && <Link to="/sales/pos" className="btn btn-secondary">
                        Về POS
                    </Link>}
                </>}
            />

            {shiftSnapshot.error && (
                <div className="card mb-6" role="alert">
                    <p className="text-sm text-red-600">
                        {shiftSnapshot.error}
                    </p>
                    <p className="text-sm text-[var(--muted)] mt-2">
                        Không thể mở hoặc đóng ca cho đến khi tải được dữ liệu.
                    </p>
                    <button type="button" className="btn btn-secondary mt-2" onClick={shiftSnapshot.reload}>Thử lại</button>
                </div>
            )}
            {!isCashier() && (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                        <div className="card p-4">
                            <div className="text-[11px] text-[var(--muted)] font-semibold uppercase tracking-wider">Tổng tiền đầu ca ({scopedBranch() || "Chuỗi"})</div>
                            <div className="text-[22px] font-extrabold text-[var(--text)] mt-1">
                                {formatCurrency(unclosedShifts.reduce((sum, s) => sum + s.openingCashVnd, 0))}
                            </div>
                            <div className="text-[11px] text-[var(--muted)] mt-0.5">{unclosedShifts.length} ca chưa đóng</div>
                        </div>
                        <div className="card p-4">
                            <div className="text-[11px] text-[var(--muted)] font-semibold uppercase tracking-wider">Thu ròng tiền mặt ca chọn</div>
                            <div className="text-[22px] font-extrabold text-[var(--primary)] mt-1">
                                {cashFromSales === null ? "Chưa có số liệu" : formatCurrency(cashFromSales)}
                            </div>
                            <div className="text-[11px] text-[var(--muted)] mt-0.5">Ca {selectedShift ? shiftLabel(selectedShift) : "—"}</div>
                        </div>
                        <div className="card p-4">
                            <div className="text-[11px] text-[var(--muted)] font-semibold uppercase tracking-wider">Tiền chốt ca dự kiến</div>
                            <div className="text-[22px] font-extrabold text-[var(--info)] mt-1">
                                {effectiveExpectedCash === null ? "Chưa có số liệu" : formatCurrency(effectiveExpectedCash)}
                            </div>
                            <div className="text-[11px] text-[var(--muted)] mt-0.5">Đầu ca + thu tiền mặt − hoàn tiền mặt</div>
                        </div>
                        <div className="card p-4">
                            <div className="text-[11px] text-[var(--muted)] font-semibold uppercase tracking-wider">Quầy POS hoạt động</div>
                            <div className="text-[22px] font-extrabold text-[var(--text)] mt-1">
                                {terminals.filter(({ isActive }) => isActive).length} / {terminals.length} quầy
                            </div>
                            <div className="text-[11px] text-[var(--muted)] mt-0.5">
                                {targetCounterBranch ? `Tại ${targetCounterBranch}` : "Toàn chuỗi"}
                            </div>
                        </div>
                    </div>

                    <section className="card mb-6">
                        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
                            <div>
                                <h2 className="card-title">
                                    Quản lý quầy POS {targetCounterBranch ? `tại chi nhánh (${targetCounterBranch})` : "toàn chuỗi"}
                                </h2>
                                <p className="text-xs text-[var(--muted)]">
                                    Theo dõi trạng thái quầy và xem ca đang hoạt động.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {!scopedBranch() && availableBranches.length > 0 && (
                                    <label className="flex items-center gap-2 text-xs font-medium">
                                        <span>Chi nhánh:</span>
                                        <select
                                            aria-label="Lọc quầy POS theo chi nhánh"
                                            className="form-input form-select !w-auto"
                                            value={posBranchFilter}
                                            onChange={(e) => setPosBranchFilter(e.target.value)}
                                        >
                                            <option value="ALL">Tất cả chi nhánh ({availableBranches.length})</option>
                                            {availableBranches.map((b) => (
                                                <option key={b.code} value={b.code}>
                                                    {b.code} · {b.name}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                                {canOperate("terminals.create") && availableBranches.length > 0 && (() => {
                                    const branchWithoutTerminal = availableBranches.find(
                                        (b) => (shiftSnapshot.data?.terminals.get(b.code)?.length ?? 0) === 0,
                                    );
                                    return (
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm"
                                            disabled={!branchWithoutTerminal}
                                            title={!branchWithoutTerminal ? "Mỗi chi nhánh chỉ được tạo tối đa một quầy POS." : undefined}
                                            onClick={() => {
                                                const defaultBr = availableBranches.find(
                                                    (b) => b.code === targetCounterBranch && (shiftSnapshot.data?.terminals.get(b.code)?.length ?? 0) === 0,
                                                ) ?? branchWithoutTerminal ?? availableBranches[0];
                                                setNewTerminalBranchId(defaultBr?.id ?? "");
                                                setNewTerminalCode("");
                                                setTerminalError("");
                                                setCreateTerminalOpen(true);
                                            }}
                                        >
                                            + Thêm quầy POS
                                        </button>
                                    );
                                })()}
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {terminals.length === 0 ? (
                                <p className="text-xs text-[var(--muted)] col-span-full">Chưa có quầy POS trong phạm vi đã chọn.</p>
                            ) : terminals.map((terminal) => {
                                const isDisabled = !terminal.isActive;
                                const activeShift = shifts.find(s => s.terminalId === terminal.id && s.status !== "CLOSED");
                                const canManageThisTerminal = canOperate("terminals.manage") && inBranchScope(terminal.branchId) && terminal.lockVersion !== undefined;
                                const canToggleThisTerminal = canManageThisTerminal && (terminal.isActive ? terminal.liveStatus === "AVAILABLE" : terminal.liveStatus === "INACTIVE");
                                return (
                                    <div key={terminal.id} className="p-3.5 rounded-lg border border-[var(--border)] flex flex-col justify-between gap-3">
                                        <div>
                                            <div className="font-bold text-sm flex items-center gap-2 flex-wrap">
                                                {terminal.code}
                                                <Badge variant={isDisabled ? "gray" : terminal.liveStatus === "HANDOVER_PENDING" ? "warning" : activeShift ? "success" : "info"}>
                                                    {terminal.liveStatus ? terminalStatusLabel[terminal.liveStatus] : "Chưa đọc được trạng thái"}
                                                </Badge>
                                            </div>
                                            <div className="text-xs text-[var(--muted)] mt-0.5">
                                                {terminal.branchCode}{terminal.branchName ? ` · ${terminal.branchName}` : ""}
                                            </div>
                                            {terminal.statusReason && (
                                                <div className="text-[11px] text-[var(--muted)] mt-1 break-words">
                                                    Lý do: {terminal.statusReason}
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {activeShift && <button type="button"
                                                className={isMine(activeShift) ? "btn btn-sm btn-primary" : "btn btn-sm btn-secondary"}
                                                onClick={() => showHandover(activeShift)}>
                                                {isMine(activeShift) ? "Duyệt bàn giao" : "Xem ca"}
                                            </button>}
                                            {canManageThisTerminal && (
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-secondary"
                                                    disabled={!canToggleThisTerminal}
                                                    title={!canToggleThisTerminal && terminal.isActive ? "Đóng ca và hoàn tất bàn giao trước khi tạm ngưng." : undefined}
                                                    onClick={() => {
                                                        setStatusTerminal(terminal);
                                                        setStatusReason("");
                                                        setTerminalError("");
                                                    }}
                                                >
                                                    {terminal.isActive ? "Tạm ngưng" : "Kích hoạt lại"}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                </>
            )}

            {staff?.loginRole === "owner" && <div className="card mb-6">Việc mở ca, kiểm đếm và ký chốt ca chỉ thực hiện tại chi nhánh. Chủ chuỗi xem biên bản và hậu kiểm tại <Link to="/stores/shift-reconciliation" className="text-[var(--primary)]">Đối soát ca</Link>.</div>}
            {!shiftSnapshot.error && <OpenCashShiftForm key={`open:${staff?.staffId}:${branchScope}`} onSaved={onSaved}
                onConflict={shiftSnapshot.reload} terminals={terminals} />}

            <section className="card mb-6">
                <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
                    <h2 className="card-title">Danh sách ca</h2>
                    <label className="flex items-center gap-2 text-sm">Số dòng mỗi trang
                        <select className="form-input form-select !w-auto" value={pageSize} onChange={e => setPageSize(Number(e.target.value))}>
                            {[5, 10, 20].map(size => <option key={size} value={size}>{size}</option>)}
                        </select>
                    </label>
                </div>
                <DataTable<CashShift>
                    key={`${pageSize}-${shifts.length}`}
                    pagination
                    pageSize={pageSize}
                    columns={columns}
                    data={shifts}
                    rowKey={(shift) => shift.id}
                    caption="Danh sách ca làm việc"
                />
            </section>

            <div ref={handoverPanel} className="scroll-mt-24">
                {!shiftSnapshot.error && (
                    <PageFilter
                        label="Chọn ca để xem và bàn giao"
                        header={<h2 className="card-title mb-3">{handoverStatus === "mine" ? `Chờ tôi xác nhận (${pendingReviews.length})` : "Chọn ca bàn giao"}</h2>}
                    >
                        <div>
                            <label className="form-label" htmlFor="shift-handover-search">
                                Tìm nhanh ca
                            </label>
                            <input
                                id="shift-handover-search"
                                type="search"
                                className="form-input"
                                placeholder="Mã ca, quầy, nhân viên"
                                value={handoverSearch}
                                onChange={(e) => { setHandoverSearch(e.target.value); setSelectedId(""); }}
                            />
                        </div>
                        {!scopedBranch() && availableBranches.length > 0 && (
                            <div>
                                <label className="form-label" htmlFor="shift-handover-branch">
                                    Chi nhánh
                                </label>
                                <PageFilterSelect
                                    id="shift-handover-branch"
                                    value={handoverBranch}
                                    onChange={(e) => { setHandoverBranch(e.target.value); setSelectedId(""); }}
                                >
                                    <option value="ALL">Tất cả chi nhánh</option>
                                    {availableBranches.map((b) => (
                                        <option key={b.code} value={b.code}>
                                            {b.code} · {b.name}
                                        </option>
                                    ))}
                                </PageFilterSelect>
                            </div>
                        )}
                        <div>
                            <label className="form-label" htmlFor="shift-handover-status">
                                Trạng thái ca
                            </label>
                            <PageFilterSelect
                                id="shift-handover-status"
                                value={handoverStatus}
                                onChange={(e) => { setHandoverStatus(e.target.value as HandoverFilter); setSelectedId(""); }}
                            >
                                <option value="ALL">Tất cả</option>
                                {canReview && <option value="mine">Chờ tôi xác nhận</option>}
                                <option value="OPEN">Đang mở</option>
                                <option value="HANDOVER_PENDING">Chờ quản lý duyệt</option>
                                <option value="CLOSED">Đã đóng</option>
                            </PageFilterSelect>
                        </div>
                        <div>
                            <label className="form-label" htmlFor="selected-shift">
                                Ca đang xem ({handoverFilteredShifts.length})
                            </label>
                            <PageFilterSelect
                                id="selected-shift"
                                value={selectedShift?.id ?? ""}
                                disabled={handoverFilteredShifts.length === 0}
                                onChange={event => setSelectedId(event.target.value)}
                            >
                                {handoverFilteredShifts.length === 0 ? (
                                    <option value="">Không có ca khớp bộ lọc</option>
                                ) : (
                                    <>
                                        {!selectedShift && (
                                            <option value="">Chọn ca từ kết quả lọc ({handoverFilteredShifts.length})</option>
                                        )}
                                        {handoverFilteredShifts.map(shift => (
                                            <option key={shift.id} value={shift.id}>
                                                {shift.terminalCode} · {shiftLabel(shift)} · {shift.branchCode} · {shift.staffName} ·{" "}
                                                {isMine(shift) ? "Chờ tôi xác nhận" : shiftStatusLabel[shift.status]}
                                            </option>
                                        ))}
                                    </>
                                )}
                            </PageFilterSelect>
                        </div>
                        <div className="page-filter-actions">
                            <button type="button" className="btn btn-secondary" onClick={reloadHandovers}>
                                Tải lại
                            </button>
                            <button type="button" className="btn btn-secondary" onClick={() => resetFilters()}>Xóa lọc</button>
                        </div>
                    </PageFilter>
                )}

                {!shiftSnapshot.error && !selectedShift && (selectedId || shiftSnapshot.data) && (
                    <p role="status">{selectedId
                        ? "Không tìm thấy biên bản ca trong phạm vi của bạn."
                        : handoverStatus === "mine" && !pendingReviews.length
                            ? "Không có yêu cầu bàn giao chờ bạn xác nhận."
                            : "Không có ca khớp bộ lọc."}</p>
                )}
                {!shiftSnapshot.error && selectedShift && (
                    <section className="card">
                        <ShiftHandoverForm key={`${location.key}:${selectedShift.id}`} shiftId={selectedShift.id}
                            showTitle onReady={scrollToHandover} onSaved={message => onSaved(message, selectedShift)}
                            onConflict={() => { reloadSnapshot(); reconciliation.reload(); }}>
                            {canOperate("payments.read") && <ShiftPayments query={reconciliation} />}
                        </ShiftHandoverForm>
                    </section>
                )}
            </div>

            {createTerminalOpen && (
                <Modal isOpen title="Thêm quầy POS" onClose={() => !terminalBusy && setCreateTerminalOpen(false)}>
                    <form
                        className="space-y-3"
                        onSubmit={async (event: FormEvent) => {
                            event.preventDefault();
                            if (terminalBusy) return;
                            const code = newTerminalCode.trim().toUpperCase();
                            if (!newTerminalBranchId || !/^[A-Z0-9_-]{1,40}$/.test(code)) {
                                setTerminalError("Chọn chi nhánh và nhập mã quầy hợp lệ (A–Z, 0–9, _, -).");
                                return;
                            }
                            setTerminalBusy(true);
                            setTerminalError("");
                            try {
                                await writeOperation("/pos-terminals", "POST", { branchId: newTerminalBranchId, code });
                                toast.success(`Đã tạo quầy ${code}.`);
                                setCreateTerminalOpen(false);
                                shiftSnapshot.reload();
                            } catch (error) {
                                setTerminalError(inventoryError(error));
                                if (error instanceof ApiError && [403, 404, 409].includes(error.status)) {
                                    shiftSnapshot.reload();
                                }
                            } finally {
                                setTerminalBusy(false);
                            }
                        }}
                    >
                        <fieldset className="space-y-3" disabled={terminalBusy}>
                            <label className="form-label">
                                Chi nhánh *
                                <select
                                    className="form-input form-select mt-1"
                                    value={newTerminalBranchId}
                                    onChange={(e) => setNewTerminalBranchId(e.target.value)}
                                    required
                                >
                                    {availableBranches.map((b) => (
                                        <option key={b.id} value={b.id}>{b.code} · {b.name}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="form-label">
                                Mã quầy POS *
                                <input
                                    className="form-input mt-1"
                                    maxLength={40}
                                    placeholder="VD: POS-01"
                                    value={newTerminalCode}
                                    onChange={(e) => setNewTerminalCode(e.target.value)}
                                    required
                                />
                            </label>
                            {terminalError && <p role="alert" className="text-xs text-[var(--danger)]">{terminalError}</p>}
                        </fieldset>
                        <div className="flex justify-end gap-2 pt-2">
                            <button type="button" className="btn btn-secondary" disabled={terminalBusy} onClick={() => setCreateTerminalOpen(false)}>Hủy</button>
                            <button type="submit" className="btn btn-primary" disabled={terminalBusy}>{terminalBusy ? "Đang tạo…" : "Tạo quầy"}</button>
                        </div>
                    </form>
                </Modal>
            )}

            {statusTerminal && (
                <Modal
                    isOpen
                    title={`${statusTerminal.isActive ? "Tạm ngưng" : "Kích hoạt lại"} quầy ${statusTerminal.code}`}
                    onClose={() => !terminalBusy && setStatusTerminal(null)}
                >
                    <form
                        className="space-y-3"
                        onSubmit={async (event: FormEvent) => {
                            event.preventDefault();
                            if (terminalBusy) return;
                            const reason = statusReason.trim();
                            if (reason.length < 3 || reason.length > 300) {
                                setTerminalError("Nhập lý do từ 3 đến 300 ký tự.");
                                return;
                            }
                            setTerminalBusy(true);
                            setTerminalError("");
                            try {
                                await setTerminalStatus(statusTerminal, reason);
                                toast.success(statusTerminal.isActive ? `Đã tạm ngưng quầy ${statusTerminal.code}.` : `Đã kích hoạt lại quầy ${statusTerminal.code}.`);
                                setStatusTerminal(null);
                                shiftSnapshot.reload();
                            } catch (error) {
                                setTerminalError(inventoryError(error));
                                if (error instanceof ApiError && [403, 404, 409].includes(error.status)) {
                                    shiftSnapshot.reload();
                                }
                            } finally {
                                setTerminalBusy(false);
                            }
                        }}
                    >
                        <fieldset className="space-y-3" disabled={terminalBusy}>
                            <p className="text-xs text-[var(--muted)]">
                                Chi nhánh: <strong>{statusTerminal.branchCode}</strong>
                                {statusTerminal.branchName ? ` · ${statusTerminal.branchName}` : ""}
                            </p>
                            <label className="form-label">
                                Lý do {statusTerminal.isActive ? "tạm ngưng" : "kích hoạt lại"} *
                                <textarea
                                    className="form-input mt-1"
                                    rows={3}
                                    minLength={3}
                                    maxLength={300}
                                    required
                                    value={statusReason}
                                    onChange={(e) => setStatusReason(e.target.value)}
                                    placeholder="Nhập lý do (3–300 ký tự)..."
                                />
                            </label>
                            {terminalError && <p role="alert" className="text-xs text-[var(--danger)]">{terminalError}</p>}
                        </fieldset>
                        <div className="flex justify-end gap-2 pt-2">
                            <button type="button" className="btn btn-secondary" disabled={terminalBusy} onClick={() => setStatusTerminal(null)}>Hủy</button>
                            <button type="submit" className="btn btn-primary" disabled={terminalBusy}>{terminalBusy ? "Đang lưu…" : "Xác nhận"}</button>
                        </div>
                    </form>
                </Modal>
            )}

        </>
    );
}

import PageFilter, { PageFilterSelect } from "../../components/common/PageFilter";
import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getBackendStaff } from "../../utils/backend-auth";
import {
    can, isCashier, scopedBranch, currentStaff,
} from "../../utils/auth";
import { listScopedBranches, listManagedBranches } from "../inventory/inventory-api";
import { branchTerminal } from "../../utils/branch-terminal";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate, inBranchScope, listShiftTerminals, loadStaffNames, readOperation, type Terminal } from "../shared/operations-api";
import { canReconcileTerminal, listShifts, type ShiftRecord } from "./payment-api";
import { useReconciliation } from "./ShiftPayments";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import type { DataTableColumn } from "../../components/common/DataTable";
import { useToast } from "../../components/common/useToast";
import {
    formatCurrency,
    formatDateTime,
    SalesPageHeader,
} from "./sales-support";
import { loadCashShifts } from "../shared/cash-shifts-store";
import type { CashShift } from "../shared/cash-shifts-store";
import {
    CashShiftHandover,
    shiftLabel,
    OpenCashShiftForm,
} from "./CashShiftActions";

export {
    loadCashShifts,
    STORAGE_SHIFTS,
} from "../shared/cash-shifts-store";
export type { CashShift } from "../shared/cash-shifts-store";

async function loadShiftSnapshot() {
  const branches = (await (canOperate("branches.manage") ? listManagedBranches() : listScopedBranches())).filter(({ id }) => inBranchScope(id));
  const actor = getBackendStaff();
  const data = await Promise.all(branches.map(async ({ id, code, name }) => {
    const [terminals, shifts] = await Promise.all([
      listShiftTerminals(id),
      listShifts(id),
    ]);
    const assignedPrimary = branchTerminal(id, terminals, actor?.assignments.find(a => a.branchId === id && a.terminalId)?.terminalId);
    const branchTerminals = isCashier() ? (assignedPrimary ? [assignedPrimary] : []) : terminals;
    return {
      code,
      name,
      terminals: branchTerminals.map((t) => ({ ...t, branchCode: code, branchName: name })),
      shifts: shifts.filter(row => canReconcileTerminal(row.terminalId)),
    };
  }));
  const names = await loadStaffNames(data.flatMap(({ shifts }) => shifts.map(row => row.openedById)));
  return {
    defaultBranch: branches[0]?.code ?? "",
    branches: data.map(({ code, name }) => ({ code, name })),
    terminals: new Map(data.map(({ code, terminals }) => [code, terminals])),
    allTerminals: data.flatMap(({ terminals }) => terminals),
    shifts: data.flatMap(({ code, shifts }) => shifts.map((row): CashShift => ({
      id: row.id, branchId: code, counterId: row.terminalCode, counterName: row.terminalCode,
      openedByStaffId: row.openedById, staffName: names.get(row.openedById) ?? "Chưa rõ tên",
      openedAt: row.openedAt, closedAt: row.closedAt, openingCash: row.openingCashVnd, expectedCash: null,
      countedCash: row.closingCashVnd, recipientId: null, handoverNote: row.note ?? "", pendingOrders: [],
      status: row.closedAt ? "closed" : "open",
    }))).sort((left, right) => right.openedAt.localeCompare(left.openedAt)),
  };
}
export default function ShiftsPage() {
    const toast = useToast();
    const [pageSize, setPageSize] = useState(10);
    const live = getBackendStaff() !== null;
    const query = useInventoryQuery(loadShiftSnapshot);
    const shiftSnapshot = live ? query : {
        ...query,
        data: {
            defaultBranch: "",
            branches: [] as Array<{ code: string; name: string }>,
            shifts: loadCashShifts(),
            terminals: new Map<string, Array<Terminal & { branchCode: string; branchName: string }>>(),
            allTerminals: [] as Array<Terminal & { branchCode: string; branchName: string }>,
        },
        error: "",
    };
    const [searchParams] = useSearchParams();
    const [selectedId, setSelectedId] = useState(() => searchParams.get("shiftId") ?? "");
    const [revision, setRevision] = useState(0);
    const [posBranchFilter, setPosBranchFilter] = useState(() => scopedBranch() || "ALL");
    const [handoverSearch, setHandoverSearch] = useState("");
    const [handoverBranch, setHandoverBranch] = useState(() => scopedBranch() || "ALL");
    const [handoverStatus, setHandoverStatus] = useState<"ALL" | "open" | "closing-requested" | "closed">("ALL");

    const staff = currentStaff();

    const shifts = !staff?.loginRole
        ? []
        : staff.loginRole === "owner"
            ? (shiftSnapshot.data?.shifts ?? [])
            : (
                staff.loginRole === "cashier" ||
                staff.loginRole === "manager"
            ) && staff.branchId
                ? (shiftSnapshot.data?.shifts ?? []).filter(
                    shift => shift.branchId === staff.branchId,
                )
                : [];

    const selectedShift = selectedId
        ? shifts.find(shift => shift.id === selectedId)
        : shifts[0];

    const loadSummary = useCallback(() => selectedShift && canOperate("shifts.summary")
        ? readOperation<ShiftRecord>("/cash-shifts/" + selectedShift.id + "/summary") : Promise.resolve(null), [selectedShift?.id]);
    const summary = useInventoryQuery(loadSummary);
    const reconciliation = useReconciliation(live ? selectedShift?.id : undefined);

    function refresh() {
        shiftSnapshot.reload();
        summary.reload();
        setRevision(current => current + 1);
    }
    function onSaved(message: string) {
        refresh();
        toast.success(message);
    }

    function selectShift(id: string) {
        setSelectedId(id);
        setRevision(current => current + 1);
    }

    const branchScope = scopedBranch();
    const availableBranches = shiftSnapshot.data?.branches ?? [];
    const targetCounterBranch = branchScope || (posBranchFilter === "ALL" ? "" : posBranchFilter);
    const terminals: Array<Terminal & { branchCode: string; branchName: string }> = branchScope
        ? (shiftSnapshot.data?.terminals.get(branchScope) ?? [])
        : posBranchFilter === "ALL"
            ? (shiftSnapshot.data?.allTerminals ?? [])
            : (shiftSnapshot.data?.terminals.get(posBranchFilter) ?? []);
    const handoverFilteredShifts = shifts.filter((shift) => {
        if (handoverBranch !== "ALL" && shift.branchId !== handoverBranch) return false;
        if (handoverStatus !== "ALL" && shift.status !== handoverStatus) return false;
        const q = handoverSearch.trim().toLocaleLowerCase("vi-VN");
        if (!q) return true;
        return `${shiftLabel(shift)} ${shift.branchId} ${shift.counterName} ${shift.staffName}`.toLocaleLowerCase("vi-VN").includes(q);
    });
    const totals = reconciliation.data;
    const effectiveExpectedCash = totals?.expectedCashVnd ?? null;
    const cashFromSales = totals ? totals.expectedCashVnd - totals.openingCashVnd : null;
    const columns: readonly DataTableColumn<CashShift>[] = [
        {
            id: "id",
            header: "Mã ca",
            render: (shift) => (
                <button
                    type="button"
                    className="text-[var(--primary)] font-semibold"
                    title={shift.id}
                    aria-label={`Chọn ca ${shiftLabel(shift)}`}
                    aria-pressed={selectedShift?.id === shift.id}
                    onClick={() => selectShift(shift.id)}
                >
                    {shiftLabel(shift)}
                </button>
            ),
        },
        {
            id: "counter",
            header: "Chi nhánh / Quầy",
            render: (shift) => `${shift.branchId} / ${shift.counterName}`,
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
            header: "Mở ca",
            className: "whitespace-nowrap",
            render: (shift) => formatDateTime(shift.openedAt),
        },
        {
            id: "closed",
            header: "Đóng ca",
            render: (shift) => shift.closedAt
                ? formatDateTime(shift.closedAt)
                : "Chưa đóng",
        },
        {
            id: "cash",
            header: "Tiền đầu ca",
            render: (shift) => formatCurrency(shift.openingCash),
        },
        {
            id: "status",
            header: "Trạng thái",
            render: (shift) => (
                <Badge variant={
                    shift.status === "open"
                        ? "success"
                        : shift.status === "closing-requested" ? "warning" : "gray"
                }>
                    {shift.status === "open"
                        ? "Đang mở"
                        : shift.status === "closing-requested"
                            ? "Chờ xử lý đóng ca"
                            : "Đã đóng"}
                </Badge>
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
                actions={
                    can("pos.use") && <Link to="/sales/pos" className="btn btn-secondary">
                        Về POS
                    </Link>
                }
            />

            {shiftSnapshot.error && (
                <div className="card mb-6" role="alert">
                    <p className="text-sm text-red-600">
                        {shiftSnapshot.error}
                    </p>
                    <p className="text-sm text-[var(--muted)] mt-2">
                        Không thể mở hoặc đóng ca cho đến khi dữ liệu được kiểm tra.
                        Không xóa dữ liệu ca nếu chưa sao lưu.
                    </p>
                </div>
            )}
            {!isCashier() && (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                        <div className="card p-4">
                            <div className="text-[11px] text-[var(--muted)] font-semibold uppercase tracking-wider">Tổng tiền đầu ca ({scopedBranch() || "Chuỗi"})</div>
                            <div className="text-[22px] font-extrabold text-[var(--text)] mt-1">
                                {formatCurrency(shifts.reduce((sum, s) => sum + s.openingCash, 0))}
                            </div>
                            <div className="text-[11px] text-[var(--muted)] mt-0.5">{shifts.filter(s => s.status === "open").length} ca đang mở</div>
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
                                    {scopedBranch()
                                        ? "Bật/tắt trạng thái vận hành các quầy thu ngân thuộc chi nhánh quản lý."
                                        : "Theo dõi trạng thái quầy thu ngân của từng chi nhánh hoặc toàn chuỗi."}
                                </p>
                            </div>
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
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {terminals.length === 0 ? (
                                <p className="text-xs text-[var(--muted)] col-span-full">Chưa có quầy POS trong phạm vi đã chọn.</p>
                            ) : terminals.map((terminal) => {
                                const isDisabled = !terminal.isActive;
                                const activeShift = shifts.find(s => s.branchId === terminal.branchCode && s.counterId === terminal.code && s.status !== "closed");
                                return (
                                    <div key={terminal.id} className="p-3.5 rounded-lg border border-[var(--border)] flex items-center justify-between gap-3">
                                        <div>
                                            <div className="font-bold text-sm flex items-center gap-2 flex-wrap">
                                                {terminal.code}
                                                <Badge variant={isDisabled ? "gray" : activeShift ? "success" : "info"}>
                                                    {isDisabled ? "Tạm ngưng" : activeShift ? `Đang mở (${shiftLabel(activeShift)})` : "Sẵn sàng"}
                                                </Badge>
                                            </div>
                                            <div className="text-xs text-[var(--muted)] mt-0.5">
                                                {terminal.branchCode}{terminal.branchName ? ` · ${terminal.branchName}` : ""}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className={"btn btn-sm " + (isDisabled ? "btn-primary" : "btn-secondary")}
                                            onClick={() => toast.warning("Chưa hỗ trợ thay đổi trạng thái quầy.")}
                                        >
                                            {isDisabled ? "Kích hoạt" : "Tạm ngưng"}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                </>
            )}

            {staff?.loginRole === "owner" && <div className="card mb-6">Việc mở ca, kiểm đếm và ký chốt ca chỉ thực hiện tại chi nhánh. Chủ chuỗi xem biên bản và hậu kiểm tại <Link to="/stores/shift-reconciliation" className="text-[var(--primary)]">Đối soát ca</Link>.</div>}
            {!shiftSnapshot.error && <OpenCashShiftForm key={`open:${staff?.staffId}`} onSaved={onSaved} terminals={terminals} />}

            <section className="card mb-6">
                <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
                    <h2 className="card-title">Danh sách ca</h2>
                    <label className="flex items-center gap-2 text-sm">Số dòng mỗi trang
                        <select className="form-input form-select !w-auto" value={pageSize} onChange={e => setPageSize(Number(e.target.value))}>
                            {[1, 5, 10, 20].map(size => <option key={size} value={size}>{size}</option>)}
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

            {!shiftSnapshot.error && (
                <PageFilter
                    label="Chọn ca để xem và bàn giao"
                    header={<h2 className="card-title mb-3">Tìm &amp; chọn ca để xem biên bản bàn giao</h2>}
                    onClear={() => {
                        setHandoverSearch("");
                        setHandoverBranch(scopedBranch() || "ALL");
                        setHandoverStatus("ALL");
                    }}
                >
                    <div>
                        <label className="form-label" htmlFor="shift-handover-search">
                            Tìm nhanh ca
                        </label>
                        <input
                            id="shift-handover-search"
                            type="search"
                            className="form-input"
                            placeholder="Mã ca, quầy POS, tên nhân viên..."
                            value={handoverSearch}
                            onChange={(e) => setHandoverSearch(e.target.value)}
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
                                onChange={(e) => setHandoverBranch(e.target.value)}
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
                            onChange={(e) => setHandoverStatus(e.target.value as typeof handoverStatus)}
                        >
                            <option value="ALL">Tất cả</option>
                            <option value="open">Đang mở</option>
                            <option value="closing-requested">Chờ quản lý duyệt</option>
                            <option value="closed">Đã đóng</option>
                        </PageFilterSelect>
                    </div>
                    <div>
                        <label className="form-label" htmlFor="selected-shift">
                            Ca đang xem ({handoverFilteredShifts.length})
                        </label>
                        <PageFilterSelect
                            id="selected-shift"
                            value={handoverFilteredShifts.some((s) => s.id === selectedShift?.id) ? (selectedShift?.id ?? "") : ""}
                            disabled={handoverFilteredShifts.length === 0}
                            onChange={event => selectShift(event.target.value)}
                        >
                            {handoverFilteredShifts.length === 0 ? (
                                <option value="">Không có ca khớp bộ lọc</option>
                            ) : (
                                <>
                                    {!handoverFilteredShifts.some((s) => s.id === selectedShift?.id) && (
                                        <option value="">Chọn ca từ kết quả lọc ({handoverFilteredShifts.length})</option>
                                    )}
                                    {handoverFilteredShifts.map(shift => (
                                        <option key={shift.id} value={shift.id}>
                                            {shiftLabel(shift)} · {shift.branchId} · {shift.staffName} ·{" "}
                                            {shift.status === "open"
                                                ? "Đang mở"
                                                : shift.status === "closing-requested"
                                                    ? "Chờ duyệt"
                                                    : "Đã đóng"}
                                        </option>
                                    ))}
                                </>
                            )}
                        </PageFilterSelect>
                    </div>
                    <div className="page-filter-actions">
                        <button type="button" className="btn btn-secondary" onClick={refresh}>
                            Tải lại dữ liệu
                        </button>
                    </div>
                </PageFilter>
            )}

            {!shiftSnapshot.error && selectedId && !selectedShift && (
                <p role="status">Không tìm thấy biên bản ca trong phạm vi của bạn.</p>
            )}
            {!shiftSnapshot.error && selectedShift && (
                <CashShiftHandover
                    key={`${staff?.staffId ?? "guest"}:${selectedShift.id}:${revision}`}
                    shift={{
                        ...selectedShift, expectedCash: effectiveExpectedCash,
                        ...(summary.data?.id === selectedShift.id && {
                            openingCash: summary.data.openingCashVnd, countedCash: summary.data.closingCashVnd,
                            handoverNote: summary.data.note ?? "",
                        }),
                    }}
                    reconciliation={live && canOperate("payments.read") ? reconciliation : undefined}
                    onSaved={onSaved}
                />
            )}

        </>
    );
}

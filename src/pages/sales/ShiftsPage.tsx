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
  const data = await Promise.all(branches.map(async ({ id, code }) => {
    const [terminals, shifts] = await Promise.all([
      listShiftTerminals(id),
      listShifts(id),
    ]);
    const primary = branchTerminal(id, terminals, getBackendStaff()?.assignments.find(a => a.branchId === id && a.terminalId)?.terminalId);
    return { code, terminals: primary ? [primary] : [], shifts: shifts.filter(row => canReconcileTerminal(row.terminalId)) };
  }));
  const names = await loadStaffNames(data.flatMap(({ shifts }) => shifts.map(row => row.openedById)));
  return {
    terminals: new Map(data.map(({ code, terminals }) => [code, terminals])),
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
        data: { shifts: loadCashShifts(), terminals: new Map<string, Terminal[]>() },
        error: "",
    };
    const [searchParams] = useSearchParams();
    const [selectedId, setSelectedId] = useState(() => searchParams.get("shiftId") ?? "");
    const [revision, setRevision] = useState(0);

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

    const targetCounterBranch = scopedBranch() || selectedShift?.branchId || "CN01";
    const terminals: Terminal[] = shiftSnapshot.data?.terminals.get(targetCounterBranch) ?? [];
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
                            <div className="text-[11px] text-[var(--muted)] mt-0.5">Tại {scopedBranch() || selectedShift?.branchId || "CN01"}</div>
                        </div>
                    </div>

                    <section className="card mb-6">
                        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                            <div>
                                <h2 className="card-title">Quản lý quầy POS tại chi nhánh ({scopedBranch() || selectedShift?.branchId || "CN01"})</h2>
                                <p className="text-xs text-[var(--muted)]">Bật/tắt trạng thái vận hành các quầy thu ngân thuộc chi nhánh quản lý.</p>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {terminals.map((terminal) => ({ id: terminal.code, name: terminal.code, desc: targetCounterBranch, isActive: terminal.isActive })).map((counter) => {
                                const isDisabled = !counter.isActive;
                                const activeShift = shifts.find(s => s.branchId === targetCounterBranch && s.counterId === counter.id && s.status !== "closed");
                                return (
                                    <div key={counter.id} className="p-3.5 rounded-lg border border-[var(--border)] flex items-center justify-between gap-3">
                                        <div>
                                            <div className="font-bold text-sm flex items-center gap-2">
                                                {counter.name}
                                                <Badge variant={isDisabled ? "gray" : activeShift ? "success" : "info"}>
                                                    {isDisabled ? "Tạm ngưng" : activeShift ? `Đang mở (${shiftLabel(activeShift)})` : "Sẵn sàng"}
                                                </Badge>
                                            </div>
                                            <div className="text-xs text-[var(--muted)] mt-0.5">{counter.desc}</div>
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
                <PageFilter label="Chọn ca để xem và bàn giao">
                    <div>
                    <label
                        className="form-label"
                        htmlFor="selected-shift"
                    >
                        Chọn ca để xem và bàn giao
                    </label>

                    <PageFilterSelect
                        id="selected-shift"
                        value={selectedShift?.id ?? ""}
                        disabled={shifts.length === 0}
                        onChange={event => selectShift(event.target.value)}
                    >
                        {shifts.length === 0 && (
                            <option value="">Chưa có ca</option>
                        )}

                        {shifts.map(shift => (
                            <option key={shift.id} value={shift.id}>
                                {shiftLabel(shift)}
                                {" · "}{shift.branchId}
                                {" · "}
                                {shift.status === "open"
                                    ? "Đang mở"
                                    : shift.status === "closing-requested"
                                        ? "Chờ quản lý duyệt"
                                        : "Đã đóng"}
                            </option>
                        ))}
                    </PageFilterSelect>
                    </div>
                    <div className="page-filter-actions">

                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={refresh}
                    >
                        Tải lại dữ liệu
                    </button>

                    <p className="text-xs text-[var(--muted)] mt-2">
                        Tải lại sẽ xóa phần kiểm kê chưa gửi.
                    </p>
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

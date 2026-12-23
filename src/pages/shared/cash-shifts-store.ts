import { isCashShiftAudit, type CashShiftAudit } from "./cash-shift-rules";
import { normalizeCounterId, counterLabel } from "../../utils/counters";
type ShiftStatus = "open" | "closing-requested" | "closed";

export interface CashShift {
    audit?: CashShiftAudit;
    id: string;
    branchId: string;
    counterId: string;
    counterName: string;
    openedByStaffId?: string;
    closeRequestedByStaffId?: string;
    staffName: string;
    openedAt: string;
    closedAt: string | null;
    openingCash: number;
    expectedCash: number | null;
    countedCash: number | null;
    recipientId: string | null;
    handoverNote: string;
    pendingOrders: readonly string[];
    status: ShiftStatus;
}

export const STORAGE_SHIFTS = "miltyway_shifts_v1";

function isCashAmount(value: unknown): value is number {
    return (
        typeof value === "number" &&
        Number.isSafeInteger(value) &&
        value >= 0
    );
}

function isNullableCash(value: unknown): value is number | null {
    return value === null || isCashAmount(value);
}

function isCashShift(value: unknown): value is CashShift {
    if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value)
    ) {
        return false;
    }

    const shift = value as Record<string, unknown>;

    return (
        typeof shift.id === "string" &&
        Boolean(shift.id.trim()) &&
        typeof shift.branchId === "string" &&
        Boolean(shift.branchId.trim()) &&
        typeof shift.counterId === "string" &&
        Boolean(shift.counterId.trim()) &&
        typeof shift.counterName === "string" &&
        typeof shift.staffName === "string" &&
        typeof shift.openedAt === "string" &&
        Number.isFinite(Date.parse(shift.openedAt)) &&
        (
            shift.closedAt === null ||
            (
                typeof shift.closedAt === "string" &&
                Number.isFinite(Date.parse(shift.closedAt))
            )
        ) &&
        isCashAmount(shift.openingCash) &&
        isNullableCash(shift.expectedCash) &&
        isNullableCash(shift.countedCash) &&
        (
            shift.recipientId === null ||
            typeof shift.recipientId === "string"
        ) &&
        typeof shift.handoverNote === "string" &&
        Array.isArray(shift.pendingOrders) &&
        shift.pendingOrders.every(item => typeof item === "string") &&
        (
            shift.status === "open" ||
            shift.status === "closing-requested" ||
            shift.status === "closed"
        ) &&
        (
            shift.openedByStaffId === undefined ||
            typeof shift.openedByStaffId === "string"
        ) &&
        (
            shift.closeRequestedByStaffId === undefined ||
            typeof shift.closeRequestedByStaffId === "string"
        ) && (shift.audit === undefined || isCashShiftAudit(shift.audit))
    );
}

export function loadCashShifts(): CashShift[] {
    const raw = localStorage.getItem(STORAGE_SHIFTS);

    const parsed: unknown =
        raw === null ? [] : JSON.parse(raw);

    if (
        !Array.isArray(parsed) ||
        !parsed.every(isCashShift)
    ) {
        throw new Error(
            "Dữ liệu ca không hợp lệ. Không thể xác nhận trạng thái ca.",
        );
    }

    const ids = new Set<string>();

    return parsed.map(shift => {
        if (ids.has(shift.id)) {
            throw new Error(`Dữ liệu ca bị trùng mã ${shift.id}.`);
        }

        ids.add(shift.id);

        const counterId = normalizeCounterId(shift.counterId);

        return {
            ...shift,
            counterId,
            counterName: counterLabel(counterId),
            pendingOrders: [...shift.pendingOrders],
        };
    });
}

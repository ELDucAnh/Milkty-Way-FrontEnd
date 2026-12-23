export type PreparationStatus = "waiting" | "preparing" | "ready";

export type PreparationChannel = "counter" | "takeaway" | "online";

export interface PreparationOrder {
    id: string;
    branchId: string;
    channel: PreparationChannel;
    receivedAt: string;
    waitingMinutes: number;
    itemSummary: string;
    optionSummary: string | null;
    note: string;
    status: PreparationStatus;
}

export interface PreparationFilters {
    branchId: string;
    status: PreparationStatus | "";
}

export function isPreparationStatus(
    value: string,
): value is PreparationStatus {
    return (
        value === "waiting" ||
        value === "preparing" ||
        value === "ready"
    );
}
import { purchaseRights, validQty } from "../purchases/purchase-api";
import { vietnamToday } from "../reports/report-api";
import { writeOperation } from "../shared/operations-api";
import { getSettings, listWarehouses, type Lot } from "./stock-api";
import { availableLotQuantity, milli, readFlow, saveFlow, transition, workflowRows } from "./workflow-api";

export type SheetLot = Omit<Lot, "quantity" | "reservedQuantity"> & { quantity: string | null };
export type Count = {
  id: string;
  code: string;
  lotId: string;
  lotVersion: number;
  date: string;
  shift: string | null;
  theoretical: string;
  counted: string;
  variance: string;
  unitCost: string;
  reason: string;
  note: string;
  countedBy: string;
  approvedBy: string | null;
  countedByName?: string | null;
  approvedByName?: string | null;
  status: "PENDING" | "APPROVED";
};
export type Reconciliation = {
  id: string;
  warehouseId: string;
  date: string;
  shift: string;
  openerId: string;
  countedBy: string;
  approvedBy: string | null;
  openerName?: string | null;
  countedByName?: string | null;
  approvedByName?: string | null;
  status: "DRAFT" | "PENDING" | "APPROVED";
  note: string;
  handoverReason: string;
  lockVersion: number;
  countIds: string[];
};
export type Movement = {
  id: string;
  lotId: string;
  kind: string;
  quantity: string;
  balanceAfter: string;
  reason: string;
  createdAt: string;
  actorId: string;
};
export function canApproveCount({ read, actor }: ReturnType<typeof purchaseRights>, policy?: string) {
  return read && !!actor?.permissions.includes("inventory.approveCount") &&
    (actor.role === "ADMIN" || (actor.role === "BRANCH_MANAGER" && policy === "MANAGER"));
}

export async function loadCounting() {
  const { read } = purchaseRights();
  if (!read) return null;
  const [warehouses, sheet, counts, records, settings] = await Promise.all([
    listWarehouses(),
    workflowRows<SheetLot>("count-sheet"),
    workflowRows<Count>("counts"),
    workflowRows<Reconciliation>("reconciliations"),
    getSettings(),
  ]);
  const linked = new Set(records.flatMap((r) => r.countIds));
  const lots = new Map(sheet.map((l) => [l.id, l]));
  const byId = new Map(counts.map((c) => [c.id, c]));
  return {
    warehouses,
    sheet,
    lots,
    byId,
    records,
    standalone: counts.filter((c) => !linked.has(c.id)),
    blind: settings.value.countMode !== "OPEN" || sheet.some((l) => l.quantity == null),
    countApproval: settings.value.countApproval,
    fefo: settings.value.fefo,
  };
}

export function issueLimit(lot: Lot, lots: Lot[], kind: "USE" | "WASTE", fefo: string) {
  if (kind === "WASTE") return Math.max(0, milli(lot.quantity) - milli(lot.reservedQuantity)) / 1000;
  if (
    fefo === "FORCE" &&
    lots.some(
      (l) =>
        l.warehouseId === lot.warehouseId &&
        l.inventoryItemId === lot.inventoryItemId &&
        (l.expiryDate ?? "9999-12-31") < (lot.expiryDate ?? "9999-12-31") &&
        availableLotQuantity(l) > 0,
    )
  )
    return 0;
  return availableLotQuantity(lot);
}
export const getRecord = (id: string) =>
  readFlow<Reconciliation & { counts: (Count | null)[] }>("reconciliations/" + id);
export const changeRecord = (row: Reconciliation, action: "approve" | "submit" | "withdraw" | "delete") =>
  action === "delete"
    ? writeOperation("/inventory/reconciliations/" + row.id, "DELETE", { lockVersion: row.lockVersion })
    : transition("reconciliations", row, action);
export type Entry = { lotId: string; lotVersion: number; counted: string; reason: string };
type Draft = Pick<
  Reconciliation,
  "warehouseId" | "date" | "shift" | "openerId" | "handoverReason" | "note"
> & { lines: Entry[] };
export async function saveDraft(input: Draft, row: Reconciliation | null) {
  const lines = input.lines
    .filter((l) => l.counted !== "")
    .map(({ lotId, lotVersion, counted, reason }) => ({ lotId, lotVersion, counted, reason: reason.trim() }));
  if (input.date !== vietnamToday()) throw new Error("Chỉ lập đối soát trong ngày hôm nay.");
  if (!lines.length || lines.length > 100 || new Set(lines.map((l) => l.lotId)).size !== lines.length)
    throw new Error("Chọn từ 1 đến 100 lô khác nhau.");
  if (lines.some((l) => !validQty(l.counted) || !l.reason || l.reason.length > 1000))
    throw new Error("Kiểm tra lý do và số lượng từng lô (tối đa 3 chữ số thập phân).");
  const body = { ...input, lines };
  return row
    ? writeOperation<Reconciliation>("/inventory/reconciliations/" + row.id, "PATCH", {
        ...body,
        lockVersion: row.lockVersion,
      })
    : saveFlow<Reconciliation>("reconciliations", body);
}

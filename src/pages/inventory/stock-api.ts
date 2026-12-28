import { ApiError, staffRequest } from "../../utils/backend-auth";
import { operationPage, readOperation } from "../shared/operations-api";
import { inventoryError, type InventoryItem } from "./inventory-api";

export type Warehouse = {
  id: string;
  code: string;
  name: string;
  kind: "CENTRAL" | "KITCHEN" | "COUNTER";
  branchId: string | null;
  isActive: boolean;
};
type Position = { warehouseId: string; inventoryItemId: string };
export type Balance = Position & {
  code: string;
  name: string;
  baseUnit: string;
  minimum: string;
  available: string;
  onHand: string;
  reserved: string;
  locked: string;
  nearestExpiry: string | null;
  low: boolean;
  alertMuted: boolean;
  inventoryValueVnd: string;
  lotCount: number;
  expiringLots: number;
  quarantineLots: number;
};
export type Lot = Position & {
  certificateFileId?: string | null;
  id: string;
  code: string;
  warehouseName: string;
  manufactureDate: string | null;
  expiryDate: string | null;
  quantity: string;
  reservedQuantity: string;
  baseUnit: string;
  itemName: string;
  quality: "PASS" | "QUARANTINE";
  isLocked: boolean;
  lockVersion: number;
};
type Policy = Position & { minimum: string; lockVersion: number | null };
type MuteInput = {
  warehouseId: string | null;
  inventoryItemId: string;
  reason: string;
  isActive: boolean;
  lockVersion: number | null;
};
export type Mute = MuteInput & { id: string; updatedAt: string; updatedBy: string };
type Summary = { lowStockItems: number; expiringLots: number; quarantineLots: number; expiredLots: number };
type ConversionFields = {
  name: string;
  factor: string;
  baseUnitId: string;
  inventoryItemId: string | null;
  example: string;
};
export type Conversion = ConversionFields & {
  id: string;
  isActive: boolean;
  lockVersion: number;
  baseUnit: string;
  dimension: InventoryItem["dimension"];
};
export type ReceivingWindow = { opensAt: string; closesAt: string };
type ReceivingSlot = { branchId: string; shift: string };
export type ReceivingSchedule = {
  weekly: Array<ReceivingSlot & { weekday: number; window: ReceivingWindow }>;
  exceptions: Array<ReceivingSlot & { date: string; window: ReceivingWindow | null }>;
};
export type Settings = {
  lockVersion: number | null;
  value: {
    fefo: string;
    expiryWarningDays: number;
    cookedPearlMaxHours: number;
    maxWastePercent: number;
    countMode: string;
    countFrequency: string;
    countApproval: string;
    minimumShelfLifePercent: number;
    minimumShelfLifeDays: number;
    requireBatchCertificate: boolean;
    procurementFlow: string;
    deliveryRadiusKm: number;
    receivingSchedule?: ReceivingSchedule;
  };
};
export type ShortageInput = {
  clientRequestId: string;
  warehouseId?: string;
  branchId?: string;
  productId?: string;
  inventoryItemId?: string;
  quantityNeeded?: string;
  reason: string;
  priority: string;
};
export type Shortage = ShortageInput & {
  id: string;
  status: string;
  lockVersion: number;
  resolution: string;
  createdAt: string;
};

export function stockError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code?.startsWith("FILE")) return inventoryError(error);
    if (error.code === "IN_RETURN_SETTLEMENT_INVALID")
      return "Lập phiếu riêng cho hàng cách ly và chọn “Chỉ trả hàng cách ly”.";
    if (error.code?.startsWith("IN_")) return error.message;
    if (error.status === 409)
      return "Dữ liệu đã thay đổi hoặc yêu cầu đã được ghi nhận. Tải lại và kiểm tra trước khi gửi tiếp.";
  }
  return inventoryError(error);
}
const path = (resource: string) => "/inventory/" + resource;
const read = <T>(resource: string) => readOperation<T>(path(resource));
async function write<T>(resource: string, method: "POST" | "PATCH" | "PUT", body: unknown) {
  return (await staffRequest<T>(path(resource), { method, body: JSON.stringify(body) })).data;
}
// Limit concurrent requests for multi-warehouse accounts.
async function rows<T>(resource: string, filters: Record<string, string> = {}) {
  const page = (n: number) => operationPage<T>(path(resource), n, filters, 100);
  const first = await page(1);
  const pages = Math.ceil((first.meta?.total ?? first.data.length) / 100);
  const result = first.data.slice();
  for (let n = 2; n <= pages; n += 4) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(4, pages - n + 1) }, (_, i) => page(n + i)),
    );
    for (const part of batch) result.push(...part.data);
  }
  return result;
}
export const listWarehouses = () => read<Warehouse[]>("warehouses");
export const createWarehouse = (input: Pick<Warehouse, "code" | "kind" | "name" | "branchId">) =>
  write<Warehouse>("warehouses", "POST", input);
export const listBalances = (warehouseId = "") => rows<Balance>("balances", { warehouseId });
export const getSummary = (warehouseId = "") =>
  read<Summary>("summary" + (warehouseId ? "?warehouseId=" + encodeURIComponent(warehouseId) : ""));
export const listLots = (filters: Record<string, string>) => rows<Lot>("lots", filters);
export const getLot = (id: string) => read<Lot & { available: string }>("lots/" + encodeURIComponent(id));
export const setQuality = (
  id: string,
  input: Pick<Lot, "lockVersion" | "quality" | "isLocked" | "certificateFileId"> & { reason: string },
) => write<Lot>("lots/" + encodeURIComponent(id) + "/quality", "PATCH", input);
export function stockScope(warehouse: Warehouse) {
  if (warehouse.kind === "COUNTER") return "Tại chi nhánh";
  return warehouse.kind === "CENTRAL" ? "Tại kho tổng" : "Tại khu chế biến";
}

export async function loadThresholdGroups(warehouses: Warehouse[], inventoryItemId: string) {
  const groups = [];
  for (const kind of ["CENTRAL", "COUNTER", "KITCHEN"] as const) {
    const locations = warehouses.filter(w => w.isActive && w.kind === kind);
    if (!locations.length) continue;
    const policies = await Promise.all(locations.map(w => getPolicy({ warehouseId: w.id, inventoryItemId })));
    const first = policies[0].minimum;
    const minimum = policies.every(p => Number(p.minimum) === Number(first)) ? first : "";
    groups.push({ kind, label: stockScope(locations[0]), policies, minimum });
  }
  return groups;
}

export async function saveThresholdGroup(policies: Policy[], minimum: string) {
  const changed = policies.filter(p => Number(p.minimum) !== Number(minimum) || p.lockVersion === null);
  const results = await Promise.allSettled(changed.map(({ warehouseId, inventoryItemId, lockVersion }) =>
    savePolicy({ warehouseId, inventoryItemId, lockVersion, minimum })));
  const failures = results.filter(r => r.status === "rejected");
  if (failures.length) {
    throw new Error(`Chưa lưu được ${failures.length}/${changed.length} điểm kho. ${stockError(failures[0].reason)}`);
  }
}

export const getPolicy = (scope: Position) => read<Policy>("stock-policy?" + new URLSearchParams(scope));
export const savePolicy = (input: Policy) => write<Policy>("stock-policy", "PUT", input);
export const listMutes = () => rows<Mute>("threshold-mutes");
export const saveMute = (input: MuteInput) => write<Mute>("threshold-mutes", "PUT", input);
export const listConversions = () => read<Conversion[]>("unit-conversions");
export const createConversion = (input: ConversionFields) =>
  write<Conversion>("unit-conversions", "POST", input);
export const updateConversion = (
  id: string,
  input: Pick<Conversion, "factor" | "example" | "lockVersion" | "isActive">,
) => write<Conversion>("unit-conversions/" + encodeURIComponent(id), "PATCH", input);
export const convert = (conversionId: string, inventoryItemId: string, quantity: string) =>
  write<{ quantity: string; baseUnit: string }>("convert", "POST", {
    conversionId,
    inventoryItemId,
    quantity,
  });
export const getSettings = () => read<Settings>("settings");
export const getReceivingWindow = (warehouseId: string, date: string, shift: string) =>
  read<Settings & { receivingWindow: ReceivingWindow | null; receivingException: boolean }>(
    "settings?" + new URLSearchParams({ warehouseId, date, shift }),
  );
export const saveSettings = (settings: Settings, change: Partial<Settings["value"]>) =>
  write<Settings>("settings", "PUT", {
    lockVersion: settings.lockVersion,
    value: { ...settings.value, ...change },
  });
export const listShortages = (filters: Record<string, string>) => rows<Shortage>("shortages", filters);
export const reportShortage = (input: ShortageInput) => write<Shortage>("shortages", "POST", input);
export const resolveShortage = (row: Shortage, status: string, resolution: string) =>
  write<Shortage>("shortages/" + encodeURIComponent(row.id), "PATCH", {
    lockVersion: row.lockVersion,
    status,
    resolution,
  });

import { listLots, listWarehouses, type Lot } from "../inventory/stock-api";
import { listManagedInventoryItems, type InventoryItem } from "../inventory/inventory-api";
import { loadStaffNames } from "../shared/operations-api";
import {
  readFlow,
  workflowRows,
  destinations,
  staffName,
  availableLotQuantity,
  milli,
  type Transfer,
  transferLabels,
  transferStatus,
} from "../inventory/workflow-api";
import { listReceipts, listSuppliers, listOrders } from "../purchases/purchase-api";
import { vietnamToday } from "../reports/report-api";
import { approvedRecipes, menuLinks, recipeView } from "./recipe-links";
import { matrix } from "../distribution/planning-api";

type Batch = {
  id: string;
  code: string;
  lockVersion: number;
  shift: string;
  warehouseId: string;
  recipeId: string;
  recipeSnapshot: { code: string; outputItemId: string };
  operatorId: string;
  approverId: string | null;
  plannedQuantity: string;
  actualQuantity: string | null;
  wasteQuantity: string | null;
  startedAt: string;
  expiryDate: string | null;
  outputLotId: string | null;
  status: "PROCESSING" | "HELD" | "CANCELLED" | "COMPLETED";
  quality: "UNCHECKED" | "PASS" | "FAIL";
  inputs: { id: string; lotId: string; actualQuantity: string | null; plannedQuantity: string }[];
};
type Trace = { inputLots: Lot[]; outputLot: Lot | null; transfers: Transfer[] };
function batchView(b: Batch, lots: Lot[], ingredients: InventoryItem[], names: ReadonlyMap<string, string>) {
  const unit = (id: string) => ingredients.find((i) => i.id === id)?.baseUnit ?? "";
  const qty = (n: string | null) => (n === null ? null : Number(n));
  return {
    ...b,
    unit: unit(b.recipeSnapshot.outputItemId),
    operator: staffName(b.operatorId, names),
    approver: staffName(b.approverId, names),
    status: (
      { PROCESSING: "processing", HELD: "held", COMPLETED: "completed", CANCELLED: "cancelled" } as const
    )[b.status],
    quality: b.quality.toLowerCase(),
    plannedQuantity: Number(b.plannedQuantity),
    actualQuantity: qty(b.actualQuantity),
    wasteQuantity: qty(b.wasteQuantity),
    inputs: b.inputs.map((line) => {
      const ingredientId = lots.find((l) => l.id === line.lotId)?.inventoryItemId ?? "";
      return {
        ...line,
        ingredientId,
        unit: unit(ingredientId),
        actualQuantity: qty(line.actualQuantity),
        plannedQuantity: Number(line.plannedQuantity),
      };
    }),
  };
}
export type ProductionBatch = ReturnType<typeof batchView>;
export type BatchStatus = ProductionBatch["status"];
export function distributionsFor(batch: ProductionBatch, transfers: Transfer[], lots: Lot[]) {
  return transfers.flatMap((t) =>
    t.lines
      .filter((l) => l.lotId === batch.outputLotId && Number(l.sentQuantity) > 0)
      .map((l) => ({
        id: l.id,
        storeId: t.destinationId,
        transferCode: t.code,
        allocatedQuantity: Number(l.sentQuantity),
        receivedQuantity: l.receivedQuantity === null ? null : Number(l.receivedQuantity),
        unit: batch.unit,
        distributedAt: t.sentAt ? vietnamToday(new Date(t.sentAt)) : t.date,
        status: transferLabels[transferStatus[t.status]],
        remainingCounterQuantity: lots.find((x) => x.id === l.destinationLotId)?.quantity,
      })),
  );
}
export type BatchDistributionRecord = ReturnType<typeof distributionsFor>[number];
export function inputNeed(quantity: number, planned: number, yieldQty: number) {
  const divisor = BigInt(milli(yieldQty));
  return Number((BigInt(milli(quantity)) * BigInt(milli(planned)) + divisor - 1n) / divisor) / 1000;
}
export async function loadBatches() {
  const [ingredients, warehouses, lots, records, transfers, stores, recipes] = await Promise.all([
    listManagedInventoryItems(),
    listWarehouses(),
    listLots({}),
    workflowRows<Batch>("batches"),
    workflowRows<Transfer>("transfers"),
    destinations(),
    approvedRecipes("INVENTORY_ITEM"),
  ]);
  const active = warehouses.filter((w) => w.isActive);
  const names = await loadStaffNames(records.flatMap(b => [b.operatorId, b.approverId]));
  return {
    ingredients,
    warehouses: active,
    stores: stores.filter((w) => w.kind === "COUNTER" && w.isActive),
    kitchens: active.filter((w) => w.kind === "KITCHEN"),
    sources: active.filter((w) => w.kind !== "COUNTER"),
    lots,
    transfers,
    batches: records.map((b) => batchView(b, lots, ingredients, names)),
    recipes: recipes
      .filter((r) => ingredients.some((i) => i.id === r.outputItemId && i.isActive && i.kind === "PREPARED"))
      .map((r) => recipeView(r, ingredients)),
  };
}
export async function loadTrace(id: string, ingredients: InventoryItem[], lots: Lot[]) {
  const [raw, trace, receipts, orders, suppliers, menu] = await Promise.all([
    readFlow<Batch>("batches/" + id),
    readFlow<Trace>("batches/" + id + "/trace"),
    listReceipts(),
    listOrders(),
    listSuppliers(),
    menuLinks(ingredients),
  ]);
  const names = await loadStaffNames([raw.operatorId, raw.approverId]);
  const batch = batchView(raw, trace.inputLots, ingredients, names);
  const step1Inputs = batch.inputs.map((line) => {
    const lot = trace.inputLots.find((l) => l.id === line.lotId);
    const receipt = receipts.find((r) => r.lines.some((l) => l.lot?.id === line.lotId));
    const poLine = receipt?.lines.find((l) => l.lot?.id === line.lotId)?.purchaseLineId;
    const po = orders.find((o) => o.id === receipt?.purchaseOrderId || o.lines.some((l) => l.id === poLine));
    const item = ingredients.find((i) => i.id === line.ingredientId);
    return {
      ...line,
      ingredientName: item?.name ?? lot?.itemName ?? "—",
      ingredientCode: item?.code ?? "—",
      lotCode: lot?.code ?? line.lotId,
      expiryDate: lot?.expiryDate,
      supplierName: suppliers.find((s) => s.id === po?.supplierId)?.name ?? "—",
      poCode: [po?.code, receipt?.code, receipt?.document].filter(Boolean).join(" · ") || "—",
    };
  });
  const outputIng = ingredients.find((i) => i.id === raw.recipeSnapshot.outputItemId);
  const step4Products = menu.recipes.flatMap((r) => {
    const line = r.ingredients.find((l) => l.ingredientId === outputIng?.id);
    const product = menu.products.find((p) => p.id === r.productId);
    return line
      ? [
          {
            recipeId: r.id,
            productCode: product?.code ?? r.code,
            productName: product?.name ?? r.code,
            size: r.size,
            usageQty: line.quantity,
            usageUnit: line.unit,
          },
        ]
      : [];
  });
  return {
    batch,
    step1Inputs,
    outputIng,
    outputLot: trace.outputLot,
    step4Products,
    metrics: { remainingKitchen: trace.outputLot ? availableLotQuantity(trace.outputLot) : 0 },
    step3Dists: distributionsFor(batch, trace.transfers, lots),
  };
}
export async function demandFor(batch: ProductionBatch) {
  const today = vietnamToday();
  return matrix(today, today, { inventoryItemId: batch.recipeSnapshot.outputItemId });
}

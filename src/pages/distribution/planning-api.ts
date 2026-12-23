import { listLots, listWarehouses } from "../inventory/stock-api";
import { loadStaffNames } from "../shared/operations-api";
import { listManagedInventoryItems } from "../inventory/inventory-api";
import { workflowRows, planView, transferView, type Plan, type Transfer } from "../inventory/workflow-api";
import { approvedRecipes, menuLinks, recipeView } from "../production/recipe-links";

type Position = { warehouseId: string; inventoryItemId: string };
type Fixed = Position & { id: string; lockVersion: number; fixedCupsPerDay: number; fixedQuantity: string };
type Override = Position & {
  id: string;
  lockVersion: number;
  status: "ACTIVE" | "EXPIRED" | "PROMOTED";
  startDate: string;
  endDate: string;
  extraQuantity: string;
  extraCups: number;
  reason: string;
};
type Cell = Position & {
  date: string;
  fixedQuantity: string;
  extraQuantity: string;
  totalQuantity: string;
  expectedCups: number;
};
export const relativeDateISO = (offset: number, date: string) =>
  new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10);
export const matrix = (dateFrom: string, dateTo: string, filters: Record<string, string> = {}) =>
  workflowRows<Cell>("distribution-matrix", { dateFrom, dateTo, ...filters });
export const cellKey = (store: string, item: string, date: string) => [store, item, date].join("/");
export const ratioLabel = (qty: number, cups: number, unit: string) =>
  cups ? Number((qty / cups).toFixed(3)) + " " + unit + " / ly" : "—";
export async function loadPlanning(date: string, days: number, hierarchy: boolean) {
  const [warehouses, items, fixed, overrides, plans, cells] = await Promise.all([
    listWarehouses(),
    listManagedInventoryItems(),
    workflowRows<Fixed>("fixed-plans"),
    workflowRows<Override>("plan-overrides"),
    workflowRows<Plan>("plans"),
    matrix(date, relativeDateISO(days - 1, date)),
  ]);
  const stores = warehouses.filter((w) => w.kind === "COUNTER" && w.isActive);
  const unit = (id: string) => items.find((i) => i.id === id)?.baseUnit ?? "";
  const masterFixedPlans = fixed.map((f) => ({
    ...f,
    storeId: f.warehouseId,
    ingredientId: f.inventoryItemId,
    fixedQuantity: Number(f.fixedQuantity),
    unit: unit(f.inventoryItemId),
    ratioPerCupLabel: ratioLabel(Number(f.fixedQuantity), f.fixedCupsPerDay, unit(f.inventoryItemId)),
  }));
  const temporaryOverrides = overrides.map((o) => ({
    ...o,
    storeId: o.warehouseId,
    ingredientId: o.inventoryItemId,
    extraQuantity: Number(o.extraQuantity),
    unit: unit(o.inventoryItemId),
    status: o.status.toLowerCase(),
  }));
  const [prep, menu] = hierarchy
    ? await Promise.all([approvedRecipes("INVENTORY_ITEM"), menuLinks(items)])
    : [[], { products: [], recipes: [] }];
  const recipes = [...prep.map((r) => recipeView(r, items)), ...menu.recipes];
  const ingredients = items.map((i) => ({
    ...i,
    tier: i.kind === "PREPARED" ? "F1" : "F0",
    thresholdRuleText: "Tối thiểu " + i.minimum + " " + i.baseUnit,
    parentF0Items:
      recipes
        .find((r) => r.outputIngredientId === i.id)
        ?.ingredients.map((l) => ({ ...l, quantityPerBatch: l.quantity })) ?? [],
  }));
  return {
    stores,
    ingredients,
    masterFixedPlans,
    temporaryOverrides,
    plans: plans.map((p) => planView(p, items)),
    matrix: new Map(cells.map((c) => [cellKey(c.warehouseId, c.inventoryItemId, c.date), c])),
    recipes,
    products: menu.products,
  };
}
export async function loadHistory() {
  const [lots, ...sets] = await Promise.all([
    listLots({}),
    ...["RECEIVED", "DISCREPANCY", "IN_TRANSIT"].map((status) =>
      workflowRows<Transfer>("distribution-history", { status }),
    ),
  ]);
  const tickets = sets.flat();
  const names = await loadStaffNames(tickets.map(t => t.senderId));
  return tickets
    .sort((a, b) => (b.sentAt ?? b.date).localeCompare(a.sentAt ?? a.date))
    .flatMap((t) => {
      const ticket = transferView(t, lots, names);
      return ticket.lines.map((l) => ({
        id: l.id,
        date: t.date,
        ticketCode: t.code,
        storeId: t.destinationId,
        ingredientId: l.ingredientId || l.lotId,
        unit: l.unit,
        proposed: Number(l.proposedQuantity),
        received: l.receivedQuantity,
        totalDispatched: l.sentQuantity,
        actionType: ticket.status,
        actor: ticket.sender,
        note: t.discrepancyReason || l.batchId,
      }));
    });
}
export type TemporaryPlanOverride = Awaited<ReturnType<typeof loadPlanning>>["temporaryOverrides"][number];

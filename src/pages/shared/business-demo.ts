import { getTodayISO } from "./formatters";

export function relativeDateISO(offsetDays: number, baseISO = getTodayISO()): string {
    const baseMs = Date.parse(`${baseISO}T00:00:00Z`);
    if (Number.isNaN(baseMs)) return baseISO;
    return new Date(baseMs + offsetDays * 86400000).toISOString().slice(0, 10);
}

export const SHIFTS = ["Ca sáng", "Ca chiều", "Ca tối"] as const;
export type Shift = (typeof SHIFTS)[number];
export type StoreStatus = "active" | "suspended";
export interface StoreBranch {
    id: string;
    code: string;
    name: string;
    area: string;
    address: string;
    manager: string;
    openingHours: string;
    posCount: number;
    receiptSchedule: Record<Shift, string>;
    status: StoreStatus;
}

export type IngredientDimension = "mass" | "volume" | "count";
export type IngredientGroup = "tea" | "dairy" | "syrup" | "topping" | "packaging" | "prepared";
export type IngredientTier = "F0" | "F1";
export type IngredientFlowType = "F0_TO_F1_TO_DISH" | "F0_DIRECT_TO_DISH";

export interface ParentF0Item {
    ingredientId: string;
    quantityPerBatch: number;
    batchYield: number;
    unit: string;
}

export interface Ingredient {
    id: string;
    code: string;
    name: string;
    group: IngredientGroup;
    dimension: IngredientDimension;
    baseUnit: string;
    minimum: number;
    storage: string;
    shelfLifeDays: number | null;
    tier?: IngredientTier;
    flowType?: IngredientFlowType;
    parentF0Items?: ParentF0Item[];
    avgDailyUsage?: number;
    leadTimeDays?: number;
    safetyStock?: number;
    branchMinimums?: Record<string, number>;
    thresholdRuleText?: string;
}

export interface IgnoredThresholdRule {
    id: string;
    ingredientId: string;
    scope: "ALL" | string;
    reason: string;
    ignoredBy: string;
    ignoredAt: string;
}

export interface UnitConversion {
    id: string;
    unit: string;
    baseUnit: string;
    dimension: IngredientDimension;
    factor: number;
    example: string;
    active: boolean;
}
export type ProductStatus = "active" | "branch-locked" | "inactive" | "pending-recipe";
export type ProductCategory = string;
export interface DemoCategory {
    id: string;
    code: string;
    key: string;
    name: string;
    description: string;
    active: boolean;
}
export interface ProductVariant { size: "M" | "L" | "Phần"; price: number; }
export interface ProductTopping {
    ingredientId: string;
    price: number;
    default: boolean;
    optional: boolean;
    quantity: number;
    unit: string;
}
export interface Product {
    id: string;
    code: string;
    name: string;
    category: ProductCategory;
    variants: ProductVariant[];
    cogsBySize: Record<string, number | null>;
    toppings: ProductTopping[];
    lockedStoreIds: string[];
    status: ProductStatus;
    note: string;
    imageName?: string;
    createdAt?: string;
}

export type RecipePriority = 1 | 2 | 3;
export type RecipeKind = "drink" | "prep";
export type RecipeApproval = "draft" | "pending" | "approved";
export type RecipeUseType = "required" | "default-topping" | "optional-topping";
export interface RecipeIngredient {
    id: string;
    ingredientId: string;
    quantity: number;
    unit: string;
    useType: RecipeUseType;
    note: string;
    optionRule: string;
}
export interface RecipeReplacementHistory {
    id: string;
    date: string;
    actor: string;
    fromIngredientId: string;
    toIngredientId: string;
    disposition: "sell-through" | "discard-remake";
    note: string;
}
export interface RecipeVersion {
    id: string;
    code: string;
    kind: RecipeKind;
    productId: string | null;
    outputIngredientId: string | null;
    size: "M" | "L" | "Phần" | "Mẻ";
    yieldQuantity: number;
    yieldUnit: string;
    version: string;
    effectiveDate: string;
    approver: string;
    changeReason: string;
    status: RecipeApproval;
    priority?: RecipePriority;
    hierarchyPath?: "F0 -> F1 -> Món" | "F0 -> Món";
    ingredients: RecipeIngredient[];
    replacementHistory?: RecipeReplacementHistory[];
}

export type StockLocation = "central" | "kitchen" | "counter";
export interface IngredientLot {
    id: string;
    ingredientId: string;
    lotCode: string;
    manufactureDate: string | null;
    expiryDate: string | null;
    quantity: number;
    unitCost: number;
    quality: "pass" | "quarantine" | "expired";
    location: StockLocation;
    locationId: string;
    batchId: string | null;
    reservedQuantity?: number;
    lockedQuantity?: number;
    supplierName?: string;
    poCode?: string;
}

export type BatchStatus = "planned" | "processing" | "completed" | "held";
export interface ProductionInput {
    id: string;
    ingredientId: string;
    lotId: string;
    plannedQuantity: number;
    actualQuantity: number | null;
    unit: string;
}
export interface BatchDistributionRecord {
    id: string;
    storeId: string;
    allocatedQuantity: number;
    receivedQuantity: number;
    remainingCounterQuantity: number;
    unit: string;
    transferCode: string;
    distributedAt: string;
    status: "Đã xuất kho" | "Đang vận chuyển" | "Đã nhập quầy";
}
export interface ProductionBatch {
    id: string;
    code: string;
    recipeId: string;
    shift: Shift;
    plannedQuantity: number;
    inputs: ProductionInput[];
    actualQuantity: number | null;
    wasteQuantity: number | null;
    unit: string;
    startedAt: string;
    expiryDate: string;
    quality: "unchecked" | "pass" | "fail";
    operator: string;
    approver: string;
    status: BatchStatus;
    distributions?: BatchDistributionRecord[];
}
export type PurchaseStatus = "draft" | "placed" | "partial" | "received";
export interface PurchaseOrderLine {
    id: string;
    ingredientId: string;
    orderedQuantity: number;
    receivedQuantity: number;
    unit: string;
    unitPrice: number;
}
export interface PurchaseOrder {
    id: string;
    code: string;
    supplier: string;
    orderDate: string;
    expectedDelivery: string;
    warehouseId: "central";
    paymentTerm: string;
    discount: number;
    shipping: number;
    tax: number;
    paid: number;
    note?: string;
    status: PurchaseStatus;
    lines: PurchaseOrderLine[];
}
export interface ReceiptLine {
    id: string;
    ingredientId: string;
    orderedQuantity: number;
    receivedQuantity: number;
    unit: string;
    lotCode: string;
    manufactureDate: string;
    expiryDate: string;
    unitPrice: number;
    quality: "pass" | "fail";
    note: string;
}
export interface ReceiptRecord {
    id: string;
    code: string;
    purchaseOrderId: string;
    document: string;
    receivedAt: string;
    receiver: string;
    lines: ReceiptLine[];
    note: string;
}

export type PlanStatus = "draft" | "pending" | "approved";
export interface PlanLine { id: string; ingredientId: string; quantity: number; approvedQuantity: number | null; unit: string; }
export interface DistributionPlan {
    id: string;
    code: string;
    storeId: string;
    date: string;
    shift: Shift;
    expectedCups: number;
    lines: PlanLine[];
    batchIds: string[];
    status: PlanStatus;
    note: string;
}

export interface MasterFixedPlan {
    id: string;
    storeId: string;
    ingredientId: string;
    fixedCupsPerDay: number;
    fixedQuantity: number;
    unit: string;
    ratioPerCupLabel: string;
    f1ToF0RatioLabel?: string;
    updatedBy: string;
    updatedAt: string;
}

export interface TemporaryPlanOverride {
    id: string;
    storeId: string;
    ingredientId: string;
    extraCups: number;
    extraQuantity: number;
    unit: string;
    startDate: string;
    endDate: string;
    durationDays: number;
    reason: string;
    createdBy: string;
    createdAt: string;
    status: "active" | "expired" | "promoted";
    promotedAt?: string;
    promotedBy?: string;
}

export interface DistributionHistoryItem {
    id: string;
    date: string;
    storeId: string;
    ingredientId: string;
    fixedQuantity: number;
    tempExtraQuantity: number;
    totalDispatched: number;
    unit: string;
    actionType: "periodic" | "temp_shortage" | "promote_to_fixed";
    ticketCode: string;
    actor: string;
    note: string;
}

export interface BranchStaffMember {
    id: string;
    code: string;
    name: string;
    role: "Thu ngân" | "Pha chế" | "Ca trưởng" | "Quản lý chi nhánh" | "Nhân viên kho";
    storeId: string;
    phone: string;
    active: boolean;
}

export type AllocationStatus = "draft" | "pending-dispatch" | "in-transit" | "received" | "discrepancy";
export interface AllocationLine {
    id: string;
    lotId: string;
    ingredientId: string;
    batchId: string;
    proposedQuantity: number;
    sentQuantity: number;
    receivedQuantity: number | null;
    unit: string;
}
export interface AllocationTicket {
    id: string;
    code: string;
    planId: string | null;
    sourceId: "kitchen";
    storeId: string;
    date: string;
    shift: Shift;
    lines: AllocationLine[];
    sender: string;
    receiver: string;
    sentAt: string | null;
    receivedAt: string | null;
    status: AllocationStatus;
    discrepancyReason: string;
}

export type CountPosition = "central" | "kitchen" | "counter";
export type CountStatus = "pending" | "approved";
export interface CountSnapshot {
    id: string;
    position: CountPosition;
    locationId: string;
    ingredientId: string;
    lotId: string;
    opening: number;
    received: number;
    actualUse: number;
    waste: number;
    unitCost: number;
    date?: string;
    shift?: Shift | null;
}
export interface InventoryCount {
    id: string;
    code: string;
    date: string;
    position: CountPosition;
    locationId: string;
    shift: Shift | null;
    ingredientId: string;
    lotId: string;
    opening: number;
    received: number;
    actualUse: number;
    waste: number;
    theoretical: number;
    counted: number;
    variance: number;
    varianceValue: number;
    reason: string;
    note: string;
    counter: string;
    approver: string;
    status: CountStatus;
}

export interface ReconciliationLine {
    id: string;
    ingredientId: string;
    lotId: string;
    opening: number;
    received: number;
    actualUse: number;
    waste: number;
    counted: number;
    unitCost: number;
    reason: string;
}
export type ReconciliationStatus = "draft" | "pending" | "approved";
export interface ShiftReconciliation {
    id: string;
    date: string;
    storeId: string;
    shift: Shift;
    opener: string;
    counter: string;
    approver: string;
    status: ReconciliationStatus;
    note: string;
    handoverMismatchReason?: string;
    approvedAt?: string;
    lines: ReconciliationLine[];
}

export interface DemoState {
    stores: StoreBranch[];
    categories: DemoCategory[];
    ingredients: Ingredient[];
    units: UnitConversion[];
    products: Product[];
    recipes: RecipeVersion[];
    lots: IngredientLot[];
    batches: ProductionBatch[];
    purchaseOrders: PurchaseOrder[];
    receipts: ReceiptRecord[];
    plans: DistributionPlan[];
    allocations: AllocationTicket[];
    countSnapshots: CountSnapshot[];
    counts: InventoryCount[];
    reconciliations: ShiftReconciliation[];
    ignoredThresholds: IgnoredThresholdRule[];
    masterFixedPlans: MasterFixedPlan[];
    temporaryOverrides: TemporaryPlanOverride[];
    distributionHistory: DistributionHistoryItem[];
    branchStaff: BranchStaffMember[];
}

export const DEMO_STORAGE_KEY = "miltyway.user2.demo.v1";

export function theoreticalBalance(opening: number, received: number, actualUse: number, waste: number): number {
    return opening + received - actualUse - waste;
}

export function getIngredient(state: DemoState, id: string): Ingredient | undefined {
    return state.ingredients.find((ingredient) => ingredient.id === id);
}

export function getStore(state: DemoState, id: string): StoreBranch | undefined {
    return state.stores.find((store) => store.id === id);
}

export function usableLotQuantity(lot: IngredientLot, today = getTodayISO()): number {
    if (lot.quality !== "pass" || lot.quantity <= 0 || (lot.expiryDate !== null && lot.expiryDate < today)) return 0;
    return lot.quantity;
}

export function availableLotQuantity(
    lot: IngredientLot,
    today = getTodayISO()
): number {
    const usable = usableLotQuantity(lot, today);

    return Math.max(
        0,
        usable
        - (lot.reservedQuantity ?? 0)
        - (lot.lockedQuantity ?? 0)
    );
}

export function getBranchMinimum(ingredient: Ingredient, warehouseLabel: string): number {
    if (ingredient.branchMinimums && typeof ingredient.branchMinimums[warehouseLabel] === "number") {
        return ingredient.branchMinimums[warehouseLabel];
    }
    return ingredient.minimum;
}

export function isIngredientIgnoredAt(
    state: DemoState,
    ingredientId: string,
    warehouseLabel: string,
): boolean {
    const rules = state.ignoredThresholds ?? [];
    return rules.some(
        (rule) =>
            rule.ingredientId === ingredientId &&
            (rule.scope === "ALL" || rule.scope === warehouseLabel),
    );
}

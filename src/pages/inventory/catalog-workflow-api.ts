import { allOperationRows, operationPage, readOperation } from "../shared/operations-api";
import { listProducts, type InventoryItem } from "./inventory-api";

export const workflowStatuses = {
  DRAFT: "Bản nháp", PENDING_APPROVAL: "Chờ duyệt", APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối", SUPERSEDED: "Đã thay thế",
} as const;
export type WorkflowStatus = keyof typeof workflowStatuses;
export type WorkflowRecord = { id: string; code: string; lockVersion: number; status: WorkflowStatus; reviewNote?: string | null };

export type PriceInput = { variantId?: string; optionValueId?: string; productId?: string; priceVnd: number };
export type PriceList = WorkflowRecord & {
  name: string; effectiveFrom: string; note: string;
  items?: Array<{ id: string; variantId: string | null; sku: string | null; optionValueId: string | null;
    optionCode: string | null; productId: string | null; productCode: string | null; priceVnd: number; currentPriceVnd: number | null }>;
};
export type EffectivePrices = {
  variants: Array<{ variantId: string; sku: string; priceVnd: number | null }>;
  options: Array<{ optionValueId: string; code: string; priceVnd: number; source: "OVERRIDE" | "DEFAULT" }>;
};

export const recipeTargetLabels = { VARIANT: "Size món", OPTION_VALUE: "Tùy chọn / topping", INVENTORY_ITEM: "Bán thành phẩm" } as const;
export type RecipeTarget = keyof typeof recipeTargetLabels;
export const scaleLabels = { NONE: "Cố định", SUGAR_LEVEL: "Theo mức đường", ICE_LEVEL: "Theo mức đá" } as const;
export type Scale = keyof typeof scaleLabels;
export type RecipeIngredient = { inventoryItemId: string; quantity: string; scaleBy: Scale; note: string };
export type Recipe = WorkflowRecord & {
  targetType: RecipeTarget; variantId: string | null; optionValueId: string | null; outputItemId: string | null;
  versionNo: number; yieldQuantity: string; changeReason: string; itemCount?: number;
  approvedAt?: string | null; reviewedById?: string | null;
  items?: Array<RecipeIngredient & { id: string; itemCode: string; itemName: string; unitCode: string }>;
  steps?: Array<{ stepNo: number; instruction: string }>;
};
export type Requirements = {
  lines: Array<{ index: number; sku: string; recipeIds: string[]; steps: string[]; errors: Array<{ code: string; message: string }> }>;
  totals: Array<{ inventoryItemId: string; code: string; name: string; kind?: InventoryItem["kind"]; quantity: string; unitCode: string }>;
};

export const recipePath = "/catalog/recipes";
export const pricingPath = "/catalog/price-lists";
export const listRecipes = (page: number, status: string, targetType: string, productId: string) =>
  operationPage<Recipe>(recipePath, page, { status, targetType, productId });
export const listPriceLists = (page: number, status: string) => operationPage<PriceList>(pricingPath, page, { status });
export const getRecipe = (id: string) => readOperation<Recipe>(`${recipePath}/${id}`);
export const getPriceList = (id: string) => readOperation<PriceList>(`${pricingPath}/${id}`);
export const listCatalogProducts = () => allOperationRows((page, pageSize) => listProducts({}, page, pageSize));

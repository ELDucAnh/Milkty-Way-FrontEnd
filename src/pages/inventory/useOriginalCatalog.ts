import { useCallback, useEffect, useMemo } from "react";
import { useToast } from "../../components/common/useToast";
import { ApiError, getBackendBranchId } from "../../utils/backend-auth";
import { type DemoState, type Ingredient, type Product, type RecipeVersion, type StoreBranch } from "../shared/business-demo";
import { allOperationRows, canOperate, inBranchScope, listTerminals, operationPage, writeOperation, type StaffRow } from "../shared/operations-api";
import { uuidPattern } from "../shared/operations-ui";
import { getRecipe, listCatalogProducts, recipeActorName, recipePath, scaleLabels, type Recipe } from "./catalog-workflow-api";
import { createProductLock, getProduct, getProductReadiness, listBranches, listCategories, listManagedBranches, listProductLocks, listProducts, releaseProductLock, setProductStatus, type Branch, type ProductDetail, type ProductLock, type ProductSummary } from "./inventory-api";
import { useInventoryQuery } from "./inventory-ui";
import { listInventoryItems, inventoryDimensions } from "./inventory-api";
import { loadPosMenu } from "../sales/pos-catalog-api";

const emptySchedule = { "Ca sáng": "—", "Ca chiều": "—", "Ca tối": "—" };
const emptyData: DemoState = {
  stores: [], categories: [], products: [], recipes: [], ingredients: [], lots: [], units: [],
  batches: [], purchaseOrders: [], receipts: [], plans: [], allocations: [], countSnapshots: [],
  counts: [], reconciliations: [], ignoredThresholds: [], masterFixedPlans: [],
  temporaryOverrides: [], distributionHistory: [], branchStaff: [],
};
const emptyRecipes = { recipes: [], ingredients: [], recipeDetails: [], recipeHistory: [] };
const emptyAvailability = { locks: new Map<string, ProductLock[]>(), menu: null, complete: true };

async function loadAvailability(branches: Branch[]) {
  if (canOperate("catalog.branchAvailability")) {
    const results = await Promise.allSettled(branches.filter(({ id }) => inBranchScope(id)).map(async (branch) =>
      [branch.code, await listProductLocks(branch.id)] as const));
    const locks = new Map(results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []));
    return { locks, menu: null, complete: locks.size === results.length };
  }
  const branchId = getBackendBranchId();
  return branchId ? { ...emptyAvailability, menu: await loadPosMenu(branchId) } : emptyAvailability;
}

function productLocks(id: string, { locks, menu }: Awaited<ReturnType<typeof loadAvailability>>) {
  return [...locks].filter(([, entries]) => entries.some((entry) => entry.target.type === "PRODUCT" && entry.target.productId === id))
    .map(([code]) => code)
    .concat(menu?.products.some((entry) => entry.id === id && entry.unavailableReason === "LOCKED") ? [menu.branch.code] : []);
}

function originalProduct(row: ProductSummary | ProductDetail, lockedStoreIds: string[]): Product {
  return {
    id: row.id, code: row.code, name: row.name, category: row.categoryId,
    variants: row.variants.filter((variant) => variant.isActive).flatMap((variant) => {
      const price = variant.currentPriceVnd ?? ("pendingPriceVnd" in variant ? Number(variant.pendingPriceVnd ?? NaN) : NaN);
      return [{ size: variant.sizeCode === "ONE" ? "Phần" : variant.sizeCode, price }];
    }),
    cogsBySize: {}, toppings: [], lockedStoreIds,
    status: row.status === "DRAFT" ? "pending-recipe" : row.status === "INACTIVE" ? "inactive" : lockedStoreIds.length ? "branch-locked" : "active",
    note: "description" in row ? row.description : "",
    ...(typeof row.createdAt === "string" && Number.isFinite(Date.parse(row.createdAt)) ? { createdAt: row.createdAt } : {}),
    ...(row.imageUrl ? { imageName: row.imageUrl } : {}),
  };
}

async function loadOriginalRecipes(products: Pick<ProductSummary, "id" | "variants">[], productId?: string, status = "") {
  const summaries = await allOperationRows<Recipe>((page, size) => operationPage(recipePath, page,
    { productId: productId ?? "", status }, size));
  const visible = summaries.filter(({ status, targetType }) => (status === "DRAFT" || status === "PENDING_APPROVAL" || status === "APPROVED") && targetType !== "OPTION_VALUE");
  const details: Recipe[] = [];
  for (let index = 0; index < visible.length; index += 12) {
    details.push(...await Promise.all(visible.slice(index, index + 12).map(async ({ id, estimatedCostVnd }) => ({
      ...await getRecipe(id), estimatedCostVnd,
    }))));
  }
  const ingredients = new Map<string, Ingredient>();
  if (!productId && !status && canOperate("inventory.read")) {
    for (const row of await listInventoryItems()) {
      ingredients.set(row.id, {
        id:row.id, name:row.name, code:row.code, baseUnit:row.baseUnit, dimension:inventoryDimensions[row.dimension],
        group:(row.group ?? row.kind).toLowerCase() as Ingredient["group"], minimum:Number(row.minimum),
        storage:row.storage, shelfLifeDays:row.shelfLifeDays, tier:row.kind === "PREPARED" ? "F1" : "F0",
      });
    }
  }
  const variants = new Map(products.flatMap((product) => product.variants.map((variant) => [variant.id, { product, variant }] as const)));
  const recipeHistory = productId ? summaries.flatMap((recipe) => {
    const target = recipe.variantId ? variants.get(recipe.variantId) : undefined;
    if (target?.product.id !== productId) return [];
    return [{
      id: recipe.id, code: recipe.code, version: recipe.versionNo,
      size: target.variant.sizeCode === "ONE" ? "Phần" : target.variant.sizeCode,
      effectiveDate: recipe.approvedAt?.slice(0, 10) ?? "", approver: recipeActorName(recipe.actors?.reviewedBy),
      changeReason: recipe.changeReason, status: recipe.status,
    }];
  }) : [];
  const recipes: RecipeVersion[] = details.map((recipe) => {
    const target = recipe.variantId ? variants.get(recipe.variantId) : undefined;
    const kind = recipe.targetType === "INVENTORY_ITEM" ? "prep" : "drink";
    const lines: RecipeVersion["ingredients"] = (recipe.items ?? []).map((item) => {
      if (!ingredients.has(item.inventoryItemId)) ingredients.set(item.inventoryItemId, { id: item.inventoryItemId, name: item.itemName, code: item.itemCode,
        baseUnit: item.unitCode, dimension: "count", group: "prepared", minimum: 0, storage: "", shelfLifeDays: null });
      return { id: item.id, ingredientId: item.inventoryItemId, quantity: Number(item.quantity), unit: item.unitCode,
        useType: "required", note: item.note, optionRule: item.scaleBy === "NONE" ? "" : scaleLabels[item.scaleBy] };
    });
    return { id: recipe.id, code: recipe.code, kind, productId: target?.product.id ?? null, outputIngredientId: recipe.outputItemId,
      size: kind === "prep" ? "Mẻ" : target?.variant.sizeCode === "ONE" ? "Phần" : target?.variant.sizeCode ?? "Phần",
      yieldQuantity: Number(recipe.yieldQuantity), yieldUnit: kind === "prep" ? "—" : "ly", version: String(recipe.versionNo),
      effectiveDate: recipe.approvedAt?.slice(0, 10) ?? "", approver: recipeActorName(recipe.actors?.reviewedBy), changeReason: recipe.changeReason,
      priority: recipe.priority ?? 2,
      status: recipe.status === "APPROVED" ? "approved" : recipe.status === "PENDING_APPROVAL" ? "pending" : "draft", ingredients: lines,
    };
  });
  return { recipes, ingredients: [...ingredients.values()], recipeDetails: details, recipeHistory };
}

const productUuid = new RegExp(`^${uuidPattern}$`);

async function loadProductDetail(identifier: string) {
  try {
    if (productUuid.test(identifier)) return await getProduct(identifier);
    if (identifier.length > 100) return null;
    const matches = await allOperationRows((page, size) => listProducts({ q: identifier }, page, size));
    const match = matches.find(({ code }) => code.toLowerCase() === identifier.toLowerCase());
    return match ? await getProduct(match.id) : null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export function useOriginalCatalog(mode: "branches" | "categories" | "products" | "detail" | "create" | "recipes", productId?: string, productRecipeScope?: string) {
  const toast = useToast();
  const load = useCallback(async () => {
    const manageBranches = canOperate("branches.manage");
    const [branches, categories, products, staff, detail] = await Promise.all([
      mode === "categories" || mode === "create" ? Promise.resolve([]) : manageBranches ? listManagedBranches() : listBranches(),
      mode === "branches" ? Promise.resolve([]) : listCategories(),
      mode === "branches" || mode === "create" || mode === "detail" ? Promise.resolve([]) : listCatalogProducts(),
      mode === "branches" && canOperate("users.read")
        ? allOperationRows<StaffRow>((page, size) => operationPage("/users", page, {}, size))
        : Promise.resolve([]),
      mode === "detail" && productId ? loadProductDetail(productId) : Promise.resolve(null),
    ]);
    const scope = branches.filter((branch) => inBranchScope(branch.id));
    const counts = new Map(await Promise.all(mode === "branches" ? scope.map(async (branch) =>
      [branch.id, (await listTerminals(branch.id)).length] as const,
    ) : []));
    const [availability, { recipes, ingredients, recipeDetails, recipeHistory }] = await Promise.all([
      detail ? loadAvailability(branches) : emptyAvailability,
      detail ? loadOriginalRecipes([detail], detail.id) : mode === "recipes" ? loadOriginalRecipes(products) : emptyRecipes,
    ]);
    const stores: StoreBranch[] = branches.map((row) => ({
      id: row.code, code: row.code, name: row.name, area: "", address: row.address,
      manager: staff.find((entry) => entry.role === "BRANCH_MANAGER" && entry.assignments.some((assignment) => assignment.branchId === row.id))?.fullName ?? "",
      openingHours: row.operatingHours, posCount: counts.get(row.id) ?? 0, receiptSchedule: emptySchedule,
      status: row.isActive ? "active" : "suspended",
    }));
    const data: DemoState = {
      ...emptyData, stores, recipes, ingredients,
      categories: categories.map((row) => ({ id: row.id, code: row.code, key: row.id, name: row.name, description: row.description ?? "", active: row.isActive })),
      products: (detail ? [detail] : products).map((row) => originalProduct(row, productLocks(row.id, availability))),
    };
    return { data, branches, categories, products, detail, locks: availability.locks, recipeDetails, recipeHistory };
  }, [mode, productId]);
  const query = useInventoryQuery(load);
  const productBranches = mode === "products" ? query.data?.branches : undefined;
  const productRows = mode === "products" ? query.data?.products : undefined;
  const fetchAvailability = useCallback(() => productBranches ? loadAvailability(productBranches) : Promise.resolve(emptyAvailability), [productBranches]);
  const fetchProductRecipes = useCallback(() => productRows && productRecipeScope
    ? loadOriginalRecipes(productRows, productRecipeScope === "ALL" ? undefined : productRecipeScope, "APPROVED")
    : Promise.resolve(emptyRecipes), [productRows, productRecipeScope]);
  const availability = useInventoryQuery(fetchAvailability);
  const productRecipes = useInventoryQuery(fetchProductRecipes);
  useEffect(() => { if (query.error) toast.error(query.error); }, [query.error]);
  useEffect(() => {
    if (mode === "products" && (availability.error || availability.data?.complete === false)) {
      toast.error("Chưa tải được toàn bộ trạng thái khóa bán.");
    }
  }, [mode, availability.error, availability.data?.complete]);
  useEffect(() => {
    if (productRecipes.error) toast.error("Chưa tải được dữ liệu công thức. Danh mục sản phẩm vẫn khả dụng.");
  }, [productRecipes.error]);
  const records = useMemo(() => {
    const core = query.data;
    if (mode !== "products" || !core) return core;
    const supplemental = availability.data ?? emptyAvailability;
    const recipeData = productRecipes.data ?? emptyRecipes;
    return {
      ...core, locks: supplemental.locks, recipeDetails: recipeData.recipeDetails,
      data: {
        ...core.data, recipes: recipeData.recipes, ingredients: recipeData.ingredients,
        products: availability.data
          ? core.products.map((row) => originalProduct(row, productLocks(row.id, supplemental)))
          : core.data.products,
      },
    };
  }, [mode, query.data, availability.data, productRecipes.data]);
  return {
    records, data: records?.data ?? emptyData, loading: query.loading, reload: query.reload,
    reloadLocks: availability.reload, locksComplete: availability.data?.complete === true,
    productRecipesReady: !!productRecipes.data && !productRecipes.loading,
    productRecipesError: productRecipes.error, reloadProductRecipes: productRecipes.reload,
  };
}

export async function applyOriginalProductLock(records: NonNullable<ReturnType<typeof useOriginalCatalog>["records"]>, productId: string, branchCode: string, locked: boolean) {
  const branch = records.branches.find((row) => row.code === branchCode);
  if (!branch) throw new Error("Không tìm thấy chi nhánh.");
  const branchLocks = records.locks.get(branchCode);
  if (!branchLocks) throw new ApiError(422, "CA_LOCK_STATUS_UNAVAILABLE", "Chưa tải được trạng thái khóa bán của chi nhánh.");
  const active = branchLocks.find((entry) => entry.target.type === "PRODUCT" && entry.target.productId === productId);
  if (locked && !active) await createProductLock(branch.id, productId, "OTHER", "Tạm khóa bán theo thao tác trên frontend");
  if (!locked && active) await releaseProductLock(active.id);
}

export async function approvePendingRecipes(id: string) {
  const recipes = await allOperationRows<Recipe>((page, size) =>
    operationPage(recipePath, page, { productId: id, status: "PENDING_APPROVAL" }, size));
  const pending = recipes.filter(entry => entry.status === "PENDING_APPROVAL");
  for (const entry of pending) {
    await writeOperation(`${recipePath}/${entry.id}/approve`, "POST", {});
  }
  return pending.length;
}

const readinessLabels: Record<string, string> = {
  VARIANT_PRICE_MISSING: "Thiếu giá bán cho size",
  VARIANT_RECIPE_MISSING: "Thiếu công thức đã duyệt cho size",
  OPTION_PRICE_MISSING: "Thiếu giá mặc định cho topping",
  OPTION_RECIPE_MISSING: "Thiếu công thức cho topping",
  COMBO_ITEM_INACTIVE: "Món thành phần trong combo đã ngừng bán",
  COMBO_EMPTY: "Combo chưa có món thành phần",
  CATEGORY_INACTIVE: "Nhóm món đang ngừng sử dụng",
  NO_ACTIVE_VARIANT: "Chưa có size nào đang hoạt động",
};
export function readinessMessage(problems: Array<{ code: string; message?: string }>) {
  return problems.map(({ code, message }) => readinessLabels[code] ?? message ?? code).join("; ");
}

export async function approveAndActivateOriginalProduct(id: string) {
  await approvePendingRecipes(id);
  const product = await getProduct(id);
  if (product.status !== "ACTIVE") {
    const readiness = await getProductReadiness(id);
    if (!readiness.isReady) throw new ApiError(409, "CA_PRODUCT_NOT_READY", "Chưa đủ điều kiện mở bán: " + readinessMessage(readiness.problems));
    await setProductStatus(product);
  }
}

import { allOperationRows, operationPage } from "../shared/operations-api";
import { getRecipe, listCatalogProducts, recipePath, type Recipe } from "../inventory/catalog-workflow-api";
import type { InventoryItem } from "../inventory/inventory-api";

export async function approvedRecipes(targetType: "VARIANT" | "INVENTORY_ITEM") {
  const summaries = await allOperationRows<Recipe>((page, size) =>
    operationPage(recipePath, page, { targetType, status: "APPROVED" }, size),
  );
  const recipes: Recipe[] = [];
  for (let i = 0; i < summaries.length; i += 5) {
    recipes.push(
      ...(await Promise.all(summaries.slice(i, i + 5).map((r) => (r.items ? r : getRecipe(r.id))))),
    );
  }
  return recipes.filter((r) => r.status === "APPROVED" && r.targetType === targetType && r.items?.length);
}
export function recipeView(r: Recipe, ingredients: InventoryItem[]) {
  const output = ingredients.find((i) => i.id === r.outputItemId);
  return {
    id: r.id,
    code: r.code,
    kind: r.outputItemId ? "prep" : "drink",
    status: "approved",
    outputIngredientId: r.outputItemId,
    yieldQuantity: Number(r.yieldQuantity),
    yieldUnit: output?.baseUnit ?? "",
    productId: "",
    size: "",
    ingredients: (r.items ?? []).map((l) => ({
      ingredientId: l.inventoryItemId,
      quantity: Number(l.quantity),
      unit: l.unitCode ?? ingredients.find((i) => i.id === l.inventoryItemId)?.baseUnit ?? "",
    })),
  };
}
export async function menuLinks(ingredients: InventoryItem[]) {
  const [drinks, products] = await Promise.all([approvedRecipes("VARIANT"), listCatalogProducts()]);
  const recipes = drinks.map((r) => {
    const product = products.find((p) => p.variants.some((v) => v.id === r.variantId));
    const variant = product?.variants.find((v) => v.id === r.variantId);
    return { ...recipeView(r, ingredients), productId: product?.id ?? "", size: variant?.sizeCode ?? "—" };
  });
  return { recipes, products };
}

export interface PosProduct {
 id: number; name: string; sku: string; price: number; stock: number; category: string;
 isHotSale?: boolean; hotRank?: number; soldToday?: number; lockedBranches?: string[];
 recipeItems?: { name: string; baseAmount: number; unit: string; tier: "F0" | "F1"; scaleWithSugar?: boolean; scaleWithIce?: boolean }[];
 prepSteps?: string[];
}
export const products: PosProduct[] = [];

export function isPosProductAvailable(product: PosProduct, branchId: string): boolean {
 return !!branchId && product.stock > 0 && !product.lockedBranches?.includes(branchId);
}

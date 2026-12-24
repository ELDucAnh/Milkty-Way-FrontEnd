import { ApiError, staffRequest } from "../../utils/backend-auth";

type Size = "M" | "L" | "ONE";

export type MenuOptionGroup = {
  id: string;
  name: string;
  selectionMode: "SINGLE" | "MULTIPLE";
  values: Array<{ id: string; name: string }>;
};

export type MenuProduct = {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  imageUrl: string | null;
  tags: string[];
  isAvailable: boolean;
  unavailableReason: "LOCKED" | "VARIANTS_UNAVAILABLE" | "COMPONENT_UNAVAILABLE" | "PRICE_MISSING" | null;
  priceFromVnd: number | null;
  variants: Array<{
    id: string;
    sku: string;
    sizeCode: Size;
    displayName: string;
    priceVnd: number | null;
    isAvailable: boolean;
  }>;
  optionGroups: Array<{
    optionGroupId: string;
    code: string;
    isRequired: boolean;
    minSelect: number;
    maxSelect: number | null;
    maxQuantityPerValue: number;
    values: Array<{
      optionValueId: string;
      code: string;
      isDefault: boolean;
      priceVnd: number | null;
      isAvailable: boolean;
    }>;
  }>;
  comboItems: Array<{ variantId: string; sku: string; productName: string; quantity: number }>;
};

export type PosMenu = {
  branch: { id: string; code: string; name: string };
  categories: Array<{ id: string; name: string }>;
  optionGroups: MenuOptionGroup[];
  products: MenuProduct[];
};

export type CartLine = {
  id: string;
  productName: string;
  variantLabel: string;
  variantId: string;
  quantity: number;
  note: string;
  clientUnitPriceVnd: number | null;
  options: Array<{ optionValueId: string; name: string; quantity: number }>;
};

export const MAX_CART_LINES = 50;
export const MAX_LINE_QUANTITY = 99;
export const MAX_LINE_OPTIONS = 20;

export async function loadPosMenu(branchId: string): Promise<PosMenu> {
  return (await staffRequest<PosMenu>(
    `/catalog/menu?branchId=${encodeURIComponent(branchId)}`, { cache: "no-store" },
  )).data;
}

export async function loadPosMenuProduct(branchId: string, productId: string): Promise<MenuProduct> {
  return (await staffRequest<MenuProduct>(
    `/catalog/menu/products/${encodeURIComponent(productId)}?branchId=${encodeURIComponent(branchId)}`, { cache: "no-store" },
  )).data;
}

export function posApiError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "CA_BRANCH_NOT_FOUND") return "Chi nhánh không tồn tại hoặc đang tạm ngừng.";
    if (error.status === 401 || error.status === 403) return "Phiên hoặc quyền truy cập POS đã thay đổi. Vui lòng đăng nhập lại.";
    if (error.status === 429) return "Yêu cầu quá nhanh. Vui lòng thử lại sau ít phút.";
    if (error.status === 422) return "Yêu cầu chưa hợp lệ. Vui lòng kiểm tra size, tùy chọn và số lượng.";
  }
  return "Chưa nhận được dữ liệu từ máy chủ. Vui lòng thử lại.";
}

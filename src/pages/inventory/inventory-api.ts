import { ApiError, getScopeBranches, staffRequest, staffResponse } from "../../utils/backend-auth";
import { allOperationRows, operationPage } from "../shared/operations-api";
import { privateFileError } from "../shared/private-files-api";

export const inventoryDimensions = { MASS: "mass", VOLUME: "volume", COUNT: "count" } as const;

export type InventoryUnit = {
  id: string;
  code: string;
  name: string;
  dimension: keyof typeof inventoryDimensions;
};

export type InventoryGroup = "TEA" | "DAIRY" | "SYRUP" | "TOPPING" | "PACKAGING" | "PREPARED";

type InventoryItemFields = {
  code: string;
  name: string;
  baseUnitId: string;
  minimum: string;
  storage: string;
  shelfLifeDays: number | null;
};

export type InventoryItem = InventoryItemFields & {
  id: string;
  group: InventoryGroup | null;
  kind: "RAW" | "PREPARED" | "PACKAGING";
  baseUnit: string;
  dimension: InventoryUnit["dimension"];
  isActive: boolean;
  lockVersion: number;
};

export type DeliveryZone = {
  name: string;
  areaCode: string;
  feeVnd: number;
  isActive: boolean;
};

export type BranchFields = {
  code: string;
  name: string;
  address: string;
  phone: string | null;
  operatingHours: string;
  isActive: boolean;
  acceptsOnline: boolean;
  maxPendingOnline: number;
};

export type Branch = BranchFields & {
  id: string;
  deliveryZones: Array<DeliveryZone & { id: string }>;
};

export type CategoryFields = {
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
};

export type Category = CategoryFields & { id: string };

export const productTypes = { DRINK: "Đồ uống", FOOD: "Đồ ăn", COMBO: "Combo" } as const;
export const productStatuses = { DRAFT: "Bản nháp", ACTIVE: "Đang bán", INACTIVE: "Ngừng bán" } as const;
export const productTags = {
  BEST_SELLER: "Bán chạy",
  FAVORITE: "Yêu thích",
  NEW: "Món mới",
  SEASONAL: "Theo mùa",
  REFRESHING: "Giải khát",
  SAVING: "Tiết kiệm",
} as const;

export type ProductType = keyof typeof productTypes;
export type ProductStatus = keyof typeof productStatuses;
export type ProductTag = keyof typeof productTags;
export type SizeCode = "M" | "L" | "ONE";

export type ProductFields = {
  name: string;
  categoryId: string;
  description: string;
  tags: ProductTag[];
  isFeatured: boolean;
  featuredRank: number | null;
  sortOrder: number;
};

export type Variant = {
  id: string;
  sku: string;
  sizeCode: SizeCode;
  displayName: string;
  isActive: boolean;
  currentPriceVnd: number | null;
};

type OptionFields = {
  code: string;
  name: string;
  sortOrder: number;
};

type OptionGroupFields = OptionFields & {
  kind: "SUGAR_LEVEL" | "ICE_LEVEL" | "TOPPING" | "OTHER";
  selectionMode: "SINGLE" | "MULTIPLE";
};

type OptionValueFields = OptionFields & { recipeFactor?: string | null };
type OptionUpdate = Partial<Pick<OptionFields, "name" | "sortOrder"> & { isActive: boolean }>;

export type OptionValue = OptionFields & {
  id: string;
  isActive: boolean;
  recipeFactor: string | null;
};

export type OptionGroup = OptionGroupFields & {
  id: string;
  isActive: boolean;
  values: OptionValue[];
};

export type OptionConfig = {
  optionGroupId: string;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number | null;
  maxQuantityPerValue: number;
  sortOrder?: number;
  values: Array<{ optionValueId: string; isDefault?: boolean; sortOrder?: number }>;
};

type RecipeRef = { id: string; code: string; versionNo: number };

export type ProductSummary = Omit<ProductFields, "description"> & {
  id: string;
  code: string;
  type: ProductType;
  status: ProductStatus;
  imageUrl: string | null;
  lockVersion: number;
  createdAt?: string;
  updatedAt: string;
  priceFromVnd: number | null;
  variants: Variant[];
};

export type ProductDetail = Omit<ProductSummary, "priceFromVnd" | "variants"> & {
  description: string;
  createdAt: string;
  variants: Array<Variant & { sortOrder: number; pendingPriceVnd: number | null; approvedRecipe: RecipeRef | null }>;
  optionGroups: Array<Omit<OptionConfig, "values"> & {
    name: string;
    kind: OptionGroup["kind"] | null;
    values: Array<OptionConfig["values"][number] & { name: string; isActive: boolean; currentPriceVnd: number | null }>;
  }>;
  comboItems: Array<{ variantId: string; sku: string; productName: string; quantity: number }>;
  readiness: { isReady: boolean; problems: Array<{ code: string; sku?: string; variantId?: string; optionGroupId?: string; optionValueId?: string }> };
};

export type NewProduct = ProductFields & {
  code: string;
  type: ProductType;
  variants: Array<{ sizeCode: SizeCode; displayName?: string }>;
  optionGroups?: OptionConfig[];
  comboItems?: Array<{ componentVariantId: string; quantity: number }>;
  initialPrices?: {
    effectiveFrom: string;
    variants: Array<{ sizeCode: SizeCode; priceVnd: number }>;
    optionOverrides?: Array<{ optionValueId: string; priceVnd: number }>;
  };
  initialRecipes?: Array<{
    sizeCode: SizeCode;
    changeReason: string;
    items: Array<{ inventoryItemId: string; quantity: string; note: string }>;
  }>;
};

type ProductFilters = {
  q?: string;
  categoryId?: string;
  type?: ProductType;
  status?: ProductStatus;
  sort?: "sortOrder" | "code" | "name" | "updatedAt";
};

const productsPath = "/catalog/products";
const categoriesPath = "/catalog/categories";
const branchPath = "/branches";

async function send<T>(path: string, method: string, body: unknown): Promise<T> {
  return (await staffRequest<T>(path, { method, body: JSON.stringify(body) })).data;
}

const inventoryItemsPath = "/inventory/items";
export const listInventoryUnits = async () => (await staffRequest<InventoryUnit[]>("/inventory/units")).data;
export const listInventoryItems = (includeInactive = false) => allOperationRows<InventoryItem>((page, size) =>
  operationPage(inventoryItemsPath, page, { includeInactive: String(includeInactive) }, size));
export const listManagedInventoryItems = () => listInventoryItems(true);
export const getInventoryItem = async (id: string) =>
  (await staffRequest<InventoryItem>(`${inventoryItemsPath}/${encodeURIComponent(id)}`)).data;
export const createInventoryItem = (fields: InventoryItemFields & { group: InventoryGroup }) =>
  send<InventoryItem>(inventoryItemsPath, "POST", fields);
export type InventoryItemEdit = Pick<InventoryItemFields, "name" | "minimum" | "storage" | "shelfLifeDays">;

export function inventoryItemChanges(item: InventoryItem, fields: InventoryItemEdit) {
  const changes: Partial<InventoryItemEdit> = {};
  const name = fields.name.trim().normalize("NFC");
  const storage = fields.storage.trim();
  if (name !== item.name) changes.name = name;
  if (storage !== item.storage) changes.storage = storage;
  if (fields.shelfLifeDays !== item.shelfLifeDays) changes.shelfLifeDays = fields.shelfLifeDays;
  if (Number(fields.minimum) !== Number(item.minimum)) changes.minimum = fields.minimum;
  return changes;
}

export const updateInventoryItem = (item: InventoryItem, changes: Partial<InventoryItemEdit>) =>
  send<InventoryItem>(`${inventoryItemsPath}/${encodeURIComponent(item.id)}`, "PATCH", { lockVersion: item.lockVersion, ...changes });

export async function listBranches(includeInactive = false): Promise<Branch[]> {
  const first = await staffRequest<Branch[]>(`${branchPath}?includeInactive=${includeInactive}&pageSize=100`);
  if (!first.meta || first.data.length >= first.meta.total) return first.data;
  const { total, pageSize } = first.meta;
  const remaining = await Promise.all(Array.from({ length: Math.ceil(total / pageSize) - 1 }, (_, index) =>
    staffRequest<Branch[]>(`${branchPath}?includeInactive=${includeInactive}&pageSize=${pageSize}&page=${index + 2}`),
  ));
  return first.data.concat(...remaining.map(({ data }) => data));
}

export const listManagedBranches = () => listBranches(true);
export async function listScopedBranches() {
  const scoped = getScopeBranches();
  return scoped.length ? scoped : listBranches();
}
export const saveBranch = (id: string | undefined, fields: BranchFields) =>
  send<Branch>(id ? `${branchPath}/${id}` : branchPath, id ? "PATCH" : "POST", fields);
export const saveDeliveryZones = (id: string, zones: DeliveryZone[]) =>
  send<unknown>(`${branchPath}/${id}/delivery-zones`, "PUT", { zones });

export const listCategories = async () => (await staffRequest<Category[]>(categoriesPath)).data;
export function saveCategory(id: string | undefined, { code, ...fields }: CategoryFields) {
  return send<Category>(id ? `${categoriesPath}/${id}` : categoriesPath, id ? "PATCH" : "POST", id ? fields : { code, ...fields });
}

export function listProducts(filters: ProductFilters, page = 1, pageSize = 15) {
  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  for (const [key, value] of Object.entries(filters)) {
    if (value) query.set(key, value);
  }
  return staffRequest<ProductSummary[]>(`${productsPath}?${query}`);
}

export const getProduct = async (id: string) =>
  (await staffRequest<ProductDetail>(`${productsPath}/${encodeURIComponent(id)}`)).data;
export const createProduct = (fields: NewProduct) => send<ProductDetail>(productsPath, "POST", fields);
export const deleteProduct = async (id: string) => {
  await staffRequest<void>(`${productsPath}/${encodeURIComponent(id)}`, { method: "DELETE" });
};
export const uploadProductImage = async (id: string, image: File) =>
  (await (await staffResponse(`${productsPath}/${encodeURIComponent(id)}/image`, {
    method: "PUT", headers: { "Content-Type": image.type }, body: image,
  }, 40_000)).json() as { data: { imageUrl: string; lockVersion: number } }).data;
export const deleteProductImage = async (id: string) => {
  await staffRequest<void>(`${productsPath}/${encodeURIComponent(id)}/image`, { method: "DELETE" });
};
export const getProductReadiness = async (id: string) =>
  (await staffRequest<ProductDetail["readiness"]>(`${productsPath}/${encodeURIComponent(id)}/readiness`)).data;
export const updateProduct = (id: string, fields: ProductFields, lockVersion: number) =>
  send<ProductDetail>(`${productsPath}/${id}`, "PATCH", { ...fields, lockVersion });
export const setProductStatus = (product: ProductDetail, reason?: string) =>
  reason === undefined
    ? send<ProductDetail>(`${productsPath}/${product.id}/activate`, "POST", { lockVersion: product.lockVersion })
    : send<ProductDetail>(`${productsPath}/${product.id}/deactivate`, "POST", { lockVersion: product.lockVersion, reason });

export const addVariant = (productId: string, sizeCode: SizeCode) =>
  send<ProductDetail>(`${productsPath}/${productId}/variants`, "POST", { sizeCode });
export const updateVariant = (id: string, fields: { displayName: string; sortOrder: number; isActive: boolean }) =>
  send<ProductDetail>(`/catalog/variants/${id}`, "PATCH", fields);
const optionGroupsPath = "/catalog/option-groups";
export const listOptionGroups = async () => (await staffRequest<OptionGroup[]>(optionGroupsPath)).data;
export const createOptionGroup = (fields: OptionGroupFields) =>
  send<OptionGroup>(optionGroupsPath, "POST", fields);
export const updateOptionGroup = (id: string, fields: OptionUpdate) =>
  send<OptionGroup>(`${optionGroupsPath}/${encodeURIComponent(id)}`, "PATCH", fields);
export const createOptionValue = (groupId: string, fields: OptionValueFields) =>
  send<OptionGroup>(`${optionGroupsPath}/${encodeURIComponent(groupId)}/values`, "POST", fields);
export const updateOptionValue = (id: string, fields: OptionUpdate & { recipeFactor?: string | null }) =>
  send<OptionGroup>(`/catalog/option-values/${encodeURIComponent(id)}`, "PATCH", fields);
export const updateProductOptions = (product: ProductDetail, optionGroups: OptionConfig[]) =>
  send<ProductDetail>(`${productsPath}/${product.id}/options`, "PUT", { lockVersion: product.lockVersion, optionGroups });
export const updateComboItems = (product: ProductDetail, items: Array<{ componentVariantId: string; quantity: number }>) =>
  send<ProductDetail>(`${productsPath}/${product.id}/combo-items`, "PUT", { lockVersion: product.lockVersion, items });

export async function listComboProducts() {
  const filters = { status: "ACTIVE", sort: "name" } as const;
  const first = await listProducts(filters, 1, 100);
  const totalPages = Math.ceil((first.meta?.total ?? first.data.length) / 100);
  const pages = await Promise.all(Array.from({ length: Math.max(0, totalPages - 1) }, (_, index) =>
    listProducts(filters, index + 2, 100),
  ));
  return [first, ...pages].flatMap(({ data }) => data).filter((product) => product.type !== "COMBO");
}

export const lockReasons = {
  OUT_OF_STOCK: "Hết nguyên liệu",
  EQUIPMENT_ISSUE: "Sự cố thiết bị",
  QUALITY_ISSUE: "Vấn đề chất lượng",
  OTHER: "Lý do khác",
} as const;
export type LockReason = keyof typeof lockReasons;
export type ProductLock = {
  id: string;
  reason: LockReason;
  note: string;
  target: { type: "PRODUCT" | "VARIANT" | "OPTION_VALUE"; productId: string | null };
};
const locksPath = (branchId: string) => `/catalog/branches/${branchId}/menu-locks`;
export const listProductLocks = async (branchId: string) =>
  (await staffRequest<ProductLock[]>(`${locksPath(branchId)}?active=true`)).data;
export const createProductLock = (branchId: string, productId: string, reason: LockReason, note: string) =>
  send<ProductLock>(locksPath(branchId), "POST", { productId, reason, note });
export const releaseProductLock = (lockId: string) =>
  send<ProductLock>(`/catalog/menu-locks/${lockId}/release`, "POST", {});

const errorLabels: Record<string, string> = {
  BR_TERMINAL_ALREADY_EXISTS: "Chi nhánh đã có quầy POS. Mỗi chi nhánh chỉ có một quầy.",
  BR_ASSIGNMENT_TERMINAL_CHANGED: "Quầy của chi nhánh đã thay đổi. Kiểm tra lại chi nhánh và quầy rồi lưu.",
  BR_SHIFT_TERMINAL_CHANGED: "Quầy hoặc trạng thái ca đã thay đổi. Kiểm tra lại trước khi mở ca.",
  BR_TERMINAL_INACTIVE: "Quầy hoặc chi nhánh đang tạm ngưng.",
  VALIDATION_ERROR: "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường đã nhập.",
  BR_OPEN_SHIFT_EXISTS: "Chi nhánh còn ca đang mở. Đóng ca trước khi ngừng hoạt động.",
  BR_RESOURCE_CONFLICT: "Mã đã được dùng hoặc quầy đã có ca đang mở.",
  BR_SHIFT_CLOSED: "Ca này đã được đóng. Vui lòng tải lại danh sách.",
  CA_VERSION_CONFLICT: "Dữ liệu vừa được cập nhật. Vui lòng tải bản mới nhất và kiểm tra lại trước khi lưu.",
};

export function inventoryError(error: unknown): string {
  const fileMessage = privateFileError(error);
  if (fileMessage) return fileMessage;
  if (!(error instanceof ApiError)) {
    if (error instanceof Error && !(error instanceof TypeError) && error.name !== "AbortError" && error.name !== "TimeoutError" && error.message.trim()) {
      return error.message;
    }
    return "Không kết nối được máy chủ. Vui lòng thử lại.";
  }
  if (error.status === 401) return "Phiên đã hết hạn. Vui lòng đăng nhập lại.";
  if (error.code === "CA_SELF_APPROVAL_FORBIDDEN") return error.message;
  if ((error.code === "CA_OPTION_IN_USE" || error.code === "CA_CATEGORY_IN_USE") && Array.isArray(error.details?.products)) {
    const codes = error.details.products.filter((code): code is string => typeof code === "string");
    if (codes.length) return `${error.message} Mã món liên quan: ${codes.join(", ")}.`;
  }
  if (error.code && errorLabels[error.code]) return errorLabels[error.code];
  if (error.code && /^(CA|IN|AU|BR|OR|SO)_/.test(error.code) && error.message && error.status !== 500) {
    return error.message;
  }
  if (error.status === 403) return "Bạn không có quyền thực hiện thao tác này.";
  if (error.status === 404) return "Không tìm thấy dữ liệu này.";
  if (error.status === 409) return "Dữ liệu trùng hoặc trạng thái đã thay đổi. Vui lòng kiểm tra lại.";
  if (error.status === 413) return "Dữ liệu hoặc tệp tải lên vượt quá dung lượng cho phép của máy chủ.";
  return "Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.";
}

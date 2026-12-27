import { ApiError } from "../../utils/backend-auth";
import { inventoryError, listProducts, type ProductSummary } from "../inventory/inventory-api";
import { allOperationRows, operationPage, readOperation, writeOperation } from "../shared/operations-api";
import { channelLabels, type SalesChannel } from "./sales-support";

type Reference = { id: string; code: string; name: string };
export const promotionTextLimits = { benefit: 200, naturalRuleText: 2000 };
export type PromotionFields = {
    code: string;
    name: string;
    description: string;
    benefit: string;
    naturalRuleText: string;
    discountType: "PERCENT" | "FIXED" | "BUY_X_GET_Y";
    discountValue: number;
    buyQuantity: number | null;
    giftQuantity: number | null;
    minQuantity: number;
    channels: Uppercase<SalesChannel>[];
    branchMode: "ALL" | "INCLUDE" | "EXCLUDE";
    startsOn: string;
    endsOn: string;
    hourFrom: string;
    hourTo: string;
    budgetVnd: number;
    usageLimit: number;
    usageScope: "CHAIN" | "BRANCH" | "DAILY";
    oncePerMember: boolean;
    stackWithMemberTier: boolean;
    stacking: "EXCLUSIVE" | "STACKABLE";
    priority: number;
    branchIds: string[];
    productId: string | null;
    categoryId: string | null;
};

export type Promotion = Omit<PromotionFields, "productId" | "categoryId" | "branchIds"> & {
    id: string;
    status: "DRAFT" | "ACTIVE" | "ENDED";
    effectiveStatus: "DRAFT" | "SCHEDULED" | "ACTIVE" | "ENDED";
    lockVersion: number;
    product: Reference | null;
    category: Reference | null;
    branches: Reference[];
    hasRedemptions?: boolean;
    usage: { count: number; budgetUsedVnd?: number; byBranch?: { branchId: string; count: number }[] };
};

export const listPromotions = () => allOperationRows<Promotion>((page, size) =>
    operationPage("/promotions", page, {}, size));
export const promotionDetail = (id: string) => readOperation<Promotion>(`/promotions/${id}`);
export function promotionEnd({ endsOn, hourTo }: Pick<Promotion, "endsOn" | "hourTo">) {
    const end = Date.parse(`${endsOn}T${hourTo}:00+07:00`);
    return hourTo === "23:59" ? end + 60_000 : end;
}

export const availableCounterPromotions = (branchId: string, channel: "COUNTER" | "TAKEAWAY" = "COUNTER") =>
    readOperation<Pick<Promotion, "code" | "name" | "benefit" | "naturalRuleText">[]>(
        "/promotions/available?" + new URLSearchParams({ branchId, channel }),
    );
export function deletePromotionDraft(row: Promotion) {
    if (row.status !== "DRAFT") throw new Error("Chỉ được xóa khuyến mãi nháp.");
    return writeOperation<void>(`/promotions/${row.id}?lockVersion=${row.lockVersion}`, "DELETE");
}
export const activatePromotion = (row: Promotion) =>
    writeOperation<Promotion>(`/promotions/${row.id}/activate`, "POST", { lockVersion: row.lockVersion });

export const loadPromotionProducts = () =>
    allOperationRows<ProductSummary>((page, size) => listProducts({}, page, size));

export function savePromotion(fields: PromotionFields, editing: Promotion | null) {
    if (!editing) return writeOperation<Promotion>("/promotions", "POST", fields);
    const previous = {
        ...editing, branchIds: editing.branches.map(b => b.id),
        productId: editing.product?.id ?? null, categoryId: editing.category?.id ?? null,
    };
    // Don't resubmit unchanged scope. The branch matrix can leave an empty INCLUDE or EXCLUDE set.
    const changes = Object.fromEntries(Object.entries(fields).filter(([key, value]) => {
        const old = previous[key as keyof PromotionFields];
        return Array.isArray(value) && Array.isArray(old)
            ? value.length !== old.length || value.some(id => !old.some(item => item === id))
            : value !== old;
    }));
    if (!Object.keys(changes).length) return Promise.resolve(editing);
    return writeOperation<Promotion>(`/promotions/${editing.id}`, "PATCH", { ...changes, lockVersion: editing.lockVersion });
}

export function appliesAtBranch(row: Pick<Scope, "branches" | "branchMode">, id: string) {
    if (row.branchMode === "ALL") return true;
    return row.branches.some(branch => branch.id === id) === (row.branchMode === "INCLUDE");
}

export async function setBranchScope(branchId: string, enabled: boolean, rows: Promotion[]) {
    const promotions = rows.filter(row => row.status !== "ENDED" && appliesAtBranch(row, branchId) !== enabled)
        .map(({ id, lockVersion }) => ({ id, lockVersion }));
    // BE limits each atomic batch to 100 distinct programs.
    for (let i = 0; i < promotions.length; i += 100) {
        try {
            await writeOperation("/promotions/branch-scope", "POST", { branchId, enabled, promotions: promotions.slice(i, i + 100) });
        } catch (error) {
            if (!i) throw error;
            throw new Error(`Đã cập nhật ${i}/${promotions.length} chương trình. ${promotionError(error)}`);
        }
    }
}

export function promotionError(error: unknown) {
    if (error instanceof ApiError && error.code?.startsWith("PM_")) {
        const reasons = error.details?.reasons;
        return Array.isArray(reasons) ? reasons.join(" ") : error.message;
    }
    return error instanceof Error && !(error instanceof ApiError || error instanceof TypeError)
        ? error.message : inventoryError(error);
}

export function channelText(channels: Promotion["channels"]) {
    return channels.length === 3 ? "Mọi kênh" :
        channels.map(value => channelLabels[value.toLowerCase() as SalesChannel]).join(", ");
}

export function usageCapacity(row: Promotion, branchIds: string[]) {
    if (row.usageScope === "DAILY") {
        return row.usageLimit * (1 + (Date.parse(row.endsOn) - Date.parse(row.startsOn)) / 86400000);
    }
    if (row.usageScope === "CHAIN") return row.usageLimit;
    const used = new Map(row.usage.byBranch?.map(item => [item.branchId, item.count]));
    const scoped = branchIds.filter(id => appliesAtBranch(row, id));
    if (!row.usage.byBranch) return scoped.length * row.usageLimit;
    return row.usage.count + scoped.reduce((sum, id) => sum + Math.max(0, row.usageLimit - (used.get(id) ?? 0)), 0);
}

export function ruleText(limit: number, scope: Promotion["usageScope"], once: boolean) {
    const suffix = { BRANCH: "mỗi chi nhánh", CHAIN: "toàn chương trình", DAILY: "mỗi ngày" };
    return `${limit} lượt ${suffix[scope]}${once ? " · 1 lượt mỗi hội viên" : ""}`;
}

type Scope = Pick<Promotion, "id" | "startsOn" | "endsOn" | "hourFrom" | "hourTo" | "branchMode" | "channels"> & {
    branches: { id: string }[]; product: { id: string } | null; category: { id: string } | null;
};

function overlaps(candidate: Scope, row: Promotion, branchIds: string[]) {
    return candidate.id !== row.id && ["ACTIVE", "SCHEDULED"].includes(row.effectiveStatus) &&
        row.startsOn <= candidate.endsOn && row.endsOn >= candidate.startsOn &&
        row.hourFrom < candidate.hourTo && row.hourTo > candidate.hourFrom &&
        row.channels.some(channel => candidate.channels.includes(channel)) &&
        branchIds.some(id => appliesAtBranch(row, id) && appliesAtBranch(candidate, id));
}

export function needsProductLookup(rows: Promotion[], branchIds: string[]) {
    return rows.some(a => (a.product || a.category) && rows.some(b =>
        ((a.product && b.category) || (a.category && b.product)) && overlaps(a, b, branchIds)));
}

export function conflictCodesFor(candidate: Scope, rows: Promotion[], branchIds: string[], products: ProductSummary[]) {
    return rows.filter(row => {
        if (!overlaps(candidate, row, branchIds)) return false;
        if (candidate.product && row.product) return candidate.product.id === row.product.id;
        if (candidate.category && row.category) return candidate.category.id === row.category.id;
        const product = row.product ?? candidate.product;
        const category = row.category ?? candidate.category;
        return !product || !category || products.some(item => item.id === product.id && item.categoryId === category.id);
    }).map(row => row.code);
}

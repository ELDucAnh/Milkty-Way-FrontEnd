import type { Requirements } from "../inventory/catalog-workflow-api";
import { staffRequest } from "../../utils/backend-auth";
import { readOperation } from "../shared/operations-api";
import type { OrderDetail } from "./order-api";

type KitchenItem = {
    productName: string;
    sizeCode: string;
    quantity: number;
    optionSummary: string;
    note: string;
    variantId: string;
    options: Array<{ optionValueId: string; quantity: number }>;
    recipe?: { perCup: Requirements["totals"]; steps: string[]; complete: boolean };
};

type KitchenOrder = {
    id: string;
    code: string;
    channel: OrderDetail["channel"];
    status: "CONFIRMED" | "PREPARING" | "READY";
    confirmedAt: string;
    waitingMinutes: number;
    note: string;
    items: KitchenItem[];
};

export type PreparationGroup = {
    key: string;
    item: KitchenItem;
    quantity: number;
    sources: Array<{ quantity: number; index: number }>;
};

export type KdsOrder = Omit<KitchenOrder, "items"> & {
    branchId: string;
    branchCode: string;
    groups: PreparationGroup[];
};

export async function getPreparationQueue(branchId: string, branchCode: string): Promise<KdsOrder[]> {
    const orders = await readOperation<KitchenOrder[]>(`/kitchen/queue?${new URLSearchParams({ branchId })}`);
    return orders.map(({ items, ...order }) => {
        const groups = new Map<string, PreparationGroup>();
        items.forEach((item, index) => {
            const options = [...item.options].sort((a, b) => a.optionValueId.localeCompare(b.optionValueId));
            const key = JSON.stringify([item.variantId, item.productName, item.sizeCode, item.optionSummary, item.note, options]);
            const source = { index, quantity: item.quantity };
            const previous = groups.get(key);
            if (previous) {
                previous.quantity += item.quantity;
                previous.sources.push(source);
            } else {
                groups.set(key, { key, item, quantity: item.quantity, sources: [source] });
            }
        });
        return { ...order, branchId, branchCode, groups: [...groups.values()] };
    });
}

export function preparationRequirementsBody(branchId: string, item: KitchenItem, quantity: number) {
    // Several identical order lines can exceed the catalog limit of 999 units per input line.
    const lines = Array.from({ length: Math.ceil(quantity / 999) }, (_, index) => ({
        variantId: item.variantId,
        options: item.options,
        quantity: Math.min(999, quantity - index * 999),
    }));
    return JSON.stringify({ branchId, lines });
}

export async function getPreparationRequirements(body: string) {
    return (await staffRequest<Requirements>("/catalog/requirements", { method: "POST", body })).data;
}

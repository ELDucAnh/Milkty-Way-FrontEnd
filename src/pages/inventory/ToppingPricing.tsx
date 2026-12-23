import { useCallback } from "react";
import { formatNumber } from "../shared/formatters";
import { allOperationRows, operationPage } from "../shared/operations-api";
import { getPriceList, getRecipe, pricingPath, recipePath, type PriceList, type Recipe } from "./catalog-workflow-api";
import { useInventoryQuery } from "./inventory-ui";

export async function loadToppingPrices(optionIds: string[]) {
  const prices = new Map<string, number>();
  if (!optionIds.length) return prices;
  const lists = await allOperationRows<PriceList & { reviewedAt: string | null }>((page, size) =>
    operationPage(pricingPath, page, { status: "APPROVED" }, size));
  // Default lines can have a null currentPriceVnd. Match the catalog's effective price order.
  const now = Date.now();
  const active = lists.filter(list => Date.parse(list.effectiveFrom) <= now)
    .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom)
      || (b.reviewedAt ? Date.parse(b.reviewedAt) : 0) - (a.reviewedAt ? Date.parse(a.reviewedAt) : 0));
  for (const list of active) {
    const { items } = await getPriceList(list.id);
    for (const item of items ?? []) {
      if (item.optionValueId && !item.productId && !prices.has(item.optionValueId)) {
        prices.set(item.optionValueId, item.currentPriceVnd ?? item.priceVnd);
      }
    }
    if (optionIds.every(id => prices.has(id))) break;
  }
  return prices;
}

export function toppingTotal(unitPrice: string, portions: string) {
  if (!unitPrice || !portions || Number(portions) <= 0) return null;
  const thousandths = Math.round(Number(portions) * 1000);
  return Math.round((Number(unitPrice) * thousandths) / 1000);
}

export function ToppingPortion({ optionValueId, portions }: { optionValueId: string; portions: string }) {
  const load = useCallback(async () => {
    const { data } = await operationPage<Recipe>(recipePath, 1, {
      targetType: "OPTION_VALUE", optionValueId, status: "APPROVED",
    });
    return data.length ? (await getRecipe(data[0].id)).items : undefined;
  }, [optionValueId]);
  const { data, loading, error, reload } = useInventoryQuery(load);
  const amount = Number(portions);
  return (
    <p className="text-xs text-[var(--muted)] mt-1">
      {loading ? "Đang tải định lượng…" : error ? (
        <button type="button" onClick={reload}>Tải lại định lượng</button>
      ) : data?.length ? data.map(item => {
        const perPortion = Number(item.quantity);
        return (
          <span className="block" key={item.id}>
            {data.length > 1 && `${item.itemName}: `}
            1 phần = {formatNumber(perPortion, 3)} {item.unitCode}
            {amount > 0 && amount !== 1 && ` · ${formatNumber(amount, 3)} phần = ${formatNumber(amount * perPortion, 6)} ${item.unitCode}`}
          </span>
        );
      }) : "Chưa có công thức được duyệt."}
    </p>
  );
}

import { useCallback, useRef, useState } from "react";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { getPreparationRequirements, preparationRequirementsBody, type KdsOrder, type PreparationGroup } from "./preparation-api";

const ingredientKinds = { RAW: "F0", PREPARED: "F1", PACKAGING: "Bao bì" } as const;

export interface PreparationSelection {
  orderId: string;
  groupKey: string;
  quantity: number;
  cupLabel?: string;
}

function formatAmount(value: string): string {
  return Number(value).toLocaleString("vi-VN", {
    maximumFractionDigits: 3,
  });
}

function PreparationOptions({ item }: { item: PreparationGroup["item"] }) {
  return (
    <div className="text-xs text-[var(--muted)]">
      Size {item.sizeCode}{item.optionSummary && ` · ${item.optionSummary}`}
      {item.note && (
        <div className="mt-1 whitespace-pre-wrap text-[var(--text)]">
          <strong className="text-[var(--danger)]">Ghi chú:</strong> {item.note}
        </div>
      )}
    </div>
  );
}

function PreparationCupList({
  orderId,
  group,
  onSelect,
}: {
  orderId: string;
  group: PreparationGroup;
  onSelect: (selection: PreparationSelection) => void;
}) {
  const [page, setPage] = useState(0);
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(group.quantity / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const start = currentPage * pageSize;
  const count = Math.max(0, Math.min(pageSize, group.quantity - start));

  return (
    <div className="mt-2 space-y-2 border-t border-[var(--border)] pt-2">
      <p className="text-xs text-[var(--muted)]">
          Xem tùy chọn và công thức cho từng ly.
      </p>

      <div className="kds-cup-grid">{Array.from({ length: count }, (_, offset) => {
        const index = start + offset;
        let remaining = index;
        const source = group.sources.find(line => {
          if (remaining < line.quantity) return true;
          remaining -= line.quantity;
          return false;
        });
        if (!source) return null;
        const cupLabel = `Ly ${index + 1}/${group.quantity} · Dòng ${source.index + 1} · Ly ${remaining + 1} của dòng`;
        return <button key={index} type="button" className="btn btn-secondary kds-cup-card" onClick={() => onSelect({ orderId, groupKey: group.key, quantity: 1, cupLabel })}>
          <strong>Ly {index + 1}/{group.quantity}</strong>
          <small>Dòng {source.index + 1} · Ly {remaining + 1} của dòng</small>
          <small>{group.item.sizeCode}{group.item.optionSummary && ` · ${group.item.optionSummary}`}</small>
          <small>Công thức 1 ly</small>
        </button>;
      })}</div>

      {pageCount > 1 && (
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            Trước
          </button>
          <span>
            Trang {currentPage + 1}/{pageCount}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={currentPage + 1 >= pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            Sau
          </button>
        </div>
      )}
    </div>
  );
}

export function PreparationGroupedItems({
    order,
    onSelect,
    compact = false,
}: {
    order: KdsOrder;
    onSelect: (selection: PreparationSelection) => void;
    compact?: boolean;
}) {
    const totalQuantity = order.groups.reduce(
        (total, group) => total + group.quantity,
        0,
    );

    let previousQuantity = 0;

    return (
        <div className="min-w-0 space-y-3">
            {order.note && (
                <div className="whitespace-pre-wrap text-xs text-[var(--text)]">
                    <strong className="text-[var(--danger)]">Ghi chú toàn đơn:</strong> {order.note}
                </div>
            )}

            {order.groups.length === 0 && (
                <p className="text-xs text-[var(--muted)]">
                    Không có nhóm ly để hiển thị.
                </p>
            )}

            {order.groups.map(group => {
                const firstCup = previousQuantity + 1;
                previousQuantity += group.quantity;
                const lastCup = previousQuantity;

                return (
                    <div
                        key={group.key}
                        className={
                            compact
                                ? "min-w-0 border-b border-[var(--border)] pb-3 last:border-b-0 last:pb-0"
                                : "min-w-0 rounded-lg border border-[var(--border)] p-3"
                        }
                    >
                        <div className="flex items-start gap-2.5">
                            {compact && (
                                <span className="inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--background)] px-1.5 text-xs font-semibold">
                                    {group.quantity}
                                </span>
                            )}

                            <div className="min-w-0 flex-1 space-y-1">
                                <div className="break-words text-sm font-semibold">
                                    {!compact && `${group.quantity} × `}
                                    {group.item.productName}

                                    {!compact && (
                                        <span className="ml-2 text-xs font-normal text-[var(--muted)]">
                                            [Ly {firstCup}
                                            {group.quantity > 1 &&
                                                `–${lastCup}`}
                                            /{totalQuantity}]
                                        </span>
                                    )}
                                </div>

                                {!compact && (
                                    <div className="text-xs text-[var(--muted)]">
                                        {group.sources.length} dòng gốc
                                    </div>
                                )}

                                <PreparationOptions item={group.item} />

                            </div>

                            <button
                                type="button"
                                className="btn btn-secondary btn-sm shrink-0"
                                aria-label={`Công thức ${group.item.productName}`}
                                title={`Công thức ${group.item.productName}`}
                                onClick={() =>
                                    onSelect({
                                        orderId: order.id,
                                        groupKey: group.key,
                                        quantity: group.quantity,
                                    })
                                }
                            >
                                {compact ? (
                                    <svg
                                        width="16"
                                        height="16"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                    >
                                        <path d="M12 5v16" />
                                        <path d="M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2V4Z" />
                                    </svg>
                                ) : (
                                    "Công thức"
                                )}
                            </button>
                        </div>

                        {!compact && (
                            <details className="mt-3 border-t border-[var(--border)] pt-2">
                                <summary className="cursor-pointer text-xs font-medium text-[var(--primary-dark)]">
                                    Tách xem từng ly ({group.quantity})
                                </summary>

                                <PreparationCupList
                                    orderId={order.id}
                                    group={group}
                                    onSelect={onSelect}
                                />
                            </details>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

export default function PreparationRecipePanel({ order, group, selection }: {
    order: KdsOrder;
    group: PreparationGroup;
    selection: PreparationSelection;
}) {
    const guide = group.item.recipe;
    // The server rounds after scaling, so a batch needs its own totals.
    const cup = selection.quantity === 1 ? guide : undefined;
    const body = preparationRequirementsBody(order.branchId, group.item, selection.quantity);
    const variantId = group.item.variantId;
    // Only /catalog/requirements returns the SKU shown in the existing panel header.
    const skus = useRef(new Map<string, string>());
    const hasCup = !!cup;
    // Queue polling recreates objects even when the recipe is unchanged.
    const batchRecipe = selection.quantity > 1 ? JSON.stringify(guide) : undefined;
    const load = useCallback(async () => {
        const cachedSku = skus.current.get(variantId);
        if (hasCup && cachedSku) return { sku: cachedSku, requirements: null };
        const requirements = await getPreparationRequirements(body);
        const sku = requirements.lines[0]?.sku;
        if (sku) skus.current.set(variantId, sku);
        return { sku, requirements };
    }, [body, hasCup, variantId, batchRecipe]);
    const { data: result, error, loading, reload } = useInventoryQuery(load);
    const data = result?.requirements;
    const totals = cup?.perCup ?? data?.totals;
    const warnings = [...new Set(data?.lines.flatMap(line => line.errors.map(item => item.message)))];
    if (guide?.complete === false && !warnings.length) {
        warnings.push("Món hoặc topping chưa có đủ công thức đã duyệt.");
    }
    const steps = cup?.steps ?? data?.lines[0]?.steps ?? guide?.steps ?? [];
    const sku = result?.sku;

    return (
        <aside className="min-w-0 space-y-4" aria-labelledby="kds-recipe-title">
            <div>
                <h2 id="kds-recipe-title" className="card-title">Công thức pha chế</h2>
                <p className="text-xs text-[var(--muted)]">{order.code} · {order.branchCode}{sku && ` · ${sku}`}</p>
            </div>
            <div>
                <h3 className="font-semibold">{group.item.productName}</h3>
                <PreparationOptions item={group.item} />
                {selection.cupLabel && <p className="mt-1 text-xs text-[var(--muted)]">{selection.cupLabel}</p>}
                {order.note && <p className="mt-2 whitespace-pre-wrap text-sm">
                    <strong className="text-[var(--danger)]">Ghi chú toàn đơn:</strong> {order.note}
                </p>}
            </div>
            <InventoryError message={error} retry={reload} />
            {loading && !cup && <p role="status">Đang tải định lượng…</p>}
            {warnings.length > 0 && (
                <div role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-800">
                    <strong>Chưa đủ dữ liệu công thức</strong>
                    <ul className="mt-1 list-disc space-y-1 pl-5">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
                </div>
            )}
            {totals && totals.length > 0 && (
                <div className="overflow-x-auto">
                    <table className="data-table kds-recipe-table">
                        <caption className="pb-2 text-left font-semibold">Định mức nguyên liệu</caption>
                        <thead><tr className="border-b border-[var(--border)]">
                            <th scope="col" className="py-2 pr-2">Nguyên liệu</th>
                            <th scope="col" className="py-2 pr-2">Loại</th>
                            <th scope="col" className="py-2 pr-2 text-right">Chuẩn M/ly</th>
                            <th scope="col" className="py-2 text-right">Cần đong {selection.quantity} ly</th>
                        </tr></thead>
                        <tbody>{totals.map(row => (
                            <tr key={row.inventoryItemId} className="border-b border-[var(--border)]">
                                <td className="py-2 pr-2">{row.name}</td>
                                <td className="py-2 pr-2">{row.kind ? ingredientKinds[row.kind] ?? "—" : "—"}</td>
                                <td className="whitespace-nowrap py-2 pr-2 text-right">—</td>
                                <td className="whitespace-nowrap py-2 text-right font-semibold text-emerald-700">
                                    {formatAmount(row.quantity)} {row.unitCode}
                                </td>
                            </tr>
                        ))}</tbody>
                    </table>
                </div>
            )}
            {steps.length > 0 && (
                <section aria-labelledby="kds-preparation-steps">
                    <h3 id="kds-preparation-steps" className="font-semibold">Các bước pha</h3>
                    <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
                        {steps.map((step, index) => <li key={index}>{step}</li>)}
                    </ol>
                </section>
            )}
            {totals && !warnings.length && !totals.length && !steps.length &&
                <p className="text-sm text-[var(--muted)]">Món này chưa có định lượng hoặc bước pha từ BE.</p>}
        </aside>
    );
}

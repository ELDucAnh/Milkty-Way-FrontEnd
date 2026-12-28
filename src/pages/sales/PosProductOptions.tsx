import { useState, type FormEvent } from "react";
import Modal from "../../components/common/Modal";
import { formatCurrency } from "./sales-support";
import { MAX_LINE_OPTIONS, MAX_LINE_QUANTITY, type CartLine, type MenuOptionGroup, type MenuProduct } from "./pos-catalog-api";

type Selection = Record<string, number>;

export function PosProductImage({
  imageUrl,
  name,
  className = "flex items-center justify-center h-[100px] rounded-[10px] mb-2.5 bg-[var(--background)] overflow-hidden",
  iconSize = 40,
}: {
  imageUrl: string | null;
  name: string;
  className?: string;
  iconSize?: number;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const src = imageUrl?.trim() || null;
  const showImg = !!src && failedUrl !== src;
  return (
    <span className={className}>
      {showImg ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          className="w-full h-full object-cover"
          onError={() => setFailedUrl(src)}
        />
      ) : (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M7 7h10l-1 14H8L7 7ZM6 7h12M14 7l2-6" />
          <circle cx="11" cy="17" r="1" />
          <circle cx="14" cy="14" r="1" />
        </svg>
      )}
    </span>
  );
}

export default function PosProductOptions({ defaultPercent, product, groups, busy, onClose, onAdd, onReportShortage, hidePreparationNote }: {
  product: MenuProduct;
defaultPercent?:number;
  groups: MenuOptionGroup[];
  busy: boolean;
  onClose: () => void;
  onAdd: (line: CartLine) => Promise<string | undefined>;
  onReportShortage?: () => void;
  hidePreparationNote?: boolean;
}) {
  const [variantId, setVariantId] = useState(() => product.variants.find((variant) => variant.isAvailable)?.id ?? "");
const [selected,setSelected]=useState<Selection>(()=>Object.fromEntries(product.optionGroups.flatMap(group=>{
 const catalog=groups.find(g=>g.id===group.optionGroupId);
 const defaults=group.values.filter(v=>v.isDefault&&v.isAvailable);
 if(!defaults.length&&defaultPercent&&catalog?.selectionMode==="SINGLE"&&/(^|[^a-z])(sugar|ice|đường|đá)(?=$|[^a-z])/i.test(group.code+" "+catalog.name)){
 const match=group.values.find(v=>v.isAvailable&&new RegExp("(?:^|[^0-9])"+defaultPercent+"(?:%|$|[^0-9])").test(v.code+" "+catalog.values.find(x=>x.id===v.optionValueId)?.name));
 if(match)defaults.push(match);
 }
 return defaults.map(value=>[value.optionValueId,1]);
})));
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const variant = product.variants.find((entry) => entry.id === variantId && entry.isAvailable);
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const options = product.optionGroups.flatMap((config) => {
    const group = groupById.get(config.optionGroupId);
    return config.values.flatMap((value) => selected[value.optionValueId] ? [{
      optionValueId: value.optionValueId,
      name: group?.values.find((item) => item.id === value.optionValueId)?.name ?? value.code,
      quantity: selected[value.optionValueId],
      priceVnd: value.priceVnd ?? 0,
    }] : []);
  });
  const count = Number(quantity);
  const validQuantity = Number.isInteger(count) && count >= 1 && count <= MAX_LINE_QUANTITY;
  const missingGroup = product.optionGroups.find((group) =>
    group.values.filter((value) => selected[value.optionValueId]).length < Math.max(group.minSelect, group.isRequired ? 1 : 0),
  );
  const unitEstimate = variant?.priceVnd == null ? null : variant.priceVnd + options.reduce(
    (sum, option) => sum + option.priceVnd * option.quantity, 0,
  );
  const selectionError = missingGroup
    ? `Vui lòng chọn đủ tùy chọn trong nhóm ${groupById.get(missingGroup.optionGroupId)?.name ?? missingGroup.code}.`
    : options.length > MAX_LINE_OPTIONS ? `Mỗi món được chọn tối đa ${MAX_LINE_OPTIONS} tùy chọn.` : "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !variant || unitEstimate === null || !validQuantity || selectionError) return;
    setError("");
    const failure = await onAdd({
      id: crypto.randomUUID(),
      productName: product.name,
      variantId: variant.id,
      variantLabel: variant.displayName,
      quantity: count,
      clientUnitPriceVnd: unitEstimate,
      options: options.map(({ optionValueId, name, quantity: optionQuantity }) => ({ optionValueId, name, quantity: optionQuantity })),
      note: note.trim(),
    });
    if (failure) setError(failure);
  }

  return (
    <Modal open onClose={() => { if (!busy) onClose(); }} title={`Tùy chọn · ${product.name}`} size="lg">
      <form onSubmit={submit} className="pos-item-form flex flex-col gap-5 w-full">
        <div className="flex items-center gap-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
          <PosProductImage
            imageUrl={product.imageUrl}
            name={product.name}
            iconSize={28}
            className="flex items-center justify-center w-16 h-16 rounded-xl bg-[var(--surface)] overflow-hidden shrink-0"
          />
          <div className="min-w-0">
            <div className="font-bold text-sm text-[var(--text)] truncate">{product.name}</div>
            <div className="text-xs text-[var(--muted)] mt-0.5">{product.code}</div>
            <div className="text-sm font-bold text-[var(--primary)] mt-1">
              {product.priceFromVnd === null ? "—" : `Từ ${formatCurrency(product.priceFromVnd)}`}
            </div>
          </div>
        </div>
        <div className="pos-option-grid">
        <fieldset disabled={busy} className="w-full">
          <legend className="form-label">Cỡ ly</legend>
          <div className="pos-option-buttons">
            {product.variants.map((entry) => (
              <button key={entry.id} type="button" aria-pressed={variantId === entry.id} disabled={!entry.isAvailable}
                className={`btn ${variantId === entry.id ? "btn-primary" : "btn-secondary"}`}
                onClick={() => { setError(""); setVariantId(entry.id); }}>
                <span>{entry.displayName}<small className="block font-normal">
                  {!entry.isAvailable ? "Tạm hết" : entry.priceVnd == null ? "Chưa có giá" : formatCurrency(entry.priceVnd)}
                </small></span>
              </button>
            ))}
          </div>
        </fieldset>
        {product.optionGroups.slice().sort((a,b) => Number(groupById.get(b.optionGroupId)?.selectionMode === "SINGLE") - Number(groupById.get(a.optionGroupId)?.selectionMode === "SINGLE")).map((config) => {
          const group = groupById.get(config.optionGroupId);
          const single = group?.selectionMode === "SINGLE";
          const selectedCount = config.values.filter((value) => selected[value.optionValueId]).length;
          const min = Math.max(config.minSelect, config.isRequired ? 1 : 0);
          function setChoice(optionId: string, next: number) {
            setError("");
            setSelected((previous) => {
              const values = { ...previous };
              if (single) config.values.forEach((value) => { delete values[value.optionValueId]; });
              if (next > 0) values[optionId] = next;
              else delete values[optionId];
              return values;
            });
          }
          return (
            <fieldset key={config.optionGroupId} disabled={busy} className="w-full">
              <legend className="form-label">{group?.name ?? config.code}</legend>
              <div className={single ? "pos-option-buttons" : "pos-topping-grid"}>
                {config.values.map((value) => {
                  const optionId = value.optionValueId;
                  const name = group?.values.find((item) => item.id === optionId)?.name ?? value.code;
                  const current = selected[optionId] ?? 0;
                  const disabled = !value.isAvailable || (!single && !current && config.maxSelect !== null && selectedCount >= config.maxSelect);
                  const singleLabel = <span>{name}{value.priceVnd ? ` · +${formatCurrency(value.priceVnd)}` : ""}{!value.isAvailable && " · Tạm hết"}</span>;
                  return single ? (
                    <div key={optionId}>
                      <button className={`btn ${current ? "btn-primary" : "btn-secondary"}`} type="button"
                        aria-pressed={current > 0} disabled={disabled} onClick={() => setChoice(optionId, current && !min ? 0 : 1)}>{singleLabel}</button>
                      {current > 0 && Math.min(config.maxQuantityPerValue, 10) > 1 && (
                        <div className="pos-quantity-stepper shrink-0">
                          <button type="button" aria-label={`Giảm phần ${name}`} disabled={current <= 1} onClick={() => setChoice(optionId, current - 1)}>−</button>
                          <strong>{current}</strong>
                          <button type="button" aria-label={`Tăng phần ${name}`} disabled={current >= Math.min(config.maxQuantityPerValue, 10)} onClick={() => setChoice(optionId, current + 1)}>+</button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      key={optionId}
                      className={`pos-topping-card${current > 0 ? " is-selected" : ""}${disabled ? " is-disabled" : ""}`}
                    >
                      <label className="flex flex-1 min-w-0 items-center justify-between gap-2 text-sm cursor-pointer">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <input type="checkbox" className="w-4 h-4 shrink-0 accent-[var(--primary)]" checked={current > 0} disabled={disabled}
                            onChange={(event) => setChoice(optionId, event.target.checked ? 1 : 0)} />
                          <span className="truncate font-medium text-[var(--text)]">{name}</span>
                        </span>
                        <span className="shrink-0 text-xs font-semibold text-[var(--muted)]">
                          {!value.isAvailable ? "Tạm hết" : value.priceVnd ? `+${formatCurrency(value.priceVnd)}` : "Miễn phí"}
                        </span>
                      </label>
                      {current > 0 && Math.min(config.maxQuantityPerValue, 10) > 1 && (
                        <div className="pos-quantity-stepper shrink-0">
                          <button type="button" aria-label={`Giảm phần ${name}`} disabled={current <= 1} onClick={() => setChoice(optionId, current - 1)}>−</button>
                          <strong>{current}</strong>
                          <button type="button" aria-label={`Tăng phần ${name}`} disabled={current >= Math.min(config.maxQuantityPerValue, 10)} onClick={() => setChoice(optionId, current + 1)}>+</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
        </div>
        {product.comboItems.length > 0 && (
          <ul className="text-sm text-[var(--muted)]" aria-label="Thành phần combo">
            {product.comboItems.map((item) => <li key={item.variantId}>{item.productName} · {item.sku} × {item.quantity}</li>)}
          </ul>
        )}
        {!hidePreparationNote && <label className="form-label w-full">Ghi chú pha chế<textarea rows={2} className="form-input w-full mt-1.5" placeholder="Ví dụ: Ít đá, mang đi ngay..." maxLength={200} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} /></label>}
        {unitEstimate !== null && <div className="flex items-center justify-between gap-3 text-sm"><span>Đơn giá tùy chọn: <strong className="text-[var(--primary)]">{formatCurrency(unitEstimate)}</strong></span>
          {onReportShortage && <button type="button" className="btn btn-ghost btn-sm" onClick={onReportShortage}>Báo hết nguyên liệu</button>}
        </div>}
        {selectionError && <p className="text-sm text-[var(--muted)]">{selectionError}</p>}
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        <div className="pos-item-actions">
          <div className="pos-quantity-stepper">
            <button type="button" aria-label="Giảm số lượng" disabled={busy || count <= 1} onClick={() => setQuantity(String(Math.max(1, count - 1)))}>−</button>
            <input aria-label="Số lượng" type="number" min={1} max={MAX_LINE_QUANTITY} step={1} required value={quantity} disabled={busy} onChange={(event) => setQuantity(event.target.value)} />
            <button type="button" aria-label="Tăng số lượng" disabled={busy || count >= MAX_LINE_QUANTITY} onClick={() => setQuantity(String(Math.min(MAX_LINE_QUANTITY, count + 1)))}>+</button>
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy || unitEstimate === null || !validQuantity || !!selectionError}>
            <span>{busy ? "Đang báo giá…" : "+ Thêm vào đơn"}</span>
            {unitEstimate !== null && validQuantity && <strong>{formatCurrency(unitEstimate * count)}</strong>}
          </button>
        </div>
      </form>
    </Modal>
  );
}

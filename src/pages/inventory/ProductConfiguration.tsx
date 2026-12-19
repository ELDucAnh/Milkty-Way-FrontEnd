import { useState, type FormEvent } from "react";
import Modal from "../../components/common/Modal";
import { ApiError } from "../../utils/backend-auth";
import {
  addVariant, getProductReadiness, listComboProducts, listOptionGroups, setProductStatus, updateComboItems, updateProductOptions,
  updateVariant, type OptionConfig, type OptionGroup, type ProductDetail, type SizeCode,
} from "./inventory-api";
import { InventoryError, SaveButtons, useInventoryQuery, useInventorySave } from "./inventory-ui";

type EditorProps = { product: ProductDetail; onClose: () => void; onSaved: () => void; onReload: () => void };

function useConfigurationSave({ onSaved }: Pick<EditorProps, "onSaved">) {
  const { saving, error, run } = useInventorySave();
  const [conflict, setConflict] = useState(false);
  function save(action: () => Promise<unknown>) {
    if (conflict) return;
    void run(async () => { await action(); onSaved(); }, (failure) => {
      if (failure instanceof ApiError && failure.code === "CA_VERSION_CONFLICT") setConflict(true);
    });
  }
  return { saving, error, conflict, save };
}

const reloadButton = (onReload: () => void) =>
  <button className="btn btn-secondary" type="button" onClick={onReload}>Tải phiên bản mới</button>;

export function ProductStatusEditor({ product, onClose, onSaved, onReload }: EditorProps) {
  const active = product.status === "ACTIVE";
  const { saving, error, conflict, save } = useConfigurationSave({ onSaved });
  const title = active ? "Ngừng bán món" : "Mở bán món";

  return <Modal isOpen title={title} onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const reason = active ? String(new FormData(event.currentTarget).get("reason") ?? "").trim() : undefined;
      save(async () => {
        if (!active) {
          const readiness = await getProductReadiness(product.id);
          if (!readiness.isReady) throw new ApiError(409, "CA_PRODUCT_NOT_READY",
            "Chưa đủ điều kiện mở bán: " + readiness.problems.map(({ code }) => code).join(", "));
        }
        await setProductStatus(product, reason);
      });
    }}>
      <p>{product.code} · {product.name}</p>
      {active && <label className="form-label">Lý do ngừng bán<input className="form-input" name="reason" required maxLength={500} /></label>}
      <InventoryError message={error} />
      {conflict && reloadButton(onReload)}
      <SaveButtons label={title} busy={saving} disabled={conflict} onCancel={onClose} />
    </form>
  </Modal>;
}

export function VariantEditor({ product, variantId, onClose, onSaved }: EditorProps & { variantId?: string }) {
  const variant = product.variants.find((item) => item.id === variantId);
  const sizes = (["M", "L"] as const).filter((size) => !product.variants.some((item) => item.sizeCode === size));
  const { saving, error, save } = useConfigurationSave({ onSaved });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save(() => variant ? updateVariant(variant.id, {
      displayName: String(form.get("displayName") ?? "").trim(),
      sortOrder: Number(form.get("sortOrder")), isActive: form.has("isActive"),
    }) : addVariant(product.id, form.get("sizeCode") as SizeCode));
  }
  return (
    <Modal isOpen title={variant ? "Chỉnh sửa size" : "Thêm size"} onClose={() => { if (!saving) onClose(); }}>
      <form className="space-y-4" onSubmit={submit}>
        <fieldset disabled={saving} className="grid gap-3">
          {variant ? <>
            <label className="form-label">Tên hiển thị<input className="form-input" name="displayName" defaultValue={variant.displayName} required maxLength={60} /></label>
            <label className="form-label">Thứ tự hiển thị<input type="number" className="form-input" name="sortOrder" defaultValue={variant.sortOrder} min={0} max={100000} required /></label>
            <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={variant.isActive} /> Đang dùng</label>
          </> : <label className="form-label">Size
            <select className="form-input form-select" name="sizeCode" aria-label="Size" required>{sizes.map((size) => <option key={size} value={size}>{size}</option>)}</select>
          </label>}
        </fieldset>
        <InventoryError message={error} />
        <SaveButtons busy={saving} label="Lưu size" onCancel={onClose} />
      </form>
    </Modal>
  );
}

const optionInput = ({ values, optionGroupId, isRequired, minSelect, maxSelect, maxQuantityPerValue, sortOrder }: ProductDetail["optionGroups"][number]): OptionConfig =>
  ({ optionGroupId, isRequired, minSelect, maxSelect, maxQuantityPerValue, sortOrder, values: values.map(
    ({ optionValueId, isDefault, sortOrder }) => ({ optionValueId, isDefault, sortOrder }),
  ) });

function newConfig(group: OptionGroup): OptionConfig {
  return {
    optionGroupId: group.id, isRequired: false, minSelect: 0, maxSelect: group.selectionMode === "SINGLE" ? 1 : null,
    maxQuantityPerValue: 1, values: [],
  };
}

export function OptionsEditor({ product, onClose, onSaved, onReload }: EditorProps) {
  const { data, error: loadError, loading, reload } = useInventoryQuery(listOptionGroups);
  const [configs, setConfigs] = useState(() => product.optionGroups.map(optionInput));
  const { saving, error, conflict, save } = useConfigurationSave({ onSaved });
  const groups = data?.filter((group) => product.type !== "COMBO" || group.kind === "SUGAR_LEVEL" || group.kind === "ICE_LEVEL");
  function update(groupId: string, patch: Partial<OptionConfig>) {
    setConfigs((current) => current.map((item) => item.optionGroupId === groupId ? { ...item, ...patch } : item));
  }
  return (
    <Modal isOpen title="Chỉnh sửa tùy chọn món" size="lg" onClose={() => { if (!saving) onClose(); }}>
      <InventoryError message={loadError} retry={reload} />
      {loading && <p role="status">Đang tải tùy chọn…</p>}
      {groups && <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        save(() => updateProductOptions(product, configs));
      }}>
        <fieldset disabled={saving || conflict} className="space-y-3">
          {!groups.length && <p>Chưa có nhóm tùy chọn phù hợp.</p>}
          {groups.map((group) => {
            const config = configs.find((item) => item.optionGroupId === group.id);
            const single = group.selectionMode === "SINGLE";
            return <section key={group.id} className="space-y-3 rounded-lg border border-[var(--border)] p-3">
              <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={!!config} disabled={!group.isActive && !config} onChange={(event) => {
                const checked = event.target.checked;
                setConfigs((current) => checked ? [...current, newConfig(group)] : current.filter((item) => item.optionGroupId !== group.id));
              }} /> {group.name}{group.isActive ? "" : " (Ngừng dùng)"}</label>
              {config && <fieldset className="space-y-2">
                <legend className="sr-only">Cấu hình {group.name}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.values.map((value) => {
                    const choice = config.values.find((item) => item.optionValueId === value.id);
                    return <div key={value.id} className="flex flex-wrap gap-x-3 gap-y-1">
                      <label className="flex items-center gap-2"><input type="checkbox" checked={!!choice} disabled={!value.isActive && !choice}
                        onChange={(event) => update(group.id, { values: event.target.checked ? [...config.values, { optionValueId: value.id }] : config.values.filter((item) => item.optionValueId !== value.id) })} />
                        {value.name}{value.isActive ? "" : " (Ngừng dùng)"}</label>
                      {choice && <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={choice.isDefault ?? false}
                        onChange={(event) => {
                          const selected = event.target.checked;
                          update(group.id, { values: config.values.map((item) => item.optionValueId === value.id
                            ? { ...item, isDefault: selected }
                            : single && selected ? { ...item, isDefault: false } : item) });
                        }} /> Mặc định</label>}
                    </div>;
                  })}
                </div>
                <label className="flex items-center gap-2"><input type="checkbox" checked={config.isRequired} onChange={(event) =>
                  update(group.id, { isRequired: event.target.checked, ...(single ? { minSelect: event.target.checked ? 1 : 0 } : {}) })} /> Bắt buộc</label>
                {!single && <div className="grid gap-2 sm:grid-cols-3">
                  <label className="form-label">Chọn tối thiểu<input className="form-input" type="number" min={0} max={50} value={config.minSelect} onChange={(event) => update(group.id, { minSelect: Number(event.target.value) })} /></label>
                  <label className="form-label">Chọn tối đa<input className="form-input" type="number" min={1} max={50} value={config.maxSelect ?? ""} placeholder="Không giới hạn" onChange={(event) => update(group.id, { maxSelect: event.target.value === "" ? null : Number(event.target.value) })} /></label>
                  <label className="form-label">Số phần tối đa mỗi lựa chọn<input className="form-input" type="number" min={1} max={10} required value={config.maxQuantityPerValue} onChange={(event) => update(group.id, { maxQuantityPerValue: Number(event.target.value) })} /></label>
                </div>}
              </fieldset>}
            </section>;
          })}
        </fieldset>
        <InventoryError message={error} />
        {conflict ? reloadButton(onReload) : <SaveButtons busy={saving} label="Lưu tùy chọn" onCancel={onClose} />}
      </form>}
    </Modal>
  );
}

export function ComboEditor({ product, onClose, onSaved, onReload }: EditorProps) {
  const { data, error: loadError, loading, reload } = useInventoryQuery(listComboProducts);
  const [lines, setLines] = useState(() => product.comboItems.map((item) => ({
    key: item.variantId, componentVariantId: item.variantId, quantity: item.quantity,
  })));
  const { saving, error, conflict, save } = useConfigurationSave({ onSaved });
  const variants = new Map(data?.flatMap((entry) => entry.variants.filter((item) => item.isActive).map(
    (item) => [item.id, `${entry.name} · ${item.sku}`] as const,
  )));
  for (const item of product.comboItems) {
    if (!variants.has(item.variantId)) variants.set(item.variantId, `${item.productName} · ${item.sku} (Tạm ngừng)`);
  }
  function patch(key: string, fields: Partial<(typeof lines)[number]>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...fields } : line));
  }
  return (
    <Modal isOpen title="Chỉnh sửa thành phần combo" size="lg" onClose={() => { if (!saving) onClose(); }}>
      <InventoryError message={loadError} retry={reload} />
      {loading && <p role="status">Đang tải các món đang bán…</p>}
      {data && <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        save(() => updateComboItems(product, lines.map(({ componentVariantId, quantity }) => ({ componentVariantId, quantity }))));
      }}>
        <fieldset disabled={saving || conflict} className="space-y-3">
          {lines.map((line, index) => <div key={line.key} className="grid items-end gap-2 rounded-lg border border-[var(--border)] p-3 sm:grid-cols-[minmax(0,1fr)_6rem_auto]">
            <label className="form-label">Món thành phần
              <select className="form-input form-select" aria-label="Món thành phần" required value={line.componentVariantId} onChange={(event) => patch(line.key, { componentVariantId: event.target.value })}>
                <option value="">Chọn món và size</option>
                {[...variants].map(([id, name]) => <option key={id} value={id} disabled={lines.some((item) => item.key !== line.key && item.componentVariantId === id)}>{name}</option>)}
              </select>
            </label>
            <label className="form-label">Số lượng<input type="number" className="form-input" value={line.quantity} min={1} max={20} required onChange={(event) => patch(line.key, { quantity: Number(event.target.value) })} /></label>
            <button className="btn btn-secondary btn-sm" type="button" aria-label={`Xóa thành phần ${index + 1}`} onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}>Xóa</button>
          </div>)}
          <button className="btn btn-secondary" type="button" disabled={lines.length >= 20 || lines.length >= variants.size} onClick={() => setLines((current) =>
            [...current, { key: crypto.randomUUID(), componentVariantId: "", quantity: 1 }])}>Thêm thành phần</button>
        </fieldset>
        <InventoryError message={error} />
        {conflict ? reloadButton(onReload) : <SaveButtons busy={saving} label="Lưu thành phần" onCancel={onClose} />}
      </form>}
    </Modal>
  );
}

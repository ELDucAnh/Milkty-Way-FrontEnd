import { useState, type FormEvent } from "react";
import Modal from "../../components/common/Modal";
import { ApiError } from "../../utils/backend-auth";
import { createProduct, productTags, productTypes, updateProduct, type Category, type ProductDetail, type ProductFields, type ProductTag, type ProductType, type SizeCode } from "./inventory-api";
import { InventoryError, SaveButtons, useInventorySave } from "./inventory-ui";

export default function ProductForm({ product, categories, onClose, onSaved, onReload }: {
  product?: ProductDetail;
  categories: Category[];
  onClose: () => void;
  onSaved: (product: ProductDetail) => void;
  onReload?: () => void;
}) {
  const [type, setType] = useState<ProductType>(product?.type ?? "DRINK");
  const [drinkSizes, setDrinkSizes] = useState<SizeCode[]>(["M", "L"]);
  const [isFeatured, setFeatured] = useState(product?.isFeatured ?? false);
  const [conflict, setConflict] = useState(false);
  const [sizeError, setSizeError] = useState("");
  const { saving, error, run } = useInventorySave();
  const sizes: SizeCode[] = type === "DRINK" ? drinkSizes : ["ONE"];
  const allowSubmit = categories.some((item) => item.isActive || item.id === product?.categoryId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (conflict) return;
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const fields: ProductFields = {
      name: text("name"), description: text("description"), categoryId: text("categoryId"),
      tags: form.getAll("tag") as ProductTag[], sortOrder: Number(text("sortOrder")),
      isFeatured, featuredRank: isFeatured && text("featuredRank") ? Number(text("featuredRank")) : null,
    };
    if (!product && !sizes.length) {
      setSizeError("Chọn ít nhất một size cho đồ uống.");
      return;
    }
    setSizeError("");
    const prices = sizes.flatMap((sizeCode) => {
      const value = text(`price-${sizeCode}`);
      return value ? [{ sizeCode, priceVnd: Number(value) }] : [];
    });
    void run(async () => {
      const result = product
        ? await updateProduct(product.id, fields, product.lockVersion)
        : await createProduct({
            ...fields, code: text("code"), type, variants: sizes.map((sizeCode) => ({ sizeCode })),
            ...(prices.length ? { initialPrices: { effectiveFrom: new Date().toISOString(), variants: prices } } : {}),
          });
      onSaved(result);
    }, (failure) => {
      if (failure instanceof ApiError && failure.code === "CA_VERSION_CONFLICT") setConflict(true);
    });
  }

  const content = (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={saving || conflict} className="grid gap-4 sm:grid-cols-2">
        <label className="form-label">Mã món<input name="code" className="form-input" defaultValue={product?.code} pattern="[A-Za-z0-9\-]{2,20}" minLength={2} maxLength={20} required readOnly={!!product} /></label>
        <label className="form-label">Tên món<input name="name" className="form-input" defaultValue={product?.name} maxLength={120} required /></label>
        <label className="form-label">Loại món
          <select name="type" className="form-input form-select" aria-label="Loại món" value={type} disabled={!!product} onChange={(event) => setType(event.target.value as ProductType)}>
            {Object.entries(productTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="form-label">Danh mục
          <select name="categoryId" className="form-input form-select" aria-label="Danh mục" defaultValue={product?.categoryId ?? ""} required>
            <option value="" disabled>Chọn danh mục</option>
            {categories.filter((item) => item.isActive || item.id === product?.categoryId).map((item) =>
              <option key={item.id} value={item.id}>{item.name}{item.isActive ? "" : " (Ngừng dùng)"}</option>)}
          </select>
        </label>
        <div className="sm:col-span-2"><label className="form-label" htmlFor="product-description">Mô tả</label><textarea id="product-description" name="description" className="form-input form-textarea" defaultValue={product?.description} maxLength={2000} rows={3} /></div>
        <label className="form-label">Thứ tự hiển thị<input name="sortOrder" type="number" className="form-input" defaultValue={product?.sortOrder ?? 0} min={0} max={100000} required /></label>
        <div className="space-y-2">
          <label className="flex items-center gap-2"><input type="checkbox" checked={isFeatured} onChange={(event) => setFeatured(event.target.checked)} /> Món nổi bật</label>
          {isFeatured && <label className="form-label">Thứ hạng nổi bật<input name="featuredRank" type="number" className="form-input" defaultValue={product?.featuredRank ?? ""} min={1} max={1000} /></label>}
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="form-label">Nhãn món</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {(Object.entries(productTags) as Array<[ProductTag, string]>).map(([tag, label]) => (
              <label key={tag} className="flex items-center gap-2"><input name="tag" type="checkbox" value={tag} defaultChecked={product?.tags.includes(tag)} /> {label}</label>
            ))}
          </div>
        </fieldset>
        {!product && <fieldset className="space-y-3 rounded-lg border border-[var(--border)] p-3 sm:col-span-2">
          <legend className="form-label">Size và giá khởi tạo</legend>
          {type === "DRINK" && <div className="flex flex-wrap gap-4">
            {(["M", "L"] as const).map((size) => <label key={size} className="flex items-center gap-2">
              <input type="checkbox" checked={drinkSizes.includes(size)} onChange={(event) => {
                const checked = event.target.checked;
                setSizeError("");
                setDrinkSizes((current) => checked ? [...current, size].sort() : current.filter((entry) => entry !== size));
              }} /> Size {size}
            </label>)}
          </div>}
          <div className="grid gap-3 sm:grid-cols-2">
            {sizes.map((size) => <label key={size} className="form-label">{size === "ONE" ? "Giá một phần (đ)" : `Giá size ${size} (đ)`}
              <input name={`price-${size}`} type="number" className="form-input" min={0} max={10000000} placeholder="Tùy chọn" />
            </label>)}
          </div>
          <p className="text-sm text-[var(--muted)]">Giá khởi tạo được lưu trong bảng giá nháp.</p>
        </fieldset>}
      </fieldset>
      {!allowSubmit && <InventoryError message="Cần có danh mục để lưu sản phẩm." />}
      <InventoryError message={sizeError || error} />
      {conflict && onReload && <button className="btn btn-secondary" type="button" onClick={onReload}>Tải phiên bản mới</button>}
      {conflict || !allowSubmit ? <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button> : (
        <SaveButtons busy={saving} label={product ? "Lưu thay đổi" : "Tạo sản phẩm nháp"} onCancel={onClose} />
      )}
    </form>
  );
  return product ? <Modal isOpen title="Chỉnh sửa sản phẩm" size="lg" onClose={() => { if (!saving) onClose(); }}>{content}</Modal> : content;
}

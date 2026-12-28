import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import DatePicker from "../../components/common/DatePicker";
import { useToast } from "../../contexts/ToastContext";
import { formatCurrency, makeId } from "../shared/formatters";
import { vietnamToday } from "../reports/report-api";
import { staffRoleLabels } from "../shared/operations-api";
import { useOriginalCatalog } from "./useOriginalCatalog";
import { createProduct, getProduct, inventoryError, listInventoryItems, listOptionGroups, updateProduct, uploadProductImage, type OptionConfig } from "./inventory-api";
import { InventoryError, useInventoryQuery } from "./inventory-ui";
import ProductForm from "./ProductForm";
import { loadToppingPrices, toppingTotal, ToppingPortion } from "./ToppingPricing";
import type { ProductCategory } from "../shared/business-demo";

type DrinkSize = "M" | "L";
interface DraftLine {
  id: string;
  ingredientId: string;
  quantity: string;
  note: string;
}
const makeRecipeLine = (): DraftLine => ({
  id: makeId("line"),
  ingredientId: "",
  quantity: "",
  note: "",
});
const INITIAL_LINES: Record<DrinkSize, DraftLine[]> = {
  M: Array.from({ length: 4 }, () => makeRecipeLine()),
  L: Array.from({ length: 4 }, () => makeRecipeLine()),
};

type ToppingMode = "optional" | "default-removable" | "default-required";

interface ToppingConfig {
  optionValueId: string;
  price?: string;
  portions: string;
  mode: ToppingMode;
}

export default function AddProductPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editId = params.get("edit");
  const [saving, setSaving] = useState(false);
  const [editProduct, setEditProduct] = useState<Awaited<ReturnType<typeof getProduct>>>();

  const { showToast } = useToast();
  const { data, records, reload } = useOriginalCatalog("create");
  const optionGroups = useInventoryQuery(listOptionGroups);
  const loadIngredients = useCallback(() => editId ? Promise.resolve([]) : listInventoryItems(), [editId]);
  const ingredients = useInventoryQuery(loadIngredients);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [category, setCategory] = useState<ProductCategory | "">("");
  const [priceM, setPriceM] = useState("35000");
  const [priceL, setPriceL] = useState("42000");
  const [supportsM, setSupportsM] = useState(true);
  const [supportsL, setSupportsL] = useState(true);
  const [selectedSize, setSelectedSize] = useState<DrinkSize>("M");
  const [lines, setLines] =
    useState<Record<DrinkSize, DraftLine[]>>(INITIAL_LINES);
  const [approver, setApprover] = useState("");
  const [requestDate] = useState(vietnamToday);
  const [changeReason, setChangeReason] = useState("Tạo công thức ban đầu");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<File>();
  const imageName = image?.name ?? "";
  const [toppingConfigs, setToppingConfigs] = useState<ToppingConfig[]>([]);

  const usableSizes = useMemo(
    () =>
      [supportsM ? "M" : null, supportsL ? "L" : null].filter(
        Boolean,
      ) as DrinkSize[],
    [supportsM, supportsL],
  );
  const toppingGroups = (optionGroups.data ?? []).filter((group) => group.kind === "TOPPING");
  const savedToppings = editProduct?.optionGroups
    .filter((config) => toppingGroups.some((group) => group.id === config.optionGroupId))
    .flatMap((config) => config.values.map((value): ToppingConfig => ({
      optionValueId: value.optionValueId,
      price: value.currentPriceVnd === null ? "" : String(value.currentPriceVnd),
      portions: "",
      mode: !value.isDefault ? "optional" : config.isRequired && config.values.length === 1 ? "default-required" : "default-removable",
    }))) ?? [];
  const selectedToppings = editId ? savedToppings : toppingConfigs;
  const toppingOptions = toppingGroups.flatMap((group) =>
    group.values.filter((value) => (group.isActive && value.isActive) ||
      savedToppings.some(({ optionValueId }) => optionValueId === value.id)),
  );
  const needsPrices = !editId && toppingConfigs.length > 0;
  const loadPrices = useCallback(() => loadToppingPrices(needsPrices
    ? (optionGroups.data ?? []).filter(group => group.isActive && group.kind === "TOPPING")
      .flatMap(group => group.values.filter(value => value.isActive).map(value => value.id))
    : []), [needsPrices, optionGroups.data]);
  const prices = useInventoryQuery(loadPrices);
  const unitPrice = (config: ToppingConfig) =>
    config.price ?? String(prices.data?.get(config.optionValueId) ?? "");
  useEffect(() => {
    setEditProduct(undefined);
    if (!editId) return;
    let mounted = true;
    void getProduct(editId).then((record) => {
      if (!mounted) return;
      setEditProduct(record); setName(record.name); setCode(record.code);
      setCategory(record.categoryId); setDescription(record.description);
      const m = record.variants.find((row) => row.sizeCode === "M");
      const l = record.variants.find((row) => row.sizeCode === "L");
      setSupportsM(!!m); setSupportsL(!!l);
      setPriceM(String(m?.pendingPriceVnd ?? m?.currentPriceVnd ?? ""));
      setPriceL(String(l?.pendingPriceVnd ?? l?.currentPriceVnd ?? ""));
    }).catch((error: unknown) => { if (mounted) showToast({ type: "error", title: "Tải sản phẩm", message: inventoryError(error) }); });
    return () => { mounted = false; };
  }, [editId]);

  function toggleTopping(optionValueId: string, checked: boolean) {
    setToppingConfigs((current) => {
      if (checked) {
        if (current.some((item) => item.optionValueId === optionValueId)) {
          return current;
        }

        return [
          ...current,
          {
            optionValueId,
            portions: "1",
            mode: "optional",
          },
        ];
      }

      return current.filter((item) => item.optionValueId !== optionValueId);
    });
  }
  function updateTopping(
    optionValueId: string,
    patch: Partial<Omit<ToppingConfig, "optionValueId">>,
  ) {
    setToppingConfigs((current) =>
      current.map((item) =>
        item.optionValueId === optionValueId ? { ...item, ...patch } : item,
      ),
    );
  }
  const updateLine = (size: DrinkSize, id: string, patch: Partial<DraftLine>) =>
    setLines((current) => ({
      ...current,
      [size]: current[size].map((line) =>
        line.id === id ? { ...line, ...patch } : line,
      ),
    }));
  const addLine = (size: DrinkSize) =>
    setLines((current) => ({
      ...current,
      [size]: [...current[size], makeRecipeLine()],
    }));
  const removeLine = (size: DrinkSize, id: string) =>
    setLines((current) => ({
      ...current,
      [size]: current[size].filter((line) => line.id !== id),
    }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !records || (editId && editProduct?.id !== editId)) return;
    const variants = [
      ...(supportsM ? [{ sizeCode: "M" as const, priceVnd: Number(priceM) }] : []),
      ...(supportsL ? [{ sizeCode: "L" as const, priceVnd: Number(priceL) }] : []),
    ];
    if (!name.trim() || !code.trim() || !category || (!editProduct && variants.length === 0)) {
      showToast({ type: "error", title: "Thông tin món chưa hợp lệ", message: "Cần có mã, tên, nhóm món và chọn size khi tạo món." });
      return;
    }
    const initialRecipes = variants.flatMap(({ sizeCode }) => {
      const items = lines[sizeCode].filter(({ ingredientId }) => ingredientId).map(({ ingredientId, quantity, note }) =>
        ({ inventoryItemId: ingredientId, quantity, note: note.trim() }));
      return items.length ? [{ sizeCode, changeReason: changeReason.trim(), items }] : [];
    });
    if (!editProduct && initialRecipes.some(({ items }) => items.some(({ quantity }) => !quantity || Number(quantity) <= 0))) {
      showToast({ type: "error", title: "Công thức", message: "Mỗi nguyên liệu đã chọn cần có định lượng dương." });
      return;
    }
    const configuredGroups = toppingGroups.flatMap((group): OptionConfig[] => {
      const values = toppingConfigs.filter(({ optionValueId }) => group.values.some(({ id }) => id === optionValueId))
        .map(({ optionValueId, mode }) => ({ optionValueId, isDefault: mode === "default-removable" }));
      return values.length ? [{ optionGroupId: group.id, isRequired: false, minSelect: 0,
        maxSelect: group.selectionMode === "SINGLE" ? 1 : null, maxQuantityPerValue: 1, values }] : [];
    });
    const optionOverrides = toppingConfigs.flatMap(config => {
      const priceVnd = toppingTotal(unitPrice(config), config.portions);
      // Keep the shared price unless this product needs a different one.
      return priceVnd === null || priceVnd === prices.data?.get(config.optionValueId)
        ? [] : [{ optionValueId: config.optionValueId, priceVnd }];
    });
    if (!editProduct && (configuredGroups.some(({ maxSelect, values }) => maxSelect === 1 && values.filter(({ isDefault }) => isDefault).length > 1) ||
      optionOverrides.some(({ priceVnd }) => !Number.isSafeInteger(priceVnd) || priceVnd < 0 || priceVnd > 10000000))) {
      showToast({ type: "error", title: "Topping", message: "Kiểm tra giá topping và chỉ chọn một mặc định cho nhóm chọn một." });
      return;
    }
    setSaving(true);
    try {
      const fields = {
        name: name.trim(), categoryId: category, description: description.trim(),
        tags: editProduct?.tags ?? [], isFeatured: editProduct?.isFeatured ?? false,
        featuredRank: editProduct?.featuredRank ?? null, sortOrder: editProduct?.sortOrder ?? 0,
      };
      const result = editProduct ? await updateProduct(editProduct.id, fields, editProduct.lockVersion)
        : await createProduct({
            ...fields, code: code.trim(), type: "DRINK",
            variants: variants.map(({ sizeCode }) => ({ sizeCode })),
            optionGroups: configuredGroups,
            initialPrices: { effectiveFrom: new Date().toISOString(), variants, optionOverrides },
            initialRecipes,
          });
      if (image) {
        try { await uploadProductImage(result.id, image); }
        catch (error) { showToast({ type: "error", title: "Món đã lưu, ảnh chưa tải lên", message: inventoryError(error) }); }
      }
      showToast({ type: "success", title: "Sản phẩm", message: "Đã lưu sản phẩm." });
      navigate(`/inventory/products/${result.id}`);
    } catch (error) { showToast({ type: "error", title: "Chưa lưu được sản phẩm", message: inventoryError(error) }); }
    finally { setSaving(false); }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <ManagementBreadcrumb label={editId ? "Chỉnh sửa sản phẩm" : undefined} groupTo="/inventory/products" />
          <h1 className="page-title">Khai báo món &amp; công thức</h1>
          <p className="page-subtitle">
            Tạo món, khai báo size, giá chuẩn và định lượng nguyên liệu theo
            từng phiên bản công thức.
          </p>
        </div>
      </div>

      <section className="card mb-6 border-l-4 border-[var(--info)]">
        <h2 className="text-sm font-bold mb-1">Trước khi lưu công thức</h2>
        <p className="text-sm text-[var(--muted)]">
          Mỗi size có công thức riêng. Món mới ở trạng thái chờ duyệt; giá chuẩn
          chỉ được dùng sau khi công thức được duyệt.
        </p>
      </section>

      {params.get("mode") === "catalog" && !editId && records &&
        <ProductForm categories={records.categories} onClose={() => navigate("/inventory/products/new", { replace: true })}
          onSaved={(product) => navigate(`/inventory/products/${product.id}`)} onReload={reload} />}
      <form onSubmit={submit} className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 flex flex-col gap-6">
          <section className="card">
            <h2 className="font-bold mb-4 pb-3 border-b border-[var(--border)]">
              Thông tin món
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="form-label" htmlFor="product-name">
                  Tên món *
                </label>
                <input
                  id="product-name"
                  className="form-input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </div>
              <div>
                <label className="form-label" htmlFor="product-code">
                  Mã món *
                </label>
                <input
                  id="product-code"
                  readOnly={!!editId}
                  className="form-input"
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.toUpperCase())
                  }
                  required
                />
              </div>
              <div>
                <label className="form-label" htmlFor="product-category">
                  Nhóm món *
                </label>
                <select
                  id="product-category"
                  className="form-input form-select"
                  value={category}
                  onChange={(event) =>
                    setCategory(event.target.value as ProductCategory)
                  }
                  required
                >
                  <option value="">Chọn nhóm món</option>
                  {data.categories
                    .filter((item) => item.active || item.id === editProduct?.categoryId)
                    .map((item) => (
                      <option key={item.id} value={item.key}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </div>
              <fieldset className="flex flex-wrap items-end gap-4">
                <legend className="form-label w-full">Size hỗ trợ *</legend>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={supportsM}
                    disabled={!!editId}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setSupportsM(checked);
                      if (!checked && selectedSize === "M") {
                        setSelectedSize("L");
                      } else if (checked && !supportsL) {
                        setSelectedSize("M");
                      }
                    }}
                  />{" "}
                  Size M
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={supportsL}
                    disabled={!!editId}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setSupportsL(checked);
                      if (!checked && selectedSize === "L") {
                        setSelectedSize("M");
                      } else if (checked && !supportsM) {
                        setSelectedSize("L");
                      }
                    }}
                  />{" "}
                  Size L
                </label>
              </fieldset>
              {supportsM && (
                <div>
                  <label className="form-label" htmlFor="price-m">
                    Giá chuẩn size M (đ) *
                  </label>
                  <input
                    id="price-m"
                    readOnly={!!editId}
                    type="number"
                    min="1"
                    step="1"
                    className="form-input"
                    value={priceM}
                    onChange={(event) => setPriceM(event.target.value)}
                    required
                  />
                </div>
              )}
              {supportsL && (
                <div>
                  <label className="form-label" htmlFor="price-l">
                    Giá chuẩn size L (đ) *
                  </label>
                  <input
                    id="price-l"
                    readOnly={!!editId}
                    type="number"
                    min="1"
                    step="1"
                    className="form-input"
                    value={priceL}
                    onChange={(event) => setPriceL(event.target.value)}
                    required
                  />
                </div>
              )}

              <div className="md:col-span-2">
                <label className="form-label">Topping tùy chọn</label>

                <p className="text-xs text-[var(--muted)] mb-3">
                  {optionGroups.error || (editId
                    ? "Tùy chọn đã lưu. Sửa trong cấu hình tùy chọn món và bảng giá."
                    : "Có thể chọn nhiều topping cho cùng một món.")}
                </p>

                {/* Danh sách checkbox */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {toppingOptions.map((option) => {
                    const isSelected = selectedToppings.some(
                      (item) => item.optionValueId === option.id,
                    );

                    return (
                      <label
                        key={option.id}
                        className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${isSelected
                          ? "border-[var(--primary)] bg-[var(--background)]"
                          : "border-[var(--border)]"
                          }`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={saving || !!editId}
                          onChange={(event) =>
                            toggleTopping(option.id, event.target.checked)
                          }
                          className="h-4 w-4 accent-[var(--primary)]"
                        />

                        <span className="text-sm font-medium">
                          {option.name}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Cấu hình riêng cho từng topping đã chọn */}
              {selectedToppings.map((config) => {
                const option = toppingOptions.find(
                  (item) => item.id === config.optionValueId,
                );

                if (!option) return null;
                const total = toppingTotal(unitPrice(config), config.portions);

                return (
                  <section
                    key={config.optionValueId}
                    className="md:col-span-2 rounded-xl border border-[var(--border)] p-4"
                  >
                    <h3 className="font-semibold mb-4">
                      Cấu hình: {option.name}
                    </h3>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label
                          className="form-label"
                          htmlFor={`topping-price-${option.id}`}
                        >
                          {editId ? "Giá topping (đ)" : "Giá gốc (đ/phần)"}
                        </label>

                        <input
                          id={`topping-price-${option.id}`}
                          type="number"
                          min="0"
                          max="10000000"
                          step="1"
                          readOnly={!!editId || prices.loading}
                          required={!editId && Number(config.portions) !== 1}
                          placeholder={!editId && prices.loading ? "Đang tải giá…" : "Theo bảng giá"}
                          className="form-input"
                          value={unitPrice(config)}
                          onChange={(event) =>
                            updateTopping(option.id, {
                              price: event.target.value,
                            })
                          }
                        />
                        {!editId && (
                          <div className="text-xs text-[var(--muted)] mt-1">
                            {prices.error && <button type="button" onClick={prices.reload}>Tải lại giá gốc</button>}
                            {total !== null && <output className="block">Giá topping: {formatCurrency(total)}</output>}
                          </div>
                        )}
                      </div>

                      <div>
                        <label
                          className="form-label"
                          htmlFor={`topping-quantity-${option.id}`}
                        >
                          {editId ? "Định lượng topping" : "Định lượng topping (phần)"}
                        </label>

                        <input
                          id={`topping-quantity-${option.id}`}
                          type="number"
                          min="0.001"
                          step="0.001"
                          className="form-input"
                          value={config.portions}
                          placeholder={editId ? "Theo công thức topping" : undefined}
                          readOnly={!!editId}
                          required={!editId}
                          onChange={event => updateTopping(option.id, { portions: event.target.value })}
                        />

                        {editId ? (
                          <p className="text-xs text-[var(--muted)] mt-1">
                            Định lượng lưu trong công thức topping riêng.
                          </p>
                        ) : <ToppingPortion optionValueId={option.id} portions={config.portions} />}
                      </div>

                      <div>
                        <label
                          className="form-label"
                          htmlFor={`topping-rule-${option.id}`}
                        >
                          Quy tắc topping
                        </label>

                        <select
                          id={`topping-rule-${option.id}`}
                          className="form-input form-select"
                          value={config.mode}
                          disabled={saving || !!editId}
                          onChange={(event) =>
                            updateTopping(option.id, {
                              mode: event.target.value as ToppingMode,
                            })
                          }
                        >
                          <option value="optional">Tùy chọn thêm</option>

                          <option value="default-removable">
                            Mặc định, khách có thể bỏ
                          </option>

                          <option value="default-required" disabled>
                            Mặc định bắt buộc
                          </option>
                        </select>
                      </div>
                    </div>
                  </section>
                );
              })}

              <div className="md:col-span-2">
                <label className="form-label" htmlFor="product-description">
                  Mô tả
                </label>
                <textarea
                  id="product-description"
                  rows={3}
                  className="form-input form-textarea"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Mô tả món / lưu ý pha chế..."
                />
              </div>
            </div>
          </section>

          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border)]">
              <div>
                <h2 className="font-bold">Công thức pha theo size</h2>
                <p className="text-sm text-[var(--muted)] mt-1">
                  Định lượng theo đơn vị chuẩn; topping chỉ tiêu hao theo tùy
                  chọn thực tế.
                </p>
              </div>
              <Badge variant="warning">Bản nháp</Badge>
            </div>
            <InventoryError message={ingredients.error} retry={ingredients.reload} />
            <div className="flex gap-2 mb-4">
              {(["M", "L"] as const)
                .filter((size) => (size === "M" ? supportsM : supportsL))
                .map((size) => (
                  <button
                    key={size}
                    type="button"
                    className={`btn ${selectedSize === size ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setSelectedSize(size)}
                  >
                    Size {size}
                  </button>
                ))}
            </div>
            {usableSizes.length === 0 ? (
              <p className="text-sm text-[var(--danger)]">
                Chọn ít nhất một size để khai báo công thức.
              </p>
            ) : (
              <DataTable>
                <table className="w-full min-w-[760px] text-sm text-left">
                  <thead className="bg-[var(--background)] text-[var(--muted)]">
                    <tr>
                      {[
                        "Nguyên liệu",
                        "Định lượng / ly",
                        "Đơn vị chuẩn",
                        "Quy tắc / ghi chú",
                        "",
                      ].map((label) => (
                        <th key={label} className="px-2 py-3 font-semibold">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lines[selectedSize].map((line) => (
                      <tr
                        key={line.id}
                        className="border-t border-[var(--border)]"
                      >
                        <td className="px-2 py-2">
                          <select
                            aria-label="Nguyên liệu"
                            disabled={!!editId || ingredients.loading || !!ingredients.error}
                            className="form-input form-select min-w-[180px]"
                            value={line.ingredientId}
                            onChange={(event) =>
                              updateLine(selectedSize, line.id, {
                                ingredientId: event.target.value,
                              })
                            }
                          >
                            <option value="">Chọn nguyên liệu</option>
                            {ingredients.data?.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label="Định lượng"
                            disabled={!!editId || !line.ingredientId}
                            type="number"
                            min="0.001"
                            step="0.001"
                            className="form-input w-28"
                            value={line.quantity}
                            onChange={(event) =>
                              updateLine(selectedSize, line.id, {
                                quantity: event.target.value,
                              })
                            }
                            required
                          />
                        </td>
                        <td className="px-2 py-2">
                          {
                            ingredients.data?.find(
                              (item) => item.id === line.ingredientId,
                            )?.baseUnit
                          }
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label="Quy tắc hoặc ghi chú"
                            className="form-input min-w-[170px]"
                            value={line.note}
                            onChange={(event) =>
                              updateLine(selectedSize, line.id, {
                                note: event.target.value,
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={!!editId || lines[selectedSize].length <= 1}
                            onClick={() => removeLine(selectedSize, line.id)}
                          >
                            Bớt
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTable>
            )}
            {usableSizes.includes(selectedSize) && (
              <button
                type="button"
                className="btn btn-secondary mt-4"
                disabled={!!editId}
                onClick={() => addLine(selectedSize)}
              >
                + Thêm nguyên liệu
              </button>
            )}
          </section>

          <section className="card">
            <h2 className="font-bold mb-4">Phiên bản &amp; phê duyệt</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="form-label" htmlFor="request-date">
                  Ngày tạo yêu cầu *
                </label>
                <DatePicker
                  id="request-date"
                  min={requestDate}
                  max={requestDate}
                  value={requestDate}
                  onChange={() => {}}
                  required
                />
              </div>
              <div>
                <label className="form-label" htmlFor="recipe-approver">
                  Người duyệt
                </label>
                <select
                  id="recipe-approver"
                  className="form-input form-select"
                  value={approver}
                  onChange={(event) => setApprover(event.target.value)}
                >
                  <option value="">Chưa phân công</option>
                  {Object.entries(staffRoleLabels).map(([role, label]) => (
                    <option key={role} value={role} disabled={role !== "ADMIN"}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label" htmlFor="change-reason">
                  Lý do thay đổi
                </label>
                <input
                  id="change-reason"
                  readOnly={!!editId}
                  className="form-input"
                  value={changeReason}
                  onChange={(event) => setChangeReason(event.target.value)}
                  required
                />
              </div>
            </div>
          </section>

          <section className="card">
            <h2 className="font-bold mb-3">Hình ảnh món</h2>
            <label className="form-label" htmlFor="product-image">
              Chọn ảnh món (PNG, JPG hoặc WebP · tối đa 5 MB)
            </label>
            <input
              id="product-image"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="form-input"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file && file.size > 5 * 1024 * 1024) {
                  event.target.value = "";
                  setImage(undefined);
                  showToast({ type: "error", title: "Ảnh không hợp lệ", message: "Dung lượng ảnh tối đa 5 MB." });
                  return;
                }
                setImage(file);
              }}
            />
            {imageName && (
              <p className="text-sm text-[var(--muted)] mt-2">
                Đã chọn: {imageName}
              </p>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-6">
          <section className="card">
            <h2 className="font-bold mb-4">Tóm tắt giá</h2>
            <div className="space-y-3 text-sm">
              {supportsM && (
                <p className="flex justify-between gap-3">
                  <span>Giá bán M</span>
                  <b>{Number(priceM).toLocaleString("vi-VN")} đ</b>
                </p>
              )}
              {supportsL && (
                <p className="flex justify-between gap-3">
                  <span>Giá bán L</span>
                  <b>{Number(priceL).toLocaleString("vi-VN")} đ</b>
                </p>
              )}
            </div>
          </section>
          <section className="card">
            <h2 className="font-bold mb-3">Hoàn tất</h2>
            <p className="text-sm text-[var(--muted)] mb-4">
              Món mới và công thức đã chọn nguyên liệu được lưu nháp.
              Món chỉ mở bán khi đủ điều kiện.
            </p>
            <button type="submit" className="btn btn-primary w-full" disabled={saving || !records || (needsPrices && prices.loading) || (!!editId && editProduct?.id !== editId)}>
              {editId ? "Lưu chỉnh sửa" : "Lưu bản nháp"}
            </button>
            <button
              type="button"
              className="btn btn-secondary w-full mt-2"
              onClick={() => navigate("/inventory/products")}
            >
              Quay lại danh mục
            </button>
          </section>
        </aside>
      </form>
    </div>
  );
}

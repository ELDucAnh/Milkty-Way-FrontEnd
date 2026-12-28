import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import { useCallback, useState } from "react";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { ApiError } from "../../utils/backend-auth";
import CatalogWorkflow, { WorkflowBadge } from "../inventory/CatalogWorkflow";
import {
  getRecipe, listCatalogProducts, listRecipes, recipeActorName, recipePath, recipeTargetLabels, scaleLabels, setRecipePriority, workflowStatuses,
  type Recipe, type RecipeIngredient, type RecipeTarget, type Requirements, type Scale,
} from "../inventory/catalog-workflow-api";
import { getProduct, listInventoryItems, listOptionGroups, type ProductSummary } from "../inventory/inventory-api";
import { InventoryError, InventoryHeader, SaveButtons, useInventoryQuery, useInventorySave } from "../inventory/inventory-ui";
import { canOperate, writeOperation } from "../shared/operations-api";
import type { RecipePriority } from "../shared/business-demo";
import { fieldText, OperationsPager, submitForm, uuidPattern } from "../shared/operations-ui";

type ProductsQuery = ReturnType<typeof useInventoryQuery<ProductSummary[]>>;

export default function CatalogRecipesPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [target, setTarget] = useState("");
  const [productId, setProductId] = useState("");
  const [id, setId] = useState("");
  const [panel, setPanel] = useState<"new" | "edit" | "clone" | "requirements">();
  const load = useCallback(() => listRecipes(page, status, target, productId), [page, status, target, productId]);
  const read = useCallback(() => id ? getRecipe(id) : Promise.resolve(null), [id]);
  const query = useInventoryQuery(load);
  const detail = useInventoryQuery(read);
  const products = useInventoryQuery(listCatalogProducts);
  const toast = useToast();
  const prioritySave = useInventorySave();
  const recipe = detail.data;
  const manage = canOperate("catalog.manage");
  const requirements = canOperate("orders.kitchen") || canOperate("inventory.read");
  function updated(deleted: boolean) {
    query.reload();
    if (deleted) setId("");
    else detail.reload();
  }
  function changePriority(recipe: Recipe, priority: RecipePriority) {
    void prioritySave.run(async () => {
      await setRecipePriority(recipe, priority);
      updated(false);
      toast.success("Đã cập nhật mức ưu tiên công thức.");
    }, (error) => {
      if (error instanceof ApiError && error.code === "CA_VERSION_CONFLICT") updated(false);
    });
  }
  return <div className="space-y-5">
    <InventoryHeader title="Công thức pha chế" subtitle="Xem định lượng, soạn phiên bản và theo dõi phê duyệt.">
      <div className="flex flex-wrap gap-2">
        {requirements && <button className="btn btn-secondary" onClick={() => setPanel("requirements")}>Tính định lượng</button>}
        {manage && <button className="btn btn-primary" onClick={() => setPanel("new")}>Tạo công thức</button>}
      </div>
    </InventoryHeader>
    <InventoryError message={query.error} retry={query.reload} />
    <PageFilter label="Bộ lọc công thức"
      footer={products.error && <div className="mt-3"><InventoryError message={products.error} retry={products.reload} /></div>}
    >
      <PageFilterField label="Đối tượng công thức" htmlFor="recipe-target">
        <PageFilterSelect id="recipe-target" value={target} onChange={(event) => {
          setTarget(event.target.value); setPage(1);
          if (event.target.value !== "VARIANT") setProductId("");
        }}>
          <option value="">Tất cả</option>
          {Object.entries(recipeTargetLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </PageFilterSelect>
      </PageFilterField>
      <PageFilterField label="Trạng thái" htmlFor="recipe-workflow-status">
        <PageFilterSelect id="recipe-workflow-status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">Tất cả</option>
          {Object.entries(workflowStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </PageFilterSelect>
      </PageFilterField>
      <PageFilterField label="Món có công thức size" htmlFor="recipe-product">
        <PageFilterSelect id="recipe-product" value={productId} onChange={(event) => {
          setProductId(event.target.value); setPage(1);
          if (event.target.value) setTarget("VARIANT");
        }}>
          <option value="">Tất cả</option>
          {products.data?.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.code}</option>)}
        </PageFilterSelect>
      </PageFilterField>
    </PageFilter>
    <section className="card overflow-hidden">
      {!query.error && <DataTable<Recipe> caption="Danh sách công thức" data={query.data?.data} rowKey={(row) => row.id} pagination={false} loading={query.loading} columns={[
        { id: "code", header: "Công thức", render: (row) => <button className="font-semibold text-[var(--primary)] hover:underline" onClick={() => setId(row.id)}>{row.code}</button> },
        { id: "target", header: "Đối tượng", render: (row) => recipeTargetLabels[row.targetType] },
        { id: "version", header: "Phiên bản", render: (row) => row.versionNo },
        { id: "count", header: "Dòng nguyên liệu", render: (row) => row.itemCount ?? "—" },
        { id: "status", header: "Trạng thái", render: (row) => <WorkflowBadge status={row.status} /> },
      ]} />}
      {query.data?.meta && <OperationsPager page={page} total={query.data.meta.total} onChange={setPage} />}
    </section>
    {id && <InventoryError message={detail.error} retry={detail.reload} />}
    {id && detail.loading && <p role="status">Đang tải chi tiết công thức…</p>}
    {recipe && <section className="card space-y-3 p-4" aria-label="Chi tiết công thức">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{recipe.code} · Phiên bản {recipe.versionNo}</h2>
        <WorkflowBadge status={recipe.status} />
      </div>
      <p className="text-sm">Sản lượng {recipe.yieldQuantity} · {recipeTargetLabels[recipe.targetType]}</p>
      <p className="text-sm break-words">{recipe.changeReason}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--muted)]">
        <span>Người tạo <b>{recipeActorName(recipe.actors?.createdBy)}</b></span>
        <span>Người gửi duyệt <b>{recipeActorName(recipe.actors?.submittedBy)}</b></span>
        <span>Người duyệt <b>{recipeActorName(recipe.actors?.reviewedBy)}</b></span>
      </div>
      <InventoryError message={prioritySave.error} />
      {manage && recipe.status !== "SUPERSEDED" ? <label className="form-label max-w-xs">Mức ưu tiên
        <select className="form-input form-select" value={recipe.priority ?? 2} disabled={prioritySave.saving || detail.loading}
          onChange={event => changePriority(recipe, Number(event.target.value) as RecipePriority)}>
          <option value={1}>P1 · Chủ lực</option>
          <option value={2}>P2 · Thường</option>
          <option value={3}>P3 · Thấp</option>
        </select>
      </label> : <p className="text-sm">Mức ưu tiên P{recipe.priority ?? 2}</p>}

      {recipe.reviewNote && <p className="text-sm break-words">{recipe.reviewNote}</p>}
      <div className="flex flex-wrap gap-2">
        {manage && recipe.status === "DRAFT" && <button className="btn btn-secondary btn-sm" onClick={() => setPanel("edit")}>Sửa công thức</button>}
        {manage && <button className="btn btn-secondary btn-sm" onClick={() => setPanel("clone")}>Tạo phiên bản mới</button>}
        <CatalogWorkflow key={`${recipe.id}:${recipe.lockVersion}`} base={recipePath} record={recipe} removeRejected onChanged={updated} />
      </div>
      <DataTable<NonNullable<Recipe["items"]>[number]> caption="Nguyên liệu và định lượng" data={recipe.items} rowKey={(row) => row.id} columns={[
        { id: "item", header: "Nguyên liệu", render: (row) => `${row.itemName} · ${row.itemCode}` },
        { id: "amount", header: "Định lượng", render: (row) => `${row.quantity} ${row.unitCode}` },
        { id: "scale", header: "Quy tắc", render: (row) => scaleLabels[row.scaleBy] },
        { id: "note", header: "Ghi chú", render: (row) => row.note || "—" },
      ]} />
      {recipe.steps?.length ? <div><h3 className="font-semibold">Các bước thực hiện</h3><ol className="list-decimal space-y-1 pl-5">
        {recipe.steps.map((step) => <li key={step.stepNo}>{step.instruction}</li>)}
      </ol></div> : null}
    </section>}
    {(panel === "new" || (recipe && (panel === "edit" || panel === "clone"))) && <RecipeEditor mode={panel} recipe={recipe ?? undefined} products={products}
      onClose={() => setPanel(undefined)} onReload={() => { setPanel(undefined); updated(false); }}
      onSaved={(created) => { setPanel(undefined); setId(created.id); updated(false); toast.success("Đã lưu công thức."); }} />}
    {panel === "requirements" && <RequirementsDialog products={products} onClose={() => setPanel(undefined)} />}
  </div>;
}

type IngredientRow = RecipeIngredient & { key: string };
const blankIngredient = (): IngredientRow => ({ key: crypto.randomUUID(), inventoryItemId: "", quantity: "", scaleBy: "NONE", note: "" });
const decimalPattern = "[0-9]{1,9}(\\.[0-9]{1,3})?";

function RecipeEditor({ mode, recipe, products, onClose, onReload, onSaved }: {
  mode: "new" | "edit" | "clone"; recipe?: Recipe; products: ProductsQuery;
  onClose: () => void; onReload: () => void; onSaved: (recipe: Recipe) => void;
}) {
  const edit = mode === "edit";
  const clone = mode === "clone";
  const [type, setType] = useState<RecipeTarget>("VARIANT");
  const [stale, setStale] = useState(false);
  const loadOptions = useCallback(() => mode === "new" && type === "OPTION_VALUE" ? listOptionGroups() : Promise.resolve([]), [mode, type]);
  const loadIngredients = useCallback(() => clone || !canOperate("inventory.read") ? Promise.resolve([]) : listInventoryItems(), [clone]);
  const options = useInventoryQuery(loadOptions);
  const ingredients = useInventoryQuery(loadIngredients);
  const [items, setItems] = useState<IngredientRow[]>(() => edit && recipe?.items?.length ? recipe.items.map((item) => ({
    key: item.id, inventoryItemId: item.inventoryItemId, quantity: item.quantity, note: item.note, scaleBy: item.scaleBy,
  })) : [blankIngredient()]);
  const { saving, error, run } = useInventorySave();
  const title = edit ? "Sửa công thức" : clone ? "Tạo phiên bản mới" : "Tạo công thức";
  const references = new Map(recipe?.items?.map((item) => [item.inventoryItemId, `${item.itemName} · ${item.unitCode}`]));
  for (const item of ingredients.data ?? []) references.set(item.id, `${item.name} · ${item.baseUnit}`);
  function setItem(key: string, fields: Partial<IngredientRow>) { setItems((current) => current.map((item) => item.key === key ? { ...item, ...fields } : item)); }
  return <Modal isOpen title={title} size="xl" onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-4" onSubmit={submitForm((form) => {
      if (stale) return;
      void run(async () => {
        const changeReason = fieldText(form, "reason");
        const fields = {
          changeReason, priority: Number(fieldText(form, "priority")), yieldQuantity: fieldText(form, "yield"),
          items: items.map(({ inventoryItemId, quantity, scaleBy, note }) => ({ inventoryItemId: inventoryItemId.trim(), quantity, scaleBy, note: note.trim() })),
          steps: fieldText(form, "steps").split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
        };
        const targetId = fieldText(form, "target");
        const result = mode === "clone" && recipe
          ? await writeOperation<Recipe>(recipePath, "POST", { fromRecipeId: recipe.id, changeReason })
          : edit && recipe
            ? await writeOperation<Recipe>(`${recipePath}/${recipe.id}`, "PATCH", { ...fields, lockVersion: recipe.lockVersion })
            : await writeOperation<Recipe>(recipePath, "POST", {
                ...fields, targetType: type,
                ...(type === "VARIANT" ? { variantId: targetId } : type === "OPTION_VALUE" ? { optionValueId: targetId } : { outputItemId: targetId }),
              });
        onSaved(result);
      }, (failure) => {
        if (failure instanceof ApiError && failure.code === "CA_VERSION_CONFLICT") setStale(true);
      });
    })}>
      <fieldset className="space-y-3" disabled={saving || stale}>
        {clone && <p>Sao chép định lượng và các bước từ <strong>{recipe?.code}</strong>.</p>}
        {mode === "new" && <div className="grid gap-3 sm:grid-cols-2">
          <label className="form-label">Loại đối tượng<select aria-label="Loại đối tượng" className="form-input form-select" value={type} onChange={(event) => setType(event.target.value as RecipeTarget)}>
            {Object.entries(recipeTargetLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          {type === "INVENTORY_ITEM" ? (canOperate("inventory.read") && !ingredients.error && (ingredients.data?.length ?? 0) > 0 ?
            <label className="form-label">Bán thành phẩm<select key={type} aria-label="Bán thành phẩm" name="target" className="form-input form-select" required defaultValue="">
              <option value="">Chọn bán thành phẩm</option>
              {ingredients.data?.filter((item) => item.kind === "PREPARED").map((item) => (
                <option key={item.id} value={item.id}>{item.name} · {item.code} ({item.baseUnit})</option>
              ))}
            </select></label> :
            <label className="form-label">Mã định danh bán thành phẩm<input className="form-input" name="target" list="recipe-prepared-items" pattern={uuidPattern} required />
              <datalist id="recipe-prepared-items">{ingredients.data?.filter((item) => item.kind === "PREPARED").map((item) => (
                <option key={item.id} value={item.id} label={item.name} />
              ))}</datalist></label>) :
            <label className="form-label">Đối tượng công thức<select key={type} aria-label="Đối tượng công thức" name="target" className="form-input form-select" required defaultValue="">
              <option value="">Chọn đối tượng</option>
              {type === "VARIANT" ? products.data?.filter((product) => product.type !== "COMBO").flatMap((product) => product.variants.map((variant) =>
                <option key={variant.id} value={variant.id}>{product.name} · {variant.sku}</option>,
              )) : options.data?.filter((group) => group.kind === "TOPPING" || group.kind === "OTHER").flatMap((group) => group.values.map((value) => <option key={value.id} value={value.id}>{group.name} · {value.name}</option>))}
            </select></label>}
          <InventoryError message={type === "VARIANT" ? products.error : type === "OPTION_VALUE" ? options.error : ""} retry={type === "VARIANT" ? products.reload : options.reload} />
        </div>}
        <label className="form-label">Lý do thay đổi<input className="form-input" name="reason" maxLength={500} defaultValue={edit ? recipe?.changeReason : ""} required /></label>
        {!clone && <>
          <label className="form-label max-w-xs">Mức ưu tiên
            <select className="form-input form-select" name="priority" defaultValue={edit ? recipe?.priority ?? 2 : 2}>
              <option value={1}>P1 · Chủ lực</option>
              <option value={2}>P2 · Thường</option>
              <option value={3}>P3 · Thấp</option>
            </select>
          </label>
          <label className="form-label max-w-xs">Sản lượng<input className="form-input" name="yield" inputMode="decimal" pattern={decimalPattern} required defaultValue={edit ? recipe?.yieldQuantity : "1"} /></label>
          <p className="text-sm text-[var(--muted)]">Chọn nguyên liệu từ danh sách gợi ý hoặc nhập mã định danh.</p>
          <InventoryError message={ingredients.error} retry={ingredients.reload} />
          <datalist id="recipe-known-ingredients">{[...references].map(([id, name]) => <option key={id} value={id} label={name} />)}</datalist>
          {items.map((item, index) => <div className="grid gap-2 rounded border border-[var(--border)] p-3 sm:grid-cols-2" key={item.key}>
            {canOperate("inventory.read") && !ingredients.error && (ingredients.data?.length ?? 0) > 0 ?
              <label className="form-label">Nguyên liệu
                <select className="form-input form-select" aria-label={`Nguyên liệu ${index + 1}`} value={item.inventoryItemId}
                  onChange={(event) => setItem(item.key, { inventoryItemId: event.target.value })} required>
                  <option value="">Chọn nguyên liệu</option>
                  {item.inventoryItemId && !ingredients.data?.some((ing) => ing.id === item.inventoryItemId) &&
                    <option value={item.inventoryItemId}>{references.get(item.inventoryItemId) ?? item.inventoryItemId}</option>}
                  {ingredients.data?.map((ing) => <option key={ing.id} value={ing.id}>{ing.name} · {ing.code} ({ing.baseUnit})</option>)}
                </select>
              </label> :
              <label className="form-label">Mã định danh nguyên liệu<input className="form-input" list="recipe-known-ingredients" pattern={uuidPattern} value={item.inventoryItemId}
                onChange={(event) => setItem(item.key, { inventoryItemId: event.target.value })} required />
                {references.has(item.inventoryItemId) && <small className="block text-[var(--muted)]">{references.get(item.inventoryItemId)}</small>}
              </label>}
            <label className="form-label">Định lượng<input className="form-input" inputMode="decimal" pattern={decimalPattern} value={item.quantity} onChange={(event) => setItem(item.key, { quantity: event.target.value })} required /></label>
            <label className="form-label">Quy tắc định lượng<select className="form-input form-select" aria-label="Quy tắc định lượng" value={item.scaleBy} onChange={(event) => setItem(item.key, { scaleBy: event.target.value as Scale })}>
              {Object.entries(scaleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <label className="form-label">Ghi chú nguyên liệu<input className="form-input" maxLength={200} value={item.note} onChange={(event) => setItem(item.key, { note: event.target.value })} /></label>
            <button type="button" className="btn btn-secondary btn-sm" disabled={items.length < 2} aria-label={`Bỏ nguyên liệu ${index + 1}`} onClick={() => setItems((current) => current.filter(({ key }) => key !== item.key))}>Bỏ dòng</button>
          </div>)}
          <button type="button" className="btn btn-secondary btn-sm" disabled={items.length >= 50} onClick={() => setItems((current) => [...current, blankIngredient()])}>Thêm nguyên liệu</button>
          <div><label htmlFor="recipe-steps" className="form-label">Các bước pha chế (mỗi dòng một bước)</label>
            <textarea id="recipe-steps" name="steps" className="form-input form-textarea" rows={4} defaultValue={edit ? recipe?.steps?.map(({ instruction }) => instruction).join("\n") : ""} />
          </div>
        </>}
      </fieldset>
      <InventoryError message={error} />
      {stale ? <button type="button" className="btn btn-secondary" onClick={onReload}>Tải bản mới nhất</button>
        : <SaveButtons busy={saving} label="Lưu công thức" onCancel={onClose} />}
    </form>
  </Modal>;
}

function RequirementsDialog({ products, onClose }: { products: ProductsQuery; onClose: () => void }) {
  const [id, setId] = useState("");
  const [result, setResult] = useState<Requirements>();
  const load = useCallback(() => id ? getProduct(id) : Promise.resolve(null), [id]);
  const product = useInventoryQuery(load);
  const variants = product.data?.variants.filter((entry) => entry.isActive) ?? [];
  const { saving, error, run } = useInventorySave();
  return <Modal isOpen size="lg" title="Tính định lượng" onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-3" onSubmit={submitForm((form) => {
      setResult(undefined);
      void run(async () => {
        setResult(await writeOperation<Requirements>("/catalog/requirements", "POST", {
          lines: [{ variantId: fieldText(form, "variant"), quantity: Number(fieldText(form, "quantity")),
            options: [...form.entries()].filter(([key, value]) => key.startsWith("option-") && value)
              .map(([, optionValueId]) => ({ optionValueId })) }],
        }));
      });
    })}>
      <InventoryError message={products.error} retry={products.reload} />
      <InventoryError message={product.error} retry={product.reload} />
      <fieldset disabled={saving} className="space-y-3">
        <label className="form-label">Sản phẩm<select aria-label="Sản phẩm" className="form-input form-select" value={id} onChange={(event) => { setId(event.target.value); setResult(undefined); }}>
          <option value="">Chọn sản phẩm</option>
          {products.data?.filter((entry) => entry.status === "ACTIVE").map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.code}</option>)}
        </select></label>
        {product.data && <>
          <label className="form-label">Size<select aria-label="Size" name="variant" className="form-input form-select" required defaultValue="">
            <option value="">Chọn size</option>
            {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.sku}</option>)}
          </select></label>
          {product.data.optionGroups.map((group) => <fieldset key={group.optionGroupId}>
            <legend className="font-medium">{group.name}</legend>
            <div className="flex flex-wrap gap-3">
              {group.maxSelect === 1 && !group.isRequired && <label className="flex items-center gap-1">
                <input type="radio" name={`option-${group.optionGroupId}`} value="" defaultChecked /> Không chọn
              </label>}
              {group.values.filter((item) => item.isActive).map((item) => <label key={item.optionValueId} className="flex items-center gap-1">
                <input type={group.maxSelect === 1 ? "radio" : "checkbox"} name={`option-${group.optionGroupId}`} value={item.optionValueId} defaultChecked={group.isRequired && item.isDefault} /> {item.name}
              </label>)}
            </div>
          </fieldset>)}
        </>}
        <label className="form-label">Số lượng<input className="form-input" name="quantity" type="number" min={1} max={999} required defaultValue={1} /></label>
      </fieldset>
      <button className="btn btn-primary" disabled={saving || !variants.length}>Tính định lượng</button>
      <InventoryError message={error} />
    </form>
    {result && <div className="mt-4 space-y-3" aria-label="Kết quả định lượng">
      <h3 className="font-semibold">Tổng nguyên liệu</h3>
      <ul>{result.totals.map((item) => <li key={item.inventoryItemId}>{item.name} · {item.quantity} {item.unitCode}</li>)}</ul>
      {result.lines.map((line) => <div key={line.index} className="space-y-1">
        <p className="font-medium">{line.sku}</p>
        {line.errors.map((item, index) => <p key={`${item.code}:${index}`} className="text-[var(--danger)]">{item.message}</p>)}
        <ol className="list-decimal pl-5">{line.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
      </div>)}
    </div>}
  </Modal>;
}

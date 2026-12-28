import { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import DatePicker from "../../components/common/DatePicker";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import DataTable from "../../components/common/DataTable";
import { canVisit } from "../../utils/auth";
import { useToast } from "../../components/common/useToast";
import {
  EmptyState,
  FilterBar,
  HighlightText,
  InfoTip,
  KpiStrip,
  SegmentedControl,
  DetailModal,
  SortableTh,
  SortMenu,
  StatusPill,
  UndoBanner,
  normalizeVi,
  usePageUiState,
  type PillTone,
  type SearchSuggestion,
  type SortOption,
} from "../../components/shared/ui-kit";
import { getIngredient } from "../shared/business-demo";
import type {
  ProductionBatch,
  RecipeApproval,
  RecipeIngredient,
  RecipeKind,
  RecipePriority,
  RecipeVersion,
} from "../shared/business-demo";
import {
  formatCurrency,
  formatDate,
  makeId,
} from "../shared/formatters";
import { vietnamToday as getTodayISO } from "../reports/report-api";
import { matchIngredientInRecipe } from "../shared/recipe-helpers";
import type { DemoState } from "../shared/business-demo";
import { useOriginalCatalog } from "../inventory/useOriginalCatalog";
import { applyRecipeSubstitution, listRecipeSubstitutions, previewRecipeSubstitution, recipeActorName,
  recipePath, setRecipePriority, type Recipe, type SubstitutionPreview } from "../inventory/catalog-workflow-api";
import { ApiError } from "../../utils/backend-auth";
import { inventoryError } from "../inventory/inventory-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate, writeOperation } from "../shared/operations-api";

type RecipeSortKey =
  | "workflow"
  | "priority-asc"
  | "priority-desc"
  | "name-asc"
  | "name-desc"
  | "newest"
  | "oldest";

const APPROVAL_RANK: Record<RecipeApproval, number> = { pending: 0, draft: 1, approved: 2 };

const SORT_OPTIONS: readonly SortOption<RecipeSortKey>[] = [
  { key: "workflow", label: "Chờ duyệt trước", fieldLabel: "recipe.status" },
  { key: "priority-asc", label: "Ưu tiên Cao → Thấp", fieldLabel: "recipe.priority" },
  { key: "priority-desc", label: "Ưu tiên Thấp → Cao", fieldLabel: "recipe.priority" },
  { key: "name-asc", label: "Tên món A → Z", fieldLabel: "product.name" },
  { key: "name-desc", label: "Tên món Z → A", fieldLabel: "product.name" },
  { key: "newest", label: "Mới nhất trước", fieldLabel: "recipe.effectiveDate" },
  { key: "oldest", label: "Cũ nhất trước", fieldLabel: "recipe.effectiveDate" },
];

const STATUS_LABEL: Record<RecipeApproval, string> = {
  approved: "Đã duyệt",
  draft: "Bản nháp",
  pending: "Chờ duyệt",
};

const STATUS_TONE: Record<RecipeApproval, PillTone> = {
  approved: "success",
  pending: "warning",
  draft: "info",
};

const PRIORITY_META: Record<
  RecipePriority,
  { label: string; dot: string; badge: string }
> = {
  1: {
    label: "P1 · Cao (Chủ lực)",
    dot: "bg-rose-500 text-white",
    badge: "text-rose-700 bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300",
  },
  2: {
    label: "P2 · Trung bình",
    dot: "bg-sky-500 text-white",
    badge: "text-sky-700 bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300",
  },
  3: {
    label: "P3 · Thấp (Theo mùa)",
    dot: "bg-slate-400 text-white",
    badge: "text-slate-600 bg-slate-100 border-slate-200 dark:bg-slate-800 dark:text-slate-300",
  },
};

interface DraftLine {
  id: string;
  ingredientId: string;
  quantity: string;
  useType: RecipeIngredient["useType"];
  note: string;
  optionRule: string;
}

interface RecipeForm {
  kind: RecipeKind;
  productId: string;
  outputIngredientId: string;
  size: RecipeVersion["size"];
  priority: RecipePriority;
  yieldQuantity: string;
  yieldUnit: string;
  version: string;
  effectiveDate: string;
  approver: string;
  changeReason: string;
}

const EMPTY_FORM: RecipeForm = {
  kind: "drink",
  productId: "",
  outputIngredientId: "",
  size: "M",
  priority: 2,
  yieldQuantity: "1",
  yieldUnit: "ly",
  version: "1.0",
  effectiveDate: "",
  approver: "",
  changeReason: "",
};

const EMPTY_LINE = (ingredientId: string): DraftLine => ({
  id: makeId("recipe-line"),
  ingredientId,
  quantity: "100",
  useType: "required",
  note: "",
  optionRule: "",
});

export default function RecipesPage() {
  const toast = useToast();
  const { data, records, reload, loading } = useOriginalCatalog("recipes");
  const [saving, setSaving] = useState(false);

  const [ui, setUi] = usePageUiState<{
    search: string;
    approval: string;
    kind: string;
    ingredientId: string;
    sortBy: RecipeSortKey;
  }>("mw_ui_recipes_v1", {
    search: "",
    approval: "all",
    kind: "all",
    ingredientId: "ALL",
    sortBy: "workflow",
  });

  const [selectedId, setSelectedId] = useState("");
  const [detailTab, setDetailTab] = useState<"ingredients" | "steps" | "history">(
    "ingredients",
  );
  const [expandedF1Ids, setExpandedF1Ids] = useState<Record<string, boolean>>({});
  const [detailOpen, setDetailOpen] = useState(false);

  // Create/Edit Drawer
  const [formDrawerOpen, setFormDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<RecipeVersion | null>(null);
  const [form, setForm] = useState<RecipeForm>(EMPTY_FORM);
  const [lines, setLines] = useState<DraftLine[]>([]);

  // Bulk Ingredient Replace Drawer (3-step horizontal stepper)
  const [preview, setPreview] = useState<SubstitutionPreview>();
  const [replacing, setReplacing] = useState(false);
  const replacingRef = useRef(false);
  const manageRecipes = canOperate("catalog.manage");
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [replaceStep, setReplaceStep] = useState<1 | 2 | 3>(1);
  const [fromIngId, setFromIngId] = useState("");
  const [toIngId, setToIngId] = useState("");
  const [customNewQty, setCustomNewQty] = useState("");
  const [selection, setSelectedRecipeIds] = useState<string[]>([]);
  const [disposition, setDisposition] = useState<"sell-through" | "discard-remake">(
    "sell-through",
  );
  const [undoSnapshot, setUndoSnapshot] = useState<{
    recipes: RecipeVersion[];
    batches: ProductionBatch[];
    label: string;
  } | null>(null);

  const getRecipeDisplayName = (recipe: RecipeVersion) => {
    const product = data.products.find((p) => p.id === recipe.productId);
    const output = getIngredient(data, recipe.outputIngredientId ?? "");
    return product?.name ?? output?.name ?? "Công thức chưa gán món";
  };

  // Search suggestions (Món vs Nguyên liệu)
  const suggestions = useMemo<SearchSuggestion[]>(() => {
    const q = normalizeVi(ui.search.trim());
    if (!q) return [];
    const ingHits = data.ingredients
      .filter((ing) => normalizeVi(`${ing.code} ${ing.name}`).includes(q))
      .slice(0, 5)
      .map((ing) => ({
        id: `rec-ing-${ing.id}`,
        group: "Kiểm tra món chứa nguyên liệu",
        label: `${ing.code} · ${ing.name}`,
        subLabel: ing.tier ?? "F0",
        onSelect: () => setUi((p) => ({ ...p, ingredientId: ing.id, search: "" })),
      }));
    const recHits = data.recipes
      .filter((r) => normalizeVi(`${r.code} ${getRecipeDisplayName(r)}`).includes(q))
      .slice(0, 5)
      .map((r) => ({
        id: `rec-item-${r.id}`,
        group: "Công thức",
        label: `${r.code} · ${getRecipeDisplayName(r)}`,
        subLabel: r.size,
        onSelect: () => {
          setSelectedId(r.id);
          setDetailOpen(true);
          setUi((p) => ({ ...p, search: getRecipeDisplayName(r) }));
        },
      }));
    return [...ingHits, ...recHits];
  }, [data.ingredients, data.recipes, data.products, ui.search, setUi]);

  // Filter & Sort recipes
  const rowsWithMatch = useMemo(() => {
    const q = ui.search.trim();
    const normQ = normalizeVi(q);
    const hasExplicitIng = ui.ingredientId !== "ALL";

    const list = data.recipes
      .map((recipe) => {
        const displayName = getRecipeDisplayName(recipe);
        const match = matchIngredientInRecipe(data, recipe, {
          ingredientId: hasExplicitIng ? ui.ingredientId : undefined,
          keyword: !hasExplicitIng && normQ ? q : undefined,
        });
        return { recipe, displayName, match };
      })
      .filter(({ recipe, displayName, match }) => {
        if (ui.approval !== "all" && recipe.status !== ui.approval) return false;
        if (ui.kind !== "all" && recipe.kind !== ui.kind) return false;
        if (hasExplicitIng && !match.matched) return false;
        if (normQ) {
          const textHit = normalizeVi(`${recipe.code} ${displayName}`).includes(normQ);
          if (!textHit && !match.matched) return false;
        }
        return true;
      });

    list.sort((a, b) => {
      switch (ui.sortBy) {
        case "workflow":
        case "priority-asc":
          return (
            (ui.sortBy === "workflow" && APPROVAL_RANK[a.recipe.status] - APPROVAL_RANK[b.recipe.status]) ||
            (a.recipe.priority ?? 2) - (b.recipe.priority ?? 2) ||
            a.displayName.localeCompare(b.displayName, "vi")
          );
        case "priority-desc":
          return (
            (b.recipe.priority ?? 2) - (a.recipe.priority ?? 2) ||
            a.displayName.localeCompare(b.displayName, "vi")
          );
        case "name-asc":
          return a.displayName.localeCompare(b.displayName, "vi");
        case "name-desc":
          return b.displayName.localeCompare(a.displayName, "vi");
        case "newest":
          return b.recipe.effectiveDate.localeCompare(a.recipe.effectiveDate);
        case "oldest":
          return a.recipe.effectiveDate.localeCompare(b.recipe.effectiveDate);
      }
    });

    return list;
  }, [data, ui]);

  const activeEntry =
    rowsWithMatch.find((r) => r.recipe.id === selectedId) ?? null;
  const activeRecipe = activeEntry?.recipe ?? null;

  // Auto-expand matched F1 ingredient rows in detail panel
  useEffect(() => {
    if (!activeEntry?.match.matched) return;
    const next: Record<string, boolean> = {};
    for (const id of activeEntry.match.matchedIngredientIds) {
      const ing = getIngredient(data, id);
      if (ing?.tier === "F1") next[id] = true;
    }
    if (Object.keys(next).length > 0) {
      setExpandedF1Ids((prev) => ({ ...prev, ...next }));
    }
  }, [activeEntry, data]);

  const historyId = detailOpen && !replaceOpen ? activeRecipe?.id : undefined;
  const loadHistory = useCallback(() => historyId ? listRecipeSubstitutions(historyId) : Promise.resolve([]), [historyId]);
  const history = useInventoryQuery(loadHistory);
  const quantity = customNewQty.trim();
  const replaceCandidates = data.recipes.flatMap(recipe => {
    const directLine = recipe.ingredients.find(line => line.ingredientId === fromIngId);
    return recipe.status === "approved" && directLine
      ? [{ recipe, displayName: getRecipeDisplayName(recipe), directLine }] : [];
  });

  const selectedRecipeIds = selection.filter(id => replaceCandidates.some(row => row.recipe.id === id));
  const canPreview = !loading && manageRecipes && !!fromIngId && !!toIngId && fromIngId !== toIngId &&
    selectedRecipeIds.length > 0 && selectedRecipeIds.length <= 50 &&
    (!quantity || (/^\d{1,9}(\.\d{1,3})?$/.test(quantity) && Number(quantity) > 0));
  const source = getIngredient(data, fromIngId);
  const sharedF1Notice = source?.tier === "F1" && replaceCandidates.length > 1
    ? `${source.name} đang được dùng chung bởi ${replaceCandidates.length} công thức`
    : replaceCandidates.filter(({ recipe }) => recipe.kind === "prep").map(row => row.displayName).join(", ");

  function selectSource(id: string, recipeId?: string) {
    setFromIngId(id);
    const matches = data.recipes.filter(recipe => recipe.status === "approved" &&
      recipe.ingredients.some(line => line.ingredientId === id));
    const initial = recipeId ? matches.find(recipe => recipe.id === recipeId) : matches[0];
    setSelectedRecipeIds(initial ? [initial.id] : []);
  }

  function openReplaceDrawer(presetIngredientId?: string, recipeId?: string) {
    if (!manageRecipes) return;
    setPreview(undefined);
    const initFrom =
      presetIngredientId && presetIngredientId !== "ALL"
        ? presetIngredientId
        : ui.ingredientId !== "ALL"
          ? ui.ingredientId
          : (data.ingredients[0]?.id ?? "");
    selectSource(initFrom, recipeId);
    const alt =
      data.ingredients.find((i) => i.id !== initFrom && i.group === getIngredient(data, initFrom)?.group) ??
      data.ingredients.find((i) => i.id !== initFrom);
    setToIngId(alt?.id ?? "");
    setCustomNewQty("");
    setDisposition("sell-through");
    setReplaceStep(1);
    setReplaceOpen(true);
  }

  async function nextReplaceStep() {
    if (replacingRef.current || !canPreview) return;
    if (replaceStep === 2) {
      if (preview?.applicable) setReplaceStep(3);
      return;
    }
    replacingRef.current = true;
    setReplacing(true);
    setPreview(undefined);
    try {
      setPreview(await previewRecipeSubstitution({
        fromInventoryItemId: fromIngId, toInventoryItemId: toIngId,
        recipeIds: selectedRecipeIds, ...(quantity ? { quantity } : {}),
      }));
      setReplaceStep(2);
    } catch (error) {
      toast.error(inventoryError(error));
    } finally {
      replacingRef.current = false;
      setReplacing(false);
    }
  }

  async function applyQuickReplace() {
    if (replacingRef.current || !manageRecipes || replaceStep !== 3 || !preview?.applicable) return;
    replacingRef.current = true;
    setReplacing(true);
    try {
      const result = await applyRecipeSubstitution({
        previewId: preview.previewId,
        reason: "Thay nguyên liệu theo nhóm công thức đã chọn",
        disposition: disposition === "sell-through" ? "SELL_THROUGH" : "DISCARD_REMAKE",
      });
      setPreview(undefined);
      setReplaceOpen(false);
      reload();
      history.reload();
      toast.success(`Đã tạo ${result.recipes.length} phiên bản công thức chờ duyệt.`);
    } catch (error) {
      if (error instanceof ApiError && error.code?.startsWith("CA_SUBSTITUTION_")) {
        setPreview(undefined);
        setReplaceStep(1);
        reload();
        history.reload();
        toast.error(error.message);
      } else toast.error(inventoryError(error));
    } finally {
      replacingRef.current = false;
      setReplacing(false);
    }
  }
  async function updateRecipePriority(recipe: RecipeVersion, priority: RecipePriority) {
    const current = records?.recipeDetails.find(({ id }) => id === recipe.id);
    if (saving || !current || (recipe.priority ?? 2) === priority || !canOperate("catalog.manage")) return;
    setSaving(true);
    try {
      await setRecipePriority(current, priority);
      reload();
      toast.success("Đã cập nhật mức ưu tiên công thức.");
    } catch (error) {
      if (error instanceof ApiError && error.code === "CA_VERSION_CONFLICT") reload();
      toast.error(inventoryError(error));
    } finally {
      setSaving(false);
    }
  }

  function openNew() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, productId: data.products[0]?.id ?? "", outputIngredientId: "", effectiveDate: getTodayISO() });
    setLines([EMPTY_LINE(data.ingredients[0]?.id ?? "")]);
    setFormDrawerOpen(true);
  }

  function openEdit(recipe: RecipeVersion) {
    setEditing(recipe);
    setForm({
      kind: recipe.kind,
      productId: recipe.productId ?? data.products[0]?.id ?? "",
      outputIngredientId: recipe.outputIngredientId ?? data.ingredients[0]?.id ?? "",
      size: recipe.size,
      priority: recipe.priority ?? 2,
      yieldQuantity: String(recipe.yieldQuantity),
      yieldUnit: recipe.yieldUnit,
      version: recipe.version,
      effectiveDate: recipe.effectiveDate,
      approver: recipe.approver,
      changeReason: recipe.changeReason,
    });
    setLines(recipe.ingredients.map((line) => ({ ...line, quantity: String(line.quantity) })));
    setFormDrawerOpen(true);
  }

  async function saveDraft(event: FormEvent) {
    event.preventDefault();
    if (saving || !canOperate("catalog.manage")) return;
    const changeReason = form.changeReason.trim();
    const draft = records?.recipeDetails.find(({ id }) => id === editing?.id);
    if (!changeReason || !Number.isFinite(Number(form.yieldQuantity)) || Number(form.yieldQuantity) <= 0 || !lines.length ||
      lines.some((line) => !data.ingredients.some(({ id }) => id === line.ingredientId) || !Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0)) {
      toast.warning("Cần lý do thay đổi, sản lượng và nguyên liệu có mã hợp lệ.");
      return;
    }
    const product = records?.products.find(({ id }) => id === form.productId);
    const variant = product?.variants.find(({ sizeCode }) => sizeCode === (form.size === "Phần" ? "ONE" : form.size));
    if (!draft && (form.kind === "drink" ? !variant : !form.outputIngredientId)) {
      toast.warning("Cần chọn size hoặc mã bán thành phẩm.");
      return;
    }
    const fields = {
      changeReason, priority: form.priority, yieldQuantity: form.yieldQuantity,
      items: lines.map((line) => ({ inventoryItemId: line.ingredientId, quantity: line.quantity, note: line.note,
        scaleBy: draft?.items?.find(({ id }) => id === line.id)?.scaleBy ?? "NONE" })),
      steps: draft?.steps?.map(({ instruction }) => instruction) ?? [],
    };
    setSaving(true);
    try {
      const result = draft
        ? await writeOperation<Recipe>(recipePath + "/" + draft.id, "PATCH", { ...fields, lockVersion: draft.lockVersion })
        : await writeOperation<Recipe>(recipePath, "POST", { ...fields, ...(form.kind === "drink"
          ? { targetType: "VARIANT", variantId: variant!.id } : { targetType: "INVENTORY_ITEM", outputItemId: form.outputIngredientId }) });
      setSelectedId(result.id); setFormDrawerOpen(false); reload(); toast.success("Đã lưu công thức nháp.");
    } catch (error) { toast.error(inventoryError(error)); }
    finally { setSaving(false); }
  }

  async function transitionRecipe(recipe: RecipeVersion, action: "submit" | "approve") {
    const current = records?.recipeDetails.find(({ id }) => id === recipe.id);
    if (saving || !current || !canOperate(action === "submit" ? "catalog.manage" : "catalog.approve")) return;
    setSaving(true);
    try {
      await writeOperation(recipePath + "/" + recipe.id + "/" + action, "POST",
        action === "submit" ? { lockVersion: current.lockVersion } : {});
      reload(); toast.success(action === "submit" ? "Đã gửi duyệt công thức." : "Đã phê duyệt công thức.");
    } catch (error) { toast.error(inventoryError(error)); }
    finally { setSaving(false); }
  }

  const selectedIng = ui.ingredientId !== "ALL" ? getIngredient(data, ui.ingredientId) : null;
  const directMatchCount = rowsWithMatch.filter(
    (r) => r.match.matchType === "direct" || r.match.matchType === "both",
  ).length;
  const viaF1MatchCount = rowsWithMatch.filter(
    (r) => r.match.matchType === "via-f1",
  ).length;
  const isIngredientFiltering =
    ui.ingredientId !== "ALL" ||
    (ui.search.trim() !== "" && rowsWithMatch.some((r) => r.match.matched));

  // Chi tiết công thức
  const renderDetailBody = (recipe: RecipeVersion, matchResult: (typeof rowsWithMatch)[number]["match"]) => {
    const current = records?.recipeDetails.find(({ id }) => id === recipe.id);
    const cost = current?.cost;
    const totalCost = cost ? cost.totalVnd : current?.estimatedCostVnd;
    const outputUnit = data.ingredients.find(item => item.id === recipe.outputIngredientId)?.baseUnit;
    const priceDate = cost && Number.isFinite(Date.parse(cost.pricedAt))
      ? new Date(cost.pricedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "";
    return (
    <div className="space-y-3 text-[13px]">
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-[var(--heading-color)]">
              {getRecipeDisplayName(recipe)}
            </h2>
            <StatusPill
              label={STATUS_LABEL[recipe.status]}
              tone={STATUS_TONE[recipe.status]}
            />
          </div>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            {recipe.code} · Phiên bản <b>v{recipe.version}</b> · Hiệu lực{" "}
            {formatDate(recipe.effectiveDate)} · Size/Mẻ: <b>{recipe.size}</b>
          </p>
        </div>

        {/* Inline quick Priority editor */}
        <div className="flex items-center gap-1 shrink-0" title="Đổi nhanh độ ưu tiên (Priority)">
          {([1, 2, 3] as RecipePriority[]).map((pri) => (
            <button
              key={pri}
              type="button"
              onClick={() => void updateRecipePriority(recipe, pri)}
              disabled={saving || !current || !canOperate("catalog.manage") || (recipe.priority ?? 2) === pri}
              aria-label={`Mức ưu tiên P${pri}`}
              aria-pressed={(recipe.priority ?? 2) === pri}
              className={`h-6 w-6 rounded-full text-[11px] font-bold transition-all border ${(recipe.priority ?? 2) === pri
                  ? `${PRIORITY_META[pri].dot} border-transparent shadow-sm scale-105`
                  : "border-[var(--border)] bg-[var(--background)] text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              title={PRIORITY_META[pri].label}
            >
              {pri}
            </button>
          ))}
        </div>
      </div>

      <SegmentedControl
        ariaLabel="Tab chi tiết công thức"
        value={detailTab}
        onChange={(next) => setDetailTab(next)}
        options={[
          { value: "ingredients", label: "Nguyên liệu", badge: recipe.ingredients.length },
          { value: "steps", label: "Quy trình / Ghi chú" },
          {
            value: "history",
            label: "Lịch sử thay thế",
            badge: history.data?.length,
          },
        ]}
      />

      {detailTab === "ingredients" && (
        <div className="rounded-xl border border-[var(--border)] overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-[var(--background)] text-[var(--muted)] border-b border-[var(--border)]">
              <tr>
                <th className="px-3 py-2 font-semibold">Nguyên liệu</th>
                <th className="px-2 py-2 font-semibold">Cấp</th>
                <th className="px-3 py-2 font-semibold text-right">Định lượng</th>
              </tr>
            </thead>
            <tbody>
              {recipe.ingredients.map((line) => {
                const ing = getIngredient(data, line.ingredientId);
                const isHit = matchResult.matchedIngredientIds.includes(line.ingredientId);
                const isF1 = ing?.tier === "F1" && (ing.parentF0Items?.length ?? 0) > 0;
                const isExpanded = Boolean(expandedF1Ids[line.ingredientId]);

                return (
                  <FragmentLineRow
                    key={line.id}
                    ing={ing}
                    line={line}
                    isHit={isHit}
                    isF1={isF1}
                    isExpanded={isExpanded}
                    onToggleExpand={() =>
                      setExpandedF1Ids((prev) => ({
                        ...prev,
                        [line.ingredientId]: !prev[line.ingredientId],
                      }))
                    }
                    allIngredients={data.ingredients}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {detailTab === "steps" && (
        <div className="space-y-2 text-xs">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
            <div className="font-semibold mb-1">Luồng phân cấp &amp; Lý do phiên bản</div>
            <p className="text-[var(--muted)]">
              Luồng nguyên liệu: <b>{recipe.hierarchyPath ?? "—"}</b>
            </p>
            <p className="text-[var(--muted)] mt-1">
              Lý do cập nhật: {recipe.changeReason || "—"}
            </p>
            <ol className="list-decimal pl-4">{current?.steps?.map(({ stepNo, instruction }) => <li key={stepNo}>{instruction}</li>)}</ol>
            <p className="text-[var(--muted)] mt-1">
              Người tạo: <b>{recipeActorName(current?.actors?.createdBy)}</b> · Người gửi duyệt: <b>{recipeActorName(current?.actors?.submittedBy)}</b>
            </p>
            <p className="text-[var(--muted)] mt-1">
              Người duyệt: <b>{recipeActorName(current?.actors?.reviewedBy)}</b> · COGS ước tính:{" "}
              <b title={priceDate ? `Định giá lúc ${priceDate} (giờ Việt Nam)` : undefined}>
                {totalCost === null ? `Thiếu giá nguyên liệu${cost?.missingItems.length ? `: ${cost.missingItems.map(item => item.itemCode).join(", ")}` : ""}`
                  : totalCost === undefined ? "—"
                  : `${formatCurrency(totalCost)} / ${recipe.kind === "prep" ? "mẻ" : recipe.size}`}
                {recipe.kind === "prep" && cost?.perYieldUnitVnd != null &&
                  ` · ${formatCurrency(cost.perYieldUnitVnd)} / ${outputUnit || "đơn vị sản lượng"}`}
              </b>
            </p>
          </div>
        </div>
      )}

      {detailTab === "history" && (
        <div className="space-y-2 text-xs">
          {history.loading ? <p role="status">Đang tải lịch sử…</p> :
            history.error ? <InventoryError message={history.error} retry={history.reload} /> :
            !history.data?.length ? (
            <EmptyState title="Chưa có lịch sử thay thế nguyên liệu trên công thức này." />
          ) : (
            history.data.map((h) => (
              <div
                key={h.id}
                className="rounded-xl border border-[var(--border)] p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    {h.fromItem.name} → {h.toItem.name}
                  </span>
                  <span className="text-[11px] text-[var(--muted)]">
                    {formatDate(h.appliedAt)}
                  </span>
                </div>
                <p className="text-[var(--muted)]">{recipeActorName(h.appliedBy)} · {h.reason} · {h.disposition === "SELL_THROUGH" ? "Bán hết lô còn hạn" : "Bỏ và làm lại"}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Action buttons for selected recipe */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
        <button
          type="button"
          disabled={!manageRecipes || recipe.status !== "approved"}
          onClick={() => openReplaceDrawer(recipe.ingredients[0]?.ingredientId, recipe.id)}
          className="btn btn-secondary btn-sm"
        >
          Thay nguyên liệu trong món này
        </button>
        <div className="flex items-center gap-2">
          {recipe.status === "draft" && (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!manageRecipes}
                onClick={() => openEdit(recipe)}
              >
                Sửa nháp
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving || !canOperate("catalog.manage")}
                onClick={() => void transitionRecipe(recipe, "submit")}
              >
                Gửi duyệt
              </button>
            </>
          )}
          {recipe.status === "pending" && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={saving || !canOperate("catalog.approve")}
              onClick={() => void transitionRecipe(recipe, "approve")}
            >
              Duyệt công thức
            </button>
          )}
        </div>
      </div>
    </div>
    );
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <ManagementBreadcrumb />
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="page-title">Công thức pha chế &amp; bán thành phẩm</h1>
            <InfoTip
              title="Nguyên tắc phiên bản & Thay thế nguyên liệu"
              summary="Mỗi món có công thức riêng. Khi thay nguyên liệu trong cốt dùng chung, hãy kiểm tra các món liên quan."
            />
          </div>
          <p className="page-subtitle">
            Quản lý định mức P1/P2/P3, tra cứu ngược nguyên liệu 2 tầng F0/F1 và thay thế an toàn từng công thức.
          </p>
        </div>

        <div className="page-header-actions">
          {canVisit("/production/recipes/operations") && (
            <Link className="btn btn-secondary" to="/production/recipes/operations">
              Phê duyệt &amp; Tính định lượng
            </Link>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!manageRecipes}
            onClick={() => openReplaceDrawer()}
          >
            Thay thế nguyên liệu
          </button>
          <button type="button" className="btn btn-primary" disabled={!manageRecipes} onClick={openNew}>
            + Công thức
          </button>
        </div>
      </div>

      {/* Stat Cards (app.css .stat-card) */}
      <KpiStrip
        items={[
          {
            key: "total",
            label: "Tổng công thức",
            value: String(data.recipes.length),
            subLabel: `${data.recipes.filter((r) => r.kind === "prep").length} cốt F1 · ${data.recipes.filter((r) => r.kind === "drink").length} món`,
            icon: "clipboard",
            tone: "primary",
          },
          {
            key: "approved",
            label: "Đã duyệt áp dụng",
            value: String(data.recipes.filter((r) => r.status === "approved").length),
            subLabel: `${data.recipes.filter((r) => (r.priority ?? 2) === 1).length} ưu tiên P1 chủ lực`,
            icon: "document-check",
            tone: "success",
            valueTone: "success",
          },
          {
            key: "pending",
            label: "Chờ phê duyệt",
            value: String(data.recipes.filter((r) => r.status === "pending").length),
            subLabel: "Cần duyệt trước khi áp dụng",
            icon: "clock",
            tone: "warning",
            valueTone: "warning",
          },
          {
            key: "prep",
            label: "Công thức cốt F1",
            value: String(data.recipes.filter((r) => r.kind === "prep").length),
            subLabel: "Chưa có dữ liệu giá vốn",
            icon: "factory",
            tone: "info",
          },
        ]}
      />

      {/* Bộ lọc danh sách */}
      <FilterBar
        search={ui.search}
        onSearchChange={(next) => setUi((p) => ({ ...p, search: next }))}
        searchPlaceholder="Tìm tên món, mã công thức hoặc nguyên liệu (vd: trà xanh)..."
        suggestions={suggestions}
        onClearAll={() =>
          setUi({
            search: "",
            approval: "all",
            kind: "all",
            ingredientId: "ALL",
            sortBy: "workflow",
          })
        }
        filters={
          <>
            <PageFilterField label="Nguyên liệu">
              <PageFilterSelect
                aria-label="Lọc nguyên liệu trong công thức"
                value={ui.ingredientId}
                onChange={(e) => setUi((p) => ({ ...p, ingredientId: e.target.value }))}
              >
                <option value="ALL">Tất cả nguyên liệu</option>
                {data.ingredients.map((ing) => (
                  <option key={ing.id} value={ing.id}>
                    {ing.code} · {ing.name} ({ing.tier ?? "F0"})
                  </option>
                ))}
              </PageFilterSelect>
            </PageFilterField>

            <PageFilterField label="Loại công thức" wide>
              <SegmentedControl
                ariaLabel="Loại công thức"
                value={ui.kind}
                onChange={(next) => setUi((p) => ({ ...p, kind: next }))}
                options={[
                  { value: "all", label: "Tất cả" },
                  { value: "drink", label: "Pha món" },
                  { value: "prep", label: "Cốt F1" },
                ]}
              />
            </PageFilterField>

            <PageFilterField label="Trạng thái duyệt">
              <PageFilterSelect
                aria-label="Lọc trạng thái duyệt"
                value={ui.approval}
                onChange={(e) => setUi((p) => ({ ...p, approval: e.target.value }))}
              >
                <option value="all">Mọi trạng thái</option>
                {Object.entries(STATUS_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </PageFilterSelect>
            </PageFilterField>
          </>
        }
        sortMenu={
          <SortMenu
            options={SORT_OPTIONS}
            value={ui.sortBy}
            onChange={(next) => setUi((p) => ({ ...p, sortBy: next }))}
          />
        }
      />

      {/* Result Banner when filtering/searching by ingredient */}
      {isIngredientFiltering && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30 px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-emerald-800 dark:text-emerald-200">
              Tìm thấy {rowsWithMatch.length} công thức chứa{" "}
              {selectedIng ? `"${selectedIng.name}"` : `"${ui.search.trim()}"`}:
            </span>
            <span className="text-[var(--muted)]">
              ({directMatchCount} trực tiếp · {viaF1MatchCount} qua Cốt F1)
            </span>
          </div>
          <button
            type="button"
            disabled={!manageRecipes}
            onClick={() => openReplaceDrawer(selectedIng?.id)}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline"
          >
            Thay thế nhanh nguyên liệu này →
          </button>
        </div>
      )}

      <section className="card p-0 overflow-hidden border border-[var(--border)]">
          {rowsWithMatch.length === 0 ? (
            <EmptyState
              title="Không có công thức phù hợp với tiêu chí lọc."
              actionLabel="Xóa lọc"
              onAction={() =>
                setUi({
                  search: "",
                  approval: "all",
                  kind: "all",
                  ingredientId: "ALL",
                  sortBy: "workflow",
                })
              }
            />
          ) : (
            <DataTable>
              <table className="w-full text-[13px] text-left">
                <thead className="bg-[var(--background)] text-[var(--muted)] text-xs border-b border-[var(--border)]">
                  <tr>
                    <SortableTh
                      label="Pri"
                      fieldHint="recipe.priority"
                      ascKey="priority-asc"
                      descKey="priority-desc"
                      currentSort={ui.sortBy}
                      onSort={(k) => setUi((p) => ({ ...p, sortBy: k as RecipeSortKey }))}
                    />
                    <SortableTh
                      label="Món / Công thức"
                      fieldHint="product.name"
                      ascKey="name-asc"
                      descKey="name-desc"
                      currentSort={ui.sortBy}
                      onSort={(k) => setUi((p) => ({ ...p, sortBy: k as RecipeSortKey }))}
                    />
                    <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap">
                      Phiên bản
                    </th>
                    <SortableTh
                      label="Hiệu lực"
                      fieldHint="recipe.effectiveDate"
                      ascKey="oldest"
                      descKey="newest"
                      currentSort={ui.sortBy}
                      onSort={(k) => setUi((p) => ({ ...p, sortBy: k as RecipeSortKey }))}
                    />
                    <th className="px-2.5 py-2.5 font-semibold text-right whitespace-nowrap">
                      #NL
                    </th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                      Trạng thái
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rowsWithMatch.map(({ recipe, displayName, match }) => {
                    const isSelected = detailOpen && activeRecipe?.id === recipe.id;
                    const pri = (recipe.priority ?? 2) as RecipePriority;
                    return (
                      <tr
                        key={recipe.id}
                        onClick={() => {
                          setSelectedId(recipe.id);
                          setDetailOpen(true);
                        }}
                        className={`border-t border-[var(--border)] cursor-pointer transition-colors ${isSelected
                            ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-l-[3px] border-l-emerald-500"
                            : "hover:bg-[var(--background)]"
                          }`}
                      >
                        <td className="px-3 py-2">
                          <span
                            title={PRIORITY_META[pri].label}
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${PRIORITY_META[pri].dot}`}
                          >
                            {pri}
                          </span>
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-semibold text-[var(--heading-color)] flex items-center gap-1.5 flex-wrap">
                            <HighlightText text={displayName} query={ui.search} />
                            {match.matched && (
                              <StatusPill
                                label={
                                  match.matchType === "via-f1" ? "Qua F1" : "Khớp NL"
                                }
                                tone={match.matchType === "via-f1" ? "info" : "success"}
                              />
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--muted)]">
                            <HighlightText text={recipe.code} query={ui.search} /> · Size{" "}
                            {recipe.size}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 font-mono text-xs tabular-nums">
                          v{recipe.version}
                        </td>
                        <td className="px-2.5 py-2 text-xs tabular-nums text-[var(--muted)] whitespace-nowrap">
                          {formatDate(recipe.effectiveDate)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-semibold tabular-nums">
                          {recipe.ingredients.length}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <StatusPill
                            label={STATUS_LABEL[recipe.status]}
                            tone={STATUS_TONE[recipe.status]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DataTable>
          )}
      </section>

      <DetailModal
        isOpen={detailOpen && !!activeRecipe && !replaceOpen && !formDrawerOpen}
        onClose={() => setDetailOpen(false)}
        title="Chi tiết công thức"
      >
        {activeRecipe && activeEntry && renderDetailBody(activeRecipe, activeEntry.match)}
      </DetailModal>

      {/* Thay thế nguyên liệu */}
      <DetailModal
        isOpen={replaceOpen}
        onClose={() => { if (!replacingRef.current) setReplaceOpen(false); }}
        title="Thay thế nhanh nguyên liệu & Phân tích tác động"
        size="lg"
        subtitle="Kiểm tra các món bị ảnh hưởng trước khi áp dụng"
        footer={
          <>
            {replaceStep > 1 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={replacing}
                onClick={() => setReplaceStep(replaceStep === 3 ? 2 : 1)}
              >
                ← Quay lại
              </button>
            )}
            {replaceStep < 3 ? (
              <button
                type="button"
                disabled={replacing || !canPreview || (replaceStep === 2 && !preview?.applicable)}
                className="btn btn-primary btn-sm disabled:opacity-50"
                onClick={() => void nextReplaceStep()}
              >
                {replacing ? "Đang tải bản xem trước…" : `Tiếp theo (${selectedRecipeIds.length} món) →`}
              </button>
            ) : (
              <button
                type="button"
                disabled={replacing || !preview?.applicable}
                className="btn btn-primary btn-sm disabled:opacity-50"
                onClick={() => void applyQuickReplace()}
              >
                {replacing ? "Đang áp dụng…" : `Áp dụng thay thế (${selectedRecipeIds.length} món)`}
              </button>
            )}
          </>
        }
      >
        {/* Horizontal Stepper */}
        <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-2 text-xs">
          {[
            { num: 1 as const, label: "1. Chọn NL & món" },
            { num: 2 as const, label: "2. Xem ảnh hưởng" },
            { num: 3 as const, label: "3. Xử lý mẻ cũ" },
          ].map((step) => (
            <button
              key={step.num}
              type="button"
              disabled={replacing || step.num >= replaceStep}
              onClick={() => setReplaceStep(step.num)}
              className={`flex-1 rounded-lg px-2 py-1.5 font-semibold transition-colors ${replaceStep === step.num
                  ? "bg-[var(--surface)] text-emerald-700 dark:text-emerald-300 shadow-sm border border-[var(--border)]"
                  : "text-[var(--muted)]"
                }`}
            >
              {step.label}
            </button>
          ))}
        </div>

        {replaceStep === 1 && (
          <fieldset disabled={replacing} className="min-w-0 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="form-label" htmlFor="rep-from">
                  Nguyên liệu cần thay (A)
                </label>
                <select
                  id="rep-from"
                  className="form-input form-select text-xs"
                  value={fromIngId}
                  onChange={(e) => selectSource(e.target.value)}
                >
                  {data.ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.code} · {ing.name} ({ing.tier ?? "F0"})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="form-label" htmlFor="rep-to">
                  Nguyên liệu thay thế (B)
                </label>
                <select
                  id="rep-to"
                  className="form-input form-select text-xs"
                  value={toIngId}
                  onChange={(e) => setToIngId(e.target.value)}
                >
                  {data.ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.code} · {ing.name} ({ing.tier ?? "F0"})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="form-label" htmlFor="rep-qty">
                Định lượng mới (tùy chọn — bỏ trống để giữ định lượng hiện tại)
              </label>
              <input
                id="rep-qty"
                type="number"
                min="0.001"
                step="0.001"
                placeholder={`Để trống = giữ nguyên (${getIngredient(data, toIngId)?.baseUnit ?? ""})`}
                className="form-input text-xs"
                value={customNewQty}
                onChange={(e) => setCustomNewQty(e.target.value)}
              />
            </div>

            {fromIngId === toIngId && (
              <p className="text-rose-600 font-medium">
                Nguyên liệu thay thế phải khác nguyên liệu gốc.
              </p>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-semibold">
                  Các món đang chứa nguyên liệu A ({replaceCandidates.length} món)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="text-emerald-700 dark:text-emerald-300 hover:underline font-medium"
                    onClick={() =>
                      setSelectedRecipeIds(
                        replaceCandidates[0] ? [replaceCandidates[0].recipe.id] : [],
                      )
                    }
                  >
                    Chỉ 1 món
                  </button>
                  <button
                    type="button"
                    className="text-emerald-700 dark:text-emerald-300 hover:underline font-medium"
                    onClick={() =>
                      setSelectedRecipeIds(replaceCandidates.slice(0, 50).map((c) => c.recipe.id))
                    }
                  >
                    {replaceCandidates.length > 50 ? "Chọn 50 món đầu" : "Chọn tất cả"}
                  </button>
                </div>
              </div>

              {replaceCandidates.length === 0 ? (
                <EmptyState title="Không có công thức nào đang dùng nguyên liệu này." />
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {replaceCandidates.map(({ recipe, displayName, directLine }) => {
                    const checked = selectedRecipeIds.includes(recipe.id);
                    return (
                      <label
                        key={recipe.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 cursor-pointer transition-colors ${checked
                            ? "border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30"
                            : "border-[var(--border)]"
                          }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!checked && selectedRecipeIds.length >= 50}
                            onChange={(e) =>
                              setSelectedRecipeIds(
                                e.target.checked
                                  ? [...selectedRecipeIds, recipe.id]
                                  : selectedRecipeIds.filter((id) => id !== recipe.id),
                              )
                            }
                            className="accent-emerald-600"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{displayName}</div>
                            <div className="text-[11px] text-[var(--muted)]">
                              {recipe.code} · v{recipe.version} · Size {recipe.size}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] text-[var(--muted)] shrink-0">
                          {directLine.quantity} {directLine.unit}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </fieldset>
        )}

        {replaceStep === 2 && (
          <div className="space-y-3 text-xs">
            {sharedF1Notice && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/40 p-3 space-y-1">
                <div className="font-semibold text-amber-800 dark:text-amber-200">
                  Lưu ý cốt bán thành phẩm dùng chung ({sharedF1Notice})
                </div>
                <p className="text-amber-700 dark:text-amber-300">
                  Chỉ công thức được chọn sẽ có phiên bản mới. Nếu thay đổi công thức cốt, hãy kiểm tra các món dùng chung cốt trước khi duyệt.
                </p>
              </div>
            )}
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[var(--background)] text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Món / Công thức</th>
                    <th className="px-3 py-2 font-semibold">Thay đổi</th>
                    <th className="px-3 py-2 font-semibold">Ảnh hưởng</th>
                  </tr>
                </thead>
                <tbody>
                  {preview?.recipes.map(row => (
                    <tr key={row.recipeId} className="border-t border-[var(--border)]">
                      <td className="px-3 py-2 font-medium">{row.target.productName ?? row.target.label ?? row.code} · {row.code}</td>
                      <td className="px-3 py-2 text-[11px]">
                        v{row.versionNo} → v{row.nextVersionNo}
                        {!row.problems.length && <p>
                          {row.before.map(line => line.quantity).join(" + ")} {preview.fromItem.unitCode}
                          {" → "}{row.after.map(line => line.quantity).join(" + ")} {preview.toItem.unitCode}
                        </p>}
                      </td>
                      <td className="px-3 py-2">
                        {row.problems.length ? row.problems.map(problem =>
                          <p key={problem.code} className="text-[var(--danger)]">{problem.message}</p>
                        ) : <p>Giá vốn dòng thay thế {row.costBeforeVnd === null ? "—" : formatCurrency(row.costBeforeVnd)}
                          {" → "}{row.costAfterVnd === null ? "—" : formatCurrency(row.costAfterVnd)}</p>}
                      </td>
                    </tr>
                  ))}
                  {replaceCandidates.filter(({ recipe }) => !selectedRecipeIds.includes(recipe.id)).map(({ recipe, displayName }) => (
                    <tr key={recipe.id} className="border-t border-[var(--border)]">
                      <td className="px-3 py-2 font-medium">{displayName} · {recipe.code}</td>
                      <td className="px-3 py-2 text-[11px]">Giữ nguyên v{recipe.version}</td>
                      <td className="px-3 py-2"><StatusPill label="Không ảnh hưởng" tone="neutral" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {replaceStep === 3 && (
          <div className="space-y-3 text-xs">
            <div className="font-semibold">
              Xử lý các mẻ / món đã chuẩn bị sẵn theo công thức cũ:
            </div>

            <label
              className={`block rounded-xl border p-3.5 cursor-pointer transition-all ${disposition === "sell-through"
                  ? "border-emerald-500 ring-1 ring-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20"
                  : "border-[var(--border)]"
                }`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  type="radio"
                  name="disposition"
                  disabled={replacing}
                  checked={disposition === "sell-through"}
                  onChange={() => setDisposition("sell-through")}
                  className="mt-0.5 accent-emerald-600"
                />
                <div>
                  <div className="font-semibold text-[var(--heading-color)]">
                    Bán hết lô còn hạn (Đề xuất)
                  </div>
                  <p className="text-[var(--muted)] mt-1">
                    Ghi nhận bán hết mẻ cũ còn hạn. Công thức mới chờ duyệt trước khi áp dụng.
                  </p>
                </div>
              </div>
            </label>

            <label
              className={`block rounded-xl border p-3.5 cursor-pointer transition-all ${disposition === "discard-remake"
                  ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/40 dark:bg-rose-950/20"
                  : "border-[var(--border)]"
                }`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  type="radio"
                  name="disposition"
                  disabled={replacing}
                  checked={disposition === "discard-remake"}
                  onChange={() => setDisposition("discard-remake")}
                  className="mt-0.5 accent-rose-600"
                />
                <div>
                  <div className="font-semibold text-[var(--heading-color)]">
                    Bỏ mẻ cũ và làm lại
                  </div>
                  <p className="text-[var(--muted)] mt-1">
                    Ghi nhận phương án xử lý. Việc hủy lô và tạo lệnh sản xuất thực hiện riêng.
                  </p>
                </div>
              </div>
            </label>
          </div>
        )}
      </DetailModal>

      {/* Tạo hoặc chỉnh sửa công thức nháp */}
      <DetailModal
        isOpen={formDrawerOpen}
        onClose={() => setFormDrawerOpen(false)}
        title={editing ? "Chỉnh sửa công thức nháp" : "Tạo công thức mới"}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setFormDrawerOpen(false)}
            >
              Hủy
            </button>
            <button
              type="submit"
              form="recipe-draft-form"
              className="btn btn-primary btn-sm"
            >
              Lưu bản nháp
            </button>
          </>
        }
      >
        <form id="recipe-draft-form" className="space-y-3 text-xs" onSubmit={(event) => void saveDraft(event)}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="rec-kind">
                Loại công thức
              </label>
              <select
                id="rec-kind"
                className="form-input form-select text-xs"
                value={form.kind}
                disabled={Boolean(editing)}
                onChange={(e) => {
                  const nextKind = e.target.value as RecipeKind;
                  const prepOut = getIngredient(data, form.outputIngredientId);
                  setForm((p) => ({
                    ...p,
                    kind: nextKind,
                    yieldUnit:
                      nextKind === "prep" ? (prepOut?.baseUnit ?? p.yieldUnit) : "ly",
                  }));
                }}
              >
                <option value="drink">Pha món theo size</option>
                <option value="prep">Nấu cốt bán thành phẩm (F1)</option>
              </select>
            </div>

            {form.kind === "drink" ? (
              <div>
                <label className="form-label" htmlFor="rec-prod">
                  Sản phẩm *
                </label>
                <select
                  id="rec-prod"
                  className="form-input form-select text-xs"
                  value={form.productId}
                  onChange={(e) => setForm((p) => ({ ...p, productId: e.target.value }))}
                >
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="form-label" htmlFor="rec-out">
                  Cốt bán thành phẩm F1 *
                </label>
                <select
                  id="rec-out"
                  className="form-input form-select text-xs"
                  value={form.outputIngredientId}
                  onChange={(e) => {
                    const out = getIngredient(data, e.target.value);
                    setForm((p) => ({
                      ...p,
                      outputIngredientId: e.target.value,
                      yieldUnit: out?.baseUnit ?? p.yieldUnit,
                    }));
                  }}
                >
                  {data.ingredients
                    .filter((i) => i.group === "prepared")
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="form-label" htmlFor="rec-pri">
                Độ ưu tiên (Priority)
              </label>
              <select
                id="rec-pri"
                className="form-input form-select text-xs"
                value={form.priority}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    priority: Number(e.target.value) as RecipePriority,
                  }))
                }
              >
                <option value={1}>P1 · Cao (Chủ lực)</option>
                <option value={2}>P2 · Trung bình</option>
                <option value={3}>P3 · Thấp</option>
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="rec-ver">
                Phiên bản *
              </label>
              <input
                id="rec-ver"
                className="form-input text-xs"
                value={form.version}
                onChange={(e) => setForm((p) => ({ ...p, version: e.target.value }))}
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="rec-date">
                Ngày hiệu lực *
              </label>
              <DatePicker
                id="rec-date"
                className="text-xs"
                value={form.effectiveDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, effectiveDate: e.target.value }))
                }
                required
              />
            </div>
          </div>

          <div>
            <label className="form-label" htmlFor="rec-reason">
              Lý do thay đổi *
            </label>
            <input
              id="rec-reason"
              className="form-input text-xs"
              value={form.changeReason}
              onChange={(e) => setForm((p) => ({ ...p, changeReason: e.target.value }))}
              required
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Định mức nguyên liệu</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setLines((cur) => [...cur, EMPTY_LINE(data.ingredients[0]?.id ?? "")])}
              >
                + Thêm dòng
              </button>
            </div>
            {lines.map((line) => (
              <div
                key={line.id}
                className="grid grid-cols-12 gap-1.5 items-center rounded-lg border border-[var(--border)] p-1.5"
              >
                <select
                  aria-label="Nguyên liệu"
                  className="col-span-12 sm:col-span-6 form-input form-select text-xs min-h-8 !py-1"
                  value={line.ingredientId}
                  onChange={(e) =>
                    setLines((cur) =>
                      cur.map((l) =>
                        l.id === line.id ? { ...l, ingredientId: e.target.value } : l,
                      ),
                    )
                  }
                >
                  {data.ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.name} ({ing.tier ?? "F0"})
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Định lượng"
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="col-span-8 sm:col-span-3 form-input text-xs min-h-8 !py-1"
                  value={line.quantity}
                  onChange={(e) =>
                    setLines((cur) =>
                      cur.map((l) =>
                        l.id === line.id ? { ...l, quantity: e.target.value } : l,
                      ),
                    )
                  }
                />
                <span className="col-span-2 text-center text-[11px] text-[var(--muted)]">
                  {getIngredient(data, line.ingredientId)?.baseUnit ?? ""}
                </span>
                <button
                  type="button"
                  disabled={lines.length <= 1}
                  onClick={() =>
                    setLines((cur) => cur.filter((l) => l.id !== line.id))
                  }
                  className="col-span-2 sm:col-span-1 text-rose-500 font-bold disabled:opacity-30"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </form>
      </DetailModal>

      <UndoBanner
        message={undoSnapshot?.label ?? null}
        onUndo={() => setUndoSnapshot(null)}
        onDismiss={() => setUndoSnapshot(null)}
      />
    </div>
  );
}

function FragmentLineRow({
  ing,
  line,
  isHit,
  isF1,
  isExpanded,
  onToggleExpand,
  allIngredients,
}: {
  ing: ReturnType<typeof getIngredient>;
  line: RecipeIngredient;
  isHit: boolean;
  isF1: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  allIngredients: DemoState["ingredients"];
}) {
  return (
    <>
      <tr
        className={`border-t border-[var(--border)] ${isHit ? "bg-emerald-50/80 dark:bg-emerald-950/40" : ""
          }`}
      >
        <td className="px-3 py-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {isF1 && (
              <button
                type="button"
                onClick={onToggleExpand}
                className="text-[11px] font-mono text-[var(--muted)] hover:text-[var(--text)]"
                aria-label="Mở thành phần F0"
              >
                {isExpanded ? "▾" : "▸"}
              </button>
            )}
            <span className="font-medium text-[var(--heading-color)]">
              {ing?.name ?? line.ingredientId}
            </span>
            {isHit && <StatusPill label="Đang lọc" tone="success" />}
          </div>
          {line.note && (
            <div className="text-[11px] text-[var(--muted)]">{line.note}</div>
          )}
        </td>
        <td className="px-2 py-2">
          <StatusPill
            label={ing?.tier ?? "F0"}
            tone={ing?.tier === "F1" ? "info" : "neutral"}
          />
        </td>
        <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
          {line.quantity} {line.unit}
        </td>
      </tr>
      {isF1 &&
        isExpanded &&
        ing?.parentF0Items?.map((f0) => {
          const f0Ing = allIngredients.find((i) => i.id === f0.ingredientId);
          return (
            <tr
              key={`${line.id}-${f0.ingredientId}`}
              className="border-t border-[var(--border)] bg-[var(--background)]/70"
            >
              <td className="pl-7 pr-3 py-1.5 text-[11px] text-[var(--muted)]">
                ↳ Thành phần F0: <b className="text-[var(--text)]">{f0Ing?.name ?? f0.ingredientId}</b>
              </td>
              <td className="px-2 py-1.5">
                <StatusPill label="F0" tone="neutral" />
              </td>
              <td className="px-3 py-1.5 text-right text-[11px] text-[var(--muted)] tabular-nums">
                {f0.quantityPerBatch} {f0.unit} / mẻ {f0.batchYield.toLocaleString("vi-VN")} {ing.baseUnit}
              </td>
            </tr>
          );
        })}
    </>
  );
}

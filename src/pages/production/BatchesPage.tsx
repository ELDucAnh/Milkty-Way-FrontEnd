import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import RowActions from "../../components/common/RowActions";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useToast } from "../../components/common/useToast";
import {
  EmptyState,
  FilterBar,
  HighlightText,
  InfoTip,
  KpiStrip,
  MiniProgress,
  ScopeBadge,
  SegmentedControl,
  DetailModal,
  SortableTh,
  SortMenu,
  StatusPill,
  normalizeVi,
  usePageUiState,
  type PillTone,
  type SearchSuggestion,
  type SortOption,
} from "../../components/shared/ui-kit";
import { useInventoryQuery, InventoryError } from "../inventory/inventory-ui";
import { stockError } from "../inventory/stock-api";
import { documentCode, validQty, purchaseRights } from "../purchases/purchase-api";
import { vietnamToday as getTodayISO } from "../reports/report-api";
import {
  getStore,
  getIngredient,
  availableLotQuantity,
  saveFlow,
  useFlowAction,
  transition,
  milli,
  positive,
  type Transfer,
} from "../inventory/workflow-api";
import {
  loadBatches,
  loadTrace,
  demandFor,
  inputNeed,
  distributionsFor,
  type BatchStatus,
  type BatchDistributionRecord,
  type ProductionBatch,
} from "./batch-api";
import { formatDate, formatNumber as numberLabel, sumBy } from "../shared/formatters";
const formatNumber = (n: number) => numberLabel(n, 3);
type Shift = string;

type BatchSortKey = "date-desc" | "date-asc" | "code-asc" | "qty-desc";
type TraceDirection = "forward" | "reverse";

const BATCH_SORT_OPTIONS: SortOption<BatchSortKey>[] = [
  { key: "date-desc", label: "Mới nhất", fieldLabel: "Thời gian tạo mẻ" },
  { key: "date-asc", label: "Cũ nhất", fieldLabel: "Thời gian tạo mẻ" },
  { key: "code-asc", label: "Mã mẻ A → Z", fieldLabel: "Mã mẻ" },
  { key: "qty-desc", label: "Sản lượng cao → thấp", fieldLabel: "Sản lượng" },
];

const STATUS_LABEL: Record<BatchStatus, string> = {
  cancelled: "Đã hủy",
  processing: "Đang chế biến",
  completed: "Đã hoàn thành",
  held: "Tạm giữ QC",
};

const STATUS_TONE: Record<BatchStatus, PillTone> = {
  cancelled: "neutral",
  processing: "warning",
  completed: "success",
  held: "danger",
};

function colorForBranch(_storeId: string, index: number) {
  const palette = ["#0ea5e9", "#10b981", "#8b5cf6", "#6366f1", "#14b8a6"];
  return palette[index % palette.length];
}

export default function BatchesPage() {
  const toast = useToast();
  const query = useInventoryQuery(loadBatches, stockError);
  const data = query.data ?? {
    ingredients: [],
    lots: [],
    batches: [],
    stores: [],
    recipes: [],
    transfers: [],
    kitchens: [],
    sources: [],
    warehouses: [],
  };
  const { actor, receive: canProduce } = purchaseRights();
  const currentUser = { name: actor?.fullName ?? "" };
  const canDistribute = canProduce && data.stores.length > 0;
  const branchScope = null;
  const [sourceId, setSourceId] = useState("");
  const [kitchenId, setKitchenId] = useState("");
  const [batchCode, setBatchCode] = useState("");
  const [reason, setReason] = useState("");
  const [cancelBatch, setCancelBatch] = useState<ProductionBatch | null>(null);
  const { busy, run } = useFlowAction(query.reload, () => {
    setCancelBatch(null);
    setCompleteBatch(null);
    setDistributeBatch(null);
    setCreateOpen(false);
  });

  const [ui, setUi] = usePageUiState<{
    branch: string;
    search: string;
    status: "all" | BatchStatus;
    sortBy: BatchSortKey;
    density: "normal" | "compact";
  }>("mw_ui_batches_api", {
    branch: branchScope ?? "ALL",
    search: "",
    status: "all",
    sortBy: "date-desc",
    density: "normal",
  });

  const activeBranch = data.stores.some((s) => s.id === ui.branch) ? ui.branch : "ALL";

  // Drawers state
  const [createOpen, setCreateOpen] = useState(false);
  const [completeBatch, setCompleteBatch] = useState<ProductionBatch | null>(null);
  const [distributeBatch, setDistributeBatch] = useState<ProductionBatch | null>(null);
  const [traceBatch, setTraceBatch] = useState<Awaited<ReturnType<typeof loadTrace>> | null>(null);
  const [traceDirection, setTraceDirection] = useState<TraceDirection>("forward");
  const [traceSelectedStore, setTraceSelectedStore] = useState<string>("ALL");

  // Create form state
  const prepRecipes = useMemo(
    () => data.recipes.filter((r) => r.kind === "prep" && r.status === "approved"),
    [data.recipes],
  );
  const [createForm, setCreateForm] = useState(() => ({
    recipeId: prepRecipes[0]?.id ?? "",
    shift: "Ca sáng" as Shift,
    plannedQuantity: String(prepRecipes[0]?.yieldQuantity ?? ""),
    operator: currentUser.name,
  }));

  // Complete form state
  const [completeForm, setCompleteForm] = useState({
    actual: "",
    waste: "0",
    expiry: getTodayISO(),
    quality: "pass" as "pass" | "fail",
    approver: currentUser.name,
  });

  // Distribution form state: map storeId -> quantity string
  const [distMap, setDistMap] = useState<Record<string, string>>({});
  const [sendNow, setSendNow] = useState(true);
  const [distCodes, setDistCodes] = useState<Record<string, string>>({});
  const [needs, setNeeds] = useState<Awaited<ReturnType<typeof demandFor>>>([]);

  const today = getTodayISO();

  // Compute remaining stock at kitchen & distributed totals per batch
  const batchMetricsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        totalOutput: number;
        distributedTotal: number;
        remainingKitchen: number;
        distributions: BatchDistributionRecord[];
        outputIngredientName: string;
        outputIngredientCode: string;
        recipeCode: string;
        inputLabels: string[];
        searchBlob: string;
      }
    >();

    for (const batch of data.batches) {
      const recipe = batch.recipeSnapshot;
      const outputIng = getIngredient(data, recipe.outputItemId);
      const distributions = distributionsFor(batch, data.transfers, data.lots);
      const output = data.lots.find((l) => l.id === batch.outputLotId);
      const totalOutput = batch.actualQuantity ?? batch.plannedQuantity;
      const distributedTotal = sumBy(distributions, (d) => d.allocatedQuantity);
      const remainingKitchen = output ? availableLotQuantity(output) : 0;

      const inputLabels = batch.inputs.map((inp) => {
        const ing = getIngredient(data, inp.ingredientId);
        const lot = data.lots.find((l) => l.id === inp.lotId);
        return `${ing?.name ?? inp.ingredientId} (${lot?.code ?? inp.lotId})`;
      });

      const searchBlob = normalizeVi(
        [
          batch.code,
          batch.shift,
          batch.operator,
          recipe?.code ?? "",
          outputIng?.name ?? "",
          outputIng?.code ?? "",
          ...inputLabels,
          ...distributions.map((d) => `${getStore(data, d.storeId)?.code ?? d.storeId} ${d.transferCode}`),
        ].join(" "),
      );

      map.set(batch.id, {
        totalOutput,
        distributedTotal,
        remainingKitchen,
        distributions,
        outputIngredientName: outputIng?.name ?? "Bán thành phẩm F1",
        outputIngredientCode: outputIng?.code ?? "BTP",
        recipeCode: recipe?.code ?? batch.recipeId,
        inputLabels,
        searchBlob,
      });
    }
    return map;
  }, [data]);

  const kpiCounts = useMemo(() => {
    let processing = 0;
    let readyToDistribute = 0;
    let fullyDistributed = 0;
    let held = 0;
    for (const batch of data.batches) {
      const m = batchMetricsMap.get(batch.id);
      if (batch.status === "processing") processing++;
      if (batch.status === "held") held += 1;
      if (batch.status === "completed" && batch.quality === "pass") {
        if ((m?.remainingKitchen ?? 0) > 0) readyToDistribute += 1;
        else if (m && m.distributedTotal >= m.totalOutput) fullyDistributed++;
      }
    }
    return {
      total: data.batches.length,
      processing,
      readyToDistribute,
      fullyDistributed,
      held,
    };
  }, [data.batches, batchMetricsMap]);

  const suggestions = useMemo<SearchSuggestion[]>(() => {
    const q = normalizeVi(ui.search.trim());
    if (!q) return [];
    const items: SearchSuggestion[] = [];
    for (const batch of data.batches) {
      const m = batchMetricsMap.get(batch.id);
      if (normalizeVi(`${batch.code} ${m?.outputIngredientName ?? ""}`).includes(q)) {
        items.push({
          id: batch.id,
          group: "Mẻ chế biến F1",
          label: batch.code,
          subLabel: m?.outputIngredientName,
          onSelect: () => setUi((p) => ({ ...p, search: batch.code })),
        });
      }
    }
    return items.slice(0, 8);
  }, [data.batches, batchMetricsMap, ui.search, setUi]);

  const filteredBatches = useMemo(() => {
    const q = normalizeVi(ui.search.trim());
    const rows = data.batches.filter((batch) => {
      const m = batchMetricsMap.get(batch.id);
      if (ui.status !== "all" && batch.status !== ui.status) return false;
      if (activeBranch !== "ALL") {
        // Branch managers can view batches already distributed to their branch OR active kitchen prep
        const sentToBranch = m?.distributions.some((d) => d.storeId === activeBranch);
        if (batch.status === "completed" && (m?.distributedTotal ?? 0) > 0 && !sentToBranch) {
          return false;
        }
      }
      if (q && !(m?.searchBlob ?? "").includes(q)) return false;
      return true;
    });

    rows.sort((a, b) => {
      if (ui.sortBy === "date-desc") return b.startedAt.localeCompare(a.startedAt);
      if (ui.sortBy === "date-asc") return a.startedAt.localeCompare(b.startedAt);
      if (ui.sortBy === "code-asc") return a.code.localeCompare(b.code, "vi");
      return (b.actualQuantity ?? b.plannedQuantity) - (a.actualQuantity ?? a.plannedQuantity);
    });
    return rows;
  }, [data.batches, batchMetricsMap, ui.status, ui.search, ui.sortBy, activeBranch]);

  // Helper: Open Create Batch Drawer
  function openCreateDrawer() {
    const first = prepRecipes[0];
    if (!first || !data.sources.length || !data.kitchens.length)
      return toast.error("Cần bếp, kho nguồn và công thức bán thành phẩm đã duyệt.");
    setBatchCode(documentCode("ME"));
    setKitchenId(data.kitchens[0].id);
    setSourceId((data.sources.find((w) => w.kind === "CENTRAL") ?? data.sources[0]).id);
    setCreateForm({
      recipeId: first?.id ?? "",
      shift: "Ca sáng",
      plannedQuantity: String(first.yieldQuantity),
      operator: currentUser.name,
    });
    setCreateOpen(true);
  }

  // Calculated inputs preview for Create Batch
  const createPreview = useMemo(() => {
    const recipe = data.recipes.find((r) => r.id === createForm.recipeId);
    const plannedQty = positive(createForm.plannedQuantity) ? Number(createForm.plannedQuantity) : 0;
    if (!recipe || recipe.yieldQuantity <= 0) return { recipe: null, inputs: [], hasShortage: false };

    let hasShortage = false;
    const inputs = recipe.ingredients.map((line) => {
      const needed = inputNeed(line.quantity, plannedQty, recipe.yieldQuantity);
      const ing = getIngredient(data, line.ingredientId);
      const candidateLots = data.lots
        .filter(
          (l) =>
            l.inventoryItemId === line.ingredientId &&
            l.warehouseId === sourceId &&
            availableLotQuantity(l, today) > 0,
        )
        .sort((a, b) => (a.expiryDate ?? "9999-12-31").localeCompare(b.expiryDate ?? "9999-12-31"));
      const bestLot = candidateLots[0];
      const avail = candidateLots.reduce((sum, l) => sum + milli(availableLotQuantity(l, today)), 0) / 1000;
      if (!bestLot || avail < needed) hasShortage = true;
      return {
        ingredientId: line.ingredientId,
        ingredientName: ing?.name ?? line.ingredientId,
        needed,
        unit: line.unit,
        lot: candidateLots.map((l) => l.code).join(", "),
        available: avail,
      };
    });
    return { recipe, inputs, hasShortage };
  }, [createForm.recipeId, createForm.plannedQuantity, sourceId, data, today]);

  function handleCreateBatch(e: FormEvent) {
    e.preventDefault();
    if (
      !canProduce ||
      !createPreview.recipe ||
      createPreview.hasShortage ||
      !positive(createForm.plannedQuantity) ||
      !sourceId ||
      !kitchenId
    )
      return toast.error("Kiểm tra kho, bếp, công thức và sản lượng.");
    void run(
      () =>
        saveFlow("batches", {
          code: batchCode,
          recipeId: createForm.recipeId,
          sourceWarehouseId: sourceId,
          warehouseId: kitchenId,
          shift: createForm.shift,
          plannedQuantity: createForm.plannedQuantity,
        }),
      "Đã tạo mẻ và giữ chỗ nguyên liệu",
      () => setCreateOpen(false),
    );
  }
  function requestState(batch: ProductionBatch) {
    const hold = batch.status === "processing";
    const reason = hold ? "Tạm giữ mẻ để kiểm tra" : "Mở khóa để tiếp tục chế biến";
    void run(() => transition("batches", batch, "hold", { reason, hold }), "Đã cập nhật trạng thái mẻ");
  }
  function openCompleteDrawer(batch: ProductionBatch) {
    setReason("");
    const shelfDays = getIngredient(data, batch.recipeSnapshot.outputItemId)?.shelfLifeDays;
    const baseMs = Date.parse(`${today}T00:00:00Z`);
    const suggestedExp = shelfDays ? new Date(baseMs + shelfDays * 86400000).toISOString().slice(0, 10) : "";

    setCompleteForm({
      actual: String(batch.plannedQuantity),
      waste: "0",
      expiry: suggestedExp,
      quality: "pass",
      approver: currentUser.name,
    });
    setCompleteBatch(batch);
  }

  function handleCompleteSubmit(e: FormEvent) {
    e.preventDefault();
    if (!completeBatch || !canProduce) return;
    const { actual, waste, expiry, quality } = completeForm;
    if (!positive(actual) || !validQty(waste || "0") || expiry <= today || !reason.trim())
      return toast.error("Kiểm tra sản lượng, hao hụt, hạn dùng sau hôm nay và lý do.");
    void run(
      () =>
        transition("batches", completeBatch, "complete", {
          actualQuantity: actual,
          wasteQuantity: waste || "0",
          expiryDate: expiry,
          quality: quality === "pass" ? "PASS" : "FAIL",
          reason,
        }),
      quality === "pass" ? "Đã nhập lô đạt QC" : "Đã nhập lô cách ly",
      () => setCompleteBatch(null),
    );
  }
  function openDistributeDrawer(batch: ProductionBatch) {
    void run(async () => {
      setNeeds(await demandFor(batch));
      setDistCodes(Object.fromEntries(data.stores.map((s) => [s.id, documentCode("CP")])));
      setDistMap({});
      setSendNow(true);
      setDistributeBatch(batch);
    });
  }

  const distContext = useMemo(() => {
    if (!distributeBatch) return null;
    const metrics = batchMetricsMap.get(distributeBatch.id);
    const outputIngId = distributeBatch.recipeSnapshot.outputItemId;
    const remainingKitchen = metrics?.remainingKitchen ?? 0;

    const totalEntering = Object.values(distMap).reduce((n, v) => n + milli(v), 0) / 1000;
    const storeRows = data.stores.map((store) => {
      const dailyNeed = Number(needs.find((n) => n.warehouseId === store.id)?.totalQuantity ?? 0);
      const currentCounter = data.warehouses.some((w) => w.id === store.id)
        ? data.lots
            .filter((l) => l.warehouseId === store.id && l.inventoryItemId === outputIngId)
            .reduce((n, l) => n + milli(availableLotQuantity(l)), 0) / 1000
        : null;
      return {
        store,
        dailyNeed,
        currentCounter,
        existingAllocated:
          metrics?.distributions
            .filter((d) => d.storeId === store.id)
            .reduce((n, d) => n + d.allocatedQuantity, 0) ?? 0,
      };
    });

    return {
      metrics,
      outputIngId,
      remainingKitchen,
      totalEntering,
      storeRows,
    };
  }, [distributeBatch, batchMetricsMap, data, distMap, needs, today]);

  function fillDistByDemand() {
    if (!distContext) return;
    let remaining = milli(distContext.remainingKitchen);
    const picks: Record<string, string> = {};
    for (const row of distContext.storeRows) {
      const share = Math.min(remaining, Math.max(0, milli(row.dailyNeed) - milli(row.currentCounter ?? 0)));
      if (share > 0 && row.currentCounter !== null) {
        picks[row.store.id] = String(share / 1000);
        remaining -= share;
      }
    }
    if (!Object.keys(picks).length)
      return toast.info("Chưa có nhu cầu thiếu trong phạm vi tồn quầy có thể xem.");
    setDistMap(picks);
  }
  function handleConfirmDistribute(e: FormEvent) {
    e.preventDefault();
    if (!distributeBatch?.outputLotId || !distContext || !canDistribute) return;
    const batch = distributeBatch;
    const entries = Object.entries(distMap).filter(([, v]) => v && Number(v) !== 0);
    if (
      !entries.length ||
      entries.some(([id, v]) => !positive(v) || !data.stores.some((s) => s.id === id)) ||
      milli(distContext.totalEntering) > milli(distContext.remainingKitchen)
    )
      return toast.error("Kiểm tra lượng chia và tồn khả dụng.");
    void run(
      async () => {
        let saved = 0;
        try {
          for (const [destinationId, qty] of entries) {
            const ticket = await saveFlow<Transfer>("transfers", {
              code: distCodes[destinationId],
              sourceId: batch.warehouseId,
              destinationId,
              planId: null,
              date: today,
              shift: batch.shift,
              lines: [{ lotId: batch.outputLotId, proposedQuantity: qty }],
            });
            saved++;
            if (sendNow) await transition("transfers", ticket, "request-dispatch");
          }
        } catch (e) {
          toast.info(
            "Đã tạo " +
              saved +
              "/" +
              entries.length +
              " phiếu. Kiểm tra danh sách cấp phát trước khi tiếp tục.",
          );
          setDistributeBatch(null);
          query.reload();
          throw e;
        }
      },
      sendNow ? "Đã gửi phiếu chờ xuất. Xác nhận xuất tại màn cấp phát." : "Đã lưu phiếu cấp phát nháp",
      () => setDistributeBatch(null),
    );
  }
  function openTrace(batch: ProductionBatch) {
    void run(async () => setTraceBatch(await loadTrace(batch.id, data.ingredients, data.lots)));
  }
  const traceContext = traceBatch && {
    ...traceBatch,
    step3Dists: traceBatch.step3Dists.filter(
      (d) => traceSelectedStore === "ALL" || d.storeId === traceSelectedStore,
    ),
  };
  const chips = [
    ...(ui.status !== "all"
      ? [
          {
            id: "status",
            label: `Trạng thái: ${STATUS_LABEL[ui.status]}`,
            onRemove: () => setUi((p) => ({ ...p, status: "all" })),
          },
        ]
      : []),
    ...(ui.search.trim()
      ? [
          {
            id: "search",
            label: `Tìm: "${ui.search.trim()}"`,
            onRemove: () => setUi((p) => ({ ...p, search: "" })),
          },
        ]
      : []),
  ];

  return (
    <div>
      <InventoryError message={query.error} retry={query.reload} />
      {query.loading && <p role="status">Đang tải dữ liệu…</p>}{" "}
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Mẻ chế biến &amp; Truy vết phân phối</h1>
          <p className="page-subtitle">
            Điều hành sản xuất bán thành phẩm F1, chia lô xuất về quầy chi nhánh và truy vết nguồn gốc 2
            chiều.
          </p>
        </div>

        <div className="page-header-actions">
          {canProduce && (
            <button
              disabled={busy || !query.data}
              type="button"
              className="btn btn-primary"
              onClick={openCreateDrawer}
            >
              + Tạo mẻ chế biến mới
            </button>
          )}
        </div>
      </div>
      {/* Scope Bar */}
      <PageFilter label="Phạm vi dữ liệu">
        <ScopeBadge
          branchScope={branchScope}
          value={activeBranch}
          onChange={(next) => setUi((p) => ({ ...p, branch: next }))}
          stores={data.stores}
          allLabel="Toàn chuỗi (Bếp trung tâm)"
          info={<InfoTip
              title="Quản lý mẻ & truy vết 2 chiều"
          summary="Theo dõi đầy đủ vòng đời từ Lô nguyên liệu F0 (NCC/PO) -> Mẻ bán thành phẩm F1 -> Phân phối về từng chi nhánh -> Món bán tại quầy POS."
          />}
        />
      </PageFilter>

      {/* Stat Cards (app.css .stat-card) */}
      <KpiStrip
        items={[
          {
            key: "total",
            label: "Tổng số mẻ",
            value: String(kpiCounts.total),
            subLabel: `${kpiCounts.fullyDistributed} mẻ đã chia hết`,
            icon: "factory",
            tone: "primary",
          },
          {
            key: "processing",
            label: "Đang chế biến",
            value: String(kpiCounts.processing),
            subLabel: "Đang thực hiện tại bếp",
            icon: "clock",
            tone: kpiCounts.processing > 0 ? "warning" : "primary",
            valueTone: kpiCounts.processing > 0 ? "warning" : "default",
          },
          {
            key: "ready",
            label: "Còn tại bếp chờ chia",
            value: String(kpiCounts.readyToDistribute),
            subLabel: "Đạt QC sẵn sàng xuất CN",
            icon: "truck",
            tone: "info",
            valueTone: kpiCounts.readyToDistribute > 0 ? "warning" : "default",
          },
          {
            key: "held",
            label: "Tạm giữ QC",
            value: String(kpiCounts.held),
            subLabel: "Khóa phân phối chờ xử lý",
            icon: "warning",
            tone: kpiCounts.held > 0 ? "danger" : "success",
            valueTone: kpiCounts.held > 0 ? "danger" : "default",
          },
        ]}
      />

      {/* Bộ lọc danh sách */}
      <FilterBar
        className="stock-list-filters"
        search={ui.search}
        onSearchChange={(next) => setUi((p) => ({ ...p, search: next }))}
        searchPlaceholder="Tìm mã mẻ (ME-...), nguyên liệu F0/F1, lô nhập hoặc mã chi nhánh..."
        suggestions={suggestions}
        density={ui.density}
        onToggleDensity={() =>
          setUi((p) => ({
            ...p,
            density: p.density === "compact" ? "normal" : "compact",
          }))
        }
        chips={chips}
        onClearAll={() =>
          setUi((p) => ({
            ...p,
            search: "",
            status: "all",
            sortBy: "date-desc",
          }))
        }
        filters={
          <PageFilterField label="Trạng thái mẻ">
            <PageFilterSelect
              aria-label="Lọc trạng thái mẻ"
              value={ui.status}
              onChange={(e) =>
                setUi((p) => ({
                  ...p,
                  status: e.target.value as "all" | BatchStatus,
                }))
              }
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="processing">Đang chế biến</option>
            <option value="cancelled">Đã hủy</option>
              <option value="completed">Đã hoàn thành</option>
              <option value="held">Tạm giữ QC</option>
            </PageFilterSelect>
          </PageFilterField>
        }
        sortMenu={
          <SortMenu
            options={BATCH_SORT_OPTIONS}
            value={ui.sortBy}
            onChange={(next) => setUi((p) => ({ ...p, sortBy: next }))}
          />
        }
      />
      {/* Main Batches Table */}
      <section className="card p-0 overflow-hidden" aria-label="Bảng mẻ chế biến và phân phối">
        {filteredBatches.length === 0 ? (
          <EmptyState
            title="Không có mẻ chế biến nào khớp bộ lọc hiện tại."
            actionLabel="Xóa lọc"
            onAction={() =>
              setUi((p) => ({ ...p, search: "", status: "all" }))
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className={`data-table ${ui.density === "compact" ? "text-xs" : ""}`}>
              <thead>
                <tr>
                  <SortableTh
                    label="Mã mẻ & Thành phẩm F1"
                    fieldHint="batch.code"
                    ascKey="code-asc"
                    descKey="date-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) => setUi((p) => ({ ...p, sortBy: next as BatchSortKey }))}
                  />
                  <th>Đầu vào F0 (Lô &amp; NCC)</th>
                  <SortableTh
                    label="Sản lượng & HSD"
                    fieldHint="batch.plannedQuantity"
                    ascKey="date-asc"
                    descKey="qty-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) => setUi((p) => ({ ...p, sortBy: next as BatchSortKey }))}
                  />
                  <th className="min-w-[240px]">Phân phối về Chi nhánh</th>
                  <th>Trạng thái</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredBatches.map((batch) => {
                  const m = batchMetricsMap.get(batch.id)!;
                  const segments = m.distributions.map((d, idx) => ({
                    key: d.id,
                    label: `${getStore(data, d.storeId)?.code ?? d.storeId}: ${formatNumber(d.allocatedQuantity)} ${d.unit}`,
                    value: d.allocatedQuantity,
                    color: colorForBranch(d.storeId, idx),
                  }));
                  const hasPendingDist =
                    batch.status === "completed" &&
                    batch.quality === "pass" &&
                    m.remainingKitchen > 0 &&
                    canDistribute;

                  return (
                    <tr key={batch.id}>
                      <td>
                        <div className="font-mono font-semibold text-[var(--text)]">
                          <HighlightText text={batch.code} query={ui.search} />
                        </div>
                        <div className="text-xs font-medium text-[var(--heading-color)] mt-0.5">
                          <HighlightText text={m.outputIngredientName} query={ui.search} />
                        </div>
                        <div className="text-[11px] text-[var(--muted)] mt-0.5">
                          {batch.shift} · {formatDate(getTodayISO(new Date(batch.startedAt)))}
                        </div>
                      </td>

                      <td>
                        <div className="space-y-1">
                          {batch.inputs.map((inp) => {
                            const ing = getIngredient(data, inp.ingredientId);
                            const lot = data.lots.find((l) => l.id === inp.lotId);
                            return (
                              <div key={inp.id} className="text-xs">
                                <span className="font-medium text-[var(--text)]">
                                  {ing?.name ?? inp.ingredientId}
                                </span>{" "}
                                <span className="text-[var(--muted)] tabular-nums">
                                  ({formatNumber(inp.actualQuantity ?? inp.plannedQuantity)} {inp.unit})
                                </span>
                                <div className="text-[11px] text-[var(--muted)] font-mono">
                                  Lô: {lot?.code ?? inp.lotId}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </td>

                      <td className="tabular-nums">
                        <div className="font-semibold text-[var(--text)]">
                          {formatNumber(m.totalOutput)} {batch.unit}
                        </div>
                        {batch.wasteQuantity != null && batch.wasteQuantity > 0 && (
                          <div className="text-[11px] text-amber-600 dark:text-amber-400">
                            Hao hụt: {formatNumber(batch.wasteQuantity)} {batch.unit}
                          </div>
                        )}
                        <div className="text-[11px] text-[var(--muted)]">
                          HSD: {batch.expiryDate ? formatDate(batch.expiryDate) : "—"}
                        </div>
                      </td>

                      <td>
                        {batch.status === "completed" && batch.quality === "pass" ? (
                          <div className="space-y-1.5">
                            <MiniProgress
                              max={m.totalOutput}
                              segments={segments}
                              label={`Đã chia ${formatNumber(m.distributedTotal)} / ${formatNumber(m.totalOutput)} ${batch.unit}`}
                            />
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              {m.distributions.map((d, idx) => (
                                <button
                                  key={d.id}
                                  type="button"
                                  onClick={() => {
                                    setTraceDirection("reverse");
                                    setTraceSelectedStore(d.storeId);
                                    openTrace(batch);
                                  }}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] hover:border-sky-400 transition-colors"
                                  title="Truy vết chi tiết cho chi nhánh này"
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full"
                                    style={{ backgroundColor: colorForBranch(d.storeId, idx) }}
                                  />
                                  <span className="font-semibold">
                                    {getStore(data, d.storeId)?.code ?? d.storeId}
                                  </span>
                                  <span className="tabular-nums text-[var(--muted)]">
                                    {formatNumber(d.allocatedQuantity)}
                                  </span>
                                </button>
                              ))}
                              {m.remainingKitchen > 0 && (
                                <span className="text-[11px] font-medium text-sky-600 dark:text-sky-400">
                                  · Còn tại bếp: {formatNumber(m.remainingKitchen)} {batch.unit}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-[var(--muted)]">
                            {batch.quality === "fail" ? "Cách ly sau kiểm định" : STATUS_LABEL[batch.status]}
                          </span>
                        )}
                      </td>

                      <td>
                        <StatusPill label={STATUS_LABEL[batch.status]} tone={STATUS_TONE[batch.status]} />
                        {batch.quality === "pass" && (
                          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
                            QC: Đạt
                          </div>
                        )}
                        {batch.quality === "fail" && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                            QC: Không đạt
                          </div>
                        )}
                      </td>

                      <td>
                        <div className="flex items-center justify-end gap-1.5 relative">
                          {batch.status === "processing" && canProduce && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => openCompleteDrawer(batch)}
                            >
                              Ghi kết quả
                            </button>
                          )}
                          {hasPendingDist && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => openDistributeDrawer(batch)}
                            >
                              Phân phối CN
                            </button>
                          )}
                          {!hasPendingDist && batch.status !== "processing" && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setTraceDirection("forward");
                                setTraceSelectedStore("ALL");
                                openTrace(batch);
                              }}
                            >
                              Truy vết
                            </button>
                          )}

                          <RowActions
                            label={`Thêm thao tác cho ${batch.code}`}
                            className="btn btn-secondary btn-sm px-2"
                          >
                            <button
                              type="button"
                              className="w-full px-3 py-1.5 text-xs hover:bg-[var(--background)] text-[var(--text)] text-left"
                              onClick={() => {
                                setTraceDirection("forward");
                                setTraceSelectedStore("ALL");
                                openTrace(batch);
                              }}
                            >
                              Truy vết 2 chiều
                            </button>
                            {hasPendingDist && (
                              <button
                                type="button"
                                className="w-full px-3 py-1.5 text-xs hover:bg-[var(--background)] text-[var(--text)] text-left"
                                onClick={() => {
                                  openDistributeDrawer(batch);
                                }}
                              >
                                Phân phối về Chi nhánh
                              </button>
                            )}
                            {canProduce &&
                              batch.actualQuantity === null &&
                              ["processing", "held"].includes(batch.status) && (
                                <>
                                  <button
                                    type="button"
                                    className="w-full px-3 py-1.5 text-xs hover:bg-[var(--background)] text-[var(--text)] text-left"
                                    onClick={() => {
                                      requestState(batch);
                                    }}
                                  >
                                    {batch.status === "held" ? "Mở khóa chế biến" : "Tạm giữ mẻ"}
                                  </button>
                                  <button type="button" disabled={busy}
                                    className="w-full px-3 py-1.5 text-xs hover:bg-[var(--background)] text-[var(--danger)] text-left"
                                    onClick={() => setCancelBatch(batch)}>
                                    Hủy mẻ
                                  </button>
                                </>
                              )}
                          </RowActions>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <DetailModal isOpen={!!cancelBatch} title={`Hủy mẻ ${cancelBatch?.code ?? ""}`}
        onClose={() => { if (!busy) setCancelBatch(null); }}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setCancelBatch(null)}>Đóng</button>
            <button className="btn btn-danger" type="submit" form="cancel-batch" disabled={busy}>Xác nhận hủy</button>
          </div>
        }>
        {cancelBatch && <form id="cancel-batch" className="space-y-3" onSubmit={event => {
          event.preventDefault();
          const explanation = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
          if (!explanation) return toast.warning("Nhập lý do hủy mẻ.");
          if (!canProduce || cancelBatch.actualQuantity !== null ||
              !["processing", "held"].includes(cancelBatch.status)) return;
          void run(() => transition("batches", cancelBatch, "cancel", { reason: explanation }),
            "Đã hủy mẻ và giải phóng nguyên liệu giữ chỗ.", () => setCancelBatch(null));
        }}>
          <p className="text-sm text-[var(--muted)]">Nguyên liệu đã giữ chỗ cho mẻ này sẽ được giải phóng.</p>
          <label className="form-label" htmlFor="batch-cancel-reason">Lý do hủy *</label>
          <textarea className="form-input" id="batch-cancel-reason" name="reason" required maxLength={1000} rows={3} disabled={busy} />
        </form>}
      </DetailModal>
      <DetailModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tạo mẻ chế biến mới (F0 → F1)"
        subtitle="Chọn công thức bán thành phẩm và tự động giữ chỗ lô F0 theo nguyên tắc FEFO"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
              Hủy
            </button>
            <button
              type="submit"
              form="create-batch-form"
              className="btn btn-primary"
              disabled={busy || createPreview.hasShortage || !createPreview.recipe}
            >
              Tạo &amp; Bắt đầu chế biến
            </button>
          </div>
        }
      >
        <form id="create-batch-form" onSubmit={handleCreateBatch} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="form-label">
              Kho nguồn
              <select
                className="form-input"
                required
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
              >
                {data.sources.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-label">
              Bếp chế biến
              <select
                className="form-input"
                required
                value={kitchenId}
                onChange={(e) => setKitchenId(e.target.value)}
              >
                {data.kitchens.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <label className="form-label" htmlFor="new-batch-recipe">
              Công thức bán thành phẩm (F1) *
            </label>
            <select
              id="new-batch-recipe"
              className="form-input form-select"
              value={createForm.recipeId}
              onChange={(e) => {
                const nextRecipe = data.recipes.find((r) => r.id === e.target.value);
                setCreateForm((cur) => ({
                  ...cur,
                  recipeId: e.target.value,
                  plannedQuantity: String(nextRecipe?.yieldQuantity ?? ""),
                }));
              }}
              required
            >
              {prepRecipes.map((r) => {
                const out = r.outputIngredientId ? getIngredient(data, r.outputIngredientId) : null;
                return (
                  <option key={r.id} value={r.id}>
                    {r.code} · {out?.name ?? r.code} (Chuẩn {formatNumber(r.yieldQuantity)} {r.yieldUnit})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="new-batch-qty">
                Sản lượng dự kiến ({createPreview.recipe?.yieldUnit ?? "ml"}) *
              </label>
              <input
                id="new-batch-qty"
                type="number"
                min="0.001"
                step="0.001"
                className="form-input tabular-nums"
                value={createForm.plannedQuantity}
                onChange={(e) =>
                  setCreateForm((cur) => ({
                    ...cur,
                    plannedQuantity: e.target.value,
                  }))
                }
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="new-batch-shift">
                Ca chế biến *
              </label>
              <select
                id="new-batch-shift"
                className="form-input form-select"
                value={createForm.shift}
                onChange={(e) =>
                  setCreateForm((cur) => ({
                    ...cur,
                    shift: e.target.value as Shift,
                  }))
                }
              >
                <option value="Ca sáng">Ca sáng</option>
                <option value="Ca chiều">Ca chiều</option>
                <option value="Ca tối">Ca tối</option>
              </select>
            </div>
          </div>

          <div>
            <label className="form-label" htmlFor="new-batch-op">
              Nhân viên phụ trách *
            </label>
            <input id="new-batch-op" className="form-input" value={createForm.operator} readOnly />
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 space-y-2">
            <div className="text-xs font-semibold text-[var(--heading-color)]">
              Nguyên liệu F0 xuất theo lô (FEFO)
            </div>
            {createPreview.inputs.map((inp) => (
              <div
                key={inp.ingredientId}
                className="flex items-center justify-between text-xs border-b last:border-b-0 border-[var(--border)] pb-1.5 last:pb-0"
              >
                <div>
                  <div className="font-medium text-[var(--text)]">{inp.ingredientName}</div>
                  <div className="text-[11px] text-[var(--muted)]">
                    {inp.lot
                      ? `Lô ${inp.lot} · Khả dụng ${formatNumber(inp.available)} ${inp.unit}`
                      : "Không còn lô khả dụng"}
                  </div>
                </div>
                <span
                  className={`font-semibold tabular-nums ${
                    inp.available < inp.needed ? "text-rose-600" : "text-emerald-600"
                  }`}
                >
                  Cần {formatNumber(inp.needed)} {inp.unit}
                </span>
              </div>
            ))}
          </div>
        </form>
      </DetailModal>
      {/* DetailModal 2: Complete Batch */}
      <DetailModal
        isOpen={!!completeBatch}
        onClose={() => setCompleteBatch(null)}
        title={`Ghi kết quả mẻ ${completeBatch?.code ?? ""}`}
        subtitle="Ghi nhận sản lượng thực thu, hao hụt và kiểm định QC trước khi phân phối"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setCompleteBatch(null)}>
              Hủy
            </button>
            <button type="submit" disabled={busy} form="complete-batch-form" className="btn btn-primary">
              Lưu kết quả mẻ
            </button>
          </div>
        }
      >
        {completeBatch && (
          <form id="complete-batch-form" onSubmit={handleCompleteSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="form-label" htmlFor="batch-actual">
                  Sản lượng thực tế ({completeBatch.unit}) *
                </label>
                <input
                  id="batch-actual"
                  type="number"
                  min="0.001"
                  step="0.001"
                  className="form-input tabular-nums"
                  value={completeForm.actual}
                  onChange={(e) => setCompleteForm((cur) => ({ ...cur, actual: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label className="form-label" htmlFor="batch-waste">
                  Hao hụt ({completeBatch.unit})
                </label>
                <input
                  id="batch-waste"
                  type="number"
                  min="0"
                  step="0.001"
                  className="form-input tabular-nums"
                  value={completeForm.waste}
                  onChange={(e) => setCompleteForm((cur) => ({ ...cur, waste: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="form-label" htmlFor="batch-expiry">
                  Hạn dùng sau chế biến *
                </label>
                <input
                  id="batch-expiry"
                  type="date"
                  min={today}
                  className="form-input"
                  value={completeForm.expiry}
                  onChange={(e) => setCompleteForm((cur) => ({ ...cur, expiry: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label className="form-label" htmlFor="batch-quality">
                  Kết quả QC *
                </label>
                <select
                  id="batch-quality"
                  className="form-input form-select"
                  value={completeForm.quality}
                  onChange={(e) =>
                    setCompleteForm((cur) => ({
                      ...cur,
                      quality: e.target.value as "pass" | "fail",
                    }))
                  }
                >
                  <option value="pass">Đạt (Nhập kho Bếp &amp; cho phép phân phối)</option>
                  <option value="fail">Không đạt (Tạm giữ QC)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="form-label" htmlFor="batch-approver">
                Người kiểm duyệt QC *
              </label>
              <input id="batch-approver" className="form-input" value={completeForm.approver} readOnly />
            </div>
            <label className="form-label">
              Lý do / ghi chú QC *
              <input
                className="form-input"
                required
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <p className="text-xs text-[var(--muted)]">
              Khi hoàn tất, kho nguồn bị trừ nguyên liệu đã giữ chỗ. Lô không đạt được cách ly tại bếp.
            </p>
          </form>
        )}
      </DetailModal>
      {/* DetailModal 3: Distribute Batch to Branches */}
      <DetailModal
        isOpen={!!distributeBatch}
        onClose={() => setDistributeBatch(null)}
        title={`Phân phối mẻ ${distributeBatch?.code ?? ""} về Chi nhánh`}
        subtitle={
          distContext
            ? `${distContext.metrics?.outputIngredientName} · Còn lại tại bếp: ${formatNumber(distContext.remainingKitchen)} ${distributeBatch?.unit ?? ""}`
            : ""
        }
        size="lg"
        footer={
          distContext && (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="text-xs">
                Đề xuất:{" "}
                <strong
                  className={`tabular-nums ${
                    distContext.totalEntering > distContext.remainingKitchen
                      ? "text-rose-600"
                      : "text-[var(--heading-color)]"
                  }`}
                >
                  {formatNumber(distContext.totalEntering)} {distributeBatch?.unit}
                </strong>{" "}
                /{" "}
                <span className="tabular-nums text-[var(--muted)]">
                  {formatNumber(distContext.remainingKitchen)} {distributeBatch?.unit} khả dụng
                </span>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-secondary" onClick={() => setDistributeBatch(null)}>
                  Hủy
                </button>
                <button
                  type="submit"
                  form="dist-batch-form"
                  className="btn btn-primary"
                  disabled={
                    busy ||
                    distContext.totalEntering <= 0 ||
                    distContext.totalEntering > distContext.remainingKitchen
                  }
                >
                  Tạo phiếu cấp phát
                </button>
              </div>
            </div>
          )
        }
      >
        {distributeBatch && distContext && (
          <form id="dist-batch-form" onSubmit={handleConfirmDistribute} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendNow}
                  onChange={(e) => setSendNow(e.target.checked)}
                  className="rounded border-[var(--border)]"
                />
                <span>Gửi chờ xuất ngay sau khi lập phiếu. Kho nhận xác nhận riêng.</span>
              </label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={fillDistByDemand}>
                Điền theo nhu cầu
              </button>
            </div>

            <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
              {distContext.storeRows.map((row) => (
                <div
                  key={row.store.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3 py-2 bg-[var(--surface)]"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text)]">
                      {row.store.code} · {row.store.name}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] tabular-nums">
                      Nhu cầu/ngày:{" "}
                      {row.dailyNeed > 0
                        ? `${formatNumber(row.dailyNeed)} ${distributeBatch.unit}`
                        : "Chưa cố định"}{" "}
                      · Tồn quầy hiện tại:{" "}
                      {row.currentCounter === null ? "—" : formatNumber(row.currentCounter)}{" "}
                      {distributeBatch.unit}
                    </div>
                    {row.existingAllocated > 0 && (
                      <div className="text-[11px] text-sky-600 dark:text-sky-400">
                        Đã chia từ mẻ này: {formatNumber(row.existingAllocated)} {distributeBatch.unit}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      max={distContext.remainingKitchen}
                      placeholder="0"
                      value={distMap[row.store.id] ?? ""}
                      onChange={(e) =>
                        setDistMap((cur) => ({
                          ...cur,
                          [row.store.id]: e.target.value,
                        }))
                      }
                      className="w-24 h-8 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 text-xs text-right tabular-nums text-[var(--text)]"
                    />
                    <span className="text-xs text-[var(--muted)] w-7">{distributeBatch.unit}</span>
                  </div>
                </div>
              ))}
            </div>
          </form>
        )}
      </DetailModal>
      {/* DetailModal 4: Bi-directional 4-step Traceability */}
      <DetailModal
        isOpen={!!traceContext}
        onClose={() => setTraceBatch(null)}
        title={`Truy vết 2 chiều · ${traceContext?.batch.code ?? ""}`}
        subtitle={`${traceContext?.outputIng?.name ?? "Bán thành phẩm F1"} · ${traceContext?.batch.shift ?? ""}`}
        size="lg"
        footer={
          <div className="flex items-center justify-between w-full">
            <Link to="/production/recipes" className="text-xs font-medium text-sky-600 hover:underline">
              Mở Công thức &amp; Thay thế nguyên liệu →
            </Link>
            <button type="button" className="btn btn-secondary" onClick={() => setTraceBatch(null)}>
              Đóng
            </button>
          </div>
        }
      >
        {traceContext && (
          <div className="space-y-4">
            <PageFilter label="Bộ lọc truy vết">
              <PageFilterField label="Hướng truy vết" wide>
              <SegmentedControl<TraceDirection>
                ariaLabel="Hướng truy vết"
                value={traceDirection}
                onChange={setTraceDirection}
                options={[
                  { value: "forward", label: "Truy xuôi (F0 → Món)" },
                  { value: "reverse", label: "Truy ngược (Món / Quầy → F0)" },
                ]}
              />
              </PageFilterField>
              <PageFilterField label="Chi nhánh" htmlFor="trace-store-filter">
              <PageFilterSelect
                id="trace-store-filter"
                aria-label="Lọc chi nhánh truy vết"
                value={traceSelectedStore}
                onChange={(e) => setTraceSelectedStore(e.target.value)}
              >
                <option value="ALL">Tất cả chi nhánh</option>
                {data.stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </PageFilterSelect>
              </PageFilterField>
            </PageFilter>

            {(() => {
              const stepF0 = (
                <div
                  key="step-f0"
                  className="relative pl-6 pb-4 border-l-2 border-slate-200 dark:border-slate-700"
                >
                  <span className="absolute -left-[9px] top-0.5 w-4 h-4 rounded-full bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center">
                    F0
                  </span>
                  <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)] mb-2">
                    Bước 1 · Nguyên liệu đầu vào (NCC &amp; Đơn PO)
                  </div>
                  <div className="space-y-2">
                    {traceContext.step1Inputs.map((inp) => (
                      <div
                        key={inp.id}
                        className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[var(--text)]">
                            {inp.ingredientName} ({inp.ingredientCode})
                          </span>
                          <span className="font-mono font-medium text-[var(--heading-color)] tabular-nums">
                            {formatNumber(inp.actualQuantity ?? inp.plannedQuantity)} {inp.unit}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--muted)] mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>
                            Lô: <strong className="font-mono text-[var(--text)]">{inp.lotCode}</strong>
                          </span>
                          <span>
                            NCC: <strong className="text-[var(--text)]">{inp.supplierName}</strong>
                          </span>
                          <span>
                            Chứng từ: <strong className="font-mono">{inp.poCode}</strong>
                          </span>
                          {inp.expiryDate && <span>HSD lô: {formatDate(inp.expiryDate)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );

              const stepF1 = (
                <div
                  key="step-f1"
                  className="relative pl-6 pb-4 border-l-2 border-slate-200 dark:border-slate-700"
                >
                  <span className="absolute -left-[9px] top-0.5 w-4 h-4 rounded-full bg-sky-600 text-white text-[10px] font-bold flex items-center justify-center">
                    F1
                  </span>
                  <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)] mb-2">
                    Bước 2 · Mẻ chế biến tại Bếp trung tâm
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[var(--heading-color)]">
                        {traceContext.batch.code}
                      </span>
                      <StatusPill
                        label={STATUS_LABEL[traceContext.batch.status]}
                        tone={STATUS_TONE[traceContext.batch.status]}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--muted)] pt-1">
                      <div>
                        Thành phẩm:{" "}
                        <strong className="text-[var(--text)]">{traceContext.outputIng?.name}</strong>
                      </div>
                      <div>
                        Sản lượng:{" "}
                        <strong className="text-[var(--text)] tabular-nums">
                          {formatNumber(
                            traceContext.batch.actualQuantity ?? traceContext.batch.plannedQuantity,
                          )}{" "}
                          {traceContext.batch.unit}
                        </strong>
                      </div>
                      {traceContext.outputLot && (
                        <div>
                          Lô {traceContext.outputLot.code} ·{" "}
                          {traceContext.outputLot.quality === "PASS" ? "Đạt" : "Cách ly"}
                        </div>
                      )}
                      <div>
                        Người nấu:{" "}
                        <strong className="text-[var(--text)]">{traceContext.batch.operator}</strong>
                      </div>
                      <div>
                        Kiểm duyệt QC:{" "}
                        <strong className="text-[var(--text)]">
                          {traceContext.batch.approver || "Chưa duyệt"}
                        </strong>
                      </div>
                      <div>
                        HSD sau nấu:{" "}
                        <strong className="text-[var(--text)]">
                          {traceContext.batch.expiryDate ? formatDate(traceContext.batch.expiryDate) : "—"}
                        </strong>
                      </div>
                      <div>
                        Còn tại bếp:{" "}
                        <strong className="text-sky-600 tabular-nums">
                          {formatNumber(traceContext.metrics?.remainingKitchen ?? 0)}{" "}
                          {traceContext.batch.unit}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              );

              const stepDist = (
                <div
                  key="step-dist"
                  className="relative pl-6 pb-4 border-l-2 border-slate-200 dark:border-slate-700"
                >
                  <span className="absolute -left-[9px] top-0.5 w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center">
                    CN
                  </span>
                  <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)] mb-2">
                    Bước 3 · Phân phối về Chi nhánh ({traceContext.step3Dists.length} điểm)
                  </div>
                  {traceContext.step3Dists.length === 0 ? (
                    <div className="text-xs text-[var(--muted)] italic">
                      Chưa ghi nhận phiếu xuất kho cho lựa chọn chi nhánh này.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {traceContext.step3Dists.map((d) => {
                        const store = getStore(data, d.storeId);
                        return (
                          <div
                            key={d.id}
                            className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5 text-xs flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="font-semibold text-[var(--text)]">
                                {store?.code ?? d.storeId} · {store?.name}
                              </div>
                              <div className="text-[11px] text-[var(--muted)] mt-0.5">
                                Phiếu: <span className="font-mono">{d.transferCode}</span> · {d.distributedAt}
                              </div>
                            </div>
                            <div className="text-right tabular-nums">
                              <div className="font-semibold text-[var(--text)]">
                                Đã nhận {d.receivedQuantity === null ? "—" : formatNumber(d.receivedQuantity)}{" "}
                                / {formatNumber(d.allocatedQuantity)} {d.unit}
                              </div>
                              <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                                {d.status} · Tồn tại quầy: {d.remainingCounterQuantity ?? "—"} {d.unit}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );

              const stepMenu = (
                <div key="step-menu" className="relative pl-6">
                  <span className="absolute -left-[9px] top-0.5 w-4 h-4 rounded-full bg-violet-600 text-white text-[9px] font-bold flex items-center justify-center">
                    SP
                  </span>
                  <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)] mb-2">
                    Bước 4 · Món thành phẩm sử dụng trên Menu ({traceContext.step4Products.length} công thức)
                  </div>
                  {traceContext.step4Products.length === 0 ? (
                    <div className="text-xs text-[var(--muted)] italic">
                      Chưa liên kết món thành phẩm nào trực tiếp từ bán thành phẩm này.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {traceContext.step4Products.map((prod) => (
                        <div
                          key={prod.recipeId}
                          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                        >
                          <div className="font-semibold text-[var(--text)] truncate">
                            {prod.productName} ({prod.size})
                          </div>
                          <div className="text-[11px] text-[var(--muted)] mt-0.5">
                            {prod.productCode} · Định mức {formatNumber(prod.usageQty)} {prod.usageUnit}/ly
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );

              return (
                <div className="pt-1">
                  {traceDirection === "forward"
                    ? [stepF0, stepF1, stepDist, stepMenu]
                    : [stepMenu, stepDist, stepF1, stepF0]}
                </div>
              );
            })()}
          </div>
        )}
      </DetailModal>
    </div>
  );
}

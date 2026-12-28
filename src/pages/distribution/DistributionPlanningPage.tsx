import { ShortageInbox } from "./ShortageInbox";
import DatePicker from "../../components/common/DatePicker";
import PageFilter, { PageFilterField } from "../../components/common/PageFilter";
import IngredientSearch from "../../components/common/IngredientSearch";
import RowActions from "../../components/common/RowActions";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useCallback, useMemo, useState, type FormEvent } from "react";
import { useToast } from "../../components/common/useToast";
import {
  ConfirmInline,
  EmptyState,
  InfoTip,
  KpiStrip,
  ScopeBadge,
  SegmentedControl,
  DetailModal,
  StatusPill,
  usePageUiState,
  type PillTone,
} from "../../components/shared/ui-kit";
import { useInventoryQuery, InventoryError } from "../inventory/inventory-ui";
import { stockError } from "../inventory/stock-api";
import { documentCode, validQty, purchaseRights } from "../purchases/purchase-api";
import { vietnamToday as getTodayISO } from "../reports/report-api";
import {
  getStore,
  getIngredient,
  saveFlow,
  transition,
  useFlowAction,
  positive,
  transferLabels,
  type DistributionPlan,
  type AllocationStatus,
} from "../inventory/workflow-api";
import {
  relativeDateISO,
  loadPlanning,
  loadHistory,
  cellKey,
  ratioLabel,
  type TemporaryPlanOverride,
} from "./planning-api";
import { formatDate, formatNumber as numberLabel } from "../shared/formatters";
const formatNumber = (n: number) => numberLabel(n, 3);
type DistributionHistoryItem = { actionType: AllocationStatus };
type HistoryRow = Awaited<ReturnType<typeof loadHistory>>[number];
type Shift = string;

type PlanningTab = "matrix" | "hierarchy" | "history" | "shifts";
type HorizonDays = 1 | 7;

const ACTION_LABEL = transferLabels;
const ACTION_TONE: Record<AllocationStatus, PillTone> = {
  draft: "neutral",
  "pending-dispatch": "warning",
  "in-transit": "info",
  received: "success",
  discrepancy: "danger",
};

const PLAN_STATUS_LABEL: Record<DistributionPlan["status"], string> = {
  draft: "Bản nháp",
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
};

const PLAN_STATUS_TONE: Record<DistributionPlan["status"], PillTone> = {
  draft: "neutral",
  pending: "warning",
  approved: "success",
};

export default function DistributionPlanningPage() {
  const toast = useToast();
  const { actor, read } = purchaseRights();
  const canManagePlans = read && (actor?.role === "ADMIN" || actor?.role === "BRANCH_MANAGER");

  const today = getTodayISO();

  const [ui, setUi] = usePageUiState<{
    branch: string;
    tab: PlanningTab;
    ingredientId: string;
    horizon: HorizonDays;
    selectedDate: string;
    dayOffset?: number; // Existing saved planning windows
    historyActionFilter: "all" | DistributionHistoryItem["actionType"];
  }>("mw_ui_planning_api", {
    branch: "ALL",
    tab: "matrix",
    ingredientId: "",
    horizon: 7,
    selectedDate: "",
    historyActionFilter: "all",
  });

  const [historyDetail, setHistoryDetail] = useState<HistoryRow | null>(null);
  const selectedDate = ui.selectedDate || relativeDateISO(ui.dayOffset ?? 0, today);
  const horizonDays: HorizonDays = ui.horizon === 1 ? 1 : 7;
  const rangeFrom = horizonDays === 1 ? selectedDate : relativeDateISO(-3, selectedDate);
  const rangeTo = horizonDays === 1 ? selectedDate : relativeDateISO(3, selectedDate);
  const query = useInventoryQuery(
    useCallback(
      () => loadPlanning(rangeFrom, rangeTo, ui.tab === "hierarchy"),
      [rangeFrom, rangeTo, ui.tab],
    ),
    stockError,
  );
  const history = useInventoryQuery(loadHistory, stockError);
  const data = query.data ?? {
    stores: [],
    ingredients: [],
    masterFixedPlans: [],
    temporaryOverrides: [],
    plans: [],
    matrix: new Map(),
    recipes: [],
    products: [],
  };
  const branchScope = actor?.role === "BRANCH_MANAGER" && data.stores.length === 1 ? data.stores[0].id : null;
  const activeBranch = branchScope ?? (data.stores.some((s) => s.id === ui.branch) ? ui.branch : "ALL");
  const defaultStore = activeBranch === "ALL" ? (data.stores[0]?.id ?? "") : activeBranch;
  const canEditPlans = read && !!defaultStore && data.ingredients.some((i) => i.isActive);

  // Popover selected cell
  const [selectedCell, setSelectedCell] = useState<{
    storeId: string;
    dateISO: string;
    ingredientId: string;
  } | null>(null);

  // Drawers
  const [tempDrawerOpen, setTempDrawerOpen] = useState(false);
  const [fixedDrawerOpen, setFixedDrawerOpen] = useState(false);
  const [shiftPlanDrawerOpen, setShiftPlanDrawerOpen] = useState(false);

  // Temp override form
  const [tempForm, setTempForm] = useState({
    storeId: "",
    ingredientId: "",
    extraCups: "0",
    extraQuantity: "",
    preset: "3d" as "1d" | "3d" | "7d" | "custom",
    startDate: relativeDateISO(1, today),
    endDate: relativeDateISO(3, today),
    reason: "",
  });

  // Fixed plan edit/create form
  const [fixedForm, setFixedForm] = useState({
    storeId: "",
    ingredientId: "",
    fixedCupsPerDay: "0",
    fixedQuantity: "",
    lockVersion: null as number | null,
  });

  // Per-shift plan form (preserving existing plan flow cleanly)
  const [shiftForm, setShiftForm] = useState({
    storeId: "",
    date: today,
    shift: "Ca sáng" as Shift,
    expectedCups: "0",
    ingredientId: "",
    quantity: "",
    note: "",
  });

  const plannedIngredients = data.ingredients.filter((i) => i.isActive);

  const activeIngredientId = plannedIngredients.some((i) => i.id === ui.ingredientId)
    ? ui.ingredientId
    : (plannedIngredients[0]?.id ?? "");

  const activeIngredient = getIngredient(data, activeIngredientId);

  function selectDate(next: string) {
    setSelectedCell(null);
    setUi((p) => ({ ...p, selectedDate: next === today ? "" : next, dayOffset: 0 }));
  }

  const visibleDays = useMemo(() => {
    const offsets = horizonDays === 1 ? [0] : [-3, -2, -1, 0, 1, 2, 3];
    return offsets.map((offset) => {
      const iso = relativeDateISO(offset, selectedDate);
      const dt = new Date(`${iso}T00:00:00Z`);
      const weekday = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][dt.getUTCDay()];
      return {
        iso,
        shortLabel: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
        weekday,
        isToday: iso === today,
      };
    });
  }, [horizonDays, selectedDate, today]);

  // Helper: Resolve fixed plan + active temp overrides for a store, ingredient, date
  function getCellData(storeId: string, ingredientId: string, dateISO: string) {
    const fixed = data.masterFixedPlans.find((m) => m.storeId === storeId && m.ingredientId === ingredientId);
    const activeOverrides = data.temporaryOverrides.filter(
      (ov) =>
        ov.storeId === storeId &&
        ov.ingredientId === ingredientId &&
        ov.status === "active" &&
        ov.startDate <= dateISO &&
        dateISO <= ov.endDate,
    );
    const row = data.matrix.get(cellKey(storeId, ingredientId, dateISO));
    const fixedQty = Number(row?.fixedQuantity ?? 0);
    const extraQty = Number(row?.extraQuantity ?? 0);
    return {
      fixed,
      fixedQty,
      extraQty,
      totalQty: Number(row?.totalQuantity ?? 0),
      activeOverrides,
    };
  }

  // Matrix rows (stores with fixed plans, active overrides, or matching branch filter)
  const matrixStores = useMemo(
    () => data.stores.filter((s) => activeBranch === "ALL" || s.id === activeBranch),
    [data.stores, activeBranch],
  );

  // Daily central totals for bottom summary row
  const centralDailyTotals = useMemo(() => {
    return visibleDays.map((day) => {
      let fixedSum = 0;
      let tempSum = 0;
      for (const store of matrixStores) {
        const cell = getCellData(store.id, activeIngredientId, day.iso);
        fixedSum += cell.fixedQty;
        tempSum += cell.extraQty;
      }
      return {
        dateISO: day.iso,
        fixedSum,
        tempSum,
        totalSum: fixedSum + tempSum,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    visibleDays,
    matrixStores,
    activeIngredientId,
    data.masterFixedPlans,
    data.temporaryOverrides,
    data.matrix,
  ]);

  // The summary follows the first date in the visible planning window.
  const dayStats = useMemo(() => {
    let fixed = 0;
    let extra = 0;
    let activeOverrideCount = 0;
    for (const store of matrixStores) {
      const cell = getCellData(store.id, activeIngredientId, selectedDate);
      fixed += cell.fixedQty;
      extra += cell.extraQty;
      activeOverrideCount += cell.activeOverrides.length;
    }
    return {
      fixed,
      extra,
      total: fixed + extra,
      activeOverrideCount,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    matrixStores,
    activeIngredientId,
    selectedDate,
    data.masterFixedPlans,
    data.temporaryOverrides,
    data.matrix,
  ]);

  // Open Temp Override Drawer with smart defaults
  function openTempOverrideDrawer(prefill?: { storeId?: string; ingredientId?: string; startDate?: string }) {
    const targetStore = prefill?.storeId ?? defaultStore;
    const targetIng = prefill?.ingredientId ?? activeIngredientId;

    const start = prefill?.startDate ?? relativeDateISO(1, today);
    const end = relativeDateISO(2, start);

    setTempForm({
      storeId: targetStore,
      ingredientId: targetIng,
      extraCups: "0",
      extraQuantity: "",
      preset: "3d",
      startDate: start,
      endDate: end,
      reason: "",
    });
    setTempDrawerOpen(true);
  }

  function applyTempPreset(preset: "1d" | "3d" | "7d" | "custom") {
    const start = relativeDateISO(1, today);
    const days = preset === "1d" ? 1 : preset === "3d" ? 3 : 7;
    const end = preset === "custom" ? tempForm.endDate : relativeDateISO(days - 1, start);
    setTempForm((cur) => ({
      ...cur,
      preset,
      startDate: preset === "custom" ? cur.startDate : start,
      endDate: end,
    }));
  }

  const [planCode, setPlanCode] = useState("");
  const { busy, run } = useFlowAction(query.reload, () => {
    setTempDrawerOpen(false);
    setFixedDrawerOpen(false);
    setShiftPlanDrawerOpen(false);
  });
  function validTarget(storeId: string, ingredientId: string) {
    return data.stores.some((s) => s.id === storeId) && plannedIngredients.some((i) => i.id === ingredientId);
  }
  function validCups(value: string) {
    return /^\d+$/.test(value) && Number(value) <= 1000000;
  }
  function handleSaveTempOverride(e: FormEvent) {
    e.preventDefault();
    const { storeId, ingredientId, extraCups, extraQuantity, startDate, endDate, reason } = tempForm;
    if (
      !validTarget(storeId, ingredientId) ||
      !validCups(extraCups) ||
      !positive(extraQuantity) ||
      !reason.trim() ||
      !startDate ||
      endDate < startDate
    )
      return toast.error("Kiểm tra kho, nguyên liệu, số lượng, khoảng ngày và lý do.");
    void run(
      () =>
        saveFlow("plan-overrides", {
          warehouseId: storeId,
          inventoryItemId: ingredientId,
          extraCups: Number(extraCups),
          extraQuantity,
          startDate,
          endDate,
          reason,
        }),
      "Đã lưu điều chỉnh tạm thời",
      () => setTempDrawerOpen(false),
    );
  }
  function handlePromoteToFixed(ov: TemporaryPlanOverride) {
    if (!canManagePlans) return;
    void run(() => transition("plan-overrides", ov, "promote"), "Đã chuyển thành định mức cố định");
  }
  function handleExpireOverride(ov: TemporaryPlanOverride) {
    if (!canManagePlans) return;
    void run(() => transition("plan-overrides", ov, "expire"), "Đã kết thúc điều chỉnh");
  }
  function editFixed(storeId: string, ingredientId: string) {
    const row = data.masterFixedPlans.find((f) => f.storeId === storeId && f.ingredientId === ingredientId);
    setFixedForm({
      storeId,
      ingredientId,
      fixedQuantity: String(row?.fixedQuantity ?? ""),
      fixedCupsPerDay: String(row?.fixedCupsPerDay ?? 0),
      lockVersion: row?.lockVersion ?? null,
    });
  }
  function handleSaveFixedPlan(e: FormEvent) {
    e.preventDefault();
    if (!canManagePlans) return;
    const { storeId, ingredientId, fixedCupsPerDay, fixedQuantity, lockVersion } = fixedForm;
    if (!validTarget(storeId, ingredientId) || !validCups(fixedCupsPerDay) || !validQty(fixedQuantity))
      return toast.error("Kiểm tra kho, nguyên liệu và định mức.");
    void run(
      () =>
        saveFlow(
          "fixed-plans",
          {
            warehouseId: storeId,
            inventoryItemId: ingredientId,
            fixedCupsPerDay: Number(fixedCupsPerDay),
            fixedQuantity,
            lockVersion,
          },
          "PUT",
        ),
      "Đã lưu định mức cố định",
      () => setFixedDrawerOpen(false),
    );
  }
  function handleCreateShiftPlan(e: FormEvent) {
    e.preventDefault();
    const { storeId, ingredientId, date, shift, expectedCups, quantity, note } = shiftForm;
    if (!validTarget(storeId, ingredientId) || !validCups(expectedCups) || !positive(quantity) || !date)
      return toast.error("Kiểm tra kho, ngày, nguyên liệu và số lượng.");
    void run(
      () =>
        saveFlow("plans", {
          code: planCode,
          warehouseId: storeId,
          date,
          shift,
          expectedCups: Number(expectedCups),
          lines: [{ inventoryItemId: ingredientId, quantity }],
          note,
        }),
      "Đã lưu kế hoạch ca",
      () => setShiftPlanDrawerOpen(false),
    );
  }
  function handleSendPlanForApproval(plan: DistributionPlan) {
    void run(() => transition("plans", plan, "submit"), "Đã gửi duyệt");
  }
  function handleApproveShiftPlan(plan: DistributionPlan) {
    if (!canManagePlans || plan.createdBy === actor?.id || busy) return;
    const lines = plan.lines.map(line => ({ id: line.id, approvedQuantity: String(line.quantity) }));
    if (!lines.every(line => validQty(line.approvedQuantity))) return toast.error("Số lượng đề xuất không hợp lệ.");
    void run(() => transition("plans", plan, "approve", { lines }), "Đã phê duyệt kế hoạch");
  }

  // History filtering + CSV export
  const filteredHistory = useMemo(() => {
    return (history.data ?? []).filter((item) => {
      if (activeBranch !== "ALL" && item.storeId !== activeBranch) return false;
      if (ui.historyActionFilter !== "all" && item.actionType !== ui.historyActionFilter) {
        return false;
      }
      return true;
    });
  }, [history.data, activeBranch, ui.historyActionFilter]);

  function exportHistoryCsv() {
    const header =
      "Ngay,Ma phieu,Kho nhan,Nguyen lieu,De xuat,Thuc nhan,Thuc cap,Don vi,Trang thai,Nguoi giao,Ghi chu";
    const lines = filteredHistory.map((h) => {
      const ing = getIngredient(data, h.ingredientId);
      const esc = (s: string) =>
        `"${String(s)
          .replace(/^\s*[=+@-]/, "'$&")
          .replace(/"/g, '""')}"`;
      return [
        h.date,
        esc(h.ticketCode),
        esc(getStore(data, h.storeId)?.name ?? h.storeId),
        esc(ing?.name ?? h.ingredientId),
        h.proposed,
        h.received ?? "",
        h.totalDispatched,
        esc(h.unit),
        esc(ACTION_LABEL[h.actionType]),
        esc(h.actor),
        esc(h.note),
      ].join(",");
    });
    const blob = new Blob(["\uFEFF" + [header, ...lines].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lich-su-phan-phoi-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Đã xuất file CSV Lịch sử phân phối & biến động.");
  }

  const selectedCellDetail = useMemo(() => {
    if (!selectedCell) return null;
    const cell = getCellData(selectedCell.storeId, selectedCell.ingredientId, selectedCell.dateISO);
    const store = getStore(data, selectedCell.storeId);
    const ing = getIngredient(data, selectedCell.ingredientId);
    return { ...selectedCell, ...cell, store, ing };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCell, data]);

  // Hierarchy data (2 flows: F0 -> F1 -> Dish and F0 -> Dish)
  const f1Ingredients = useMemo(
    () => data.ingredients.filter((ing) => ing.tier === "F1"),
    [data.ingredients],
  );
  const f0DirectIngredients = useMemo(
    () =>
      data.ingredients.filter(
        (ing) =>
          ing.tier === "F0" &&
          data.recipes.some(
            (r) => r.kind === "drink" && r.ingredients.some((l) => l.ingredientId === ing.id),
          ),
      ),
    [data.ingredients, data.recipes],
  );

  return (
    <div>
      <InventoryError message={query.error} retry={query.reload} />
      <InventoryError message={history.error} retry={history.reload} />
      {query.loading && <p role="status">Đang tải dữ liệu…</p>}{" "}
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Kế hoạch chuẩn bị Kho Tổng &amp; Phân phối</h1>
          <p className="page-subtitle">
            Tách biệt định mức chuẩn cố định, điều chỉnh tạm thời theo khoảng ngày và cây phân cấp F0 → F1 →
            Món.
          </p>
        </div>

        <div className="page-header-actions flex-wrap">
          {read && actor?.role !== "POS_STAFF" && <ShortageInbox ingredients={data.ingredients} />}
          {canEditPlans && (
            <>
              {canManagePlans && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    editFixed(defaultStore, activeIngredientId);
                    setFixedDrawerOpen(true);
                  }}
                >
                  Đặt định mức cố định
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={() => openTempOverrideDrawer()}>
                + Báo thiếu / Thêm tạm thời
              </button>
            </>
          )}
        </div>
      </div>
      {/* Scope Bar */}
      <PageFilter label="Phạm vi dữ liệu">
        <ScopeBadge
          branchScope={branchScope}
          value={activeBranch}
          onChange={(next) => {
            setSelectedCell(null);
            setUi((p) => ({ ...p, branch: next }));
          }}
          stores={data.stores}
          allLabel="Toàn chuỗi (Kho Tổng)"
          info={<InfoTip
              title="Quy tắc 2 lớp: Cố định & Tạm thời"
          summary="Kế hoạch cố định là định mức ngày gốc tại Kho Tổng. Khi chi nhánh báo thiếu đột xuất, lượng tăng tạm thời chỉ cộng trong khoảng ngày hiệu lực và tự hết hạn — không làm lệch kế hoạch các tuần tiếp theo trừ khi được chọn Biến thành cố định."
          />}
        />
      </PageFilter>

      {/* Stat Cards (app.css .stat-card) */}
      <KpiStrip
        items={[
          {
            key: "fixed",
            label: `Cố định/ngày (${activeIngredient?.code ?? ""})`,
            value: `${formatNumber(dayStats.fixed)} ${activeIngredient?.baseUnit ?? ""}`,
            subLabel: "Định mức nền toàn phạm vi",
            icon: "grid",
            tone: "primary",
          },
          {
            key: "temp",
            label: selectedDate === today ? "Tăng tạm thời hôm nay" : "Tăng tạm thời",
            value: `+${formatNumber(dayStats.extra)} ${activeIngredient?.baseUnit ?? ""}`,
            subLabel: `${dayStats.activeOverrideCount} phiếu đang hiệu lực`,
            icon: "clock",
            tone: dayStats.activeOverrideCount > 0 ? "info" : "primary",
            valueTone: dayStats.extra > 0 ? "warning" : "default",
          },
          {
            key: "total",
            label: "Tổng Kho Tổng chuẩn bị",
            value: `${formatNumber(dayStats.total)} ${activeIngredient?.baseUnit ?? ""}`,
            subLabel: "Đã gộp cố định + tạm thời",
            icon: "truck",
            tone: "success",
            valueTone: "success",
          },
          {
            key: "history",
            label: "Lịch sử phân phối",
            value: history.data ? String(filteredHistory.length) : "—",
            subLabel: "Nhật ký phân phối",
            icon: "clipboard",
            tone: "purple",
          },
        ]}
      />
      {/* Top Navigation SegmentedControl */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <SegmentedControl<PlanningTab>
          value={ui.tab}
          onChange={(next) => setUi((p) => ({ ...p, tab: next }))}
          options={[
            { value: "matrix", label: "Ma trận Cố định & Tạm thời" },
            { value: "hierarchy", label: "Phân cấp NL (F0→F1→Món)" },
            {
              value: "history",
              label: "Lịch sử phân phối",
              badge: history.data ? filteredHistory.length : undefined,
            },
            {
              value: "shifts",
              label: "Kế hoạch theo ca",
              badge: data.plans.length,
            },
          ]}
        />
      </div>
      {/* TAB 1: CALENDAR-GRID MATRIX */}
      {ui.tab === "matrix" && (
        <div className="space-y-3">
          {/* Matrix Controls Bar */}
          <PageFilter className="planning-filters" label="Bộ lọc kế hoạch phân phối">
            <PageFilterField label="Nguyên liệu">
              <IngredientSearch
                value={activeIngredientId}
                onChange={(next) => {
                  setSelectedCell(null);
                  setUi((p) => ({ ...p, ingredientId: next }));
                }}
                options={plannedIngredients.map((ing) => ({
                  value: ing.id,
                  label: `${ing.code} · ${ing.name} (${ing.tier ?? "F0"})`,
                }))}
              />
            </PageFilterField>
            <PageFilterField label="Ngày kế hoạch" htmlFor="planning-date">
              <DatePicker
                id="planning-date"
                value={selectedDate}
                onChange={(event) => {
                  if (event.target.value) selectDate(event.target.value);
                }}
              />
            </PageFilterField>
            <PageFilterField label="Khoảng ngày">
              <SegmentedControl<"1" | "7">
                ariaLabel="Khoảng ngày"
                value={String(horizonDays) as "1" | "7"}
                onChange={(next) => {
                  setSelectedCell(null);
                  setUi((p) => ({ ...p, horizon: Number(next) as HorizonDays }));
                }}
                options={[
                  { value: "1", label: "Hôm nay" },
                  { value: "7", label: "7 ngày" },
                ]}
              />
            </PageFilterField>
          </PageFilter>

          {/* Selected Cell Interactive Action Bar / Popover */}
          {selectedCellDetail && (
            <div className="card p-3.5 border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/20 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[var(--heading-color)]">
                    {selectedCellDetail.store?.code} · {selectedCellDetail.store?.name}
                  </span>
                  <span className="text-[var(--muted)]">•</span>
                  <span className="font-medium">Ngày {formatDate(selectedCellDetail.dateISO)}</span>
                  <span className="text-[var(--muted)]">•</span>
                  <span>
                    Cố định gốc:{" "}
                    <strong className="tabular-nums">
                      {formatNumber(selectedCellDetail.fixedQty)} {selectedCellDetail.ing?.baseUnit}
                    </strong>
                    {selectedCellDetail.fixed && (
                      <span className="text-[var(--muted)]">
                        {" "}
                        ({selectedCellDetail.fixed.fixedCupsPerDay} ly ·{" "}
                        {selectedCellDetail.fixed.ratioPerCupLabel})
                      </span>
                    )}
                  </span>
                </div>
                {selectedCellDetail.activeOverrides.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 text-sky-700 dark:text-sky-300">
                    {selectedCellDetail.activeOverrides.map((ov) => (
                      <span key={ov.id} className="inline-flex flex-wrap items-center gap-2">
                        <span>
                          Tạm thời:{" "}
                          <strong className="tabular-nums">
                            +{formatNumber(ov.extraQuantity)} {ov.unit}
                          </strong>{" "}
                          ({formatDate(ov.startDate)} → {formatDate(ov.endDate)}) · Lý do: “{ov.reason}”
                        </span>
                        {canManagePlans && (
                          <ConfirmInline
                            triggerLabel="Biến thành cố định"
                            confirmText={`Cộng +${formatNumber(ov.extraQuantity)} vào định mức ngày?`}
                            tone="primary"
                            onConfirm={() => handlePromoteToFixed(ov)}
                          />
                        )}
                        {canManagePlans && (
                          <ConfirmInline
                            triggerLabel="Kết thúc sớm"
                            confirmText="Hủy phần tăng tạm thời?"
                            onConfirm={() => handleExpireOverride(ov)}
                          />
                        )}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-[var(--muted)]">
                    Không có điều chỉnh tạm thời trong ngày này — áp dụng đúng kế hoạch cố định gốc.
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {canEditPlans && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      openTempOverrideDrawer({
                        storeId: selectedCellDetail.storeId,
                        ingredientId: selectedCellDetail.ingredientId,
                        startDate: selectedCellDetail.dateISO,
                      })
                    }
                  >
                    + Thêm tạm thời ngày này
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedCell(null)}
                >
                  Đóng
                </button>
              </div>
            </div>
          )}

          {/* Matrix Table */}
          <div className="card p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="data-table text-xs">
                <thead>
                  <tr>
                    <th className="min-w-[200px] sticky left-0 bg-[var(--surface)] z-10">
                      Chi nhánh &amp; Định mức gốc
                    </th>
                    {visibleDays.map((day) => (
                      <th
                        key={day.iso}
                        className={`text-center min-w-[104px] ${
                          day.isToday ? "bg-sky-50/70 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300" : ""
                        }`}
                      >
                        <div className="font-semibold">
                          {day.weekday} · {day.shortLabel}
                        </div>
                        {day.isToday && <div className="text-[10px] font-normal">Hôm nay</div>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrixStores.map((store) => {
                    const fixed = data.masterFixedPlans.find(
                      (m) => m.storeId === store.id && m.ingredientId === activeIngredientId,
                    );
                    return (
                      <tr key={store.id}>
                        <td className="sticky left-0 bg-[var(--surface)] z-10 border-r border-[var(--border)]">
                          <div className="font-semibold text-[var(--text)]">
                            {store.code} · {store.name}
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {fixed
                              ? `Cố định: ${formatNumber(fixed.fixedQuantity)} ${fixed.unit} (${fixed.fixedCupsPerDay} ly)`
                              : "Chưa đặt định mức cố định"}
                          </div>
                        </td>
                        {visibleDays.map((day) => {
                          const cell = getCellData(store.id, activeIngredientId, day.iso);
                          const isSelected =
                            selectedCell?.storeId === store.id &&
                            selectedCell?.dateISO === day.iso &&
                            selectedCell?.ingredientId === activeIngredientId;
                          const hasTemp = cell.extraQty > 0;
                          return (
                            <td
                              key={day.iso}
                              className={`text-center p-1.5 cursor-pointer transition-colors ${
                                isSelected
                                  ? "ring-2 ring-inset ring-sky-500 bg-sky-50 dark:bg-sky-950/40"
                                  : hasTemp
                                    ? "bg-sky-50/50 dark:bg-sky-950/20 hover:bg-sky-100/60"
                                    : "hover:bg-[var(--background)]"
                              }`}
                              onClick={() =>
                                setSelectedCell({
                                  storeId: store.id,
                                  dateISO: day.iso,
                                  ingredientId: activeIngredientId,
                                })
                              }
                            >
                              <div className="font-semibold tabular-nums text-[var(--text)]">
                                {formatNumber(cell.totalQty)}
                              </div>
                              {hasTemp ? (
                                <div className="text-[10px] font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                                  +{formatNumber(cell.extraQty)} (tạm)
                                </div>
                              ) : (
                                <div className="text-[10px] text-[var(--muted)]">cố định</div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}

                  {/* Central Kitchen Summary Row */}
                  <tr className="bg-[var(--background)] font-semibold border-t-2 border-[var(--border)]">
                    <td className="sticky left-0 bg-[var(--background)] z-10 border-r border-[var(--border)]">
                      <div className="text-[var(--heading-color)]">TỔNG KHO TỔNG CHUẨN BỊ</div>
                      <div className="text-[11px] font-normal text-[var(--muted)]">
                        Đơn vị: {activeIngredient?.baseUnit ?? "ml"} (Cố định + Tạm thời)
                      </div>
                    </td>
                    {centralDailyTotals.map((col) => (
                      <td key={col.dateISO} className="text-center tabular-nums text-[var(--heading-color)]">
                        <div>{formatNumber(col.totalSum)}</div>
                        {col.tempSum > 0 && (
                          <div className="text-[10px] text-sky-600 dark:text-sky-400">
                            (gồm +{formatNumber(col.tempSum)})
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {/* TAB 2: TWO-STREAM INGREDIENT HIERARCHY (F0 -> F1 -> Món & F0 -> Món) */}
      {ui.tab === "hierarchy" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Stream 1: F0 -> F1 -> Món */}
          <section className="card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--heading-color)]">
                  Luồng 1 · Nguyên liệu thô F0 → Bán thành phẩm F1 → Món
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Ví dụ chuẩn: Trà + Sữa (F0) → Cốt trà sữa (F1) → Hồng trà sữa / Lục trà kem cheese (Món)
                </p>
              </div>
              <StatusPill label={`${f1Ingredients.length} bán TP F1`} tone="info" />
            </div>

            <div className="space-y-3">
              {f1Ingredients.map((f1) => {
                const prepRec = data.recipes.find((r) => r.kind === "prep" && r.outputIngredientId === f1.id);
                const linkedDrinks = data.recipes.filter(
                  (r) =>
                    r.kind === "drink" &&
                    r.status === "approved" &&
                    r.ingredients.some((l) => l.ingredientId === f1.id),
                );
                return (
                  <div
                    key={f1.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center text-xs">
                      {/* F0 */}
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                        <div className="text-[10px] font-bold uppercase text-[var(--muted)]">
                          F0 · Kho Tổng
                        </div>
                        {(f1.parentF0Items ?? []).length === 0 ? (
                          <div className="text-[var(--muted)] mt-0.5">Theo công thức mẻ</div>
                        ) : (
                          (f1.parentF0Items ?? []).map((p) => {
                            const f0Ing = getIngredient(data, p.ingredientId);
                            return (
                              <div key={p.ingredientId} className="mt-0.5 font-medium text-[var(--text)]">
                                {f0Ing?.name ?? p.ingredientId}{" "}
                                <span className="text-[var(--muted)] tabular-nums">
                                  ({formatNumber(p.quantityPerBatch)} {p.unit})
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* F1 */}
                      <div className="rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/30 p-2">
                        <div className="text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">
                          F1 · Bếp trung tâm
                        </div>
                        <div className="font-semibold text-[var(--heading-color)] mt-0.5">{f1.name}</div>
                        {prepRec && (
                          <div className="text-[11px] text-[var(--muted)] tabular-nums">
                            1 mẻ thu {formatNumber(prepRec.yieldQuantity)} {prepRec.yieldUnit}
                          </div>
                        )}
                      </div>

                      {/* Dishes */}
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                        <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                          Món bán tại quầy ({linkedDrinks.length})
                        </div>
                        {linkedDrinks.slice(0, 3).map((rec) => {
                          const prod = data.products.find((p) => p.id === rec.productId);
                          const usage = rec.ingredients.find((l) => l.ingredientId === f1.id);
                          return (
                            <div key={rec.id} className="mt-0.5 text-[11px] text-[var(--text)] truncate">
                              • {prod?.name ?? rec.code} ({rec.size}):{" "}
                              <strong className="tabular-nums">
                                {formatNumber(usage?.quantity ?? 0)} {usage?.unit}
                              </strong>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Stream 2: F0 -> Món trực tiếp */}
          <section className="card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--heading-color)]">
                  Luồng 2 · Nguyên liệu F0 → Món trực tiếp (Không qua F1)
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Ví dụ chuẩn: Thạch đào ăn liền / Syrup đào / Ly nhựa (F0) xuất thẳng về quầy chi nhánh
                </p>
              </div>
              <StatusPill label={`${f0DirectIngredients.length} mặt hàng`} tone="success" />
            </div>

            <div className="space-y-3">
              {f0DirectIngredients.map((f0) => {
                const linkedDrinks = data.recipes.filter(
                  (r) => r.kind === "drink" && r.ingredients.some((l) => l.ingredientId === f0.id),
                );
                return (
                  <div
                    key={f0.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center text-xs">
                      <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-2.5">
                        <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                          F0 · Xuất thẳng Kho Tổng → Quầy
                        </div>
                        <div className="font-semibold text-[var(--heading-color)] mt-0.5">
                          {f0.code} · {f0.name}
                        </div>
                        <div className="text-[11px] text-[var(--muted)] mt-0.5">{f0.thresholdRuleText}</div>
                      </div>

                      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
                        <div className="text-[10px] font-bold uppercase text-[var(--muted)]">
                          Món sử dụng trực tiếp ({linkedDrinks.length})
                        </div>
                        {linkedDrinks.length === 0 ? (
                          <div className="text-[11px] text-[var(--muted)] mt-0.5">
                            Dùng chung theo bộ phận đóng gói / quầy pha chế
                          </div>
                        ) : (
                          linkedDrinks.slice(0, 4).map((rec) => {
                            const prod = data.products.find((p) => p.id === rec.productId);
                            const usage = rec.ingredients.find((l) => l.ingredientId === f0.id);
                            return (
                              <div key={rec.id} className="mt-0.5 text-[11px] text-[var(--text)] truncate">
                                • {prod?.name ?? rec.code} ({rec.size}):{" "}
                                <strong className="tabular-nums">
                                  {formatNumber(usage?.quantity ?? 0)} {usage?.unit}/ly
                                </strong>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
      {/* TAB 3: DISTRIBUTION & OVERRIDE HISTORY */}
      {ui.tab === "history" && (
        <>
          <PageFilter label="Bộ lọc lịch sử phân phối">
            <PageFilterField label="Loại biến động" wide>
              <SegmentedControl<"all" | DistributionHistoryItem["actionType"]>
                ariaLabel="Loại biến động"
                value={ui.historyActionFilter}
                onChange={(next) => setUi((p) => ({ ...p, historyActionFilter: next }))}
                options={[
                  { value: "all", label: "Tất cả" },
                  { value: "in-transit", label: "Đang giao" },
                  { value: "received", label: "Đã nhận" },
                  { value: "discrepancy", label: "Chênh lệch" },
                ]}
              />
            </PageFilterField>
            <div className="page-filter-actions">
              <button
              type="button"
              className="btn btn-secondary"
              onClick={exportHistoryCsv}
              disabled={!filteredHistory.length}
            >
              Xuất CSV lịch sử
            </button>
            </div>
          </PageFilter>
          <section className="card p-0 overflow-hidden">
          {filteredHistory.length === 0 ? (
            <EmptyState
              title={
                history.loading
                  ? "Đang tải lịch sử…"
                  : history.error
                    ? "Không thể tải lịch sử."
                    : "Chưa có lịch sử phân phối phù hợp bộ lọc."
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table text-xs">
                <thead>
                  <tr>
                    <th>Ngày &amp; Phiếu</th>
                    <th>Chi nhánh &amp; Nguyên liệu</th>
                    <th className="text-right">Đề xuất / Thực nhận</th>
                    <th className="text-right">Tổng đã cấp</th>
                    <th>Loại biến động</th>
                    <th className="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.map((item) => {
                    const ing = getIngredient(data, item.ingredientId);
                    const storeName = getStore(data, item.storeId)?.name ?? item.storeId;
                    const ingName = ing?.name ?? item.ingredientId;
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="font-mono font-semibold text-[var(--text)]">{item.ticketCode}</div>
                          <div className="text-[11px] text-[var(--muted)]">{formatDate(item.date)}</div>
                        </td>
                        <td>
                          <div className="font-medium text-[var(--text)]">{storeName}</div>
                          <div className="text-[11px] text-[var(--muted)]">{ingName}</div>
                        </td>
                        <td className="text-right tabular-nums">
                          <div>{formatNumber(item.proposed)} {item.unit}</div>
                          <div className="text-[11px] text-sky-600 dark:text-sky-400">
                            Thực nhận: {item.received === null ? "—" : formatNumber(item.received) + " " + item.unit}
                          </div>
                        </td>
                        <td className="text-right tabular-nums font-bold text-[var(--heading-color)]">
                          {formatNumber(item.totalDispatched)} {item.unit}
                        </td>
                        <td>
                          <StatusPill
                            label={ACTION_LABEL[item.actionType]}
                            tone={ACTION_TONE[item.actionType]}
                          />
                        </td>
                        <td className="text-right">
                          <RowActions
                            label={`Thao tác ${item.ticketCode}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                          >
                            <button
                              type="button"
                              className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)]"
                              onClick={() => setHistoryDetail(item)}
                            >
                              Xem chi tiết
                            </button>
                          </RowActions>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        </>
      )}
      {/* TAB 4: PER-SHIFT DISTRIBUTION PLANS */}
      {ui.tab === "shifts" && (
        <section className="card p-0 overflow-hidden">
          <div className="p-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
            <div className="text-xs text-[var(--muted)]">
              Quản lý đề xuất cấp hàng theo từng ca giao nhận tại chi nhánh
            </div>
            {canEditPlans && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setPlanCode(documentCode("KH"));
                  setShiftForm({
                    storeId: defaultStore,
                    ingredientId: activeIngredientId,
                    date: selectedDate,
                    shift: "Ca sáng",
                    quantity: "",
                    expectedCups: "0",
                    note: "",
                  });
                  setShiftPlanDrawerOpen(true);
                }}
              >
                + Tạo kế hoạch ca
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="data-table text-xs">
              <thead>
                <tr>
                  <th>Mã KH</th>
                  <th>Chi nhánh &amp; Ca</th>
                  <th>Số ly dự kiến</th>
                  <th>Chi tiết nguyên liệu</th>
                  <th>Trạng thái</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {data.plans
                  .filter((p) => activeBranch === "ALL" || p.storeId === activeBranch)
                  .map((plan) => (
                    <tr key={plan.id}>
                      <td className="font-mono font-semibold">{plan.code}</td>
                      <td>
                        <div className="font-semibold">
                          {getStore(data, plan.storeId)?.name ?? plan.storeId}
                        </div>
                        <div className="text-[11px] text-[var(--muted)]">
                          {formatDate(plan.date)} · {plan.shift}
                        </div>
                      </td>
                      <td className="tabular-nums font-medium">{formatNumber(plan.expectedCups)} ly</td>
                      <td>
                        {plan.lines.map((l) => {
                          const ing = getIngredient(data, l.ingredientId);
                          return (
                            <div key={l.id}>
                              {ing?.name ?? l.ingredientId}:{" "}
                              <strong className="tabular-nums">
                                {formatNumber(l.quantity)} {l.unit}
                                {l.approvedQuantity !== null && " · Duyệt " + l.approvedQuantity}
                              </strong>
                            </div>
                          );
                        })}
                        <div className="text-[11px] text-[var(--muted)]">{plan.note}</div>
                      </td>
                      <td>
                        <StatusPill
                          label={PLAN_STATUS_LABEL[plan.status]}
                          tone={PLAN_STATUS_TONE[plan.status]}
                        />
                      </td>
                      <td className="text-right">
                        {plan.status === "draft" && canEditPlans && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleSendPlanForApproval(plan)}
                          >
                            Gửi duyệt
                          </button>
                        )}
                        {plan.status === "pending" && canManagePlans && plan.createdBy !== actor?.id && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleApproveShiftPlan(plan)}
                          >
                            Duyệt cấp
                          </button>
                        )}
                        {plan.status === "approved" && (
                          <span className="text-[11px] text-emerald-600 font-medium">Đã chốt cấp phát</span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {/* DetailModal 1: Report Shortage / Add Temporary Override */}
      <DetailModal
        isOpen={tempDrawerOpen}
        onClose={() => setTempDrawerOpen(false)}
        title="Báo thiếu / Điều chỉnh tăng tạm thời"
        subtitle="Chỉ cộng thêm vào khoảng ngày chọn, tự động quay về kế hoạch cố định khi hết hạn"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setTempDrawerOpen(false)}>
              Hủy
            </button>
            <button type="submit" disabled={busy} form="temp-override-form" className="btn btn-primary">
              Lưu điều chỉnh tạm thời
            </button>
          </div>
        }
      >
        <form id="temp-override-form" onSubmit={handleSaveTempOverride} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="temp-store">
                Chi nhánh *
              </label>
              <select
                id="temp-store"
                className="form-input form-select"
                value={tempForm.storeId}
                disabled={Boolean(branchScope)}
                onChange={(e) => setTempForm((cur) => ({ ...cur, storeId: e.target.value }))}
              >
                {data.stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="temp-ing">
                Nguyên liệu cần thêm *
              </label>
              <select
                id="temp-ing"
                className="form-input form-select"
                value={tempForm.ingredientId}
                onChange={(e) =>
                  setTempForm((cur) => ({
                    ...cur,
                    ingredientId: e.target.value,
                  }))
                }
              >
                {plannedIngredients.map((ing) => (
                  <option key={ing.id} value={ing.id}>
                    {ing.name} ({ing.baseUnit})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="temp-cups">
                Số ly tăng thêm dự kiến
              </label>
              <input
                id="temp-cups"
                type="number"
                min={0}
                className="form-input tabular-nums"
                value={tempForm.extraCups}
                onChange={(e) => {
                  const cups = Number(e.target.value) || 0;
                  const fixed = data.masterFixedPlans.find(
                    (m) => m.storeId === tempForm.storeId && m.ingredientId === tempForm.ingredientId,
                  );
                  const perCup =
                    fixed && fixed.fixedCupsPerDay > 0 ? fixed.fixedQuantity / fixed.fixedCupsPerDay : 0;
                  setTempForm((cur) => ({
                    ...cur,
                    extraCups: e.target.value,
                    extraQuantity: perCup ? String(Number((cups * perCup).toFixed(3))) : cur.extraQuantity,
                  }));
                }}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="temp-qty">
                Lượng thêm ( {getIngredient(data, tempForm.ingredientId)?.baseUnit ?? "ml"} ) *
              </label>
              <input
                id="temp-qty"
                type="number"
                min="0.001"
                step="0.001"
                className="form-input tabular-nums"
                value={tempForm.extraQuantity}
                onChange={(e) =>
                  setTempForm((cur) => ({
                    ...cur,
                    extraQuantity: e.target.value,
                  }))
                }
                required
              />
            </div>
          </div>

          <div>
            <div className="form-label mb-1.5">Thời lượng hiệu lực *</div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {(
                [
                  ["1d", "Ngày mai (1 ngày)"],
                  ["3d", "3 ngày tới"],
                  ["7d", "7 ngày tới"],
                  ["custom", "Tùy chọn ngày"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyTempPreset(key)}
                  className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                    tempForm.preset === key
                      ? "bg-sky-600 text-white border-sky-600 font-medium"
                      : "border-[var(--border)] bg-[var(--background)] text-[var(--text)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-[var(--muted)]" htmlFor="temp-start">
                  Từ ngày
                </label>
                <DatePicker
                  id="temp-start"
                  wrapperClassName="mt-0.5"
                  value={tempForm.startDate}
                  onChange={(e) =>
                    setTempForm((cur) => ({
                      ...cur,
                      preset: "custom",
                      startDate: e.target.value,
                    }))
                  }
                  required
                />
              </div>
              <div>
                <label className="text-[11px] text-[var(--muted)]" htmlFor="temp-end">
                  Đến hết ngày
                </label>
                <DatePicker
                  id="temp-end"
                  min={tempForm.startDate}
                  wrapperClassName="mt-0.5"
                  value={tempForm.endDate}
                  onChange={(e) =>
                    setTempForm((cur) => ({
                      ...cur,
                      preset: "custom",
                      endDate: e.target.value,
                    }))
                  }
                  required
                />
              </div>
            </div>
          </div>

          <div>
            <label className="form-label" htmlFor="temp-reason">
              Lý do điều chỉnh *
            </label>
            <input
              id="temp-reason"
              className="form-input"
              placeholder="Ví dụ: Cuối tuần nắng nóng lượng khách tăng, hôm nay quầy báo thiếu..."
              value={tempForm.reason}
              onChange={(e) => setTempForm((cur) => ({ ...cur, reason: e.target.value }))}
              required
            />
          </div>

          {/* Non-mutating Guarantee Banner */}
          {(() => {
            const fixed = data.masterFixedPlans.find(
              (m) => m.storeId === tempForm.storeId && m.ingredientId === tempForm.ingredientId,
            );
            const ing = getIngredient(data, tempForm.ingredientId);
            const unit = ing?.baseUnit ?? "ml";
            const base = fixed?.fixedQuantity ?? 0;
            const extra = Number(tempForm.extraQuantity) || 0;
            return (
              <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/20 p-3 text-xs space-y-1">
                <div className="font-semibold text-[var(--heading-color)]">
                  Xem trước ảnh hưởng (Bảo toàn kế hoạch cố định):
                </div>
                <div>
                  • Định mức cố định gốc:{" "}
                  <strong className="tabular-nums">
                    {formatNumber(base)} {unit}/ngày
                  </strong>{" "}
                  (Không thay đổi)
                </div>
                <div>
                  • Trong {formatDate(tempForm.startDate)} → {formatDate(tempForm.endDate)}:{" "}
                  <strong className="text-sky-600 tabular-nums">
                    {formatNumber(base + extra)} {unit}/ngày (+{formatNumber(extra)})
                  </strong>
                </div>
                <div className="text-[var(--muted)]">
                  • Sau ngày {formatDate(tempForm.endDate)}: Tự động quay về {formatNumber(base)} {unit}/ngày.
                </div>
              </div>
            );
          })()}
        </form>
      </DetailModal>
      {/* DetailModal 2: Edit Master Fixed Plan */}
      <DetailModal
        isOpen={fixedDrawerOpen}
        onClose={() => setFixedDrawerOpen(false)}
        title="Đặt / Cập nhật Kế hoạch cố định gốc"
        subtitle="Thiết lập định mức phân phối mặc định hằng ngày tại Kho Tổng"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setFixedDrawerOpen(false)}>
              Hủy
            </button>
            <button type="submit" disabled={busy} form="fixed-plan-form" className="btn btn-primary">
              Lưu kế hoạch cố định
            </button>
          </div>
        }
      >
        <form id="fixed-plan-form" onSubmit={handleSaveFixedPlan} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="fix-store">
                Chi nhánh *
              </label>
              <select
                id="fix-store"
                className="form-input form-select"
                value={fixedForm.storeId}
                onChange={(e) => editFixed(e.target.value, fixedForm.ingredientId)}
              >
                {data.stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="fix-ing">
                Nguyên liệu *
              </label>
              <select
                id="fix-ing"
                className="form-input form-select"
                value={fixedForm.ingredientId}
                onChange={(e) => editFixed(fixedForm.storeId, e.target.value)}
              >
                {plannedIngredients.map((ing) => (
                  <option key={ing.id} value={ing.id}>
                    {ing.name} ({ing.baseUnit})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="fix-cups">
                Sản lượng ly chuẩn/ngày *
              </label>
              <input
                id="fix-cups"
                type="number"
                min={0}
                className="form-input tabular-nums"
                value={fixedForm.fixedCupsPerDay}
                onChange={(e) =>
                  setFixedForm((cur) => ({
                    ...cur,
                    fixedCupsPerDay: e.target.value,
                  }))
                }
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="fix-qty">
                Định mức cố định/ngày *
              </label>
              <input
                id="fix-qty"
                type="number"
                min="0"
                step="0.001"
                className="form-input tabular-nums"
                value={fixedForm.fixedQuantity}
                onChange={(e) =>
                  setFixedForm((cur) => ({
                    ...cur,
                    fixedQuantity: e.target.value,
                  }))
                }
                required
              />
            </div>
          </div>

          <div>
            <label className="form-label" htmlFor="fix-ratio">
              Quy cách tỷ lệ chuẩn *
            </label>
            <input
              id="fix-ratio"
              className="form-input"
              value={ratioLabel(
                Number(fixedForm.fixedQuantity),
                Number(fixedForm.fixedCupsPerDay),
                getIngredient(data, fixedForm.ingredientId)?.baseUnit ?? "",
              )}
              readOnly
            />
          </div>
        </form>
      </DetailModal>
      {/* DetailModal 3: Create Per-Shift Plan */}
      <DetailModal
        isOpen={shiftPlanDrawerOpen}
        onClose={() => setShiftPlanDrawerOpen(false)}
        title="Tạo kế hoạch cấp hàng theo ca"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setShiftPlanDrawerOpen(false)}>
              Hủy
            </button>
            <button type="submit" disabled={busy} form="shift-plan-form" className="btn btn-primary">
              Lưu kế hoạch ca
            </button>
          </div>
        }
      >
        <form id="shift-plan-form" onSubmit={handleCreateShiftPlan} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="sp-store">
                Chi nhánh
              </label>
              <select
                id="sp-store"
                className="form-input form-select"
                disabled={Boolean(branchScope)}
                value={shiftForm.storeId}
                onChange={(e) => setShiftForm((cur) => ({ ...cur, storeId: e.target.value }))}
              >
                {data.stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="sp-shift">
                Ca giao nhận
              </label>
              <select
                id="sp-shift"
                className="form-input form-select"
                value={shiftForm.shift}
                onChange={(e) =>
                  setShiftForm((cur) => ({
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="sp-date">
                Ngày giao
              </label>
              <DatePicker
                id="sp-date"
                value={shiftForm.date}
                onChange={(e) => setShiftForm((cur) => ({ ...cur, date: e.target.value }))}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="sp-cups">
                Số ly dự kiến
              </label>
              <input
                id="sp-cups"
                type="number"
                min={0}
                className="form-input tabular-nums"
                value={shiftForm.expectedCups}
                onChange={(e) =>
                  setShiftForm((cur) => ({
                    ...cur,
                    expectedCups: e.target.value,
                  }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="sp-ing">
                Nguyên liệu
              </label>
              <select
                id="sp-ing"
                className="form-input form-select"
                value={shiftForm.ingredientId}
                onChange={(e) =>
                  setShiftForm((cur) => ({
                    ...cur,
                    ingredientId: e.target.value,
                  }))
                }
              >
                {plannedIngredients.map((ing) => (
                  <option key={ing.id} value={ing.id}>
                    {ing.name} ({ing.baseUnit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="sp-qty">
                Số lượng yêu cầu
              </label>
              <input
                id="sp-qty"
                type="number"
                min="0.001"
                step="0.001"
                className="form-input tabular-nums"
                value={shiftForm.quantity}
                onChange={(e) => setShiftForm((cur) => ({ ...cur, quantity: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label className="form-label" htmlFor="sp-note">
              Ghi chú
            </label>
            <input
              id="sp-note"
              className="form-input"
              value={shiftForm.note}
              onChange={(e) => setShiftForm((cur) => ({ ...cur, note: e.target.value }))}
            />
          </div>
        </form>
      </DetailModal>

      {historyDetail && (
        <DetailModal
          isOpen
          onClose={() => setHistoryDetail(null)}
          title={`Phiếu phân phối · ${historyDetail.ticketCode}`}
          subtitle={`${formatDate(historyDetail.date)} · ${getStore(data, historyDetail.storeId)?.name ?? historyDetail.storeId}`}
          badge={
            <StatusPill
              label={ACTION_LABEL[historyDetail.actionType]}
              tone={ACTION_TONE[historyDetail.actionType]}
            />
          }
          size="md"
          footer={
            <div className="flex justify-end">
              <button type="button" className="btn btn-secondary" onClick={() => setHistoryDetail(null)}>
                Đóng
              </button>
            </div>
          }
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-[var(--muted)]">Chi nhánh</dt>
              <dd className="font-semibold">{getStore(data, historyDetail.storeId)?.name ?? historyDetail.storeId}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--muted)]">Nguyên liệu</dt>
              <dd className="font-semibold">{getIngredient(data, historyDetail.ingredientId)?.name ?? historyDetail.ingredientId}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--muted)]">Số lượng đề xuất</dt>
              <dd className="tabular-nums">{formatNumber(historyDetail.proposed)} {historyDetail.unit}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--muted)]">Số lượng thực nhận</dt>
              <dd className="tabular-nums text-sky-600 dark:text-sky-400 font-medium">
                {historyDetail.received === null ? "—" : `${formatNumber(historyDetail.received)} ${historyDetail.unit}`}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--muted)]">Tổng đã cấp</dt>
              <dd className="tabular-nums font-bold">{formatNumber(historyDetail.totalDispatched)} {historyDetail.unit}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--muted)]">Người thực hiện</dt>
              <dd className="font-medium">{historyDetail.actor || "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-[var(--muted)]">Ghi chú / Lô</dt>
              <dd className="break-words">{historyDetail.note || "—"}</dd>
            </div>
          </dl>
        </DetailModal>
      )}
    </div>
  );
}

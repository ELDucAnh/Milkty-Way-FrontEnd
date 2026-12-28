import { PeriodStock } from "./PeriodStock";
import PageFilter, { PageFilterField } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../../components/common/useToast";
import {
  ConfirmInline,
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
  UndoBanner,
  normalizeVi,
  usePageUiState,
  type PillTone,
  type SortOption,
} from "../../components/shared/ui-kit";
import { canVisit, scopedBranch } from "../../utils/auth";
import {
  formatCurrency,
  formatNumber,
} from "../shared/formatters";
import { vietnamToday } from "./report-api";
import {

  type ExpiringLotRow,
  type StockItemRow,
} from "../shared/stock-summary";
import { useStockAlerts } from "../inventory/useStockAlerts";
import { getLot, getPolicy, savePolicy, stockError } from "../inventory/stock-api";
import { useStockSave } from "../inventory/useStockSave";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";

type InvTab = "all" | "low" | "expiring" | "expired" | "ignored";
type InvSortKey = "ratio-asc" | "ratio-desc" | "name-asc" | "name-desc" | "value-desc" | "value-asc";

const SORT_OPTIONS: SortOption<InvSortKey>[] = [
  { key: "ratio-asc", label: "Mức độ thiếu hụt (Thấp → Cao)", fieldLabel: "Tồn / Ngưỡng" },
  { key: "ratio-desc", label: "Mức độ đủ tồn (Cao → Thấp)", fieldLabel: "Tồn / Ngưỡng" },
  { key: "name-asc", label: "Tên nguyên liệu A → Z", fieldLabel: "Tên nguyên liệu" },
  { key: "name-desc", label: "Tên nguyên liệu Z → A", fieldLabel: "Tên nguyên liệu" },
  { key: "value-desc", label: "Giá trị tồn cao → thấp", fieldLabel: "Giá trị tồn" },
  { key: "value-asc", label: "Giá trị tồn thấp → cao", fieldLabel: "Giá trị tồn" },
];

export default function InventoryReportPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const branchScope = scopedBranch();
  const today = vietnamToday();

  const [ui, setUi] = usePageUiState<{
    branch: string;
    tab: InvTab;
    search: string;
    sortBy: InvSortKey;
  }>("mw_ui_inv_report_v2", {
    branch: branchScope ?? "ALL",
    tab: "low",
    search: "",
    sortBy: "ratio-asc",
  });

  const activeBranch = branchScope ?? ui.branch;
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [undoRuleId, setUndoRuleId] = useState<string | null>(null);
  const [undoMsg, setUndoMsg] = useState<string | null>(null);

  const summary = useStockAlerts(activeBranch);
  const { canMute } = summary;
  const selectedRuleItem = summary.stockItems.find(row => row.id === selectedRuleId);
  const loadPolicy = useCallback(async () => {
    if (!selectedRuleItem) return null;
    const { warehouseId, ingredientId } = selectedRuleItem;
    return getPolicy({ warehouseId, inventoryItemId: ingredientId });
  }, [selectedRuleItem]);
  const policy = useInventoryQuery(loadPolicy, stockError);
  const policySave = useStockSave();
  const { error: showError } = toast;
  useEffect(() => {
    if (policy.error) {
      setSelectedRuleId(null);
      showError(policy.error);
    }
  }, [policy.error, showError]);

  const categorized = useMemo(() => {
    const lowItems = summary.stockItems.filter(
      (i) => !i.ignored && i.stockActual < i.stockMin,
    );
    const ignoredItems = summary.stockItems.filter((i) => i.ignored);
    const activeItems = summary.stockItems.filter((i) => !i.ignored);
    const expiringSoon = summary.expiringLots.filter(
      (l) => l.remainingTone === "warning",
    );
    const expiredLots = summary.expiringLots.filter(
      (l) => l.remainingTone === "danger",
    );

    return {
      lowItems,
      ignoredItems,
      activeItems,
      expiringSoon,
      expiredLots,
    };
  }, [summary]);

  const activeTab: InvTab = ui.tab === "ignored" && categorized.ignoredItems.length === 0 ? "low" : ui.tab;

  const filteredStockRows = useMemo(() => {
    const q = normalizeVi(ui.search.trim());
    let base: StockItemRow[] = [];
    if (activeTab === "low") base = categorized.lowItems;
    else if (activeTab === "ignored") base = categorized.ignoredItems;
    else base = summary.stockItems;

    const searched = q
      ? base.filter((item) =>
        normalizeVi(`${item.sku} ${item.name} ${item.warehouse}`).includes(q),
      )
      : [...base];

    searched.sort((a, b) => {
      if (ui.sortBy === "ratio-asc") {
        const rA = a.stockMin > 0 ? a.stockActual / a.stockMin : a.stockActual;
        const rB = b.stockMin > 0 ? b.stockActual / b.stockMin : b.stockActual;
        return rA - rB;
      }
      if (ui.sortBy === "ratio-desc") {
        const rA = a.stockMin > 0 ? a.stockActual / a.stockMin : a.stockActual;
        const rB = b.stockMin > 0 ? b.stockActual / b.stockMin : b.stockActual;
        return rB - rA;
      }
      if (ui.sortBy === "name-asc") return a.name.localeCompare(b.name, "vi");
      if (ui.sortBy === "name-desc") return b.name.localeCompare(a.name, "vi");
      if (ui.sortBy === "value-asc") return a.totalValue - b.totalValue;
      return b.totalValue - a.totalValue;
    });
    return searched;
  }, [categorized, activeTab, ui.search, ui.sortBy]);

  const filteredLots = useMemo(() => {
    const q = normalizeVi(ui.search.trim());
    const base: ExpiringLotRow[] =
      activeTab === "expired" ? categorized.expiredLots : categorized.expiringSoon;
    return q
      ? base.filter((l) =>
        normalizeVi(`${l.batchId} ${l.name} ${l.warehouse}`).includes(q),
      )
      : base;
  }, [categorized, activeTab, ui.search]);

  async function muteIngredientThreshold(row:StockItemRow) {
    const id = await summary.mute(row,"Ẩn cảnh báo từ báo cáo tồn kho");
    if (!id) return;
    setUndoRuleId(id);
    setUndoMsg(`Đã ẩn cảnh báo cho ${row.name} tại ${row.warehouse}.`);
  }

  function restoreMuted(row:StockItemRow) {
    const rule = summary.matchingRule(row);
    if (rule) void summary.restore(rule.id);
  }

  function undoLastMute() {
    if (undoRuleId) void summary.restore(undoRuleId);
    setUndoMsg(null);
  }

  const showLotsTable = activeTab === "expiring" || activeTab === "expired";

  function exportCsv() {
    if (!summary.ready || (showLotsTable ? filteredLots.length === 0 : filteredStockRows.length === 0)) return;
    const header =
      "Ma NL,Ten nguyen lieu,Kho / Chi nhanh,Ton hien tai,Nguong an toan,Don vi,Gia tri ton VND,Trang thai";
    const esc = (s:string) => `"${String(s).replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`;
    const rows = showLotsTable
      ? filteredLots.map(l => [l.batchId,l.name,l.warehouse,l.quantity,l.expDate,l.remainingText].map(esc).join(","))
      : filteredStockRows.map(i => [esc(i.sku),esc(i.name),esc(i.warehouse),i.stockActual,i.stockMin,esc(i.unit),
          i.totalValue,esc(i.ignored ? "Đã ẩn cảnh báo" : i.status)].join(","));
    const blob = new Blob(["\uFEFF" + [showLotsTable ? "Lo,Nguyen lieu,Kho,So luong,Han dung,Trang thai" : header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bao-cao-ton-kho-${activeBranch}-${today}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Đã xuất báo cáo tồn kho (.CSV).");
  }

  const TONE_MAP: Record<StockItemRow["statusTone"], PillTone> = {
    success: "success",
    warning: "warning",
    danger: "danger",
  };

  return (
    <div>
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Báo cáo tồn kho &amp; Cảnh báo ngưỡng</h1>
          <p className="page-subtitle">
            Tồn khả dụng, giá trị tồn và cảnh báo hiện tại theo kho được phân quyền.
          </p>
        </div>

        <div className="page-header-actions flex-wrap">
          <PeriodStock />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={exportCsv} disabled={!summary.ready || (showLotsTable ? filteredLots.length === 0 : filteredStockRows.length === 0)}
          >
            Xuất CSV tồn kho
          </button>
          {canVisit("/purchases/new") && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate("/purchases/new")}
            >
              + Tạo đơn nhập PO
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
          stores={summary.stores}
          allLabel="Tất cả kho"
          info={<InfoTip
              title="Báo cáo tồn kho & Lọc cảnh báo"
            summary="Theo dõi các mã dưới ngưỡng an toàn (bao gồm tồn = 0), lô cận hạn hoặc quá hạn. Có thể ẩn cảnh báo cho các nguyên liệu ngừng dùng tại chi nhánh."
          />}
        />
      </PageFilter>

      <InventoryError message={summary.error} retry={summary.reload} />
      {!summary.ready && !summary.error && <p role="status">Đang tải tồn kho…</p>}
      {summary.ready && <>
      <UndoBanner
        message={undoMsg}
        onUndo={undoLastMute}
        onDismiss={() => setUndoMsg(null)}
      />

      <KpiStrip
        items={[
          {
            key: "val",
            label: "Giá trị tồn hiện hữu",
            value: formatCurrency(summary.totalValue),
            subLabel: `${categorized.activeItems.length} mã đang theo dõi`,
            icon: "currency",
            tone: "primary",
          },
          {
            key: "low",
            label: "Dưới ngưỡng an toàn",
            value: String(categorized.lowItems.length),
            subLabel: "Bao gồm nguyên liệu hết tồn",
            icon: "warning",
            tone: categorized.lowItems.length > 0 ? "danger" : "success",
            valueTone: categorized.lowItems.length > 0 ? "danger" : "default",
          },
          {
            key: "expiring",
            label: "Lô cận hạn sử dụng",
            value: String(categorized.expiringSoon.length),
            subLabel: "Ưu tiên điều phối FEFO",
            icon: "clock",
            tone: "warning",
            valueTone:
              categorized.expiringSoon.length > 0 ? "warning" : "default",
          },
          {
            key: "expired",
            label: "Lô đã hết hạn",
            value: String(categorized.expiredLots.length),
            subLabel: "Cần cô lập & lập biên bản hủy",
            icon: "box",
            tone: categorized.expiredLots.length > 0 ? "danger" : "info",
            valueTone:
              categorized.expiredLots.length > 0 ? "danger" : "default",
          },
        ]}
      />

      <FilterBar
        className="report-tab-filters"
        search={ui.search}
        onSearchChange={(next) => setUi((p) => ({ ...p, search: next }))}
        searchPlaceholder="Tìm mã NL, tên nguyên liệu, số lô hoặc chi nhánh..."
        filters={
          <PageFilterField label="Trạng thái tồn kho" wide>
            <SegmentedControl<InvTab>
              ariaLabel="Trạng thái tồn kho"
              value={activeTab}
              onChange={(next) => setUi((p) => ({ ...p, tab: next }))}
              options={[
                {
                  value: "low",
                  label: "Dưới ngưỡng",
                  badge: categorized.lowItems.length,
                },
                {
                  value: "expiring",
                  label: "Cận hạn",
                  badge: categorized.expiringSoon.length,
                },
                {
                  value: "expired",
                  label: "Hết hạn",
                  badge: categorized.expiredLots.length,
                },
                {
                  value: "all",
                  label: "Tất cả",
                  badge: summary.stockItems.length,
                },
                ...(categorized.ignoredItems.length > 0
                  ? [
                    {
                      value: "ignored" as const,
                      label: "Đã ẩn",
                      badge: categorized.ignoredItems.length,
                    },
                  ]
                  : []),
              ]}
            />
          </PageFilterField>
        }
        sortMenu={
          !showLotsTable ? (
            <SortMenu
              options={SORT_OPTIONS}
              value={ui.sortBy}
              onChange={(next) => setUi((p) => ({ ...p, sortBy: next }))}
            />
          ) : undefined
        }
      />

      {/* Neutral Clean Table (No loud bright red/yellow background slabs) */}
      <section className="card p-0 overflow-hidden">
        {!showLotsTable ? (
          filteredStockRows.length === 0 ? (
            <EmptyState
              title="Không có mặt hàng nào trong mục lọc này."
              actionLabel={activeTab !== "all" ? "Xem tất cả tồn kho" : undefined}
              onAction={
                activeTab !== "all"
                  ? () => setUi((p) => ({ ...p, tab: "all" }))
                  : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table
                className="data-table"
              >
                <thead>
                  <tr>
                    <SortableTh
                      label="Nguyên liệu & Điểm kho"
                      fieldHint="ingredient.name"
                      ascKey="name-asc"
                      descKey="name-desc"
                      currentSort={ui.sortBy}
                      onSort={(next) =>
                        setUi((p) => ({ ...p, sortBy: next as InvSortKey }))
                      }
                    />
                    <SortableTh
                      label="Tồn thực tế vs Ngưỡng an toàn"
                      fieldHint="stockActual / stockMin"
                      ascKey="ratio-asc"
                      descKey="ratio-desc"
                      currentSort={ui.sortBy}
                      onSort={(next) =>
                        setUi((p) => ({ ...p, sortBy: next as InvSortKey }))
                      }
                    />
                    <SortableTh
                      label="Giá trị tồn"
                      fieldHint="totalValue"
                      ascKey="value-asc"
                      descKey="value-desc"
                      currentSort={ui.sortBy}
                      onSort={(next) =>
                        setUi((p) => ({ ...p, sortBy: next as InvSortKey }))
                      }
                      align="right"
                    />
                    <th>Trạng thái</th>
                    <th className="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStockRows.map((row) => {
                    const isLow = !row.ignored && row.stockActual < row.stockMin;
                    const borderClass = row.ignored
                      ? ""
                      : row.stockActual === 0
                        ? "border-l-4 border-l-rose-500"
                        : isLow
                          ? "border-l-4 border-l-amber-500"
                          : "";
                    return (
                      <tr key={row.id} className={borderClass}>
                        <td>
                          <div className="font-semibold text-[var(--text)]">
                            <HighlightText text={row.name} query={ui.search} />
                          </div>
                          <div className="text-[11px] text-[var(--muted)] mt-0.5">
                            <span className="font-mono">{row.sku}</span> ·{" "}
                            {row.warehouse}
                        {" · "}{row.category}
                          </div>
                        </td>

                        <td className="min-w-[210px]">
                          <MiniProgress
                            value={row.stockActual}
                            max={Math.max(row.stockMin * 1.5, row.stockActual, 1)}
                            tone={
                              row.stockActual === 0
                                ? "danger"
                                : isLow
                                  ? "warning"
                                  : "success"
                            }
                            label={`${formatNumber(row.stockActual)} / ngưỡng ${formatNumber(row.stockMin)} ${row.unit}`}
                          />
                        </td>

                        <td className="text-right tabular-nums font-medium">
                          {formatCurrency(row.totalValue)}
                        </td>

                        <td>
                          <StatusPill
                            label={row.ignored ? "Đã ẩn cảnh báo" : row.status}
                            tone={row.ignored ? "neutral" : TONE_MAP[row.statusTone]}
                          />
                        </td>

                        <td>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setSelectedRuleId(row.id)}
                            >
                              Quy tắc ngưỡng
                            </button>
                            {canMute && !row.ignored && isLow && (
                              <ConfirmInline
                                triggerLabel="Bỏ qua"
                                confirmText="Ẩn cảnh báo NL ngừng dùng?"
                                onConfirm={() => muteIngredientThreshold(row)}
                              />
                            )}
                            {canMute && row.ignored && (summary.admin || summary.matchingRule(row)?.warehouseId) && (
                              summary.matchingRule(row)?.warehouseId ? (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => restoreMuted(row)}
                                >
                                  Khôi phục
                                </button>
                              ) : (
                                <ConfirmInline
                                  triggerLabel="Khôi phục"
                                  confirmText="Khôi phục cảnh báo toàn chuỗi?"
                                  tone="primary"
                                  onConfirm={() => restoreMuted(row)}
                                />
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredLots.length === 0 ? (
          <EmptyState title="Không có lô nguyên liệu cận hạn hoặc hết hạn." />
        ) : (
          <div className="overflow-x-auto">
            <table
              className="data-table"
            >
              <thead>
                <tr>
                  <th>Số lô &amp; Nguyên liệu</th>
                  <th>Điểm lưu trữ</th>
                  <th className="text-right">Số lượng còn lại</th>
                  <th>Ngày hết hạn</th>
                  <th>Tình trạng hạn</th>
                  <th className="text-right">Hướng xử lý</th>
                </tr>
              </thead>
              <tbody>
                {filteredLots.map((lot) => (
                  <tr
                    key={lot.id}
                    className={
                      lot.remainingTone === "danger"
                        ? "border-l-4 border-l-rose-500"
                        : "border-l-4 border-l-amber-500"
                    }
                  >
                    <td>
                      <div className="font-semibold text-[var(--text)]">
                        <HighlightText text={lot.name} query={ui.search} />
                      </div>
                      <div className="text-[11px] text-[var(--muted)] font-mono mt-0.5">
                        Lô: {lot.batchId}
                      </div>
                    </td>
                    <td>{lot.warehouse}</td>
                    <td className="text-right tabular-nums font-semibold">
                      {lot.quantity}
                    </td>
                    <td className="tabular-nums">{lot.expDate}</td>
                    <td>
                      <StatusPill
                        label={lot.remainingText}
                        tone={lot.remainingTone}
                      />
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={async () => {
                          try {
                            const detail = await getLot(lot.id);
                            toast.info(`Tồn ${detail.quantity} · Giữ chỗ ${detail.reservedQuantity} · Khả dụng ${detail.available} ${detail.baseUnit} · ${lot.actionNote}`,
                              { title: `${detail.code} · ${detail.warehouseName}` });
                          } catch (error) { toast.error(stockError(error)); }
                        }}
                      >
                        {lot.actionButtonText}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* DetailModal: Threshold Rule & Multi-Branch Comparison */}
      <DetailModal
        isOpen={!!selectedRuleItem}
        onClose={() => { if (!policySave.busy) setSelectedRuleId(null); }}
        title={`Quy tắc ngưỡng an toàn · ${selectedRuleItem?.name ?? ""}`}
        subtitle={
          selectedRuleItem
            ? `${selectedRuleItem.sku} · Điểm kiểm tra: ${selectedRuleItem.warehouse}`
            : ""
        }
        footer={
          <div className="flex justify-between flex-wrap gap-2 w-full">
            {((summary.central && canVisit("/purchases/new")) || canVisit("/production/planning")) && (
              <button
                type="button" disabled={policySave.busy}
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setSelectedRuleId(null);
                  navigate(
                    summary.central && canVisit("/purchases/new")
                      ? "/purchases/new"
                      : "/production/planning",
                  );
                }}
              >
                {summary.central && canVisit("/purchases/new")
                  ? "+ Lập đơn mua PO"
                  : "+ Đề xuất bổ sung tạm thời"}
              </button>
            )}
            <button
              type="button" disabled={policySave.busy}
              className="btn btn-secondary btn-sm"
              onClick={() => setSelectedRuleId(null)}
            >
              Đóng
            </button>
          </div>
        }
      >
        {selectedRuleItem && (() => {
          const ing = summary.catalog.get(selectedRuleItem.ingredientId);
          return (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 space-y-1.5">
                <div className="font-semibold text-[var(--heading-color)]">
                  Cơ sở thiết lập ngưỡng tại điểm kho
                </div>
                <p className="text-[var(--muted)] leading-relaxed">
                  Tồn khả dụng được so sánh với ngưỡng riêng của từng kho. Khi chưa có cấu hình riêng, kho dùng ngưỡng của nguyên liệu.
                </p>
              </div>

              {ing?.branchMinimums && (
                <div>
                  <div className="font-semibold text-[var(--heading-color)] mb-2">
                    Ngưỡng áp dụng riêng theo từng điểm kho
                  </div>
                  <div className="rounded-xl border border-[var(--border)] divide-y divide-[var(--border)]">
                    {Object.entries(ing.branchMinimums).map(([loc, minVal]) => (
                      <div
                        key={loc}
                        className={`px-3 py-2 flex items-center justify-between ${loc === selectedRuleItem.warehouse
                          ? "bg-sky-50/50 dark:bg-sky-950/20 font-semibold"
                          : ""
                          }`}
                      >
                        <span>{loc}</span>
                        <span className="tabular-nums">
                          {loc !== selectedRuleItem.warehouse
                            ? formatNumber(minVal, 3)
                            : policy.data ? formatNumber(Number(policy.data.minimum), 3) : "—"} {ing.baseUnit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {canMute && policy.data && (
                <form key={selectedRuleItem.id} className="flex flex-wrap items-end gap-2" onSubmit={event => {
                  event.preventDefault();
                  if (!policy.data || policySave.busy) return;
                  const minimum = String(new FormData(event.currentTarget).get("minimum") ?? "");
                  if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(minimum))
                    return toast.warning("Nhập ngưỡng không âm, tối đa 3 chữ số thập phân.");
                  const { warehouseId, ingredientId } = selectedRuleItem;
                  const { lockVersion } = policy.data;
                  void policySave.run(
                    () => savePolicy({ warehouseId, inventoryItemId: ingredientId, lockVersion, minimum }),
                    () => { setSelectedRuleId(null); summary.reload(); },
                  );
                }}>
                  <div className="flex-1 min-w-0">
                    <label className="form-label" htmlFor="policy-minimum">Ngưỡng tại {selectedRuleItem.warehouse} ({selectedRuleItem.unit})</label>
                    <input id="policy-minimum" name="minimum" type="number" min="0" step="0.001" required
                      className="form-input" defaultValue={policy.data.minimum} disabled={policySave.busy} />
                  </div>
                  <button className="btn btn-primary btn-sm" type="submit" disabled={policySave.busy}>Lưu ngưỡng</button>
                </form>
              )}
            </div>
          );
        })()}
      </DetailModal>
      </>}
    </div>
  );
}

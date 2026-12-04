import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { DashboardSalesChart, TopProducts, useDashboardOrders, summary, inPeriod, todayVN } from "./DashboardSalesPanels";
import type { Period } from "./dashboard-sales-model";
import HoverInfo from "../../components/common/HoverInfo";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { useToast } from "../../components/common/useToast";

import {
  ConfirmInline,
  EmptyState,

  KpiStrip,
  MiniProgress,
  ScopeBadge,
  SegmentedControl,
  SideDrawer,
  StatusPill,
  UndoBanner,
  usePageUiState,
} from "../../components/shared/ui-kit";
import { checkLogin, homePath, scopedBranch, sessionUser } from "../../utils/auth";
import {
  getBranchMinimum,
  getIngredient,
  relativeDateISO,
} from "../shared/business-demo";
import { formatCurrency, getTodayISO, makeId } from "../shared/formatters";
import { buildStockSummary, type StockItemRow } from "../shared/stock-summary";
import { useDemoState } from "../shared/useDemoState";


const MUTE_REASONS = [
  "Ngưng kinh doanh món dùng nguyên liệu này",
  "Đã chuyển sang mã nguyên liệu thay thế",
  "Nguyên liệu thời vụ đã kết thúc",
];

export default function DashboardPage() {
  const toast = useToast();
  const branchScope = scopedBranch();
  const [demoState, setDemoState] = useDemoState();

  const [ui, setUi] = usePageUiState<{branch:string}>("mw_ui_dashboard_v1", {branch: branchScope ?? "ALL"});

  const activeBranch = branchScope ?? ui.branch;
  // MW-DASHBOARD-DATA: same orders drive KPIs and chart.
  const owner = checkLogin() === "owner";
  const salesOrders = useDashboardOrders(owner, branchScope);
  const [salesPeriod,setSalesPeriod] = useState<Period>({kind:"month",date:todayVN()});
  const salesTotals = summary(inPeriod(salesOrders,salesPeriod,activeBranch));
  const warehouseKey = activeBranch === "ALL" ? "Kho Tổng" : activeBranch;

  // Drawers & Popovers
  
  
  const [compareThresholdIngId, setCompareThresholdIngId] = useState<string | null>(null);
  const [mutedListDrawerOpen, setMutedListDrawerOpen] = useState(false);
  const [allAlertsDrawerOpen, setAllAlertsDrawerOpen] = useState(false);
  const [muteTarget, setMuteTarget] = useState<StockItemRow | null>(null);
  const [muteScope, setMuteScope] = useState<"branch" | "ALL">("branch");
  const [muteReason, setMuteReason] = useState(MUTE_REASONS[0]);
  const [undoMuteRuleId, setUndoMuteRuleId] = useState<{ id: string; name: string } | null>(null);

  const stockSummary = useMemo(
    () => buildStockSummary(demoState, warehouseKey),
    [demoState, warehouseKey],
  );

  const lowStockItems = useMemo(
    () =>
      stockSummary.stockItems
        .filter((item) => item.statusTone !== "success")
        .sort((a, b) => a.stockActual - b.stockActual),
    [stockSummary.stockItems],
  );

  const mutedRules = useMemo(() => {
    const allMuted = demoState.ignoredThresholds ?? [];
    if (activeBranch === "ALL") return allMuted;
    return allMuted.filter((r) => r.scope === "ALL" || r.scope === activeBranch);
  }, [demoState.ignoredThresholds, activeBranch]);

  // Scale factor per selected branch (real profile weights so metrics change cleanly per branch)
  

  
  

  

  

  

  

  

  

  

  function confirmMuteIngredient() {
    if (!muteTarget) return;
    const id = makeId("mute");
    const scope = muteScope === "ALL" ? "ALL" : muteTarget.warehouse;
    const rule = {
      id,
      ingredientId: muteTarget.ingredientId,
      scope,
      reason: muteReason,
      ignoredBy: sessionUser().name,
      ignoredAt: getTodayISO(),
    };
    setDemoState((prev) => ({
      ...prev,
      ignoredThresholds: [rule, ...(prev.ignoredThresholds ?? [])],
    }));
    setUndoMuteRuleId({ id, name: muteTarget.name });
    toast.success(`Đã bỏ qua cảnh báo "${muteTarget.name}" (${scope === "ALL" ? "Toàn chuỗi" : scope}).`);
    setMuteTarget(null);
  }

  function restoreMutedRule(ruleId: string) {
    setDemoState((prev) => ({
      ...prev,
      ignoredThresholds: (prev.ignoredThresholds ?? []).filter((r) => r.id !== ruleId),
    }));
    toast.info("Đã khôi phục theo dõi ngưỡng nguyên liệu.");
  }

  

  const compareIngredient = compareThresholdIngId
    ? getIngredient(demoState, compareThresholdIngId)
    : null;

  return (
    <div>
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Tổng quan vận hành</h1>
          <p className="page-subtitle">
            Theo dõi doanh thu, lượng khách, sản lượng ly theo chi nhánh và cảnh báo tồn kho ngưỡng an toàn.
          </p>
        </div>

        
      </div>

      {/* Scope Bar */}
      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <ScopeBadge
          branchScope={branchScope}
          value={activeBranch}
          onChange={(next) => setUi((p) => ({ ...p, branch: next }))}
          stores={demoState.stores}
          allLabel="Toàn chuỗi (12 CN)"
        />
      </div>

      {/* Stat Cards (app.css .stat-card) */}
      <KpiStrip hoverInfo
        items={[
 {key:"cups",label:"Số ly đã bán",value:salesTotals.cups.toLocaleString("vi-VN")+" ly",subLabel:"Sau trả hàng · kỳ đang chọn",icon:"cup",tone:"primary",info:{summary:"Tổng số lượng ly trong đơn đã thanh toán, trừ số lượng đã trả."}},
 {key:"revenue",label:"Doanh thu thuần",value:formatCurrency(salesTotals.revenue),subLabel:"Thực thu sau hoàn tiền",icon:"currency",tone:"success",valueTone:"success",info:{summary:"Tổng netTotal hoặc tổng đơn trừ khoản hoàn; không tính đơn chưa thanh toán hoặc đơn đã bị thay thế."}},
 {key:"customers",label:"Lượng khách",value:salesTotals.customers.toLocaleString("vi-VN"),subLabel:"Lượt giao dịch đã thanh toán",icon:"branch",tone:"info",info:{summary:"Một đơn bán được ghi nhận tương ứng một lượt giao dịch, không phải số khách duy nhất."}},
 {key:"aov",label:"Đơn TB (AOV)",value:formatCurrency(salesTotals.customers?Math.round(salesTotals.revenue/salesTotals.customers):0),subLabel:"Thực thu / lượt giao dịch",icon:"receipt",tone:"purple",info:{summary:"Doanh thu thuần chia số giao dịch trong kỳ."}},
 {key:"returns",label:"Hủy / Hoàn đơn",value:salesTotals.returns+" đơn",subLabel:"Theo ngày tạo đơn",icon:"transfer",tone:"warning",info:{summary:"Đơn bị từ chối online hoặc đã hoàn một phần/toàn bộ; không tính chứng từ đã được thay thế."}},
 {
            key: "lowstock",
            label: "NL dưới ngưỡng",
            value: `${lowStockItems.length} mặt hàng`,
            subLabel: `tại ${warehouseKey}`,
            icon: "warning",
            tone: lowStockItems.length > 0 ? "danger" : "success",
            valueTone: lowStockItems.length > 0 ? "warning" : "success",
            onClick: () => setAllAlertsDrawerOpen(true),
            info: {
              summary: `Đang theo dõi tại ${warehouseKey}. Đã lọc bỏ ${mutedRules.length} nguyên liệu ngưng sử dụng.`,
              details: [
                { label: "Hết tồn (0 lô)", value: `${lowStockItems.filter((i) => i.stockActual === 0).length} mục` },
                { label: "Đã bỏ qua cảnh báo", value: `${mutedRules.length} mục` },
              ],
            },
          }]}
      />

      {/* Main Split Grid: 8/12 Unified Chart + 4/12 Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        {/* Left 8/12: Unified Chart */}
        <DashboardSalesChart orders={salesOrders} branches={demoState.stores} branch={activeBranch} owner={owner} period={salesPeriod} onPeriodChange={setSalesPeriod}/>

        {/* Right 4/12: Below Threshold + Expiring Lots */}
        <div className="xl:col-span-4 space-y-3">
          {/* Below Threshold */}
          <section className="card p-4 border border-[var(--border)]">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm font-semibold text-[var(--heading-color)] truncate">
                  Nguyên liệu dưới ngưỡng
                </h2>
                <StatusPill
                  label={String(lowStockItems.length)}
                  tone={lowStockItems.length > 0 ? "warning" : "success"}
                />
              </div>
              <span className="text-[11px] text-[var(--muted)]">{warehouseKey}</span>
            </div>

            {lowStockItems.length === 0 ? (
              <EmptyState title={`Toàn bộ nguyên liệu tại ${warehouseKey} đều đang trên ngưỡng an toàn.`} />
            ) : (
              <div className="space-y-2 max-h-[210px] overflow-y-auto pr-0.5">
                {lowStockItems.slice(0, 6).map((item) => {
                  const ing = getIngredient(demoState, item.ingredientId);
                  return (
                    <div
                      key={item.id}
                      className={`rounded-lg border border-[var(--border)] px-2.5 py-2 border-l-[3px] ${item.stockActual === 0
                        ? "border-l-rose-500"
                        : "border-l-amber-500"
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          title={`${item.sku} — ${item.name} (${item.warehouse})`}
                          className="text-xs font-semibold text-[var(--heading-color)] truncate"
                        >
                          {item.name}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.stockActual === 0 && (
                            <StatusPill label="Hết hàng" tone="danger" />
                          )}
                          <HoverInfo
                            title={`Cách tính ngưỡng — ${item.name}`}
                            summary={
                              ing?.thresholdRuleText ??
                              "Ngưỡng cảnh báo đặt hàng lại (ROP) do hệ thống tính từ mức tiêu thụ trung bình ngày tại điểm kho và thời gian chờ cấp hàng."
                            }
                            details={[
                              {
                                label: "Điểm kho áp dụng",
                                value: item.warehouse,
                              },
                              {
                                label: "Tiêu thụ TB/ngày",
                                value: `${(ing?.avgDailyUsage ?? 500).toLocaleString("vi-VN")} ${item.unit}/ngày`,
                              },
                              {
                                label: "Thời gian chờ nhập",
                                value: `${ing?.leadTimeDays ?? 1} ngày`,
                              },
                              {
                                label: "Tồn an toàn dự phòng",
                                value: `${(ing?.safetyStock ?? 300).toLocaleString("vi-VN")} ${item.unit}`,
                              },
                              {
                                label: `Ngưỡng áp dụng (${item.warehouse})`,
                                value: `${item.stockMin.toLocaleString("vi-VN")} ${item.unit}`,
                              },
                            ]}
                            footerAction={{
                              label: "So sánh ngưỡng giữa các điểm kho",
                              onClick: () => setCompareThresholdIngId(item.ingredientId),
                            }}
                          />
                          <button
                            type="button"
                            title="Khóa / Bỏ qua cảnh báo nguyên liệu không còn xài nữa"
                            onClick={() => {
                              setMuteTarget(item);
                              setMuteScope("branch");
                              setMuteReason(MUTE_REASONS[0]);
                            }}
                            className="inline-flex h-5 w-5 items-center justify-center rounded border border-[var(--border)] text-[11px] text-[var(--muted)] hover:border-amber-400 hover:text-amber-600"
                          >
                            <svg
                              width="11"
                              height="11"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              aria-hidden="true"
                            >
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                              <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                              <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                          </button>
                        </div>
                      </div>
                      <div className="mt-1.5">
                        <MiniProgress
                          value={item.stockActual}
                          max={item.stockMin}
                          tone={item.stockActual === 0 ? "danger" : "warning"}
                          label={`${item.stockActual.toLocaleString("vi-VN")} / ${item.stockMin.toLocaleString("vi-VN")} ${item.unit}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => setMutedListDrawerOpen(true)}
                className="text-[var(--muted)] hover:text-[var(--heading-color)] font-medium"
              >
                Đã bỏ qua ({mutedRules.length})
              </button>
              <button
                type="button"
                onClick={() => setAllAlertsDrawerOpen(true)}
                className="font-semibold text-[var(--primary)] hover:underline"
              >
                Xem tất cả ({lowStockItems.length}) →
              </button>
            </div>
          </section>

          {/* Compact Expiring FEFO */}
          <section className="card p-4 border border-[var(--border)]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-sm font-semibold text-[var(--heading-color)]">
                Lô cận hạn FEFO
              </h2>
              <StatusPill
                label={`${stockSummary.expiringLots.length} lô`}
                tone={stockSummary.expiringLots.length > 0 ? "danger" : "success"}
              />
            </div>
            {stockSummary.expiringLots.length === 0 ? (
              <p className="text-xs text-[var(--muted)] py-2">
                Không có lô cận hạn trong 7 ngày tới.
              </p>
            ) : (
              <div className="space-y-1.5">
                {stockSummary.expiringLots.slice(0, 4).map((lot) => (
                  <div
                    key={lot.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate" title={lot.name}>
                        {lot.name}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {lot.batchId} · {lot.quantity}
                      </div>
                    </div>
                    <StatusPill
                      label={lot.remainingText}
                      tone={lot.remainingTone === "danger" ? "danger" : "warning"}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Bottom Row: Customer Traffic by Branch + Top Selling Drinks */}
      <TopProducts orders={salesOrders} branches={demoState.stores} owner={owner} branch={activeBranch}/>

      {/* Inline Mute Ingredient Popover Drawer */}
      <SideDrawer
        isOpen={muteTarget !== null}
        onClose={() => setMuteTarget(null)}
        title="Bỏ qua cảnh báo nguyên liệu"
        subtitle={
          muteTarget
            ? `${muteTarget.sku} · ${muteTarget.name} (${muteTarget.warehouse})`
            : undefined
        }
        widthClass="max-w-[440px]"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setMuteTarget(null)}
            >
              Hủy
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={confirmMuteIngredient}
            >
              Xác nhận bỏ qua
            </button>
          </>
        }
      >
        {muteTarget && (
          <div className="space-y-4 text-xs">
            <p className="text-[var(--muted)]">
              Các nguyên liệu không còn sử dụng hoặc đã ngừng nhập sẽ được lọc bỏ khỏi
              danh sách cảnh báo dưới ngưỡng để tránh nhiễu thông tin.
            </p>
            <div>
              <div className="font-semibold mb-1.5">Phạm vi áp dụng</div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] p-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="muteScope"
                    checked={muteScope === "branch"}
                    onChange={() => setMuteScope("branch")}
                    className="accent-emerald-600"
                  />
                  <span>
                    Chỉ ẩn tại <b>{muteTarget.warehouse}</b>
                  </span>
                </label>
                {!branchScope && (
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] p-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="muteScope"
                      checked={muteScope === "ALL"}
                      onChange={() => setMuteScope("ALL")}
                      className="accent-emerald-600"
                    />
                    <span>
                      Ẩn trên <b>Toàn chuỗi (Tất cả chi nhánh &amp; Kho Tổng)</b>
                    </span>
                  </label>
                )}
              </div>
            </div>
            <div>
              <label className="form-label" htmlFor="mute-reason-select">
                Lý do ngưng theo dõi
              </label>
              <select
                id="mute-reason-select"
                className="form-input form-select text-xs"
                value={muteReason}
                onChange={(e) => setMuteReason(e.target.value)}
              >
                {MUTE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </SideDrawer>

      {/* Compare Thresholds Across Locations Drawer */}
      <SideDrawer
        isOpen={compareIngredient !== null}
        onClose={() => setCompareThresholdIngId(null)}
        title={`Ngưỡng theo điểm kho — ${compareIngredient?.name ?? ""}`}
        subtitle="Ngưỡng tối thiểu được hệ thống tính riêng cho quy mô tiêu thụ của từng quầy và Kho Tổng"
        widthClass="max-w-[480px]"
      >
        {compareIngredient && (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--muted)]">
              {compareIngredient.thresholdRuleText ??
                "Mỗi điểm kho có ngưỡng riêng dựa trên lượng ly bán ngày và thời gian cấp bù."}
            </p>
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-[var(--background)] text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Điểm kho</th>
                    <th className="px-3 py-2 font-semibold text-right">Ngưỡng áp dụng</th>
                  </tr>
                </thead>
                <tbody>
                  {["Kho Tổng", "Khu chế biến", ...demoState.stores.slice(0, 5).map((s) => s.id)].map(
                    (loc) => (
                      <tr key={loc} className="border-t border-[var(--border)]">
                        <td className="px-3 py-2 font-medium">{loc}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">
                          {getBranchMinimum(compareIngredient, loc).toLocaleString("vi-VN")}{" "}
                          {compareIngredient.baseUnit}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </SideDrawer>

      {/* Muted Ingredients Drawer (Restore anytime) */}
      <SideDrawer
        isOpen={mutedListDrawerOpen}
        onClose={() => setMutedListDrawerOpen(false)}
        title={`Nguyên liệu đã bỏ qua (${mutedRules.length})`}
        subtitle="Các nguyên liệu đã khóa cảnh báo thừa — có thể khôi phục bất kỳ lúc nào"
        widthClass="max-w-[480px]"
      >
        {mutedRules.length === 0 ? (
          <EmptyState title="Chưa có nguyên liệu nào bị khóa cảnh báo." />
        ) : (
          <div className="space-y-2">
            {mutedRules.map((rule) => {
              const ing = getIngredient(demoState, rule.ingredientId);
              return (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[var(--heading-color)]">
                      {ing?.name ?? rule.ingredientId}
                    </div>
                    <div className="text-[var(--muted)] mt-0.5">
                      Phạm vi: <b>{rule.scope === "ALL" ? "Toàn chuỗi" : rule.scope}</b> ·{" "}
                      {rule.reason}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      {rule.ignoredBy} · {rule.ignoredAt}
                    </div>
                  </div>
                  {(!branchScope || rule.scope === branchScope) && (
                    <ConfirmInline
                      triggerLabel="Khôi phục"
                      confirmText="Bật lại?"
                      tone="primary"
                      onConfirm={() => restoreMutedRule(rule.id)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SideDrawer>

      {/* All Low-Stock Drawer */}
      <SideDrawer
        isOpen={allAlertsDrawerOpen}
        onClose={() => setAllAlertsDrawerOpen(false)}
        title={`Tất cả cảnh báo dưới ngưỡng (${lowStockItems.length})`}
        subtitle={`Điểm kho: ${warehouseKey}`}
        widthClass="max-w-[520px]"
      >
        {lowStockItems.length === 0 ? (
          <EmptyState title="Không còn cảnh báo tồn kho thấp." />
        ) : (
          <div className="space-y-2 text-xs">
            {lowStockItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[var(--heading-color)]">
                    {item.sku} · {item.name}
                  </div>
                  <div className="mt-1">
                    <MiniProgress
                      value={item.stockActual}
                      max={item.stockMin}
                      tone={item.stockActual === 0 ? "danger" : "warning"}
                      label={`${item.stockActual.toLocaleString("vi-VN")} / ${item.stockMin.toLocaleString("vi-VN")} ${item.unit}`}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAllAlertsDrawerOpen(false);
                    setMuteTarget(item);
                  }}
                  className="btn btn-secondary btn-sm shrink-0"
                >
                  Bỏ qua
                </button>
              </div>
            ))}
          </div>
        )}
      </SideDrawer>

      {/* Rules & Per-Branch Inspector Drawer */}
      

      <UndoBanner
        message={
          undoMuteRuleId
            ? `Đã bỏ qua cảnh báo "${undoMuteRuleId.name}".`
            : null
        }
        onUndo={() => {
          if (undoMuteRuleId) {
            restoreMutedRule(undoMuteRuleId.id);
            setUndoMuteRuleId(null);
          }
        }}
        onDismiss={() => setUndoMuteRuleId(null)}
      />
    </div>
  );
}

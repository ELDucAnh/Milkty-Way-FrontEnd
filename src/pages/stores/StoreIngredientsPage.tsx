import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import Modal from "../../components/common/Modal";
import { getBackendBranchId } from "../../utils/backend-auth";
import {
  EmptyState,
  FilterBar,
  HighlightText,
  InfoTip,
  KpiStrip,
  MiniProgress,
  ScopeBadge,
  DetailModal,
  SortableTh,
  SortMenu,
  StatusPill,
  normalizeVi,
  usePageUiState,
  type PillTone,
  type SortOption,
} from "../../components/shared/ui-kit";
import { can, scopedBranch } from "../../utils/auth";
import { formatDate, formatNumber } from "../shared/formatters";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { listBalances, listLots, listWarehouses, stockError } from "../inventory/stock-api";
import { listInventoryItems, listScopedBranches } from "../inventory/inventory-api";
import { useShortage } from "../inventory/useShortage";
import { vietnamToday } from "../reports/report-api";

async function loadCounterStock() {
  const [warehouses,items,branches] = await Promise.all([listWarehouses(),listInventoryItems(),listScopedBranches()]);
  const branchId = getBackendBranchId();
  const counters = warehouses.filter(w=>w.isActive && w.kind==="COUNTER" && (!branchId || w.branchId===branchId));
  if (!counters.length) return { counters,items,branches,rows:[] };
  const warehouseId = counters.length===1 ? counters[0].id : "";
  const [balances,lots] = await Promise.all([listBalances(warehouseId),listLots({warehouseId})]);
  const byId = new Map(items.map(i=>[i.id,i]));
  const locations = new Map(counters.map(w=>[w.id,w]));
  const grouped = new Map<string,typeof lots>();
  for (const lot of lots) {
    const key = lot.warehouseId+"/"+lot.inventoryItemId;
    const list = grouped.get(key) ?? [];
    list.push(lot);
    grouped.set(key,list);
  }
  const rows = balances.flatMap(b=>{
    const counter = locations.get(b.warehouseId);
    const ingredient = byId.get(b.inventoryItemId);
    if (!counter || !ingredient) return [];
    const id = b.warehouseId+"/"+b.inventoryItemId;
    const batches = grouped.get(id) ?? [];
    return [{ id, ingredient, branchId: counter.branchId ?? "", storeId:counter.code, storeName:counter.name, warehouseId:counter.id,
      available:Number(b.available), minimum:Number(b.minimum), reserved:Number(b.reserved), locked:Number(b.locked),
      nearestExpiry:b.nearestExpiry, expiring:b.expiringLots, lots:batches,
      status:b.low ? "low" as const : b.expiringLots ? "expiring" as const : "ok" as const,
      searchBlob:normalizeVi([ingredient.code,ingredient.name,counter.code,counter.name,...batches.map(l=>l.code)].join(" ")),
    }];
  });
  return { counters, items, branches, rows };
}

type StoreIngSortKey = "name-asc" | "name-desc" | "stock-asc" | "stock-desc" | "expiry-asc" | "expiry-desc";

const SORT_OPTIONS: SortOption<StoreIngSortKey>[] = [
  { key: "name-asc", label: "Tên nguyên liệu A → Z", fieldLabel: "Tên nguyên liệu" },
  { key: "name-desc", label: "Tên nguyên liệu Z → A", fieldLabel: "Tên nguyên liệu" },
  { key: "stock-asc", label: "Tồn quầy thấp → cao", fieldLabel: "Tồn quầy" },
  { key: "stock-desc", label: "Tồn quầy cao → thấp", fieldLabel: "Tồn quầy" },
  { key: "expiry-asc", label: "Hạn dùng gần nhất", fieldLabel: "Hạn dùng" },
  { key: "expiry-desc", label: "Hạn dùng xa nhất", fieldLabel: "Hạn dùng" },
];

export default function StoreIngredientsPage() {
  const stock = useInventoryQuery(loadCounterStock,stockError);
  const branchScope = scopedBranch();
  const today = vietnamToday();

  const [ui, setUi] = usePageUiState<{
    branch: string;
    search: string;
    statusFilter: "all" | "low" | "expiring" | "ok";
    sortBy: StoreIngSortKey;
  }>("mw_ui_store_ingredients_v2", {
    branch: "ALL",
    search: "",
    statusFilter: "all",
    sortBy: "name-asc",
  });

  const stores = stock.data?.counters.map(w=>({id:w.code,code:w.code,name:w.name})) ?? [];
  const activeBranch = stores.some(w=>w.code===ui.branch) ? ui.branch : "ALL";
  const counterRows = useMemo(()=>stock.data?.rows.filter(r=>activeBranch==="ALL" || r.storeId===activeBranch) ?? [],[stock.data,activeBranch]);
  const [detailRow,setDetailRow] = useState<(typeof counterRows)[number] | null>(null);
  const shortage = useShortage();
  const [shortageOpen, setShortageOpen] = useState(false);
  const [shortageBranchId, setShortageBranchId] = useState("");
  const [shortageItemId, setShortageItemId] = useState("");
  const [shortageReason, setShortageReason] = useState("");
  const canReportShortage = can("order.reportShortage");
  const availableBranches = stock.data?.branches ?? [];
  const availableItems = stock.data?.items ?? [];

  function openShortageModal(row?: (typeof counterRows)[number]) {
    const defaultBranchId =
      row?.branchId ||
      getBackendBranchId() ||
      availableBranches[0]?.id ||
      "";
    setShortageBranchId(defaultBranchId);
    setShortageItemId(row?.ingredient.id || availableItems[0]?.id || "");
    setShortageReason(row ? `Nguyên liệu ${row.ingredient.name} tại quầy ${row.storeId} sắp hết (còn ${formatNumber(row.available)} ${row.ingredient.baseUnit}).` : "");
    setShortageOpen(true);
  }

  async function submitShortage(event: FormEvent) {
    event.preventDefault();
    if (!shortageBranchId || !shortageItemId || !shortageReason.trim()) return;
    const ok = await shortage.send(shortageBranchId, { inventoryItemId: shortageItemId }, shortageReason.trim());
    if (ok) {
      setShortageOpen(false);
      setShortageReason("");
    }
  }

  const kpiStats = useMemo(() => {
    const low = counterRows.filter((r) => r.status === "low").length;
    const expiring = counterRows.reduce((n,r)=>n+r.expiring,0);
    const ok = counterRows.filter((r) => r.status === "ok").length;
    return { total: counterRows.length, low, expiring, ok };
  }, [counterRows]);

  const filteredRows = useMemo(() => {
    const q = normalizeVi(ui.search.trim());
    const rows = counterRows.filter((row) => {
      if (ui.statusFilter==="expiring" ? !row.expiring : ui.statusFilter!=="all" && row.status!==ui.statusFilter) return false;
      if (q && !row.searchBlob.includes(q)) return false;
      return true;
    });

    rows.sort((a, b) => {
      if (ui.sortBy === "name-asc") {
        return a.ingredient.name.localeCompare(b.ingredient.name, "vi");
      }
      if (ui.sortBy === "name-desc") {
        return b.ingredient.name.localeCompare(a.ingredient.name, "vi");
      }
      if (ui.sortBy === "stock-asc") {
        const ratioA = a.minimum > 0 ? a.available / a.minimum : a.available;
        const ratioB = b.minimum > 0 ? b.available / b.minimum : b.available;
        return ratioA - ratioB;
      }
      if (ui.sortBy === "stock-desc") {
        const ratioA = a.minimum > 0 ? a.available / a.minimum : a.available;
        const ratioB = b.minimum > 0 ? b.available / b.minimum : b.available;
        return ratioB - ratioA;
      }
      if (ui.sortBy === "expiry-desc") {
        return (b.nearestExpiry ?? "").localeCompare(a.nearestExpiry ?? "");
      }
      return (a.nearestExpiry ?? "9999-12-31").localeCompare(
        b.nearestExpiry ?? "9999-12-31",
      );
    });
    return rows;
  }, [counterRows, ui.statusFilter, ui.search, ui.sortBy]);

  const STATUS_META: Record<
    "low" | "expiring" | "ok",
    { label: string; tone: PillTone }
  > = {
    low: { label: "Dưới ngưỡng quầy", tone: "danger" },
    expiring: { label: "Cận hạn", tone: "warning" },
    ok: { label: "Đủ định mức", tone: "success" },
  };

  return (
    <div>
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Tồn nguyên liệu quầy chi nhánh</h1>
          <p className="page-subtitle">
            Giám sát lượng nguyên liệu khả dụng, lô cận hạn tại quầy pha chế và đề xuất bổ sung kịp thời.
          </p>
        </div>

        <div className="page-header-actions flex-wrap">
          <Link to="/stores/shift-reconciliation" className="btn btn-secondary">
            Đối soát cuối ca →
          </Link>
          {canReportShortage && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!availableBranches.length || !availableItems.length}
              onClick={() => openShortageModal()}
            >
              + Báo thiếu nguyên liệu
            </button>
          )}
        </div>
      </div>

      {/* Scope Bar */}
      <PageFilter label="Phạm vi dữ liệu">
        <ScopeBadge
          branchScope={branchScope && stores.length===1 ? stores[0].id : null}
          value={activeBranch}
          onChange={(next) => setUi((p) => ({ ...p, branch: next }))}
          stores={stores}
          allLabel="Toàn chuỗi (Tổng hợp)"
          info={<InfoTip
              title="Quy tắc tồn quầy chi nhánh"
            summary="Chỉ hiển thị tồn khả dụng của đúng chi nhánh đang phụ trách. Ngưỡng an toàn từng chi nhánh phản ánh nhu cầu thực tế trong ngày."
          />}
        />
      </PageFilter>

      <InventoryError message={stock.error} retry={stock.reload}/>
      {stock.loading && <p role="status">Đang tải tồn quầy…</p>}
      {stock.data && <>
      <KpiStrip
        items={[
          {
            key: "all",
            label: "Mã NL tại quầy",
            value: String(kpiStats.total),
            subLabel: "Đang theo dõi định mức",
            icon: "box",
            tone: "primary",
          },
          {
            key: "low",
            label: "Dưới ngưỡng an toàn",
            value: String(kpiStats.low),
            subLabel: "Cần đề xuất bổ sung",
            icon: "warning",
            tone: kpiStats.low > 0 ? "danger" : "success",
            valueTone: kpiStats.low > 0 ? "danger" : "default",
          },
          {
            key: "expiring",
            label: "Lô cận hạn sử dụng",
            value: String(kpiStats.expiring),
            subLabel: "Theo cấu hình cận hạn",
            icon: "clock",
            tone: "warning",
            valueTone: kpiStats.expiring > 0 ? "warning" : "default",
          },
          {
            key: "ok",
            label: "Sẵn sàng phục vụ",
            value: String(kpiStats.ok),
            subLabel: "Đạt mức tiêu chuẩn",
            icon: "document-check",
            tone: "success",
            valueTone: "success",
          },
        ]}
      />

      <FilterBar
        className="stock-list-filters"
        search={ui.search}
        onSearchChange={(next) => setUi((p) => ({ ...p, search: next }))}
        searchPlaceholder="Tìm tên nguyên liệu, mã NL hoặc số lô tại quầy..."
        onClearAll={() =>
          setUi((p) => ({
            ...p,
            search: "",
            statusFilter: "all",
            sortBy: "name-asc",
          }))
        }
        filters={
          <PageFilterField label="Trạng thái">
            <PageFilterSelect
              aria-label="Lọc trạng thái quầy"
              value={ui.statusFilter}
              onChange={(e) =>
                setUi((p) => ({
                  ...p,
                  statusFilter: e.target.value as "all" | "low" | "expiring" | "ok",
                }))
              }
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="low">Dưới ngưỡng quầy</option>
            <option value="expiring">Cận hạn</option>
              <option value="ok">Đủ định mức</option>
            </PageFilterSelect>
          </PageFilterField>
        }
        sortMenu={
          <SortMenu
            options={SORT_OPTIONS}
            value={ui.sortBy}
            onChange={(next) => setUi((p) => ({ ...p, sortBy: next }))}
          />
        }
      />

      <section className="card p-0 overflow-hidden">
        {filteredRows.length === 0 ? (
          <EmptyState
            title="Không có nguyên liệu quầy phù hợp bộ lọc."
            actionLabel="Xóa lọc"
            onAction={() =>
              setUi((p) => ({ ...p, search: "", statusFilter: "all" }))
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
                    label="Nguyên liệu"
                    fieldHint="ingredient.name"
                    ascKey="name-asc"
                    descKey="name-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) =>
                      setUi((p) => ({ ...p, sortBy: next as StoreIngSortKey }))
                    }
                  />
                  <th>Chi nhánh</th>
                  <SortableTh
                    label="Tồn quầy vs Ngưỡng an toàn"
                    fieldHint="available / minimum"
                    ascKey="stock-asc"
                    descKey="stock-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) =>
                      setUi((p) => ({ ...p, sortBy: next as StoreIngSortKey }))
                    }
                  />
                  <SortableTh
                    label="Hạn gần nhất"
                    fieldHint="nearestExpiry"
                    ascKey="expiry-asc"
                    descKey="expiry-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) =>
                      setUi((p) => ({ ...p, sortBy: next as StoreIngSortKey }))
                    }
                  />
                  <th>Trạng thái</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    className={
                      row.status === "low"
                        ? "border-l-4 border-l-rose-500"
                        : row.status === "expiring"
                          ? "border-l-4 border-l-amber-500"
                          : ""
                    }
                  >
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--text)]">
                          <HighlightText
                            text={row.ingredient.name}
                            query={ui.search}
                          />
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[10px] font-semibold">
                      {row.ingredient.kind === "PREPARED" ? "F1" : "F0"}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--muted)] font-mono mt-0.5">
                        {row.ingredient.code} · {row.lots.length} lô tại quầy
                      </div>
                    </td>

                    <td>
                      <div className="font-semibold text-[var(--text)]">
                        {row.storeId}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {row.storeName}
                      </div>
                    </td>

                    <td className="min-w-[200px]">
                      <MiniProgress
                        value={row.available}
                        max={Math.max(row.minimum * 1.5, row.available, 1)}
                        tone={
                          row.status === "low"
                            ? "danger"
                            : row.status === "expiring"
                              ? "warning"
                              : "success"
                        }
                        label={`${formatNumber(row.available)} / ngưỡng ${formatNumber(row.minimum)} ${row.ingredient.baseUnit}`}
                      />
                    </td>

                    <td className="tabular-nums text-xs">
                      {row.nearestExpiry ? (
                        <span
                          className={
                          row.expiring > 0
                              ? "font-semibold text-amber-600 dark:text-amber-400"
                              : "text-[var(--text)]"
                          }
                        >
                          {formatDate(row.nearestExpiry)}
                        </span>
                      ) : (
                        <span className="text-[var(--muted)]">Không hạn</span>
                      )}
                    </td>

                    <td>
                      <StatusPill
                        label={STATUS_META[row.status].label}
                        tone={STATUS_META[row.status].tone}
                      />
                    </td>

                    <td className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {canReportShortage && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openShortageModal(row)}
                          >
                            Báo thiếu
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setDetailRow(row)}
                        >
                          Chi tiết lô ({row.lots.length})
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <DetailModal
        isOpen={!!detailRow}
        onClose={() => setDetailRow(null)}
        title={detailRow?.ingredient.name ?? "Chi tiết tồn quầy"}
        subtitle={
          detailRow
            ? `${detailRow.storeId} · ${detailRow.storeName} · Ngưỡng an toàn: ${formatNumber(detailRow.minimum)} ${detailRow.ingredient.baseUnit}`
            : ""
        }
        footer={
          <div className="flex items-center justify-between w-full gap-2">
            {detailRow && canReportShortage ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const target = detailRow;
                  setDetailRow(null);
                  openShortageModal(target);
                }}
              >
                + Báo thiếu nguyên liệu này
              </button>
            ) : <span />}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDetailRow(null)}
            >
              Đóng
            </button>
          </div>
        }
      >
        {detailRow && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5">
                <div className="text-[var(--muted)]">Tồn khả dụng</div>
                <div className="text-sm font-bold tabular-nums mt-0.5 text-[var(--heading-color)]">
                  {formatNumber(detailRow.available)} {detailRow.ingredient.baseUnit}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5">
                <div className="text-[var(--muted)]">Đang giữ chỗ</div>
                <div className="text-sm font-bold tabular-nums mt-0.5">
                  {formatNumber(detailRow.reserved)} {detailRow.ingredient.baseUnit}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5">
                <div className="text-[var(--muted)]">Đang khóa</div>
                <div className="text-sm font-bold tabular-nums mt-0.5">
                  {formatNumber(detailRow.locked)} {detailRow.ingredient.baseUnit}
                </div>
              </div>
            </div>

            <div>
              <div className="font-semibold text-[var(--heading-color)] mb-2">
                Danh sách lô hàng tại quầy ({detailRow.lots.length})
              </div>
              {detailRow.lots.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-[var(--muted)]">
                  Quầy hiện hết tồn kho cho nguyên liệu này.
                </div>
              ) : (
                <div className="space-y-2">
                  {detailRow.lots.map((lot) => (
                    <div
                      key={lot.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-mono font-semibold text-[var(--text)]">
                          {lot.code}
                        </div>
                        <div className="text-[11px] text-[var(--muted)] mt-0.5">
                          HSD:{" "}
                          {lot.expiryDate ? formatDate(lot.expiryDate) : "Không hạn"}
                          {lot.isLocked ? " · Đã khóa" : ""}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold tabular-nums text-[var(--heading-color)]">
                          {formatNumber(Number(lot.quantity))} {detailRow.ingredient.baseUnit}
                        </div>
                        <StatusPill
                          label={lot.expiryDate && lot.expiryDate <= today ? "Hết hạn" : lot.isLocked ? "Đang khóa" : lot.quality === "PASS" ? "Đạt QC" : "Tạm giữ"}
                          tone={lot.quality === "PASS" && !lot.isLocked && (!lot.expiryDate || lot.expiryDate > today) ? "success" : "danger"}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </DetailModal>
      <Modal
        isOpen={shortageOpen}
        title="Báo thiếu nguyên liệu tại quầy"
        onClose={() => !shortage.busy && setShortageOpen(false)}
      >
        <form className="space-y-3" onSubmit={submitShortage}>
          <fieldset className="space-y-3" disabled={shortage.busy}>
            <div>
              <label className="form-label" htmlFor="store-shortage-branch">Chi nhánh *</label>
              <select
                id="store-shortage-branch"
                className="form-input form-select"
                value={shortageBranchId}
                disabled={!!getBackendBranchId() || availableBranches.length <= 1}
                onChange={(e) => setShortageBranchId(e.target.value)}
                required
              >
                {availableBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="store-shortage-item">Nguyên liệu bị thiếu *</label>
              <select
                id="store-shortage-item"
                className="form-input form-select"
                value={shortageItemId}
                onChange={(e) => setShortageItemId(e.target.value)}
                required
              >
                {availableItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} · {item.name} ({item.baseUnit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="store-shortage-reason">Lý do / mức độ thiếu *</label>
              <textarea
                id="store-shortage-reason"
                className="form-input"
                rows={3}
                maxLength={500}
                placeholder="Ví dụ: Quầy sắp hết trân châu đen vào ca tối, cần bổ sung gấp 5kg..."
                value={shortageReason}
                onChange={(e) => setShortageReason(e.target.value)}
                required
              />
            </div>
          </fieldset>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-secondary" disabled={shortage.busy} onClick={() => setShortageOpen(false)}>
              Hủy
            </button>
            <button type="submit" className="btn btn-primary" disabled={shortage.busy || !shortageReason.trim()}>
              {shortage.busy ? "Đang gửi..." : "Gửi báo thiếu"}
            </button>
          </div>
        </form>
      </Modal>
      </>}
    </div>
  );
}

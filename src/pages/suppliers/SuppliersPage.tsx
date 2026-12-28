import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import DatePicker from "../../components/common/DatePicker";
import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../../components/common/useToast";
import TemplateChart from "../../components/sales/TemplateChart";
import {
  EmptyState,
  FilterBar,
  HighlightText,
  InfoTip,
  KpiStrip,
  ScopeBadge,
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
import { scopedBranch } from "../../utils/auth";
import { useInventoryQuery, InventoryError } from "../inventory/inventory-ui";
import { stockError } from "../inventory/stock-api";
import { vietnamToday as getTodayISO } from "../reports/report-api";
import { listWarehouses } from "../inventory/stock-api";
import { listScopedBranches } from "../inventory/inventory-api";
import { writeOperation } from "../shared/operations-api";
import {
  listSuppliers,
  listOrders,
  documentCode,
  getSupplier,
  purchaseRights,
  usePurchaseAction,
  money as formatCurrency,
  type Supplier,
} from "../purchases/purchase-api";

type SupplierSortKey =
  "name-asc" | "name-desc" | "since-asc" | "since-desc" | "purchase-desc" | "purchase-asc";

const SORT_OPTIONS: SortOption<SupplierSortKey>[] = [
  { key: "name-asc", label: "Tên NCC A → Z", fieldLabel: "Tên nhà cung cấp" },
  { key: "name-desc", label: "Tên NCC Z → A", fieldLabel: "Tên nhà cung cấp" },
  {
    key: "since-asc",
    label: "Hợp tác lâu nhất → mới nhất",
    fieldLabel: "Ngày hợp tác (partnerSince)",
  },
  {
    key: "since-desc",
    label: "Hợp tác mới nhất → lâu nhất",
    fieldLabel: "Ngày hợp tác (partnerSince)",
  },
  {
    key: "purchase-desc",
    label: "Kim ngạch mua cao → thấp",
    fieldLabel: "Tổng nhập (VNĐ)",
  },
];

interface SupplierRecord extends Supplier {
  source: Supplier;
  initials: string;
  avatarBg: string;
  avatarColor: string;
  branchIds: string[];
  orderCount: number;
  totalPurchase: number;
  debt: number;
  status: "Đang giao dịch" | "Tạm ngưng nhập";
}

async function loadSuppliers() {
  const [records, orders, warehouses, stores] = await Promise.all([
    listSuppliers(),
    listOrders(),
    listWarehouses(),
    listScopedBranches(),
  ]);
  return {
    records,
    orders: orders.filter((o) => o.status !== "DRAFT" && o.status !== "CANCELLED"),
    warehouses,
    stores,
  };
}
function profile(source: Supplier) {
  return {
    ...source,
    id: source.code,
    source,
    initials: source.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase(),
    avatarBg: "bg-emerald-50 dark:bg-emerald-950/40",
    avatarColor: "text-emerald-700 dark:text-emerald-300",
    status: source.isActive ? ("Đang giao dịch" as const) : ("Tạm ngưng nhập" as const),
  };
}
const categories = [
  "Trà lá & Cà phê",
  "Bột sữa & Topping trân châu",
  "Sữa tươi & Kem béo",
  "Bao bì ly nắp & Vật tư",
  "Trái cây tươi & Nông sản",
  "Thiết bị Barista quầy bar",
];
function computeTenure(partnerSince: string, todayISO: string) {
  const start = new Date(`${partnerSince}T00:00:00Z`);
  const end = new Date(`${todayISO}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return {
      monthYear: partnerSince,
      durationLabel: "Đang cập nhật",
      tierLabel: "Mới",
      tierTone: "neutral" as PillTone,
    };
  }
  const totalMonths = Math.max(
    0,
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth()),
  );
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const monthYear = `${String(start.getUTCMonth() + 1).padStart(2, "0")}/${start.getUTCFullYear()}`;
  const durationLabel =
    years > 0
      ? months > 0
        ? `${years} năm ${months} tháng`
        : `${years} năm`
      : `${Math.max(1, months)} tháng`;

  let tierLabel = "Đối tác mới (<1 năm)";
  let tierTone: PillTone = "info";
  if (totalMonths >= 36) {
    tierLabel = "Lâu năm (>3 năm)";
    tierTone = "success";
  } else if (totalMonths >= 12) {
    tierLabel = "Ổn định (1–3 năm)";
    tierTone = "neutral";
  }
  return { monthYear, durationLabel, tierLabel, tierTone };
}

export default function SuppliersPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const query = useInventoryQuery(loadSuppliers, stockError);
  const { busy, run } = usePurchaseAction(query.reload);
  const { admin, manage } = purchaseRights();
  const branchScope = scopedBranch();
  const today = getTodayISO();

  const [ui, setUi] = usePageUiState<{
    branch: string;
    search: string;
    category: string;
    status: string;
    sortBy: SupplierSortKey;
    showChart: boolean;
  }>("mw_ui_suppliers_v1", {
    branch: branchScope ?? "ALL",
    search: "",
    category: "",
    status: "",
    sortBy: "name-asc",
    showChart: false,
  });
  const [hiddenChartIds, setHiddenChartIds] = useState<string[]>([]);

  const branchKey = branchScope ?? ui.branch;
  const activeBranch =
    query.data?.stores.find((s) => s.id === branchKey || s.code === branchKey)?.id ?? branchScope ?? "ALL";
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierRecord | null>(null);
  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);

  const blank = () => ({
    code: documentCode("NCC"),
    isActive: true,
    name: "",
    taxCode: "",
    category: "Trà lá & Cà phê",
    contactPerson: "",
    phone: "",
    email: "",
    province: "",
    address: "",
    partnerSince: today,
    paymentTerm: "",
    foodSafetyStandard: "",
  });
  const [newForm, setNewForm] = useState(blank);
  const suppliers = useMemo<SupplierRecord[]>(() => {
    const data = query.data;
    if (!data) return [];
    const branches = new Map(data.warehouses.map((w) => [w.id, w.branchId]));
    return data.records.map((s) => {
      const orders = data.orders.filter((o) => o.supplierId === s.id);
      const branchIds = Array.from(
        new Set(orders.map((o) => branches.get(o.warehouseId)).filter((x): x is string => !!x)),
      );
      const scoped = orders.filter(
        (o) => activeBranch === "ALL" || branches.get(o.warehouseId) === activeBranch,
      );
      return {
        ...profile(s),
        branchIds,
        orderCount: scoped.length,
        totalPurchase: scoped.reduce((n, o) => n + Number(o.netTotalVnd), 0),
        debt: scoped.reduce((n, o) => n + Number(o.debtVnd), 0),
      };
    });
  }, [query.data, activeBranch]);

  const suggestions = useMemo<SearchSuggestion[]>(() => {
    const q = normalizeVi(ui.search.trim());
    if (!q) return [];
    return suppliers
      .filter((s) => normalizeVi(`${s.id} ${s.name} ${s.category}`).includes(q))
      .slice(0, 8)
      .map((s) => ({
        id: s.id,
        group: "Nhà cung cấp",
        label: s.name,
        subLabel: `${s.id} · ${s.category}`,
        onSelect: () => setUi((p) => ({ ...p, search: s.name })),
      }));
  }, [suppliers, ui.search, setUi]);

  const filteredSuppliers = useMemo(() => {
    const q = normalizeVi(ui.search.trim());
    const rows = suppliers.filter((s) => {
      // Note: BE enforces all POs target CENTRAL warehouses (branchId === null),
      // so do NOT exclude suppliers when a branch is selected or actor is BRANCH_MANAGER.
      if (ui.category && s.category !== ui.category) return false;
      if (ui.status && s.status !== ui.status) return false;
      if (q) {
        const blob = normalizeVi(
          `${s.id} ${s.name} ${s.taxCode} ${s.contactPerson} ${s.phone} ${s.category} ${s.province}`,
        );
        if (!blob.includes(q)) return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      if (ui.sortBy === "name-asc") return a.name.localeCompare(b.name, "vi");
      if (ui.sortBy === "name-desc") return b.name.localeCompare(a.name, "vi");
      if (ui.sortBy === "since-asc") return a.partnerSince.localeCompare(b.partnerSince);
      if (ui.sortBy === "since-desc") return b.partnerSince.localeCompare(a.partnerSince);
      if (ui.sortBy === "purchase-asc") return a.totalPurchase - b.totalPurchase;
      return b.totalPurchase - a.totalPurchase;
    });
    return rows;
  }, [suppliers, activeBranch, ui.category, ui.status, ui.search, ui.sortBy]);

  const kpiStats = useMemo(() => {
    const activeCount = filteredSuppliers.filter((s) => s.status === "Đang giao dịch").length;
    const totalPurchase = filteredSuppliers.reduce((acc, s) => acc + s.totalPurchase, 0);
    const totalDebt = filteredSuppliers.reduce((acc, s) => acc + s.debt, 0);
    return {
      total: filteredSuppliers.length,
      activeCount,
      totalPurchase,
      totalDebt,
    };
  }, [filteredSuppliers]);

  const topChartSuppliers = useMemo(
    () => [...filteredSuppliers].sort((a, b) => b.totalPurchase - a.totalPurchase).slice(0, 8),
    [filteredSuppliers],
  );

  const chartData = useMemo(() => {
    const visible = topChartSuppliers.filter((s) => !hiddenChartIds.includes(s.id));
    return {
      labels: visible.map((s) => s.name),
      values: visible.map((s) => Number((s.totalPurchase / 1000000).toFixed(1))),
    };
  }, [topChartSuppliers, hiddenChartIds]);

  function handleAddSupplier(e: FormEvent) {
    e.preventDefault();
    if (!admin) return;
    if (!newForm.name.trim() || !newForm.code.trim()) {
      toast.warning("Vui lòng nhập đầy đủ mã và tên nhà cung cấp.");
      return;
    }
    void run(
      async () => {
        if (editing) {
          const { code: _code, ...fields } = newForm;
          await writeOperation(`/inventory/suppliers/${editing.id}`, "PATCH", { ...fields, lockVersion: editing.lockVersion });
        } else {
          await writeOperation("/inventory/suppliers", "POST", newForm);
        }
        setShowAddDrawer(false);
      },
      editing ? "Đã cập nhật nhà cung cấp" : "Đã thêm nhà cung cấp",
      () => {
        setShowAddDrawer(false);
        query.reload();
      },
    );
  }

  return (
    <div>
      {query.error && <InventoryError message={query.error} retry={query.reload} />}
      {query.loading && <p role="status">Đang tải dữ liệu…</p>}{" "}
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Nhà cung cấp nguyên liệu</h1>
          <p className="page-subtitle">
            Quản lý đối tác cung ứng, thời gian hợp tác lâu năm, kim ngạch mua hàng và công nợ từng chi nhánh.
          </p>
        </div>

        <div className="page-header-actions flex-wrap">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setUi((p) => ({ ...p, showChart: !p.showChart }))}
          >
            {ui.showChart ? "Ẩn biểu đồ" : "Biểu đồ kim ngạch"}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!admin || busy}
            onClick={() => {
              setEditing(null);
              setNewForm(blank());
              setShowAddDrawer(true);
            }}
          >
            + Thêm Nhà Cung Cấp
          </button>
        </div>
      </div>
      {/* Scope Bar */}
      <PageFilter label="Phạm vi dữ liệu">
        <ScopeBadge
          branchScope={branchScope}
          value={activeBranch}
          onChange={(next) => setUi((p) => ({ ...p, branch: next }))}
          stores={query.data?.stores ?? []}
          allLabel="Toàn chuỗi (Kho Tổng)"
          info={<InfoTip
              title="Thâm niên & phạm vi nhà cung cấp"
          summary="Phạm vi chi nhánh dựa trên kho nhận của đơn đã đặt. Đơn tại kho tổng toàn chuỗi chỉ tính trong tổng toàn chuỗi."
          />}
        />
      </PageFilter>

      <KpiStrip
        items={[
          {
            key: "total",
            label: "NCC trong phạm vi",
            value: String(kpiStats.total),
            subLabel: "Đối tác được lọc",
            icon: "truck",
            tone: "primary",
          },
          {
            key: "active",
            label: "Đang giao dịch ổn định",
            value: String(kpiStats.activeCount),
            subLabel: "Đối tác đang hoạt động",
            icon: "document-check",
            tone: "success",
            valueTone: "success",
          },
          {
            key: "purchase",
            label: "Tổng kim ngạch nhập",
            value: formatCurrency(kpiStats.totalPurchase),
            subLabel: activeBranch === "ALL" ? "Toàn chuỗi" : "Theo kho nhận",
            icon: "currency",
            tone: "info",
          },
          {
            key: "debt",
            label: "Công nợ phải trả",
            value: formatCurrency(kpiStats.totalDebt),
            subLabel: "Theo kỳ hạn thanh toán",
            icon: "balance",
            tone: kpiStats.totalDebt > 0 ? "warning" : "primary",
            valueTone: kpiStats.totalDebt > 0 ? "warning" : "default",
          },
        ]}
      />
      {ui.showChart && (
        <section className="card p-4 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--heading-color)]">
                Top nhà cung cấp theo kim ngạch nhập ({activeBranch === "ALL" ? "Toàn chuỗi" : activeBranch})
              </h2>
              <p className="text-[11px] text-[var(--muted)]">Chọn hoặc bỏ chọn nhà cung cấp để đối chiếu trực tiếp trên biểu đồ.</p>
            </div>
            <span className="text-xs text-[var(--muted)]">Đơn vị: Triệu đồng</span>
          </div>
          {topChartSuppliers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              {topChartSuppliers.map((sup) => {
                const active = !hiddenChartIds.includes(sup.id);
                return (
                  <button
                    key={sup.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setHiddenChartIds((prev) =>
                        prev.includes(sup.id) ? prev.filter((id) => id !== sup.id) : [...prev, sup.id],
                      )
                    }
                    className={`rounded-full px-2.5 py-1 text-xs font-medium border transition-colors ${
                      active
                        ? "border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "border-[var(--border)] bg-[var(--background)] text-[var(--muted)] opacity-60 hover:opacity-100"
                    }`}
                  >
                    {sup.name}
                  </button>
                );
              })}
              {hiddenChartIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHiddenChartIds([])}
                  className="text-xs font-medium text-[var(--primary)] hover:underline ml-1"
                >
                  Hiện tất cả
                </button>
              )}
            </div>
          )}
          <div className="h-[220px]">
            {chartData.labels.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[var(--muted)] border border-dashed border-[var(--border)] rounded-xl">
                Chọn ít nhất 1 nhà cung cấp phía trên để hiển thị biểu đồ.
              </div>
            ) : (
              <TemplateChart
                labels={chartData.labels}
                values={chartData.values}
                bars
                seriesLabel="Kim ngạch nhập"
                unitSuffix="Tr.đ"
              />
            )}
          </div>
        </section>
      )}
      <FilterBar
        className="supplier-list-filters"
        search={ui.search}
        onSearchChange={(next) => setUi((p) => ({ ...p, search: next }))}
        searchPlaceholder="Tìm tên NCC, mã NCC, MST, người liên hệ hoặc SĐT..."
        suggestions={suggestions}
        onClearAll={() =>
          setUi((p) => ({
            ...p,
            search: "",
            category: "",
            status: "",
            sortBy: "name-asc",
          }))
        }
        filters={
          <>
            <PageFilterField label="Nhóm hàng">
              <PageFilterSelect
                aria-label="Lọc nhóm hàng"
                value={ui.category}
                onChange={(e) => setUi((p) => ({ ...p, category: e.target.value }))}
              >
                <option value="">Tất cả nhóm hàng</option>
              {Array.from(new Set(suppliers.map((s) => s.category).filter(Boolean))).map((c) => (
                <option key={c}>{c}</option>
              ))}
              </PageFilterSelect>
            </PageFilterField>
            <PageFilterField label="Trạng thái">
              <PageFilterSelect
                aria-label="Lọc trạng thái"
                value={ui.status}
                onChange={(e) => setUi((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="">Tất cả trạng thái</option>
                <option value="Đang giao dịch">Đang giao dịch</option>
                <option value="Tạm ngưng nhập">Tạm ngưng nhập</option>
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
      <section className="card p-0 overflow-hidden">
        {filteredSuppliers.length === 0 ? (
          <EmptyState
            title="Không tìm thấy nhà cung cấp nào phù hợp điều kiện lọc."
            actionLabel="Xóa lọc"
            onAction={() =>
              setUi((p) => ({ ...p, search: "", category: "", status: "" }))
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <SortableTh
                    label="Nhà cung cấp"
                    fieldHint="supplier.name"
                    ascKey="name-asc"
                    descKey="name-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) => setUi((p) => ({ ...p, sortBy: next as SupplierSortKey }))}
                  />
                  <th>Nhóm hàng &amp; Liên hệ</th>
                  <SortableTh
                    label="Hợp tác từ bao lâu"
                    fieldHint="supplier.partnerSince"
                    ascKey="since-asc"
                    descKey="since-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) => setUi((p) => ({ ...p, sortBy: next as SupplierSortKey }))}
                  />
                  <SortableTh
                    label="Tổng nhập &amp; Công nợ"
                    fieldHint="supplier.totalPurchase"
                    ascKey="purchase-asc"
                    descKey="purchase-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) => setUi((p) => ({ ...p, sortBy: next as SupplierSortKey }))}
                    align="right"
                  />
                  <th>Trạng thái</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredSuppliers.map((supplier) => {
                  const tenure = computeTenure(supplier.partnerSince, today);
                  const scaledPurchase = supplier.totalPurchase;
                  const scaledDebt = supplier.debt;
                  return (
                    <tr key={supplier.id}>
                      <td>
                        <div className="flex items-start gap-2.5">
                          <div
                            className={`w-9 h-9 rounded-xl ${supplier.avatarBg} ${supplier.avatarColor} font-bold text-xs flex items-center justify-center shrink-0 border border-current/15`}
                          >
                            {supplier.initials}
                          </div>
                          <div>
                            <div className="font-semibold text-[var(--text)] leading-tight">
                              <HighlightText text={supplier.name} query={ui.search} />
                            </div>
                            <div className="text-[11px] text-[var(--muted)] mt-0.5">
                              {supplier.id} · MST {supplier.taxCode} · {supplier.province}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <div className="font-medium text-xs text-[var(--text)]">{supplier.category}</div>
                        <div className="text-[11px] text-[var(--muted)] mt-0.5">
                          {supplier.contactPerson} · {supplier.phone}
                        </div>
                      </td>

                      <td>
                        <div className="text-xs font-semibold text-[var(--heading-color)]">
                          Từ {tenure.monthYear} · {tenure.durationLabel}
                        </div>
                        <div className="mt-1">
                          <StatusPill label={tenure.tierLabel} tone={tenure.tierTone} />
                        </div>
                      </td>

                      <td className="text-right tabular-nums">
                        <div className="font-semibold text-[var(--text)]">
                          {formatCurrency(scaledPurchase)}
                        </div>
                        <div
                          className={`text-[11px] ${
                            scaledDebt > 0
                              ? "text-amber-600 dark:text-amber-400 font-medium"
                              : "text-[var(--muted)]"
                          }`}
                        >
                          Nợ: {formatCurrency(scaledDebt)} ({supplier.orderCount} đơn)
                        </div>
                      </td>

                      <td>
                        <StatusPill
                          label={supplier.status}
                          tone={supplier.status === "Đang giao dịch" ? "success" : "danger"}
                        />
                      </td>

                      <td className="text-right">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              const latest = await getSupplier(supplier.source.id);
                              setSelectedSupplier({ ...supplier, ...profile(latest) });
                            })
                          }
                        >
                          Hồ sơ NCC
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {/* DetailModal 1: Supplier Details */}
      <DetailModal
        isOpen={!!selectedSupplier}
        onClose={() => setSelectedSupplier(null)}
        title={selectedSupplier?.name ?? "Hồ sơ đối tác"}
        subtitle={
          selectedSupplier
            ? `${selectedSupplier.id} · MST ${selectedSupplier.taxCode} · Đối tác từ ${computeTenure(selectedSupplier.partnerSince, today).monthYear}`
            : ""
        }
        footer={
          selectedSupplier && (
            <div className="flex items-center justify-between flex-wrap gap-2 w-full">
              <button
                disabled={!manage || !selectedSupplier.isActive}
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const s = selectedSupplier;
                  setSelectedSupplier(null);
                  navigate("/purchases/new?supplier=" + s.source.id);
                  toast.info(`Bắt đầu lập đơn PO với ${s.name}`);
                }}
              >
                + Lập đơn mua PO với NCC này
              </button>
              <div className="flex items-center gap-2 ml-auto">
                {admin && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => {
                  const source = selectedSupplier.source;
                  setEditing(source);
                  setNewForm({
                    code: source.code, name: source.name, contactPerson: source.contactPerson, phone: source.phone,
                    category: source.category, email: source.email, province: source.province, address: source.address,
                    taxCode: source.taxCode, partnerSince: source.partnerSince, paymentTerm: source.paymentTerm,
                    foodSafetyStandard: source.foodSafetyStandard, isActive: source.isActive,
                  });
                  setSelectedSupplier(null);
                  setShowAddDrawer(true);
                }}>Sửa</button>}
                <button type="button" className="btn btn-secondary" onClick={() => setSelectedSupplier(null)}>
                  Đóng
                </button>
              </div>
            </div>
          )
        }
      >
        {selectedSupplier &&
          (() => {
            const tenure = computeTenure(selectedSupplier.partnerSince, today);
            return (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[var(--muted)]">Thời gian hợp tác</div>
                    <div className="text-sm font-bold text-[var(--heading-color)] mt-0.5">
                      Từ {tenure.monthYear} ({tenure.durationLabel})
                    </div>
                  </div>
                  <StatusPill label={tenure.tierLabel} tone={tenure.tierTone} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--border)] p-3 space-y-1.5">
                    <div className="font-semibold text-[var(--heading-color)]">Liên hệ &amp; Địa chỉ kho</div>
                    <div>
                      Người phụ trách: <strong>{selectedSupplier.contactPerson}</strong>
                    </div>
                    <div>
                      Hotline: <strong className="font-mono">{selectedSupplier.phone}</strong>
                    </div>
                    <div>
                      Email: <span className="text-sky-600">{selectedSupplier.email}</span>
                    </div>
                    <div>Địa chỉ: {selectedSupplier.address}</div>
                  </div>

                  <div className="rounded-xl border border-[var(--border)] p-3 space-y-1.5">
                    <div className="font-semibold text-[var(--heading-color)]">Điều khoản &amp; ATVSTP</div>
                    <div>
                      Kỳ hạn TT: <strong>{selectedSupplier.paymentTerm}</strong>
                    </div>
                    <div>
                      Chuẩn ATVSTP: <strong>{selectedSupplier.foodSafetyStandard}</strong>
                    </div>
                    <div>
                      Chi nhánh có đơn mua:{" "}
                      <strong>
                        {selectedSupplier.branchIds
                          .map((id) => query.data?.stores.find((s) => s.id === id)?.name ?? id)
                          .join(", ") || "—"}
                      </strong>
                    </div>
                    <div>
                      Số đơn đã đặt: <strong>{selectedSupplier.orderCount}</strong>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
      </DetailModal>
      {/* DetailModal 2: Add Supplier */}
      <DetailModal
        isOpen={showAddDrawer}
        onClose={() => {
          if (!busy) setShowAddDrawer(false);
        }}
        title={editing ? `Sửa nhà cung cấp · ${editing.code}` : "Thêm Nhà Cung Cấp Mới"}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => setShowAddDrawer(false)}
            >
              Hủy
            </button>
            <button
              type="submit"
              form="add-supplier-form"
              disabled={busy || !admin}
              className="btn btn-primary"
            >
              Lưu Nhà Cung Cấp
            </button>
          </div>
        }
      >
        <form id="add-supplier-form" onSubmit={handleAddSupplier}>
          <fieldset disabled={busy} className="space-y-3 text-xs">
          <div>
            <label className="form-label" htmlFor="sup-name">
              Tên Doanh Nghiệp / Nhà Cung Cấp *
            </label>
            <input
              id="sup-name"
              type="text"
              className="form-input"
              maxLength={160}
              value={newForm.name}
              onChange={(e) => setNewForm((c) => ({ ...c, name: e.target.value }))}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="sup-mst">
                Mã số thuế
              </label>
              <input
                id="sup-mst"
                className="form-input"
                value={newForm.taxCode}
                onChange={(e) => setNewForm((c) => ({ ...c, taxCode: e.target.value }))}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="sup-since">
                Bắt đầu hợp tác từ *
              </label>
              <DatePicker
                id="sup-since"
                value={newForm.partnerSince}
                onChange={(e) => setNewForm((c) => ({ ...c, partnerSince: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="sup-cat">
                Nhóm hàng
              </label>
              <select
                id="sup-cat"
                className="form-input form-select"
                value={newForm.category}
                onChange={(e) => setNewForm((c) => ({ ...c, category: e.target.value }))}
              >
                {Array.from(new Set([newForm.category, ...categories])).map((c) => (
                  <option key={c} value={c}>
                    {c || "—"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="sup-prov">
                Tỉnh / Thành phố
              </label>
              <input
                id="sup-prov"
                className="form-input"
                value={newForm.province}
                onChange={(e) => setNewForm((c) => ({ ...c, province: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="sup-contact">
                Người liên hệ {editing ? "" : "*"}
              </label>
              <input
                id="sup-contact"
                className="form-input"
                value={newForm.contactPerson}
                onChange={(e) => setNewForm((c) => ({ ...c, contactPerson: e.target.value }))}
                required={!editing}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="sup-phone">
                Hotline {editing ? "" : "*"}
              </label>
              <input
                id="sup-phone"
                className="form-input"
                maxLength={40}
                value={newForm.phone}
                onChange={(e) => setNewForm((c) => ({ ...c, phone: e.target.value }))}
                required={!editing}
              />
            </div>
          </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="form-label">Email
                <input type="email" maxLength={254} className="form-input" value={newForm.email} onChange={e => setNewForm({ ...newForm, email: e.target.value })} />
              </label>
              <label className="form-label">Địa chỉ
                <input maxLength={2000} className="form-input" value={newForm.address} onChange={e => setNewForm({ ...newForm, address: e.target.value })} />
              </label>
              <label className="form-label">Kỳ hạn thanh toán
                <input maxLength={2000} className="form-input" value={newForm.paymentTerm} onChange={e => setNewForm({ ...newForm, paymentTerm: e.target.value })} />
              </label>
              <label className="form-label">Chuẩn ATVSTP
                <input maxLength={2000} className="form-input" value={newForm.foodSafetyStandard} onChange={e => setNewForm({ ...newForm, foodSafetyStandard: e.target.value })} />
              </label>
            </div>
            {editing && (
              <label className="flex gap-2 items-center">
                <input type="checkbox" checked={newForm.isActive} onChange={e => setNewForm({ ...newForm, isActive: e.target.checked })} />
                Đang giao dịch
              </label>
            )}
          </fieldset>
        </form>
      </DetailModal>
    </div>
  );
}

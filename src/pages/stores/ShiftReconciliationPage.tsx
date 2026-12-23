import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { getBackendStaff } from "../../utils/backend-auth";
import { Link } from "react-router-dom";
import { reportBranches } from "../reports/report-ui";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { PaymentInbox } from "../sales/ShiftPayments";
import { canOperate, listStaff, staffRoleLabels } from "../shared/operations-api";
import { useCallback, useMemo, useState } from "react";
import { useToast } from "../../components/common/useToast";
import {
  ConfirmInline,
  EmptyState,
  FilterBar,
  HighlightText,
  InfoTip,
  KpiStrip,
  ScopeBadge,
  SegmentedControl,
  DetailModal,
  SortableTh,
  SortMenu,
  StatusPill,
  normalizeVi,
  usePageUiState,
  type PillTone,
  type SortOption,
} from "../../components/shared/ui-kit";
import { isCashier, isWarehouse, scopedBranch } from "../../utils/auth";
import { purchaseRights, validQty, difference } from "../purchases/purchase-api";
import { vietnamToday } from "../reports/report-api";
import {
  loadCounting,
  getRecord,
  changeRecord,
  saveDraft,
  type Reconciliation,
  type Count,
  type Entry,
} from "../inventory/count-api";
import { useFlowAction, staffName } from "../inventory/workflow-api";
import { formatCurrency, formatDate, sumBy } from "../shared/formatters";
type ReconciliationStatus = Lowercase<Reconciliation["status"]>;
type ReconciliationLine = Entry & { theoretical: string | null; stale: boolean };

type RecSortKey = "date-desc" | "date-asc" | "variance-desc" | "variance-asc";

const SORT_OPTIONS: SortOption<RecSortKey>[] = [
  { key: "date-desc", label: "Mới nhất", fieldLabel: "Ngày đối soát" },
  { key: "date-asc", label: "Cũ nhất", fieldLabel: "Ngày đối soát" },
  {
    key: "variance-desc",
    label: "Chênh lệch nhiều → ít",
    fieldLabel: "Giá trị chênh lệch",
  },
  {
    key: "variance-asc",
    label: "Chênh lệch ít → nhiều",
    fieldLabel: "Giá trị chênh lệch",
  },
];

const STATUS_LABEL: Record<ReconciliationStatus, string> = {
  draft: "Bản nháp",
  pending: "Chờ duyệt",
  approved: "Đã chốt & khóa",
};

const STATUS_TONE: Record<ReconciliationStatus, PillTone> = {
  draft: "neutral",
  pending: "warning",
  approved: "success",
};

const VARIANCE_REASONS = [
  "Hao hụt bán thành phẩm cuối ca",
  "Pha chế lỗi / Đổ vỡ",
  "Sai lệch kiểm đếm",
  "Chưa kịp nhập phiếu ca trước",
];

const HANDOVER_REASONS = [
  "Đổi ca giữa ngày theo lịch phân công",
  "Nhân viên mở ca hỗ trợ quầy phụ",
  "Ca trưởng đồng kiểm cuối ca",
];

export default function ShiftReconciliationPage() {
  const toast = useToast();
  const query = useInventoryQuery(loadCounting);
  const data = query.data;
  const rights = purchaseRights();
  const branchScope = scopedBranch();
  const canReadStaff = canOperate("users.read");
  const branches = useInventoryQuery(reportBranches);
  const loadStaff = useCallback(() => (canReadStaff ? listStaff() : Promise.resolve([])), [canReadStaff]);
  const directory = useInventoryQuery(loadStaff);
  const stores = (branches.data ?? []).map((branch) => ({
    id: branch.code,
    code: branch.code,
    name: branch.name,
  }));
  const today = vietnamToday();

  const isAdminOversight = !branchScope && !isWarehouse() && !isCashier();

  const [ui, setUi] = usePageUiState<{
    branch: string;
    tab: "all" | ReconciliationStatus;
    search: string;
    sortBy: RecSortKey;
    density: "normal" | "compact";
  }>("mw_ui_shift_rec_v1", {
    branch: branchScope ?? "ALL",
    tab: "all",
    search: "",
    sortBy: "date-desc",
    density: "normal",
  });

  const activeBranch = branchScope ?? ui.branch;

  // View / Edit / Create DetailModal state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<Reconciliation | null>(null);
  const [readOnlyView, setReadOnlyView] = useState(false);

  const [form, setForm] = useState<{
    storeId: string;
    date: string;
    shift: string;
    opener: string;
    counter: string;
    approver: string;
    note: string;
    handoverMismatchReason: string;
    lines: ReconciliationLine[];
  }>({
    storeId: "",
    date: today,
    shift: "Ca chiều",
    opener: "",
    counter: "",
    approver: "",
    note: "",
    handoverMismatchReason: "",
    lines: [],
  });

  const [staffDrawerOpen, setStaffDrawerOpen] = useState(false);
  const [staffBranchFilter, setStaffBranchFilter] = useState("ALL");

  const manager = getBackendStaff();
  const signers =
    directory.data &&
    manager?.role === "BRANCH_MANAGER" &&
    !directory.data.some((user) => user.id === manager.id)
      ? [...directory.data, manager]
      : (directory.data ?? []);
  const staffRows = signers.flatMap((user) => {
    if (user.status !== "ACTIVE") return [];
    return (branches.data ?? [])
      .filter((branch) => user.assignments.some((a) => a.branchId === branch.id))
      .map((branch) => ({
        id: user.id,
        code: user.employeeCode,
        storeId: branch.code,
        name: user.fullName + " · " + user.employeeCode,
        role: user.role === "POS_STAFF" ? "Thu ngân" : staffRoleLabels[user.role],
      }));
  });
  const visibleStaff = staffRows.filter(
    (row) => row.id !== manager?.id && (staffBranchFilter === "ALL" || row.storeId === staffBranchFilter),
  );

  const { busy, run } = useFlowAction(query.reload, () => setDrawerOpen(false));
  const branchCode = (id: string) =>
    branches.data?.find((b) => b.id === data?.warehouses.find((w) => w.id === id)?.branchId)?.code ??
    data?.warehouses.find((w) => w.id === id)?.code ??
    id;
  const counters =
    data?.warehouses.filter(
      (w) => w.kind === "COUNTER" && w.isActive && (!branchScope || branchCode(w.id) === branchScope),
    ) ?? [];
  const firstCounter = counters.find((w) => activeBranch === "ALL" || branchCode(w.id) === activeBranch);
  const canOperateBranch = !!firstCounter && rights.read && !isCashier();
  const staffLabel = (id: string) => signers.find((u) => u.id === id)?.fullName ?? staffName(id);
  const selectedWarehouse = counters.find((w) => w.id === form.storeId);
  const formStaff = [
    ...new Map(
      [...signers, ...(manager ? [manager] : [])]
        .filter(
          (u) =>
            u.status === "ACTIVE" &&
            (u.role === "ADMIN" ||
              u.id === manager?.id ||
              u.assignments.some(
                (a) =>
                  a.warehouseId === form.storeId ||
                  (a.branchId && a.branchId === selectedWarehouse?.branchId),
              )),
        )
        .map((u) => [u.id, { id: u.id, name: u.fullName, role: staffRoleLabels[u.role] }]),
    ).values(),
  ];
  const owns = (row: Reconciliation) => rights.admin || row.countedBy === manager?.id;
  const scopedReconciliations = (data?.records ?? [])
    .filter((row) => activeBranch === "ALL" || branchCode(row.warehouseId) === activeBranch)
    .map((row) => {
      const lines = row.countIds.map((id) => data?.byId.get(id)).filter((c): c is Count => !!c);
      const stale =
        lines.length !== row.countIds.length ||
        lines.some((c) => data?.lots.get(c.lotId)?.lockVersion !== c.lotVersion);
      const hidden = lines.length !== row.countIds.length || data?.blind;
      return {
        row,
        id: row.id,
        storeId: branchCode(row.warehouseId),
        date: row.date,
        shift: row.shift,
        note: row.note,
        status: row.status.toLowerCase() as ReconciliationStatus,
        opener: staffLabel(row.openerId),
        counter: staffLabel(row.countedBy),
        approver: row.approvedBy ? staffLabel(row.approvedBy) : "Chưa duyệt",
        handoverMismatchReason: row.handoverReason,
        lines,
        hidden,
        stale,
      };
    });
  function buildSessionLines(id: string, snapshots: Count[] = []): ReconciliationLine[] {
    const saved = new Map(snapshots.map((c) => [c.lotId, c]));
    return (data?.sheet ?? [])
      .filter((l) => l.warehouseId === id)
      .map((l) => {
        const previous = saved.get(l.id);
        const stale = !!previous && previous.lotVersion !== l.lockVersion;
        return {
          lotId: l.id,
          lotVersion: l.lockVersion,
          counted: stale ? "" : (previous?.counted ?? ""),
          theoretical: data?.blind ? null : l.quantity,
          reason: previous?.reason ?? "Kiểm kê cuối ca",
          stale,
        };
      });
  }
  function openCreateDrawer() {
    if (!firstCounter || busy || !manager) return;
    setReadOnlyView(false);
    setEditingRec(null);
    setForm({
      storeId: firstCounter.id,
      date: vietnamToday(),
      shift: "Ca chiều",
      opener: manager.id,
      counter: manager.id,
      approver: "",
      note: "",
      handoverMismatchReason: "",
      lines: buildSessionLines(firstCounter.id),
    });
    setDrawerOpen(true);
  }
  function openExistingDrawer(rec: (typeof scopedReconciliations)[number], view: boolean) {
    void run(async () => {
      const row = await getRecord(rec.id);
      if (row.lockVersion !== rec.row.lockVersion) {
        query.reload();
        toast.error("Biên bản đã thay đổi. Vui lòng mở lại.");
        return;
      }
      const snapshots = row.counts.filter((c): c is Count => !!c);
      const readonly = view || !owns(row) || row.status !== "DRAFT" || row.date !== vietnamToday();
      const lines = readonly
        ? snapshots.map((c) => ({
            lotId: c.lotId,
            lotVersion: c.lotVersion,
            counted: c.counted,
            reason: c.reason,
            theoretical: data?.blind ? null : c.theoretical,
            stale: false,
          }))
        : buildSessionLines(row.warehouseId, snapshots);
      if (
        snapshots.length !== row.countIds.length ||
        snapshots.some((c) => !lines.some((l) => l.lotId === c.lotId))
      ) {
        query.reload();
        toast.error("Thiếu dữ liệu lô, vui lòng tải lại biên bản.");
        return;
      }
      setReadOnlyView(readonly);
      setEditingRec(row);
      setForm({
        storeId: row.warehouseId,
        date: row.date,
        shift: row.shift,
        opener: row.openerId,
        counter: row.countedBy,
        approver: row.approvedBy ?? "",
        note: row.note,
        handoverMismatchReason: row.handoverReason,
        lines,
      });
      setDrawerOpen(true);
    });
  }
  const isFormMismatch = form.opener !== form.counter || (!readOnlyView && form.opener !== manager?.id);
  function saveRecord(status: "draft" | "pending") {
    if (readOnlyView || !manager || !selectedWarehouse) return;
    if (!form.opener || (isFormMismatch && !form.handoverMismatchReason.trim()))
      return toast.error("Kiểm tra người mở ca và lý do bàn giao.");
    if (form.lines.some((l) => l.stale && !l.counted))
      return toast.error("Tồn lô đã thay đổi. Cần đếm lại các dòng được đánh dấu.");
    if (form.lines.some((l) => l.counted && !validQty(l.counted)) || !form.lines.some((l) => l.counted))
      return toast.error("Nhập ít nhất một số đếm hợp lệ, tối đa 3 chữ số thập phân.");
    if (form.date !== vietnamToday()) return toast.error("Chỉ lập đối soát trong ngày hôm nay.");
    if (form.lines.filter((l) => l.counted !== "").length > 100)
      return toast.error("Mỗi biên bản có tối đa 100 lô.");
    void run(
      async () => {
        const saved = await saveDraft(
          {
            warehouseId: form.storeId,
            date: form.date,
            shift: form.shift,
            openerId: form.opener,
            note: form.note,
            handoverReason: isFormMismatch ? form.handoverMismatchReason.trim() : "",
            lines: form.lines,
          },
          editingRec,
        );
        setDrawerOpen(false);
        if (status === "pending") {
          try {
            await changeRecord(saved, "submit");
          } catch (error) {
            query.reload();
            toast.info("Đã lưu nháp. Kiểm tra trạng thái trước khi gửi lại.");
            throw error;
          }
        }
      },
      status === "draft" ? "Đã lưu nháp." : "Đã gửi duyệt.",
    );
  }
  function act(row: Reconciliation, action: "approve" | "withdraw" | "delete") {
    void run(
      () => changeRecord(row, action),
      {
        withdraw: "Đã rút biên bản về bản nháp.",
        approve: "Đã chốt và khóa biên bản.",
        delete: "Đã xóa biên bản.",
      }[action],
    );
  }
  const tabCounts = useMemo(() => {
    let draft = 0;
    let pending = 0;
    let approved = 0;
    for (const r of scopedReconciliations) {
      if (r.status === "draft") draft += 1;
      else if (r.status === "pending") pending += 1;
      else approved += 1;
    }
    return {
      all: scopedReconciliations.length,
      draft,
      pending,
      approved,
    };
  }, [scopedReconciliations]);

  const enrichedRows = useMemo(() => {
    const q = normalizeVi(ui.search.trim());
    const list = scopedReconciliations
      .filter((rec) => {
        if (ui.tab !== "all" && rec.status !== ui.tab) return false;
        if (q) {
          const blob = normalizeVi(
            `${rec.storeId} ${rec.date} ${rec.shift} ${rec.opener} ${rec.counter} ${rec.approver} ${rec.note}`,
          );
          if (!blob.includes(q)) return false;
        }
        return true;
      })
      .map((rec) => {
        const varianceValue = rec.hidden
          ? 0
          : sumBy(rec.lines, (l) => Math.abs(Number(l.variance) * Number(l.unitCost)));
        const differingLots = rec.hidden ? 0 : rec.lines.filter((l) => Number(l.variance) !== 0).length;
        const hasMismatchPerson = rec.row.openerId !== rec.row.countedBy;
        return {
          rec,
          varianceValue,
          differingLots,
          hasMismatchPerson,
        };
      });

    list.sort((a, b) => {
      if (ui.sortBy === "date-desc") return b.rec.date.localeCompare(a.rec.date);
      if (ui.sortBy === "date-asc") return a.rec.date.localeCompare(b.rec.date);
      if (ui.sortBy === "variance-asc") return a.varianceValue - b.varianceValue;
      return b.varianceValue - a.varianceValue;
    });
    return list;
  }, [scopedReconciliations, ui.tab, ui.search, ui.sortBy]);

  function exportCsv() {
    const header =
      "Ngay,Ca,Chi nhanh,Nguoi mo ca,Nguoi kiem ke,Nguoi duyet,Ly do giao ca,Chenh lech VND,Trang thai";
    const esc = (s: string) => '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replace(/"/g, '""') + '"';
    const rows = enrichedRows.map(({ rec, varianceValue }) =>
      [
        rec.date,
        esc(rec.shift),
        esc(rec.storeId),
        esc(rec.opener),
        esc(rec.counter),
        esc(rec.approver),
        esc(rec.handoverMismatchReason ?? ""),
        rec.hidden ? "" : varianceValue,
        esc(STATUS_LABEL[rec.status]),
      ].join(","),
    );
    const blob = new Blob(["\uFEFF" + [header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `doi-soat-kho-${activeBranch}-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Đã xuất báo cáo đối soát ca (.CSV).");
  }

  return (
    <div>
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Đối soát nguyên liệu cuối ca</h1>
          <p className="page-subtitle">Biên bản kho và thanh toán theo ca được đối soát riêng.</p>
        </div>
        <div className="page-header-actions flex-wrap">
          <button type="button" className="btn btn-secondary" onClick={exportCsv}>
            Xuất CSV
          </button>
          {canReadStaff && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setStaffBranchFilter(activeBranch);
                directory.reload();
                setStaffDrawerOpen(true);
              }}
            >
              Nhân sự chi nhánh
            </button>
          )}
          {canOperateBranch && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openCreateDrawer}
              disabled={busy || directory.loading}
            >
              + Lập đối soát cuối ca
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
          stores={stores}
          allLabel="Toàn chuỗi (Giám sát)"
          info={<InfoTip
              title="Quy tắc kiểm kê & chốt ca"
          summary={
            isAdminOversight
              ? "Chọn đúng quầy khi lập phiếu. Người duyệt phải khác người đếm. Biên bản đã chốt được khóa."
              : "Nhân sự Mở ca / Kiểm kê / Người duyệt phải thuộc đúng chi nhánh hiện tại và Người duyệt khác Người đếm. Biên bản đã chốt sẽ khóa cứng để bảo toàn lịch sử."
          }
          />}
        />
      </PageFilter>

      <InventoryError message={branches.error} retry={branches.reload} />
      {canOperate("payments.read") && branches.data && (
        <PaymentInbox key={activeBranch} branch={activeBranch} branches={branches.data} />
      )}
      <InventoryError message={query.error} retry={query.reload} />
      {query.loading && <p role="status">Đang tải đối soát kho…</p>}
      <InventoryError message={directory.error} retry={directory.reload} />

      {/* Stat Cards (app.css .stat-card) */}
      <KpiStrip
        items={[
          {
            key: "all",
            label: "Tổng biên bản",
            value: String(tabCounts.all),
            subLabel: "Trong phạm vi hiển thị",
            icon: "clipboard",
            tone: "primary",
          },
          {
            key: "pending",
            label: "Chờ quản lý duyệt",
            value: String(tabCounts.pending),
            subLabel: "Cần xác nhận chốt ca",
            icon: "clock",
            tone: "warning",
            valueTone: tabCounts.pending > 0 ? "warning" : "default",
          },
          {
            key: "draft",
            label: "Bản nháp",
            value: String(tabCounts.draft),
            subLabel: "Có thể chỉnh sửa hoặc xóa",
            icon: "balance",
            tone: "info",
          },
          {
            key: "approved",
            label: "Đã chốt & Khóa cứng",
            value: String(tabCounts.approved),
            subLabel: "Không thể sửa/xóa sau duyệt",
            icon: "document-check",
            tone: "success",
            valueTone: "success",
          },
        ]}
      />

      {/* Filter & Status Tabs */}
      <FilterBar
        className="report-tab-filters"
        search={ui.search}
        onSearchChange={(next) => setUi((p) => ({ ...p, search: next }))}
        searchPlaceholder="Tìm theo nhân sự mở ca, người đếm, người duyệt hoặc ngày..."
        density={ui.density}
        onToggleDensity={() =>
          setUi((p) => ({
            ...p,
            density: p.density === "compact" ? "normal" : "compact",
          }))
        }
        filters={
          <PageFilterField label="Trạng thái đối soát" wide>
            <SegmentedControl<"all" | ReconciliationStatus>
              ariaLabel="Trạng thái đối soát"
              value={ui.tab}
              onChange={(next) => setUi((p) => ({ ...p, tab: next }))}
              options={[
                { value: "all", label: "Tất cả", badge: tabCounts.all },
                { value: "pending", label: "Chờ duyệt", badge: tabCounts.pending },
                { value: "draft", label: "Nháp", badge: tabCounts.draft },
                { value: "approved", label: "Đã khóa", badge: tabCounts.approved },
              ]}
            />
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

      {/* Main Reconciliations Table */}
      <section className="card p-0 overflow-hidden">
        {enrichedRows.length === 0 ? (
          <EmptyState
            title="Chưa có phiếu đối soát ca nào trong phạm vi hiển thị."
            actionLabel={canOperateBranch && !busy ? "+ Lập đối soát đầu tiên" : undefined}
            onAction={canOperateBranch && !busy ? openCreateDrawer : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className={`data-table ${ui.density === "compact" ? "text-xs" : ""}`}>
              <thead>
                <tr>
                  <SortableTh
                    label="Ngày & Ca"
                    fieldHint="rec.date"
                    ascKey="date-asc"
                    descKey="date-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) => setUi((p) => ({ ...p, sortBy: next as RecSortKey }))}
                  />
                  <th>Chi nhánh</th>
                  <th>Bàn giao nhân sự (Mở → Kiểm kê → Duyệt)</th>
                  <SortableTh
                    label="Chênh lệch"
                    fieldHint="varianceValue"
                    ascKey="variance-asc"
                    descKey="variance-desc"
                    currentSort={ui.sortBy}
                    onSort={(next) => setUi((p) => ({ ...p, sortBy: next as RecSortKey }))}
                  />
                  <th>Trạng thái</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {enrichedRows.map(({ rec, varianceValue, differingLots, hasMismatchPerson }) => {
                  const isLocked = rec.status === "approved";
                  const hasWarnBorder = varianceValue > 0 || hasMismatchPerson;
                  return (
                    <tr key={rec.id} className={hasWarnBorder ? "border-l-4 border-l-amber-500" : ""}>
                      <td>
                        <div className="font-semibold text-[var(--text)]">{formatDate(rec.date)}</div>
                        <div className="text-[11px] text-[var(--muted)]">
                          {rec.shift} · {rec.row.countIds.length} dòng NL
                        </div>
                      </td>

                      <td>
                        <div className="font-semibold text-[var(--text)]">{rec.storeId}</div>
                        <div className="text-[11px] text-[var(--muted)]">
                          {data?.warehouses.find((w) => w.id === rec.row.warehouseId)?.name}
                        </div>
                      </td>

                      <td>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span>
                            Mở:{" "}
                            <strong>
                              <HighlightText text={rec.opener} query={ui.search} />
                            </strong>
                          </span>
                          <span className="text-[var(--muted)]">→</span>
                          <span>
                            Đếm:{" "}
                            <strong>
                              <HighlightText text={rec.counter} query={ui.search} />
                            </strong>
                          </span>
                          {hasMismatchPerson && (
                            <StatusPill
                              label="Đổi người giao ca"
                              tone="warning"
                              title={rec.handoverMismatchReason || "Người mở ca khác người kiểm kê"}
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--muted)] mt-0.5">
                          Duyệt: <HighlightText text={rec.approver} query={ui.search} />
                          {rec.handoverMismatchReason && <span> · Lý do: {rec.handoverMismatchReason}</span>}
                        </div>
                      </td>

                      <td className="tabular-nums">
                        {rec.hidden ? (
                          "—"
                        ) : differingLots > 0 ? (
                          <div>
                            <div className="font-semibold text-amber-600 dark:text-amber-400">
                              {formatCurrency(varianceValue)}
                            </div>
                            <div className="text-[11px] text-[var(--muted)]">
                              {differingLots} lô chênh lệch
                            </div>
                          </div>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            Khớp sổ (0 đ)
                          </span>
                        )}
                      </td>

                      <td>
                        <StatusPill label={STATUS_LABEL[rec.status]} tone={STATUS_TONE[rec.status]} />
                        {!isLocked && rec.stale && <p className="text-xs">Cần kiểm đếm lại</p>}
                      </td>

                      <td>
                        <div
                          className="ml-auto flex flex-wrap items-center justify-end gap-1.5"
                          style={rec.status === "pending" && owns(rec.row) ? { width: 215 } : undefined}
                        >
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm inline-flex items-center gap-1"
                            onClick={() => openExistingDrawer(rec, true)}
                          >
                            <svg
                              width="11"
                              height="11"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              aria-hidden="true"
                            >
                              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                            </svg>
                            <span>Xem phiếu</span>
                          </button>
                          {!isLocked && !busy && (
                            <>
                              {owns(rec.row) &&
                                rec.status === "draft" &&
                                rec.date === today &&
                                counters.some((w) => w.id === rec.row.warehouseId) && (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => openExistingDrawer(rec, false)}
                                  >
                                    Sửa
                                  </button>
                                )}
                              {rec.status === "pending" &&
                                !rec.stale &&
                                data?.canApprove &&
                                rec.row.countedBy !== manager?.id &&
                                rec.lines.every((c) => c.countedBy !== manager?.id) && (
                                  <ConfirmInline
                                    triggerLabel="Duyệt & Khóa"
                                    confirmText="Chốt tồn & khóa vĩnh viễn?"
                                    tone="primary"
                                    onConfirm={() => act(rec.row, "approve")}
                                  />
                                )}
                              {owns(rec.row) && rec.status === "pending" && (
                                <ConfirmInline
                                  triggerLabel="Rút về nháp"
                                  confirmText="Rút biên bản về nháp?"
                                  onConfirm={() => act(rec.row, "withdraw")}
                                />
                              )}
                              {owns(rec.row) && (
                                <ConfirmInline
                                  triggerLabel="Xóa"
                                  confirmText="Xóa phiếu chưa chốt?"
                                  tone="danger"
                                  onConfirm={() => act(rec.row, "delete")}
                                />
                              )}
                            </>
                          )}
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

      {/* DetailModal 1: Create / Edit / View Reconciliation */}
      <DetailModal
        isOpen={drawerOpen}
        onClose={() => !busy && setDrawerOpen(false)}
        title={
          readOnlyView
            ? `Chi tiết biên bản đối soát (${branchCode(form.storeId)})`
            : editingRec
              ? `Chỉnh sửa đối soát ca (${branchCode(form.storeId)})`
              : `Lập đối soát kiểm kê cuối ca`
        }
        subtitle={
          readOnlyView
            ? `Biên bản kho · ${formatDate(form.date)} · ${form.shift}`
            : "Bỏ trống lô chưa đếm. Nhập 0 nếu đã đếm và hết tồn."
        }
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="text-xs text-[var(--muted)]">
              {readOnlyView
                ? "Chế độ xem biên bản."
                : "Mọi thay đổi chỉ cập nhật tồn kho quầy khi bấm Duyệt & Khóa."}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => setDrawerOpen(false)}
              >
                {readOnlyView ? "Đóng" : "Hủy"}
              </button>
              {!readOnlyView && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => saveRecord("draft")}
                  >
                    Lưu nháp
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => saveRecord("pending")}
                  >
                    Lưu chờ duyệt
                  </button>
                </>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="form-label" htmlFor="rec-store">
                Chi nhánh *
              </label>
              <select
                id="rec-store"
                className="form-input form-select"
                disabled={readOnlyView || !!editingRec}
                value={form.storeId}
                onChange={(e) => {
                  const nextStore = e.target.value;
                  setForm((cur) => ({
                    ...cur,
                    storeId: nextStore,
                    opener: manager?.id ?? "",
                    handoverMismatchReason: "",
                    lines: buildSessionLines(nextStore),
                  }));
                }}
              >
                {!selectedWarehouse && <option value={form.storeId}>{branchCode(form.storeId)}</option>}
                {counters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {branchCode(s.id)} · {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="rec-date">
                Ngày đối soát *
              </label>
              <input id="rec-date" type="date" className="form-input" readOnly value={form.date} />
            </div>
            <div>
              <label className="form-label" htmlFor="rec-shift">
                Ca làm việc *
              </label>
              <select
                id="rec-shift"
                className="form-input form-select"
                disabled={readOnlyView || !!editingRec}
                value={form.shift}
                onChange={(e) => setForm((cur) => ({ ...cur, shift: e.target.value }))}
              >
                {!["Ca sáng", "Ca chiều", "Ca tối"].includes(form.shift) && <option>{form.shift}</option>}
                <option>Ca sáng</option>
                <option value="Ca chiều">Ca chiều</option>
                <option value="Ca tối">Ca tối</option>
              </select>
            </div>
          </div>

          {/* Branch-Constrained Staff Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="form-label" htmlFor="rec-opener">
                Người mở ca (thuộc {branchCode(form.storeId)}) *
              </label>
              <select
                id="rec-opener"
                className="form-input form-select"
                disabled={readOnlyView}
                value={form.opener}
                onChange={(e) =>
                  setForm((cur) => ({ ...cur, opener: e.target.value, handoverMismatchReason: "" }))
                }
              >
                {!formStaff.some((s) => s.id === form.opener) && (
                  <option value={form.opener} disabled>
                    {staffLabel(form.opener)}
                  </option>
                )}
                {formStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.role})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="form-label" htmlFor="rec-counter">
                Người đóng / Kiểm kê *
              </label>
              <select id="rec-counter" className="form-input form-select" disabled value={form.counter}>
                <option value={form.counter}>{staffLabel(form.counter)}</option>
              </select>
            </div>

            <div>
              <label className="form-label" htmlFor="rec-approver">
                Người duyệt (khác người đếm)
              </label>
              <select id="rec-approver" className="form-input form-select" disabled value={form.approver}>
                <option value={form.approver}>
                  {form.approver ? staffLabel(form.approver) : "Chưa duyệt"}
                </option>
              </select>
            </div>
          </div>

          {/* Opener !== Counter Warning & Mandatory Reason */}
          {isFormMismatch && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-950/20 p-3 space-y-2">
              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Người mở ca ({staffLabel(form.opener)}) khác người kiểm kê hoặc người cập nhật. Vui lòng ghi
                lý do bàn giao.
              </div>
              {!readOnlyView && (
                <div className="flex flex-wrap gap-1.5">
                  {HANDOVER_REASONS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setForm((cur) => ({
                          ...cur,
                          handoverMismatchReason: preset,
                        }))
                      }
                      className={`px-2 py-0.5 rounded-full text-[11px] border ${
                        form.handoverMismatchReason === preset
                          ? "bg-amber-600 text-white border-amber-600"
                          : "bg-[var(--surface)] border-[var(--border)] text-[var(--text)]"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              )}
              <input
                type="text"
                maxLength={2000}
                disabled={readOnlyView}
                placeholder="Nhập lý do thay người giao ca / đồng kiểm..."
                value={form.handoverMismatchReason}
                onChange={(e) =>
                  setForm((cur) => ({
                    ...cur,
                    handoverMismatchReason: e.target.value,
                  }))
                }
                className="form-input text-xs"
              />
            </div>
          )}

          {/* Lines Table */}
          <div className="rounded-xl border border-[var(--border)] overflow-x-auto">
            <table className="data-table text-xs">
              <thead>
                <tr>
                  <th>Nguyên liệu tại quầy</th>
                  <th className="text-right">Đầu ca</th>
                  <th className="text-right">Bán + Hủy</th>
                  <th className="text-right">Lý thuyết</th>
                  <th className="text-right">Thực đếm</th>
                  <th className="text-right">Chênh lệch</th>
                </tr>
              </thead>
              <tbody>
                {form.lines.map((line, idx) => {
                  const lot = data?.lots.get(line.lotId);
                  const diff =
                    line.theoretical === null || !line.counted
                      ? null
                      : difference(line.theoretical, line.counted);
                  return (
                    <tr key={line.lotId}>
                      <td>
                        <div className="font-semibold text-[var(--text)]">{lot?.itemName ?? line.lotId}</div>
                          <div className="text-xs text-[var(--muted)]">{lot?.code ?? line.lotId} · {lot?.baseUnit ?? "—"}{line.stale && " · Đếm lại"}</div>
                        </td>
                        <td className="text-right">—</td>
                        <td className="text-right">—</td>
                      <td className="text-right tabular-nums font-medium">{line.theoretical ?? "—"}</td>
                      <td className="text-right">
                        <input
                          type="number"
                          min={0}
                          step="0.001"
                          aria-label={"Thực đếm " + (lot?.code ?? line.lotId)}
                          disabled={readOnlyView}
                          value={line.counted}
                          onChange={(e) => {
                            const val = e.target.value;
                            setForm((cur) => ({
                              ...cur,
                              lines: cur.lines.map((item, i) =>
                                i === idx ? { ...item, counted: val } : item,
                              ),
                            }));
                          }}
                          className="w-24 h-7 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 text-right tabular-nums text-xs"
                        />
                      </td>
                      <td className="text-right tabular-nums">
                        <div>
                          {diff === null ? (
                            "—"
                          ) : diff === 0 ? (
                            <span className="text-emerald-600 font-medium">Khớp</span>
                          ) : (
                            <span className="font-semibold text-amber-600">
                              {diff > 0 ? "−" : "+"}
                              {Math.abs(diff)}
                            </span>
                          )}
                          {!readOnlyView && line.counted && (
                            <div className="mt-1 flex flex-wrap justify-end gap-1">
                              {["Kiểm kê cuối ca", ...VARIANCE_REASONS].map((rs) => (
                                <button
                                  key={rs}
                                  type="button"
                                  onClick={() =>
                                    setForm((cur) => ({
                                      ...cur,
                                      lines: cur.lines.map((item, i) =>
                                        i === idx ? { ...item, reason: rs } : item,
                                      ),
                                    }))
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[10px] border ${
                                    line.reason === rs
                                      ? "bg-slate-800 text-white border-slate-800"
                                      : "border-[var(--border)] text-[var(--muted)]"
                                  }`}
                                >
                                  {rs}
                                </button>
                              ))}
                            </div>
                          )}
                          {line.counted && line.reason && (
                            <div className="text-[10px] text-[var(--muted)] mt-0.5">{line.reason}</div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div>
            <label className="form-label" htmlFor="rec-note">
              Ghi chú kiểm kê
            </label>
            <input
              id="rec-note"
              disabled={readOnlyView}
              maxLength={2000}
              className="form-input text-xs"
              placeholder="Ghi chú thêm cho ca tiếp theo hoặc quản lý duyệt..."
              value={form.note}
              onChange={(e) => setForm((cur) => ({ ...cur, note: e.target.value }))}
            />
          </div>
        </div>
      </DetailModal>

      {/* DetailModal 2: Admin Staff Assignment across Branches */}
      <DetailModal
        isOpen={staffDrawerOpen}
        onClose={() => setStaffDrawerOpen(false)}
        title="Nhân sự chi nhánh"
        subtitle="Tài khoản đang hoạt động theo phân công."
        size="lg"
        footer={
          <div className="flex justify-end">
            <button type="button" className="btn btn-secondary" onClick={() => setStaffDrawerOpen(false)}>
              Đóng
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <PageFilter label="Bộ lọc phân công nhân sự">
            <div>
            <label className="form-label" htmlFor="staff-br-filter">
              Xem nhân sự chi nhánh:
            </label>
            <PageFilterSelect
              id="staff-br-filter"
              value={staffBranchFilter}
              disabled={!!branchScope}
              onChange={(e) => setStaffBranchFilter(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 text-xs"
            >
              <option value="ALL">Tất cả chi nhánh</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id} · {s.name}
                </option>
              ))}
            </PageFilterSelect>
            </div>
          </PageFilter>

          {canOperate("staffAssignments.create") && (
            <Link className="btn btn-primary" to="/users/operations">
              Phân công nhân sự
            </Link>
          )}
          <InventoryError message={directory.error} retry={directory.reload} />
          {directory.loading && <p role="status">Đang tải nhân sự…</p>}
          {directory.data && branches.data && visibleStaff.length === 0 && (
            <p>Chưa có nhân sự được phân công.</p>
          )}
          <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
            {visibleStaff.map((st) => (
              <div
                key={st.id + st.storeId}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-[var(--text)]">{st.name}</div>
                  <div className="text-[11px] text-[var(--muted)]">{st.role}</div>
                </div>
                <span className="font-mono">{st.storeId}</span>
              </div>
            ))}
          </div>
        </div>
      </DetailModal>
    </div>
  );
}

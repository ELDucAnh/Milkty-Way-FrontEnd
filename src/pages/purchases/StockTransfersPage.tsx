import PageFilter, { PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { ReceivingWindowHint } from "../settings/ReceivingSchedule";
import { useMemo, useState, type FormEvent } from "react";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import DatePicker from "../../components/common/DatePicker";
import Modal from "../../components/common/Modal";
import RowActions from "../../components/common/RowActions";
import { DetailModal } from "../../components/shared/ui-kit";
import StatCard from "../../components/common/StatCard";
import { useToast } from "../../components/common/useToast";
import KpiIcon from "../shared/KpiIcon";
import { useInventoryQuery, InventoryError } from "../inventory/inventory-ui";
import { stockError } from "../inventory/stock-api";
import { documentCode, validQty, purchaseRights } from "../purchases/purchase-api";
import { vietnamToday as getTodayISO } from "../reports/report-api";
import { formatDate, makeId } from "../shared/formatters";
import {
  loadTransfers,
  readFlow,
  saveFlow,
  transition,
  useFlowAction,
  getStore,
  getIngredient,
  availableLotQuantity,
  planLots,
  remainingPlan,
  milli,
  positive,
  transferView,
  type Transfer,
  type AllocationTicket,
  type AllocationStatus,
} from "../inventory/workflow-api";
type Shift = string;

interface DraftLine {
  id: string;
  lotId: string;
  quantity: string;
}
const STATUS_LABEL: Record<AllocationStatus, string> = {
  draft: "Bản nháp",
  "pending-dispatch": "Chờ xuất",
  "in-transit": "Đang giao",
  received: "Đã nhận",
  discrepancy: "Có chênh lệch",
};
const STATUS_VARIANT = {
  draft: "gray",
  "pending-dispatch": "warning",
  "in-transit": "info",
  received: "success",
  discrepancy: "danger",
} as const;

export default function StockTransfersPage() {
  const toast = useToast();
  const query = useInventoryQuery(loadTransfers, stockError);
  const data = query.data ?? {
    ingredients: [],
    sources: [],
    stores: [],
    lots: [],
    plans: [],
    allocations: [],
  };
  const { actor, read } = purchaseRights();
  const canDispatch = read && !!actor?.permissions.includes("inventory.transferDispatch");
  const canReceive = read && !!actor?.permissions.includes("inventory.transferReceive");
  const canResolve = canReceive && (actor?.role === "ADMIN" || actor?.role === "BRANCH_MANAGER");
  const { busy, run } = useFlowAction(query.reload, () => {
    setCreateOpen(false);
    setReceiveTicket(null);
  });
  const [sourceId, setSourceId] = useState("");
  const [code, setCode] = useState("");
  const source = data.sources.find((w) => w.id === sourceId);
  const targets = data.stores.filter(
    (w) => w.id !== sourceId && w.kind !== "CENTRAL" && (source?.kind !== "COUNTER" || w.kind === "COUNTER"),
  );
  const inScope = (id: string) => read && data.sources.some((w) => w.id === id);
  const [search, setSearch] = useState("");
  const [storeFilter, setStoreFilter] = useState("all");
  const [shiftFilter, setShiftFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [applied, setApplied] = useState({
    search: "",
    store: "all",
    shift: "all",
    status: "all",
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [detailTicket, setDetailTicket] = useState<AllocationTicket | null>(null);
  const [receiveTicket, setReceiveTicket] = useState<AllocationTicket | null>(null);
  const [receiveLines, setReceiveLines] = useState<Record<string, string>>({});
  const [receiveReason, setReceiveReason] = useState("");
  const [createError, setCreateError] = useState("");
  const [receiveError, setReceiveError] = useState("");
  const kitchenLots = data.lots
    .filter((l) => l.warehouseId === sourceId && availableLotQuantity(l) > 0)
    .sort((a, b) => (a.expiryDate ?? "9999").localeCompare(b.expiryDate ?? "9999"));
  const [form, setForm] = useState({
    planId: "",
    storeId: data.stores[0]?.id ?? "",
    date: getTodayISO(),
    shift: "Ca sáng" as Shift,
    sender: actor?.fullName ?? "",
  });
  const [draftLines, setDraftLines] = useState<DraftLine[]>([
    {
      id: makeId("allocation-line"),
      lotId: "",
      quantity: "",
    },
  ]);
  const rows = useMemo(
    () =>
      data.allocations.filter((ticket) => {
        const query = applied.search.trim().toLocaleLowerCase("vi-VN");
        const store = getStore(data, ticket.storeId);
        return (
          (!query ||
            `${ticket.code} ${store?.name ?? ""} ${ticket.lines.map((line) => getIngredient(data, line.ingredientId)?.name).join(" ")}`
              .toLocaleLowerCase("vi-VN")
              .includes(query)) &&
          (applied.store === "all" || ticket.storeId === applied.store) &&
          (applied.shift === "all" || ticket.shift === applied.shift) &&
          (applied.status === "all" || ticket.status === applied.status)
        );
      }),
    [data.allocations, data.stores, data.ingredients, applied],
  );
  const inTransit = data.allocations.filter((ticket) => ticket.status === "in-transit").length;
  const pendingDispatch = data.allocations.filter((ticket) => ticket.status === "pending-dispatch").length;
  const discrepancies = data.allocations.filter((ticket) => ticket.status === "discrepancy").length;

  function applyFilters() {
    setApplied({
      search,
      store: storeFilter,
      shift: shiftFilter,
      status: statusFilter,
    });
  }
  function clearFilters() {
    setSearch("");
    setStoreFilter("all");
    setShiftFilter("all");
    setStatusFilter("all");
    setApplied({ search: "", store: "all", shift: "all", status: "all" });
  }
  function selectPlan(planId: string) {
    const plan = data.plans.find((item) => item.id === planId);
    setForm((current) => ({
      ...current,
      planId,
      ...(plan ? { storeId: plan.storeId, date: plan.date, shift: plan.shift } : {}),
    }));
    const picks = plan ? planLots(plan, data.allocations, kitchenLots) : [];
    setDraftLines(
      (picks.length ? picks : [{ lotId: "", quantity: "" }]).map((l) => ({ ...l, id: makeId("line") })),
    );
  }
  function changeSource(id: string) {
    setSourceId(id);
    setForm((f) => ({ ...f, planId: "", storeId: "", date: getTodayISO(), shift: "Ca sáng" }));
    setDraftLines([{ id: makeId("line"), lotId: "", quantity: "" }]);
  }
  function submitAllocation(event: FormEvent) {
    event.preventDefault();
    if (
      !canDispatch || !inScope(sourceId) ||
      !targets.some((w) => w.id === form.storeId) ||
      !form.date ||
      !draftLines.length ||
      draftLines.length > 100
    )
      return setCreateError("Chọn kho nguồn, kho nhận và từ 1 đến 100 dòng hàng.");
    const plan = data.plans.find((p) => p.id === form.planId);
    const remaining = plan ? remainingPlan(plan, data.allocations) : null;
    const used = new Set<string>();
    for (const line of draftLines) {
      const lot = kitchenLots.find((l) => l.id === line.lotId);
      if (
        !lot ||
        used.has(line.lotId) ||
        !positive(line.quantity) ||
        Number(line.quantity) > availableLotQuantity(lot)
      )
        return setCreateError("Kiểm tra lô trùng, số lượng và tồn khả dụng.");
      used.add(line.lotId);
      if (remaining) {
        const left = (remaining.get(lot.inventoryItemId) ?? 0) - milli(line.quantity);
        if (left < 0) return setCreateError("Vượt số lượng còn được cấp của kế hoạch.");
        remaining.set(lot.inventoryItemId, left);
      }
    }
    void run(
      () =>
        saveFlow("transfers", {
          code,
          sourceId,
          destinationId: form.storeId,
          date: form.date,
          shift: form.shift,
          planId: form.planId || null,
          lines: draftLines.map((l) => ({ lotId: l.lotId, proposedQuantity: l.quantity })),
        }),
      "Đã lưu phiếu nháp",
      () => setCreateOpen(false),
    );
  }
  function dispatch(ticket: AllocationTicket) {
    if (!canDispatch || !inScope(ticket.sourceId)) return;
    void run(() => transition("transfers", ticket, "dispatch"), "Đã xuất giao");
  }
  function requestDispatch(ticket: AllocationTicket) {
    if (!canDispatch || !inScope(ticket.sourceId)) return;
    void run(() => transition("transfers", ticket, "request-dispatch"), "Đã gửi chờ xuất");
  }
  function openReceive(ticket: AllocationTicket) {
    const resolving = ticket.status === "discrepancy";
    if (!(resolving ? canResolve : canReceive) || !inScope(ticket.storeId)) return;
    void run(async () => {
      const latest = await readFlow<Transfer>("transfers/" + ticket.id);
      if (latest.status !== (resolving ? "DISCREPANCY" : "IN_TRANSIT") || !inScope(latest.destinationId)) {
        toast.error("Trạng thái phiếu đã thay đổi. Kiểm tra lại trước khi tiếp tục.");
        query.reload();
        return;
      }
      setReceiveTicket(transferView(latest, data.lots));
      setReceiveLines(Object.fromEntries(latest.lines.map((l) => [l.id, l.sentQuantity])));
      setReceiveReason("");
      setReceiveError("");
    });
  }
  function confirmReceive(event: FormEvent) {
    event.preventDefault();
    if (!receiveTicket || !canReceive || !inScope(receiveTicket.storeId)) return;
    if (receiveTicket.status === "discrepancy") {
      const resolution = receiveReason.trim();
      if (!canResolve) return;
      if (!resolution || resolution.length > 1000) {
        setReceiveError("Nhập nội dung xử lý chênh lệch, tối đa 1.000 ký tự.");
        return;
      }
      void run(() => transition("transfers", receiveTicket, "receive", { resolution }),
        "Đã xử lý chênh lệch.", () => setReceiveTicket(null));
      return;
    }
    if (receiveTicket.status !== "in-transit") return;
    const updatedLines = receiveTicket.lines.map((line) => ({
      ...line,
      receivedQuantity: Number(receiveLines[line.id]),
    }));
    if (
      updatedLines.some(
        (line) =>
          !validQty(receiveLines[line.id] ?? "") ||
          line.receivedQuantity! < 0 ||
          line.receivedQuantity! > line.sentQuantity,
      )
    ) {
      setReceiveError("Lượng thực nhận phải từ 0 đến lượng thực cấp.");
      return;
    }
    const mismatch = updatedLines.some((line) => line.receivedQuantity !== line.sentQuantity);

    if (mismatch && !receiveReason.trim()) {
      setReceiveError("Phiếu có chênh lệch thực cấp và thực nhận. Vui lòng ghi rõ lý do.");
      return;
    }
    void run(
      () =>
        transition("transfers", receiveTicket, "receive", {
          reason: receiveReason.trim(),
          lines: receiveTicket.lines.map((l) => ({ id: l.id, receivedQuantity: receiveLines[l.id] })),
        }),
      "Đã ghi thực nhận",
      () => setReceiveTicket(null),
    );
  }
  return (
    <div>
      <InventoryError message={query.error} retry={query.reload} />
      {query.loading && <p role="status">Đang tải dữ liệu…</p>}{" "}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb parent={{ label: "Kế hoạch phân phối", to: "/distribution/planning" }} />
          <h1 className="page-title">Cấp phát nguyên liệu theo ca</h1>
          <p className="page-subtitle">Lập phiếu theo kho nguồn, kho nhận và ca.</p>
        </div>
        <div className="page-header-actions">
          <button
            disabled={busy || !canDispatch || !data.sources.length || !data.stores.length}
            className="btn btn-primary"
            onClick={() => {
              setCreateError("");
              setCode(documentCode("CP"));
              changeSource(data.sources[0]?.id ?? "");
              setCreateOpen(true);
            }}
          >
            Tạo phiếu cấp phát
          </button>
        </div>
      </div>
      <section className="mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Phiếu trong tháng"
            value={String(
              data.allocations.filter((t) => t.date.slice(0, 7) === getTodayISO().slice(0, 7)).length,
            )}
            subLabel="Theo ngày cấp phát"
            tone="primary"
            icon={<KpiIcon kind="transfer" size={18} strokeWidth={2} />}
          />
          <StatCard
            label="Chờ xuất"
            value={String(pendingDispatch)}
            subLabel="Chưa trừ tồn kho nguồn"
            tone="warning"
            icon={<KpiIcon kind="clock-compact" size={18} strokeWidth={2} />}
          />
          <StatCard
            label="Đang giao"
            value={String(inTransit)}
            subLabel="Chưa cộng tồn quầy"
            tone="info"
            icon={<KpiIcon kind="truck" size={18} strokeWidth={2} />}
          />
          <StatCard
            label="Có chênh lệch"
            value={String(discrepancies)}
            subLabel="Cần đối chiếu"
            tone="warning"
            icon={<KpiIcon kind="warning" size={18} strokeWidth={2} />}
          />
        </div>
      </section>
      <section className="card mb-6 border-l-4 border-[var(--info)]">
        <h2 className="text-sm font-bold mb-1">Quy trình cấp phát</h2>
        <p className="text-sm text-[var(--muted)]">
          Nháp → Chờ xuất → Đang giao → Đã nhận / Có chênh lệch. Xuất giao trừ tồn kho nguồn; chỉ khi cửa hàng
          xác nhận, lượng thực nhận mới cộng vào tồn vận hành tại quầy.
        </p>
      </section>
      <PageFilter className="transfer-filters" onClear={clearFilters} onApply={applyFilters}>
          <div>
            <label className="form-label" htmlFor="allocation-search">
              Tìm kiếm
            </label>
            <input
              id="allocation-search"
              className="form-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Mã phiếu, cửa hàng, nguyên liệu..."
            />
          </div>
          <div>
            <label className="form-label" htmlFor="allocation-store-filter">
              Cửa hàng
            </label>
            <PageFilterSelect
              id="allocation-store-filter"
              value={storeFilter}
              onChange={(event) => setStoreFilter(event.target.value)}
            >
              <option value="all">Tất cả</option>
              {data.stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.code} · {store.name}
                </option>
              ))}
            </PageFilterSelect>
          </div>
          <div>
            <label className="form-label" htmlFor="allocation-shift-filter">
              Ca
            </label>
            <PageFilterSelect
              id="allocation-shift-filter"
              value={shiftFilter}
              onChange={(event) => setShiftFilter(event.target.value)}
            >
              <option value="all">Tất cả ca</option>
              <option>Ca sáng</option>
              <option>Ca chiều</option>
              <option>Ca tối</option>
            </PageFilterSelect>
          </div>
          <div>
            <label className="form-label" htmlFor="allocation-status-filter">
              Trạng thái
            </label>
            <PageFilterSelect
              id="allocation-status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">Tất cả</option>
              {Object.entries(STATUS_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </PageFilterSelect>
          </div>
      </PageFilter>

      <section className="card p-0 overflow-hidden">
        <div className="p-4 md:p-5 border-b border-[var(--border)]">
          <h2 className="font-bold">Phiếu cấp phát theo ngày và ca</h2>
        </div>
        <DataTable>
          <table className="w-full text-sm text-left">
            <thead className="bg-[var(--background)] text-[var(--muted)]">
              <tr>
                {[
                  "Mã phiếu",
                  "Nguồn → Cửa hàng",
                  "Ngày / ca",
                  "Số dòng / hàng",
                  "Trạng thái",
                  "Thao tác",
                ].map((label) => (
                  <th key={label} className={`px-3 py-3 font-semibold whitespace-nowrap${label === "Thao tác" ? " text-right" : ""}`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--muted)]">
                    Không có phiếu cấp phát phù hợp.
                  </td>
                </tr>
              ) : rows.map((ticket) => {
                const sourceName = data.sources.find((w) => w.id === ticket.sourceId)?.name ?? ticket.sourceId;
                const dest = getStore(data, ticket.storeId);
                const menuItem = "w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)] disabled:opacity-50";
                return (
                  <tr key={ticket.id} className="border-t border-[var(--border)]">
                    <td className="px-3 py-3">
                      <button type="button" className="font-semibold text-[var(--primary)] hover:underline" onClick={() => setDetailTicket(ticket)}>
                        {ticket.code}
                      </button>
                      <div className="text-xs text-[var(--muted)]">
                        {ticket.planId ? "KH liên kết" : "Cấp phát thủ công"}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div>{sourceName}</div>
                      <div className="text-xs text-[var(--muted)]">→ {dest?.code} · {dest?.name ?? ticket.storeId}</div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div>{formatDate(ticket.date)}</div>
                      <div className="text-xs text-[var(--muted)]">{ticket.shift}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold">{ticket.lines.length} dòng</div>
                      <div className="text-xs text-[var(--muted)] truncate max-w-[200px]">
                        {ticket.lines.map((l) => getIngredient(data, l.ingredientId)?.name).filter(Boolean).join(", ")}
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge variant={STATUS_VARIANT[ticket.status]}>{STATUS_LABEL[ticket.status]}</Badge>
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {ticket.status === "draft" && canDispatch && inScope(ticket.sourceId) && (
                          <button type="button" disabled={busy} className="btn btn-secondary btn-sm whitespace-nowrap" onClick={() => requestDispatch(ticket)}>
                            Gửi chờ xuất
                          </button>
                        )}
                        {ticket.status === "pending-dispatch" && canDispatch && inScope(ticket.sourceId) && (
                          <button type="button" disabled={busy} className="btn btn-primary btn-sm whitespace-nowrap" onClick={() => dispatch(ticket)}>
                            Duyệt xuất
                          </button>
                        )}
                        {ticket.status === "in-transit" && canReceive && inScope(ticket.storeId) && (
                          <button type="button" disabled={busy} className="btn btn-primary btn-sm whitespace-nowrap" onClick={() => openReceive(ticket)}>
                            Xác nhận nhận
                          </button>
                        )}
                        {ticket.status === "discrepancy" && canResolve && inScope(ticket.storeId) && (
                          <button type="button" disabled={busy} className="btn btn-danger btn-sm whitespace-nowrap" onClick={() => openReceive(ticket)}>
                            Duyệt chênh lệch
                          </button>
                        )}
                        <RowActions
                          label={`Thao tác ${ticket.code}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                        >
                          <button type="button" className={menuItem} onClick={() => setDetailTicket(ticket)}>
                            Xem chi tiết
                          </button>
                          {ticket.status === "draft" && canDispatch && inScope(ticket.sourceId) && (
                            <button type="button" disabled={busy} className={`${menuItem} text-[var(--primary)]`} onClick={() => requestDispatch(ticket)}>
                              Gửi chờ xuất
                            </button>
                          )}
                          {ticket.status === "pending-dispatch" && canDispatch && inScope(ticket.sourceId) && (
                            <button type="button" disabled={busy} className={`${menuItem} text-[var(--primary)]`} onClick={() => dispatch(ticket)}>
                              Duyệt xuất
                            </button>
                          )}
                          {ticket.status === "in-transit" && canReceive && inScope(ticket.storeId) && (
                            <button type="button" disabled={busy} className={`${menuItem} text-[var(--primary)]`} onClick={() => openReceive(ticket)}>
                              Xác nhận nhận
                            </button>
                          )}
                          {ticket.status === "discrepancy" && canResolve && inScope(ticket.storeId) && (
                            <button type="button" disabled={busy} className={`${menuItem} text-[var(--danger)]`} onClick={() => openReceive(ticket)}>
                              Duyệt chênh lệch
                            </button>
                          )}
                        </RowActions>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DataTable>
      </section>
      {detailTicket && (
        <DetailModal
          isOpen
          size="lg"
          title={`Chi tiết phiếu cấp phát ${detailTicket.code}`}
          subtitle={`${formatDate(detailTicket.date)} · ${detailTicket.shift}`}
          onClose={() => setDetailTicket(null)}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              {detailTicket.status === "draft" && canDispatch && inScope(detailTicket.sourceId) && (
                <button type="button" disabled={busy} className="btn btn-secondary" onClick={() => { setDetailTicket(null); requestDispatch(detailTicket); }}>
                  Gửi chờ xuất
                </button>
              )}
              {detailTicket.status === "pending-dispatch" && canDispatch && inScope(detailTicket.sourceId) && (
                <button type="button" disabled={busy} className="btn btn-primary" onClick={() => { setDetailTicket(null); dispatch(detailTicket); }}>
                  Duyệt xuất
                </button>
              )}
              {detailTicket.status === "in-transit" && canReceive && inScope(detailTicket.storeId) && (
                <button type="button" disabled={busy} className="btn btn-primary" onClick={() => { setDetailTicket(null); openReceive(detailTicket); }}>
                  Xác nhận nhận
                </button>
              )}
              {detailTicket.status === "discrepancy" && canResolve && inScope(detailTicket.storeId) && (
                <button type="button" disabled={busy} className="btn btn-danger" onClick={() => { setDetailTicket(null); openReceive(detailTicket); }}>
                  Duyệt chênh lệch
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={() => setDetailTicket(null)}>Đóng</button>
            </div>
          }
        >
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><dt className="text-xs text-[var(--muted)]">Kho nguồn</dt><dd className="font-medium">{data.sources.find((w) => w.id === detailTicket.sourceId)?.name ?? detailTicket.sourceId}</dd></div>
              <div><dt className="text-xs text-[var(--muted)]">Cửa hàng nhận</dt><dd className="font-medium">{getStore(data, detailTicket.storeId)?.code} · {getStore(data, detailTicket.storeId)?.name ?? detailTicket.storeId}</dd></div>
              <div><dt className="text-xs text-[var(--muted)]">Giao / Nhận</dt><dd>Giao: {detailTicket.sender} · Nhận: {detailTicket.receiver}{detailTicket.resolvedAt ? ` · Xử lý: ${detailTicket.resolver}` : ""}</dd></div>
              <div><dt className="text-xs text-[var(--muted)]">Trạng thái</dt><dd><Badge variant={STATUS_VARIANT[detailTicket.status]}>{STATUS_LABEL[detailTicket.status]}</Badge></dd></div>
              {detailTicket.discrepancyReason && (
                <div className="sm:col-span-2"><dt className="text-xs text-[var(--muted)]">Lý do chênh lệch</dt><dd className="text-[var(--danger)]">{detailTicket.discrepancyReason}</dd></div>
              )}
              {detailTicket.discrepancyResolution && (
                <div className="sm:col-span-2"><dt className="text-xs text-[var(--muted)]">Kết quả xử lý</dt><dd>{detailTicket.discrepancyResolution}</dd></div>
              )}
            </dl>
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--background)] text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Mẻ / Nguyên liệu</th>
                    <th className="px-3 py-2 font-semibold text-right">Đề xuất</th>
                    <th className="px-3 py-2 font-semibold text-right">Thực cấp</th>
                    <th className="px-3 py-2 font-semibold text-right">Thực nhận</th>
                  </tr>
                </thead>
                <tbody>
                  {detailTicket.lines.map((line) => (
                    <tr key={line.id} className="border-t border-[var(--border)]">
                      <td className="px-3 py-2">{line.batchId} · {getIngredient(data, line.ingredientId)?.name}</td>
                      <td className="px-3 py-2 text-right">{line.proposedQuantity} {line.unit}</td>
                      <td className="px-3 py-2 text-right">{line.sentQuantity ? `${line.sentQuantity} ${line.unit}` : "—"}</td>
                      <td className="px-3 py-2 text-right">
                        {line.receivedQuantity == null ? "—" : `${line.receivedQuantity} ${line.unit}`}
                        {line.shortQuantity != null && line.shortQuantity > 0 && (
                          <div className="text-[var(--danger)]">Thiếu {line.shortQuantity} {line.unit}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </DetailModal>
      )}
      <Modal
        isOpen={createOpen}
        title="Tạo phiếu cấp phát theo ca"
        size="xl"
        onClose={() => setCreateOpen(false)}
      >
        <form className="space-y-3" onSubmit={submitAllocation}>
          <label className="form-label">
            Kho nguồn
            <select
              className="form-input"
              value={sourceId}
              onChange={(e) => changeSource(e.target.value)}
              required
            >
              {data.sources.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <div>
            <label className="form-label" htmlFor="allocation-plan">
              Kế hoạch liên quan
            </label>
            <select
              id="allocation-plan"
              className="form-input form-select"
              value={form.planId}
              onChange={(event) => selectPlan(event.target.value)}
            >
              <option value="">Tạo thủ công</option>
              {data.plans
                .filter((plan) => plan.status === "approved" && targets.some((t) => t.id === plan.storeId))
                .map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.code} · {getStore(data, plan.storeId)?.name} · {plan.shift}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="allocation-store">
              Cửa hàng nhận *
            </label>
            <select
              id="allocation-store"
              disabled={!!form.planId}
              className="form-input form-select"
              value={form.storeId}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  storeId: event.target.value,
                }))
              }
            >
              <option value="">Chọn kho nhận</option>
              {targets.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.code} · {store.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="allocation-date">
                Ngày cấp phát *
              </label>
              <DatePicker
                id="allocation-date"
                disabled={!!form.planId}
                value={form.date}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    date: event.target.value,
                  }))
                }
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="allocation-shift">
                Ca *
              </label>
              <select
                id="allocation-shift"
                disabled={!!form.planId}
                className="form-input form-select"
                value={form.shift}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    shift: event.target.value as Shift,
                  }))
                }
              >
                {!["Ca sáng", "Ca chiều", "Ca tối"].includes(form.shift) && <option>{form.shift}</option>}{" "}
                <option>Ca sáng</option>
                <option>Ca chiều</option>
                <option>Ca tối</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label" htmlFor="allocation-sender">
                Người giao *
              </label>
              <input id="allocation-sender" className="form-input" value={form.sender} readOnly />
            </div>
            <div>
              <label className="form-label" htmlFor="allocation-receiver">
                Người nhận
              </label>
              <input
                id="allocation-receiver"
                className="form-input"
                value="Theo tài khoản xác nhận nhận hàng"
                readOnly
              />
            </div>
          </div>
          <section className="card p-0 overflow-hidden">
            <div className="p-3 border-b border-[var(--border)] flex justify-between">
              <div>
                <h3 className="font-semibold">Nguyên liệu / mẻ đạt</h3>
                <p className="text-xs text-[var(--muted)]">
                  Chỉ chọn lô đạt, còn hạn và chưa giữ chỗ tại kho nguồn.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  setDraftLines((current) => [
                    ...current,
                    {
                      id: makeId("allocation-line"),
                      lotId: "",
                      quantity: "",
                    },
                  ])
                }
              >
                + Thêm dòng
              </button>
            </div>
            <DataTable>
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {["Lô / mẻ", "Khả dụng", "Lượng đề xuất", ""].map((label) => (
                      <th key={label} className="px-2 py-2 text-left">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {draftLines.map((line) => {
                    const lot = kitchenLots.find((item) => item.id === line.lotId);
                    return (
                      <tr key={line.id} className="border-t border-[var(--border)]">
                        <td className="px-2 py-2">
                          <select
                            aria-label="Lô mẻ"
                            className="form-input form-select min-w-[220px]"
                            value={line.lotId}
                            onChange={(event) =>
                              setDraftLines((current) =>
                                current.map((item) =>
                                  item.id === line.id ? { ...item, lotId: event.target.value } : item,
                                ),
                              )
                            }
                          >
                            <option value="">Chọn lô</option>{" "}
                            {kitchenLots.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.lotCode} · {getIngredient(data, option.ingredientId)?.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          {lot
                            ? `${availableLotQuantity(lot)} ${getIngredient(data, lot.ingredientId)?.baseUnit}`
                            : "Không có tồn đạt"}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label="Lượng đề xuất"
                            type="number"
                            min="0.001"
                            step="0.001"
                            max={lot ? availableLotQuantity(lot) : undefined}
                            className="form-input w-32"
                            value={line.quantity}
                            onChange={(event) =>
                              setDraftLines((current) =>
                                current.map((item) =>
                                  item.id === line.id ? { ...item, quantity: event.target.value } : item,
                                ),
                              )
                            }
                            required
                          />
                        </td>
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={draftLines.length <= 1}
                            onClick={() =>
                              setDraftLines((current) => current.filter((item) => item.id !== line.id))
                            }
                          >
                            Bớt
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DataTable>
          </section>
          {createError && (
            <p role="alert" className="text-sm text-[var(--danger)]">
              {createError}
            </p>
          )}
          {inScope(form.storeId) && <ReceivingWindowHint warehouseId={form.storeId} date={form.date} shift={form.shift} />}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
              Hủy
            </button>
            <button type="submit" disabled={busy} className="btn btn-primary">
              Lưu phiếu nháp
            </button>
          </div>
        </form>
      </Modal>
      <Modal
        isOpen={!!receiveTicket}
        title={`${receiveTicket?.status === "discrepancy" ? "Xử lý chênh lệch" : "Xác nhận nhận"} · ${receiveTicket?.code ?? ""}`}
        size="lg"
        onClose={() => setReceiveTicket(null)}
      >
        {receiveTicket && (
          <form className="space-y-3" onSubmit={confirmReceive}>
            <p className="text-sm text-[var(--muted)]">
              {receiveTicket.status === "discrepancy"
                ? "Tồn kho đã ghi nhận theo lần kiểm nhận. Xác nhận này chỉ lưu cách xử lý chênh lệch."
                : "Chỉ số lượng thực nhận dưới đây mới được cộng vào tồn vận hành tại quầy."}
            </p>
            <ReceivingWindowHint warehouseId={receiveTicket.storeId} date={receiveTicket.date} shift={receiveTicket.shift} />
            {receiveTicket.status === "discrepancy" && receiveTicket.discrepancyReason && <p className="text-sm">
              Lý do kiểm nhận · {receiveTicket.discrepancyReason}
            </p>}
            {receiveTicket.lines.map((line) => (
              <div key={line.id}>
                <label className="form-label" htmlFor={`received-${line.id}`}>
                  {getIngredient(data, line.ingredientId)?.name ?? "Lô"} · {line.batchId} · đã cấp {line.sentQuantity}{" "}
                  {line.unit}
                </label>
                <input
                  id={`received-${line.id}`}
                  type="number"
                  min="0"
                  max={line.sentQuantity}
                  step="0.001"
                  className="form-input"
                  value={receiveTicket.status === "discrepancy" ? line.receivedQuantity ?? 0 : receiveLines[line.id] ?? "0"}
                  readOnly={receiveTicket.status === "discrepancy"}
                  onChange={(event) =>
                    setReceiveLines((current) => ({
                      ...current,
                      [line.id]: event.target.value,
                    }))
                  }
                  required
                />
              </div>
            ))}
            <div>
              <label className="form-label" htmlFor="allocation-discrepancy">
                {receiveTicket.status === "discrepancy" ? "Nội dung xử lý chênh lệch" : "Lý do chênh lệch / từ chối"}
              </label>
              <textarea
                id="allocation-discrepancy"
                rows={2}
                maxLength={1000}
                required={receiveTicket.status === "discrepancy"}
                className="form-input form-textarea"
                value={receiveReason}
                onChange={(event) => setReceiveReason(event.target.value)}
              />
            </div>
            {receiveError && (
              <p role="alert" className="text-sm text-[var(--danger)]">
                {receiveError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setReceiveTicket(null)}>
                Hủy
              </button>
              <button type="submit" disabled={busy} className="btn btn-primary">
                {receiveTicket.status === "discrepancy" ? "Xác nhận xử lý" : "Chốt thực nhận"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import DatePicker from "../../components/common/DatePicker";
import { useState, type FormEvent } from "react";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import RowActions from "../../components/common/RowActions";
import StatCard from "../../components/common/StatCard";
import { ConfirmInline, DetailModal } from "../../components/shared/ui-kit";
import KpiIcon from "../shared/KpiIcon";
import { formatCurrency } from "../shared/formatters";
import { documentCode, purchaseRights, validQty } from "../purchases/purchase-api";
import { vietnamToday } from "../reports/report-api";
import { InventoryError, useInventoryQuery } from "./inventory-ui";
import { canApproveCount, loadCounting } from "./count-api";
import { saveFlow, useFlowAction } from "./workflow-api";
const POSITION_LABEL = {
  CENTRAL: "Kho tổng",
  KITCHEN: "Khu chế biến tập trung",
  COUNTER: "Quầy vận hành cửa hàng",
};
const REASONS = [
  "Hết hạn",
  "Nấu/chế biến hỏng",
  "Pha sai",
  "Đổ vỡ",
  "Sai lệch kiểm đếm",
  "Nghi ngờ thất thoát",
  "Khác",
];

export default function StockAdjustmentPage() {
  const query = useInventoryQuery(loadCounting);
  const data = query.data;
  const rights = purchaseRights();
  const canCount = rights.read && !!rights.actor?.permissions.includes("inventory.count");
  const counter = rights.actor?.fullName ?? "";
  const date = vietnamToday();
  const warehouses = data?.warehouses.filter((w) => w.isActive) ?? [];
  const [store, setStore] = useState("");
  const current =
    warehouses.find((w) => w.id === store) ?? warehouses.find((w) => w.kind === "COUNTER") ?? warehouses[0];
  const position = current?.kind ?? "COUNTER";
  const stores = warehouses.filter((w) => w.kind === position);
  const [shift, setShift] = useState("Ca tối");
  const [lotId, setLotId] = useState("");
  const [counted, setCounted] = useState("");
  const [reason, setReason] = useState(REASONS[4]);
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "PENDING" | "APPROVED">("all");
  const [detailId, setDetailId] = useState<string | null>(null);
  const eligibleLots = data?.sheet.filter((l) => l.warehouseId === current?.id) ?? [];
  const selectedLot = eligibleLots.find((l) => l.id === lotId) ?? eligibleLots[0];
  const [code, setCode] = useState(() => documentCode("KK"));
  function reset() {
    setCounted("");
    setNote("");
    setCode(documentCode("KK"));
  }
  const { busy, run } = useFlowAction(query.reload, reset);
  function chooseWarehouse(id: string) {
    setStore(id);
    setLotId("");
    reset();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!selectedLot || !validQty(counted) || !canCount || date !== vietnamToday()) return;
    void run(
      () =>
        saveFlow("counts", {
          code,
          lotId: selectedLot.id,
          date,
          shift: position === "COUNTER" ? shift : null,
          lotVersion: selectedLot.lockVersion,
          counted,
          reason,
          note,
        }),
      "Đã gửi số đếm.",
      reset,
    );
  }
  const pending = data?.standalone.filter((c) => c.status === "PENDING") ?? [];
  const pendingValue = pending.reduce((n, c) => n + Math.abs(Number(c.variance) * Number(c.unitCost)), 0);
  const counts =
    data?.standalone.filter((c) =>
      (statusFilter === "all" || c.status === statusFilter) &&
      [c.code, c.lotId, data.lots.get(c.lotId)?.itemName, data.lots.get(c.lotId)?.code]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    ) ?? [];
  if (!rights.read) return <p>Bạn chưa có quyền xem kho.</p>;
  if (!data)
    return query.loading ? (
      <p role="status">Đang tải kiểm kê…</p>
    ) : (
      <InventoryError message={query.error} retry={query.reload} />
    );
  return (
    <div>
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/inventory/ingredients" />
          <h1 className="page-title">Kiểm kê &amp; điều chỉnh</h1>
          <p className="page-subtitle">
            Kiểm đếm tại kho tổng, khu chế biến hoặc quầy vận hành; điều chỉnh tồn chỉ sau khi duyệt.
          </p>
        </div>
      </div>
      <section className="mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Phiếu chờ duyệt"
            value={String(pending.length)}
            subLabel="Không tự sửa tồn"
            tone="warning"
            icon={<KpiIcon kind="clock" />}
          />
          <StatCard
            label="Giá trị chênh lệch chờ duyệt"
            value={data.blind ? "—" : formatCurrency(pendingValue)}
            subLabel="Theo giá vốn của lô"
            tone="warning"
            icon={<KpiIcon kind="balance" />}
          />
          <StatCard
            label="Vị trí kiểm kê"
            value={String(warehouses.length)}
            subLabel="Kho tổng · khu chế biến · quầy"
            tone="info"
            icon={<KpiIcon kind="clipboard" />}
          />
          <StatCard
            label="Lô hết hạn/cách ly"
            value={String(
              data.sheet.filter((l) => l.quality !== "PASS" || (l.expiryDate && l.expiryDate <= date)).length,
            )}
            subLabel="Không thuộc tồn khả dụng"
            tone="danger"
            icon={<KpiIcon kind="warning" />}
          />
        </div>
      </section>
      <section className="card mb-6 border-l-4 border-[var(--info)]">
        <h2 className="text-sm font-bold mb-1">{data.blind ? "Kiểm kê mù" : "Kiểm kê mở"}</h2>
        <p className="text-sm text-[var(--muted)]">
          {data.blind
            ? "Tồn sổ và chênh lệch được ẩn khi kiểm kê mù."
            : "Tồn sổ của lô đang chọn: " + (selectedLot?.quantity ?? "—")}
        </p>
      </section>

      {canCount && (
        <form className="card mb-6" onSubmit={submit}>
          <h2 className="font-bold mb-4">Ghi nhận số đếm thực tế</h2>
          {!selectedLot && <p role="status">Không có lô để kiểm kê tại vị trí này.</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <div>
              <label className="form-label" htmlFor="count-position">
                Vị trí kiểm kê *
              </label>
              <select
                id="count-position"
                disabled={busy}
                className="form-input form-select"
                value={position}
                onChange={(e) => chooseWarehouse(warehouses.find((w) => w.kind === e.target.value)?.id ?? "")}
              >
                {Array.from(new Set(warehouses.map((w) => w.kind))).map((k) => (
                  <option key={k} value={k}>
                    {POSITION_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
            {(position === "COUNTER" || stores.length > 1) && (
              <div>
                <label className="form-label" htmlFor="count-store">
                  {position === "COUNTER" ? "Cửa hàng" : "Kho"} *
                </label>
                <select
                  id="count-store"
                  disabled={busy || stores.length < 2}
                  className="form-input form-select"
                  value={current?.id ?? ""}
                  onChange={(e) => chooseWarehouse(e.target.value)}
                >
                  {stores.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.code} · {store.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="form-label" htmlFor="count-date">
                Ngày chốt *
              </label>
              <DatePicker
                id="count-date"
                value={date}
                min={date}
                max={date}
                onChange={() => {}}
                required
              />
            </div>
            {position === "COUNTER" && (
              <div>
                <label className="form-label" htmlFor="count-shift">
                  Ca
                </label>
                <select
                  id="count-shift"
                  className="form-input form-select"
                  value={shift}
                  onChange={(event) => {
                    setCounted("");
                    setShift(event.target.value);
                  }}
                >
                  <option>Ca sáng</option>
                  <option>Ca chiều</option>
                  <option>Ca tối</option>
                </select>
              </div>
            )}
            <div>
              <label className="form-label" htmlFor="count-lot">
                Nguyên liệu / lô *
              </label>
              <select
                id="count-lot"
                className="form-input form-select"
                value={selectedLot?.id ?? ""}
                onChange={(event) => {
                  setCounted("");
                  setLotId(event.target.value);
                }}
                required
              >
                {eligibleLots.map((lot) => (
                  <option key={lot.id} value={lot.id}>
                    {lot.itemName} · {lot.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="count-actual">
                Tồn thực đếm ({selectedLot?.baseUnit ?? "đơn vị"}) *
              </label>
              <input
                id="count-actual"
                type="number"
                min="0"
                step="0.001"
                className="form-input"
                value={counted}
                onChange={(event) => setCounted(event.target.value)}
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="count-counter">
                Người kiểm đếm *
              </label>
              <input id="count-counter" className="form-input" value={counter} readOnly required />
            </div>
            <div>
              <label className="form-label" htmlFor="count-reason">
                Nguyên nhân *
              </label>
              <select
                id="count-reason"
                className="form-input form-select"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              >
                {REASONS.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="form-label" htmlFor="count-note">
                Ghi chú / chứng từ
              </label>
              <textarea
                id="count-note"
                rows={1}
                maxLength={2000}
                className="form-input block min-h-[42px] resize-y"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end mt-4">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || !selectedLot || !validQty(counted)}
            >
              Gửi số đếm &amp; tính chênh lệch
            </button>
          </div>
        </form>
      )}

      <PageFilter label="Bộ lọc phiếu kiểm kê">
        <PageFilterField label="Tìm phiếu kiểm kê" htmlFor="stock-count-search">
          <input
            id="stock-count-search"
            className="form-input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm mã phiếu hoặc nguyên liệu..."
          />
        </PageFilterField>
        <PageFilterField label="Trạng thái" htmlFor="stock-count-status">
          <PageFilterSelect
            id="stock-count-status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as "all" | "PENDING" | "APPROVED")}
          >
            <option value="all">Tất cả</option>
            <option value="PENDING">Chờ duyệt ({pending.length})</option>
            <option value="APPROVED">Đã duyệt</option>
          </PageFilterSelect>
        </PageFilterField>
      </PageFilter>
      <section className="card p-0 overflow-hidden">
        <div className="p-4 md:p-5 border-b border-[var(--border)] flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="font-bold">Phiếu kiểm kê</h2>
            <p className="text-sm text-[var(--muted)] mt-1">
              Chênh lệch = tồn lý thuyết khi gửi − thực đếm. Phiếu thuộc đối soát được duyệt theo ca.
            </p>
          </div>
        </div>
        <DataTable>
          <table className="w-full text-sm text-left">
            <thead className="bg-[var(--background)] text-[var(--muted)]">
              <tr>
                {[
                  "Mã phiếu",
                  "Ngày & vị trí",
                  "Nguyên liệu / lô",
                  "Thực đếm / chênh lệch",
                  "Trạng thái",
                  "Thao tác",
                ].map((label) => (
                  <th
                    key={label}
                    className={`px-3 py-3 font-semibold whitespace-nowrap ${label === "Thao tác" ? "text-right" : ""}`}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {counts.length === 0 && (
                <tr className="border-t border-[var(--border)]">
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--muted)]">
                    Chưa có phiếu kiểm kê phù hợp.
                  </td>
                </tr>
              )}
              {counts.map((record) => {
                const lot = data.lots.get(record.lotId);
                const location = data.warehouses.find((w) => w.id === lot?.warehouseId)?.name ?? "—";
                const stale = record.status === "PENDING" && lot?.lockVersion !== record.lotVersion;
                const canApprove =
                  record.status === "PENDING" &&
                  !stale &&
                  canApproveCount(rights, data.countApproval) &&
                  record.countedBy !== rights.actor?.id;
                const needsOtherApprover =
                  record.status === "PENDING" &&
                  !stale &&
                  canApproveCount(rights, data.countApproval) &&
                  record.countedBy === rights.actor?.id;
                const hidden = data.blind && record.status === "PENDING" && !canApprove;
                const variance = hidden ? 0 : Number(record.variance);
                return (
                  <tr key={record.id} className="border-t border-[var(--border)]">
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        className="font-semibold text-[var(--primary)] hover:underline text-left"
                        onClick={() => setDetailId(record.id)}
                      >
                        {record.code}
                      </button>
                      <div className="text-xs text-[var(--muted)]">{record.reason}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div>{record.date}</div>
                      <div className="text-xs text-[var(--muted)]">
                        {location}
                        {record.shift ? ` · ${record.shift}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium">{lot?.itemName ?? "—"}</div>
                      <div className="text-xs text-[var(--muted)] font-mono">{lot?.code ?? record.lotId}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium tabular-nums">
                        {record.counted} {lot?.baseUnit ?? ""}
                      </div>
                      <div
                        className={`text-xs font-semibold ${hidden ? "text-[var(--muted)]" : variance > 0 ? "text-[var(--danger)]" : variance < 0 ? "text-[var(--info)]" : "text-[var(--success)]"}`}
                      >
                        {hidden
                          ? "Ẩn khi kiểm kê mù"
                          : variance > 0
                            ? `Thiếu ${variance}`
                            : variance < 0
                              ? `Thừa ${Math.abs(variance)}`
                              : "Khớp"}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={record.status === "APPROVED" ? "success" : "warning"}>
                        {record.status === "APPROVED" ? "Đã duyệt" : "Chờ duyệt"}
                      </Badge>
                      {stale && (
                        <div className="text-[11px] text-[var(--danger)] mt-1">
                          Lô đã thay đổi, cần đếm lại
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canApprove && !busy && (
                          <ConfirmInline
                            triggerLabel="Duyệt"
                            confirmText="Duyệt điều chỉnh tồn?"
                            tone="primary"
                            onConfirm={() =>
                              void run(
                                () => saveFlow("counts/" + record.id + "/approve", {}),
                                "Đã duyệt điều chỉnh.",
                                reset,
                              )
                            }
                          />
                        )}
                        {needsOtherApprover && (
                          <span
                            className="text-[11px] text-[var(--muted)]"
                            title="Theo quy định kiểm soát, người kiểm đếm không được tự duyệt phiếu."
                          >
                            Cần người duyệt khác
                          </span>
                        )}
                        <RowActions
                          label={`Thao tác ${record.code}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                        >
                          <button
                            type="button"
                            className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)]"
                            onClick={() => setDetailId(record.id)}
                          >
                            Xem chi tiết
                          </button>
                          {canApprove && (
                            <button
                              type="button"
                              className="w-full rounded-lg px-2.5 py-2 text-left font-medium text-[var(--primary)] hover:bg-[var(--background)]"
                              disabled={busy}
                              onClick={() =>
                                void run(
                                  () => saveFlow("counts/" + record.id + "/approve", {}),
                                  "Đã duyệt điều chỉnh.",
                                  reset,
                                )
                              }
                            >
                              Duyệt điều chỉnh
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
      {(() => {
        const record = detailId ? data.standalone.find((c) => c.id === detailId) : undefined;
        if (!record) return null;
        const lot = data.lots.get(record.lotId);
        const location = data.warehouses.find((w) => w.id === lot?.warehouseId)?.name ?? "—";
        const stale = record.status === "PENDING" && lot?.lockVersion !== record.lotVersion;
        const canApprove =
          record.status === "PENDING" &&
          !stale &&
          canApproveCount(rights, data.countApproval) &&
          record.countedBy !== rights.actor?.id;
        const needsOtherApprover =
          record.status === "PENDING" &&
          !stale &&
          canApproveCount(rights, data.countApproval) &&
          record.countedBy === rights.actor?.id;
        const hidden = data.blind && record.status === "PENDING" && !canApprove;
        const variance = hidden ? 0 : Number(record.variance);
        return (
          <DetailModal
            isOpen
            onClose={() => setDetailId(null)}
            title={`Phiếu kiểm kê · ${record.code}`}
            subtitle={`${record.date} · ${location}${record.shift ? ` · ${record.shift}` : ""}`}
            badge={
              <Badge variant={record.status === "APPROVED" ? "success" : "warning"}>
                {record.status === "APPROVED" ? "Đã duyệt" : "Chờ duyệt"}
              </Badge>
            }
            size="md"
            footer={
              <div className="flex flex-wrap items-center justify-end gap-2">
                {needsOtherApprover && (
                  <span
                    className="mr-auto text-xs text-[var(--muted)]"
                    title="Theo quy định kiểm soát, người kiểm đếm không được tự duyệt phiếu."
                  >
                    Cần người duyệt khác (không thể tự duyệt phiếu mình đếm).
                  </span>
                )}
                {canApprove && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => {
                      setDetailId(null);
                      void run(
                        () => saveFlow("counts/" + record.id + "/approve", {}),
                        "Đã duyệt điều chỉnh.",
                        reset,
                      );
                    }}
                  >
                    Duyệt điều chỉnh
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => setDetailId(null)}>
                  Đóng
                </button>
              </div>
            }
          >
            {stale && (
              <p className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]">
                Tồn sổ của lô đã thay đổi sau thời điểm kiểm đếm. Cần lập phiếu đếm lại.
              </p>
            )}
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-[var(--muted)]">Nguyên liệu / lô</dt>
                <dd className="font-semibold">
                  {lot?.itemName ?? "—"} <span className="font-mono text-xs text-[var(--muted)]">({lot?.code ?? record.lotId})</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Ca kiểm kê</dt>
                <dd className="font-medium">{record.shift ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Tồn lý thuyết (khi gửi)</dt>
                <dd className="font-medium tabular-nums">
                  {hidden ? "Ẩn khi kiểm kê mù" : `${record.theoretical} ${lot?.baseUnit ?? ""}`}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Tồn thực đếm</dt>
                <dd className="font-semibold tabular-nums">
                  {record.counted} {lot?.baseUnit ?? ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Chênh lệch</dt>
                <dd
                  className={`font-semibold ${hidden ? "text-[var(--muted)]" : variance > 0 ? "text-[var(--danger)]" : variance < 0 ? "text-[var(--info)]" : "text-[var(--success)]"}`}
                >
                  {hidden
                    ? "Ẩn khi kiểm kê mù"
                    : variance > 0
                      ? `Thiếu ${variance}`
                      : variance < 0
                        ? `Thừa ${Math.abs(variance)}`
                        : "Khớp"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Giá trị chênh lệch</dt>
                <dd className="font-medium tabular-nums">
                  {hidden ? "—" : formatCurrency(variance * Number(record.unitCost))}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Người kiểm đếm</dt>
                <dd className="font-medium">{record.countedByName?.trim() || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Người duyệt</dt>
                <dd className="font-medium">
                  {record.approvedBy ? record.approvedByName?.trim() || "—" : "Chưa duyệt"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Nguyên nhân</dt>
                <dd className="font-medium">{record.reason}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Ghi chú / chứng từ</dt>
                <dd className="whitespace-pre-wrap">{record.note?.trim() || "—"}</dd>
              </div>
            </dl>
          </DetailModal>
        );
      })()}
    </div>
  );
}

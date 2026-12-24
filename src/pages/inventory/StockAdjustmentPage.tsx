import PageFilter, { PageFilterField } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import DatePicker from "../../components/common/DatePicker";
import { useState, type FormEvent } from "react";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import StatCard from "../../components/common/StatCard";
import KpiIcon from "../shared/KpiIcon";
import { formatCurrency } from "../shared/formatters";
import { documentCode, purchaseRights, validQty } from "../purchases/purchase-api";
import { vietnamToday } from "../reports/report-api";
import { InventoryError, useInventoryQuery } from "./inventory-ui";
import { loadCounting } from "./count-api";
import { loadStaffNames } from "../shared/operations-api";
import { saveFlow, staffName, useFlowAction } from "./workflow-api";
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

async function loadAdjustment() {
  const data = await loadCounting();
  if (!data) return null;
  const names = await loadStaffNames(data.standalone.flatMap(c => [c.countedBy, c.approvedBy]));
  return { ...data, names };
}

export default function StockAdjustmentPage() {
  const query = useInventoryQuery(loadAdjustment);
  const data = query.data;
  const rights = purchaseRights();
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
    if (!selectedLot || !validQty(counted) || !rights.read || date !== vietnamToday()) return;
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

      {rights.read && (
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
          <table className="w-full min-w-[1500px] text-sm text-left">
            <thead className="bg-[var(--background)] text-[var(--muted)]">
              <tr>
                {[
                  "Mã phiếu",
                  "Ngày / vị trí",
                  "Ca",
                  "Nguyên liệu / lô",
                  "Đầu",
                  "Nhận",
                  "Tiêu hao thực",
                  "Hủy",
                  "Lý thuyết",
                  "Thực đếm",
                  "Chênh lệch",
                  "Giá trị",
                  "Nguyên nhân",
                  "Người đếm / duyệt",
                  "Trạng thái",
                  "Thao tác",
                ].map((label) => (
                  <th key={label} className="px-3 py-3 font-semibold whitespace-nowrap">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {counts.map((record) => {
                const lot = data.lots.get(record.lotId);
                const location = data.warehouses.find((w) => w.id === lot?.warehouseId)?.name ?? "—";
                const stale = record.status === "PENDING" && lot?.lockVersion !== record.lotVersion;
                const hidden = data.blind;
                const variance = hidden ? 0 : Number(record.variance);
                return (
                  <tr key={record.id} className="border-t border-[var(--border)]">
                    <td className="px-3 py-3 font-semibold">{record.code}</td>
                    <td className="px-3 py-3">
                      {record.date}
                      <div className="text-xs text-[var(--muted)]">{location}</div>
                    </td>
                    <td className="px-3 py-3">{record.shift ?? "—"}</td>
                    <td className="px-3 py-3">
                      {lot?.itemName}
                      <div className="text-xs text-[var(--muted)]">{lot?.code ?? record.lotId}</div>
                    </td>
                    {[
                      // A count snapshot does not contain the opening balance or shift movements.
                      "—", "—", "—", "—",
                      hidden ? "—" : record.theoretical,
                    ].map((value, i) => (
                      <td key={i} className="px-3 py-3">
                        {value}
                      </td>
                    ))}
                    <td className="px-3 py-3">{record.counted}</td>
                    <td
                      className={`px-3 py-3 font-semibold ${variance > 0 ? "text-[var(--danger)]" : variance < 0 ? "text-[var(--info)]" : "text-[var(--success)]"}`}
                    >
                      {hidden
                        ? "—"
                        : variance > 0
                          ? `Thiếu ${variance}`
                          : variance < 0
                            ? `Thừa ${Math.abs(variance)}`
                            : "Khớp"}
                    </td>
                    <td className="px-3 py-3">
                      {hidden ? "—" : formatCurrency(variance * Number(record.unitCost))}
                    </td>
                    <td className="px-3 py-3">{record.reason}</td>
                    <td className="px-3 py-3">
                      {staffName(record.countedBy, data?.names)}
                      <div className="text-xs text-[var(--muted)]">
                        {record.approvedBy ? staffName(record.approvedBy, data?.names) : "Chưa duyệt"}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={record.status === "APPROVED" ? "success" : "warning"}>
                        {record.status === "APPROVED" ? "Đã duyệt" : "Chờ duyệt"}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      {record.status === "PENDING" &&
                      !stale &&
                      data.canApprove &&
                      record.countedBy !== rights.actor?.id ? (
                        <button
                          className="btn btn-secondary"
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
                      ) : (
                        <span className="text-xs text-[var(--muted)]">
                          {stale
                            ? "Lô đã thay đổi, cần đếm lại"
                            : record.status === "PENDING"
                              ? "Chờ quản lý duyệt"
                              : "—"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DataTable>
      </section>
    </div>
  );
}

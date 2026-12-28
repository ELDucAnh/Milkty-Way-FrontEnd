import { DirectReceipt } from "./DirectReceipt";
import PurchaseDetails from "./PurchaseDetails";
import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import DatePicker from "../../components/common/DatePicker";
import Modal from "../../components/common/Modal";
import RowActions from "../../components/common/RowActions";
import { DetailModal } from "../../components/shared/ui-kit";
import { AttachmentDownload, AttachmentInput } from "../../components/shared/PrivateAttachment";
import { withPrivateUpload } from "../shared/private-files-api";
import { canOperate } from "../shared/operations-api";
import StatCard from "../../components/common/StatCard";
import KpiIcon from "../shared/KpiIcon";
import { useInventoryQuery, InventoryError } from "../inventory/inventory-ui";
import { stockError } from "../inventory/stock-api";
import { vietnamToday as getTodayISO } from "../reports/report-api";
import { formatDate } from "../shared/formatters";
import { useSearchParams } from "react-router-dom";
import {
  purchaseRights,
  usePurchaseAction,
  loadReceiving,
  documentCode,
  postInventory,
  validQty,
  type OrderView,
} from "./purchase-api";
interface ReceiptDraftLine {
  id: string;
  ingredientId: string;
  receivedQuantity: number;
  remainingQuantity: number;
  unit: string;
  lotCode: string;
  manufactureDate: string;
  expiryDate: string;
  unitPrice: number;
  quality: "pass" | "fail";
  note: string;
}
export default function ReceiptsPage() {
  const query = useInventoryQuery(loadReceiving, stockError);
  const data = query.data ?? { purchaseOrders: [], ingredients: [], lots: [], receipts: [], central: [] };
  const [direct, setDirect] = useState(false);
  const [detailId, setDetailId] = useState("");
  const [detailHistory, setDetailHistory] = useState<{ receipt: (typeof data.receipts)[number]; line: (typeof data.receipts)[number]["lines"][number] } | null>(null);
  const { receive, actor } = purchaseRights();
  const { busy, run } = usePurchaseAction(query.reload);
  const [code, setCode] = useState("");
  const [params] = useSearchParams();
  const opened = useRef("");
  const getIngredient = (catalog: typeof data, id?: string) => catalog.ingredients.find((i) => i.id === id);
  function close() {
    setSelectedOrder(null);
    setAttachment(null);
  }
  const [search, setSearch] = useState("");
  const [qualityFilter, setQualityFilter] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState<OrderView | null>(null);
  const [lines, setLines] = useState<ReceiptDraftLine[]>([]);
  const [document, setDocument] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const canUseFiles = canOperate("files.use");
  const receiver = actor?.fullName ?? "";
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const ordersToReceive = data.purchaseOrders.filter(
    (order) =>
      ["PLACED", "PARTIAL"].includes(order.status) &&
      order.lines.some((line) => line.remainingQuantity > 0),
  );
  const historyRows = useMemo(
    () =>
      data.receipts
        .flatMap((receipt) => receipt.lines.map((line) => ({ receipt, line })))
        .filter(({ receipt, line }) => {
          const ingredient = getIngredient(data, line.ingredientId);
          const query = search.trim().toLocaleLowerCase("vi-VN");
          return (
            (!query ||
              `${receipt.code} ${receipt.document} ${ingredient?.name ?? ""} ${line.lotCode}`
                .toLocaleLowerCase("vi-VN")
                .includes(query)) &&
            (qualityFilter === "all" || line.quality === qualityFilter)
          );
        }),
    [data.receipts, data.ingredients, search, qualityFilter],
  );
  const pendingReceipts = ordersToReceive.length;
  const quarantineLots = data.lots.filter((l) => l.quality === "QUARANTINE").length;
  const partialOrders = ordersToReceive.filter((o) => o.status === "PARTIAL").length;
  useEffect(() => {
    const id = params.get("order");
    const order = ordersToReceive.find((o) => o.id === id);
    if (receive && order && opened.current !== id) {
      opened.current = order.id;
      openOrder(order);
    }
  }, [ordersToReceive, params, receive]);

  function openOrder(order: OrderView) {
    setCode(documentCode("PN"));
    setSelectedOrder(order);
    setDocument("");
    setAttachment(null);
    setNote("");
    setError("");
    setLines(
      order.lines
        .filter((line) => line.remainingQuantity > 0)
        .map((line) => {
          return {
            id: line.id,
            ingredientId: line.ingredientId,
            orderedQuantity: line.orderedQuantity,
            receivedQuantity: line.remainingQuantity,
            remainingQuantity: line.remainingQuantity,
            unit: line.unit,
            lotCode: "",
            manufactureDate: "",
            expiryDate: "",
            unitPrice: line.unitPrice,
            quality: "pass" as const,
            note: "",
          };
        }),
    );
  }
  function confirmReceipt(event: FormEvent) {
    event.preventDefault();
    if (!receive || busy || !selectedOrder) return;
    if (!document.trim() || !code.trim() || !lines.length) {
      setError("Kiểm tra kho, mã phiếu và chứng từ.");
      return;
    }
    const today = getTodayISO();
    for (const line of lines) {
      const ingredient = getIngredient(data, line.ingredientId);
      if (!ingredient || !validQty(String(line.receivedQuantity))) {
        setError("Kiểm tra nguyên liệu, số lượng và đơn giá.");
        return;
      }
      if (
        !Number.isFinite(line.receivedQuantity) ||
        line.receivedQuantity < 0 ||
        line.receivedQuantity > line.remainingQuantity
      ) {
        setError("Số lượng thực nhận phải từ 0 đến số lượng còn lại của đơn.");
        return;
      }
      if (line.receivedQuantity > 0 && !line.lotCode.trim()) {
        setError("Mỗi dòng có nhận hàng cần mã lô.");
        return;
      }
      if (line.receivedQuantity > 0) {
        if (
          (ingredient.shelfLifeDays !== null && (!line.manufactureDate || !line.expiryDate)) ||
          line.manufactureDate > today ||
          (line.expiryDate && line.expiryDate <= line.manufactureDate) ||
          (line.quality === "pass" && line.expiryDate && line.expiryDate <= today)
        ) {
          setError(
            "Ngày sản xuất phải không sau ngày nhận; lô đạt phải có hạn dùng sau ngày sản xuất và ngày nhập.",
          );
          return;
        }
      }
      if (line.receivedQuantity === 0 && !line.note.trim() && !note.trim()) {
        setError("Dòng từ chối/nhận 0 cần ghi lý do.");
        return;
      }
      if (line.quality === "fail" && !line.note.trim() && !note.trim()) {
        setError("Lô không đạt cần ghi lý do cách ly/từ chối.");
        return;
      }
    }
    if (!lines.some((line) => line.receivedQuantity > 0) && !note.trim()) {
      setError("Cần ghi biên bản khi không nhận dòng hàng nào.");
      return;
    }
    const body = {
      code,
      document,
      note,
      lines: lines.map((l) => ({
        lotCode: l.lotCode.trim(),
        manufactureDate: l.manufactureDate || null,
        expiryDate: l.expiryDate || null,
        quality: l.quality === "pass" ? "PASS" : "QUARANTINE",
        note: l.note,
        purchaseLineId: l.id,
        receivedQuantity: String(l.receivedQuantity),
      })),
    };
    void run(
      async () => {
        await withPrivateUpload(attachment, "RECEIPT", id =>
          postInventory("purchase-orders/" + selectedOrder.id + "/receipts", {
            ...body,
            lockVersion: selectedOrder.lockVersion,
            ...(id ? { attachmentFileId: id } : {}),
          }));
        close();
      },
      "Đã ghi phiếu nhận hàng",
      () => {
        close();
        query.reload();
      },
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/purchases" />
          <h1 className="page-title">Phiếu nhận hàng / nhập kho</h1>
          <p className="page-subtitle">
            Kiểm nhận đơn giao tại kho tổng theo lượng thực nhận, lô, hạn dùng và chất lượng.
          </p>
        </div>
        <div className="page-header-actions flex-wrap">
          <span className="text-xs text-[var(--muted)]">Không cộng tồn trước khi xác nhận</span>
          {receive && <button className="btn btn-secondary" disabled={!query.data || busy}
            onClick={() => setDirect(true)}>Nhập không theo đơn</button>}
        </div>
      </div>
      {direct && receive && <DirectReceipt data={data} close={() => setDirect(false)} reload={query.reload} />}
      {detailId && <PurchaseDetails id={detailId} close={() => setDetailId("")} refresh={query.reload} />}
      {query.error && <InventoryError message={query.error} retry={query.reload} />}
      {query.loading && <p role="status">Đang tải dữ liệu…</p>}{" "}
      <section className="mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Đơn còn hàng chờ nhận"
            value={String(pendingReceipts)}
            subLabel="Nhận tập trung tại kho tổng"
            tone="info"
            icon={<KpiIcon kind="receipt" />}
          />
          <StatCard
            label="Đơn nhận một phần"
            value={String(partialOrders)}
            subLabel="Còn lượng chưa giao"
            tone="warning"
            icon={<KpiIcon kind="clock" />}
          />
          <StatCard
            label="Lô cách ly"
            value={String(quarantineLots)}
            subLabel="Không cộng tồn khả dụng"
            tone="danger"
            icon={<KpiIcon kind="warning" />}
          />
          <StatCard
            label="Lô đã xác nhận"
            value={String(data.lots.filter((lot) => lot.quality === "PASS").length)}
            subLabel="Tại kho tổng"
            tone="success"
            icon={<KpiIcon kind="box" />}
          />
        </div>
      </section>
      <section className="card mb-6 border-l-4 border-[var(--warning)]">
        <h2 className="text-sm font-bold mb-1">Kiểm nhận trước khi nhập khả dụng</h2>
        <p className="text-sm text-[var(--muted)]">
          Hàng đạt mới được thêm vào lô khả dụng tại kho tổng. Hàng không đạt được ghi nhận nhưng cách ly;
          thiếu/0 nhận cần lý do.
        </p>
      </section>
      <section className="card p-0 overflow-hidden mb-6">
        <div className="p-4 md:p-5 border-b border-[var(--border)]">
          <h2 className="font-bold">Đơn mua còn hàng cần nhận</h2>
          <p className="text-sm text-[var(--muted)] mt-1">
            Số lượng còn lại được tính từ đơn mua trừ các lần nhận đã ghi.
          </p>
        </div>
        <DataTable>
          <table className="w-full min-w-[850px] text-sm text-left">
            <thead className="bg-[var(--background)] text-[var(--muted)]">
              <tr>
                {[
                  "Mã PO",
                  "Nhà cung cấp",
                  "Ngày đặt",
                  "Dự kiến giao",
                  "Dòng còn nhận",
                  "Trạng thái",
                  "Thao tác",
                ].map((label) => (
                  <th key={label} className="px-3 py-3 font-semibold">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ordersToReceive.map((order) => (
                <tr key={order.id} className="border-t border-[var(--border)]">
                  <td className="px-3 py-3 font-semibold">{order.code}</td>
                  <td className="px-3 py-3">{order.supplier}</td>
                  <td className="px-3 py-3">{formatDate(order.orderDate)}</td>
                  <td className="px-3 py-3">{formatDate(order.expectedDelivery)}</td>
                  <td className="px-3 py-3">
                    {order.lines.filter((line) => line.remainingQuantity > 0).length}
                  </td>
                  <td className="px-3 py-3">
                    <Badge variant={order.status === "PARTIAL" ? "info" : "warning"}>
                      {order.status === "PARTIAL"
                        ? "Nhận một phần"
                        : order.status === "DRAFT"
                          ? "Bản nháp"
                          : "Đã đặt"}
                    </Badge>
                  </td>
                  <td className="px-3 py-3">
                    <button
                      className="btn btn-primary"
                      disabled={!receive || busy}
                      onClick={() => openOrder(order)}
                    >
                      Kiểm nhận hàng
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTable>
      </section>
      <PageFilter label="Bộ lọc lịch sử kiểm nhận">
          <PageFilterField label="Tìm kiếm" htmlFor="receipt-history-search">
              <input id="receipt-history-search" className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Mã phiếu, chứng từ, nguyên liệu, lô..." />
          </PageFilterField>
          <PageFilterField label="Chất lượng" htmlFor="receipt-history-quality">
              <PageFilterSelect id="receipt-history-quality" value={qualityFilter} onChange={(event) => setQualityFilter(event.target.value)}>
                  <option value="all">Tất cả</option>
                  <option value="pass">Đạt</option>
                  <option value="fail">Cách ly / từ chối</option>
              </PageFilterSelect>
          </PageFilterField>
</PageFilter>
      <section className="card p-0 overflow-hidden">
        <div className="p-4 md:p-5 border-b border-[var(--border)] flex flex-wrap items-end justify-between gap-4">
          <h2 className="font-bold">Lịch sử kiểm nhận</h2>
        </div>
        <DataTable>
          <table className="w-full text-sm text-left">
            <thead className="bg-[var(--background)] text-[var(--muted)]">
              <tr>
                {[
                  "Mã phiếu & PO",
                  "Ngày nhận",
                  "Nguyên liệu / lô",
                  "Thực nhận",
                  "Chất lượng",
                  "Thao tác",
                ].map((label) => (
                  <th key={label} className={`px-3 py-3 font-semibold whitespace-nowrap${label === "Thao tác" ? " text-center w-20" : ""}`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {historyRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--muted)]">
                    Chưa có lịch sử kiểm nhận phù hợp.
                  </td>
                </tr>
              ) : historyRows.map(({ receipt, line }) => {
                const po = receipt.purchaseOrderId
                  ? data.purchaseOrders.find(order => order.id === receipt.purchaseOrderId)
                  : undefined;
                const menuItem = "w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)] disabled:opacity-50";
                return (
                  <tr key={`${receipt.id}-${line.id}`} className="border-t border-[var(--border)]">
                    <td className="px-3 py-3">
                      <div className="font-semibold">{receipt.code}</div>
                      {po ? (
                        <button type="button" className="text-xs font-medium text-[var(--primary)] hover:underline" disabled={busy} onClick={() => setDetailId(po.id)}>
                          PO: {po.code}
                        </button>
                      ) : (
                        <div className="text-xs text-[var(--muted)]">Nhập trực tiếp</div>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">{formatDate(getTodayISO(new Date(receipt.receivedAt)))}</td>
                    <td className="px-3 py-3">
                      <div className="font-medium">{getIngredient(data, line.ingredientId)?.name || "—"}</div>
                      <div className="text-xs text-[var(--muted)] font-mono">{line.lotCode || "—"}</div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap font-semibold">
                      {line.receivedQuantity} {line.unit}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge variant={line.quality === "pass" ? "success" : "danger"}>
                        {line.quality === "unknown"
                          ? "Chưa rõ"
                          : line.quality === "pass"
                            ? "Đạt"
                            : "Cách ly / từ chối"}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <RowActions
                        label={`Thao tác ${receipt.code}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                      >
                        <button type="button" className={menuItem} onClick={() => setDetailHistory({ receipt, line })}>
                          Xem chi tiết
                        </button>
                        {po && (
                          <button type="button" className={`${menuItem} text-[var(--primary)]`} disabled={busy} onClick={() => setDetailId(po.id)}>
                            Xem đơn PO {po.code}
                          </button>
                        )}
                      </RowActions>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DataTable>
      </section>
      {detailHistory && (() => {
        const { receipt, line } = detailHistory;
        const po = receipt.purchaseOrderId
          ? data.purchaseOrders.find(order => order.id === receipt.purchaseOrderId)
          : undefined;
        return (
          <DetailModal
            isOpen
            title={`Chi tiết kiểm nhận · ${receipt.code}`}
            subtitle={po ? `Đơn PO: ${po.code}` : "Nhập kho trực tiếp"}
            onClose={() => setDetailHistory(null)}
            footer={
              <div className="flex justify-end gap-2">
                {po && (
                  <button
                    type="button"
                    className="btn btn-primary mr-auto"
                    onClick={() => {
                      const id = po.id;
                      setDetailHistory(null);
                      setDetailId(id);
                    }}
                  >
                    Xem đơn PO
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => setDetailHistory(null)}>Đóng</button>
              </div>
            }
          >
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-[var(--muted)]">Ngày nhận</dt><dd>{formatDate(getTodayISO(new Date(receipt.receivedAt)))}</dd></div>
              <div><dt className="text-xs text-[var(--muted)]">Người nhận</dt><dd>{receipt.receiver || "—"}</dd></div>
              <div><dt className="text-xs text-[var(--muted)]">Chứng từ</dt><dd>{receipt.document || "—"}</dd></div>
              <div><dt className="text-xs text-[var(--muted)]">Chất lượng</dt><dd><Badge variant={line.quality === "pass" ? "success" : "danger"}>{line.quality === "unknown" ? "Chưa rõ" : line.quality === "pass" ? "Đạt" : "Cách ly / từ chối"}</Badge></dd></div>
              <div><dt className="text-xs text-[var(--muted)]">Nguyên liệu</dt><dd className="font-semibold">{getIngredient(data, line.ingredientId)?.name || "—"}</dd></div>
              <div><dt className="text-xs text-[var(--muted)]">Lô</dt><dd className="font-mono">{line.lotCode || "—"}</dd></div>
              <div><dt className="text-xs text-[var(--muted)]">Thực nhận</dt><dd className="font-semibold">{line.receivedQuantity} {line.unit}</dd></div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Vị trí lưu trữ</dt>
                <dd>{line.lot ? line.lot.warehouseName + (line.lot.quality === "QUARANTINE" ? " · cách ly" : line.lot.isLocked ? " · khóa" : "") : "—"}</dd>
              </div>
              {canUseFiles && receipt.attachmentFileId && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-[var(--muted)] mb-1">Tệp chứng từ</dt>
                  <dd><AttachmentDownload id={receipt.attachmentFileId} name={receipt.code} label="Tải chứng từ" /></dd>
                </div>
              )}
            </dl>
          </DetailModal>
        );
      })()}
      <Modal
        isOpen={!!selectedOrder}
        title={`Kiểm nhận · ${selectedOrder?.code ?? ""}`}
        size="2xl"
        onClose={() => {
          if (!busy) close();
        }}
      >
        {selectedOrder && (
          <form className="space-y-4" onSubmit={confirmReceipt}>
            <p className="text-sm text-[var(--muted)]">
              Nhà cung cấp: {selectedOrder.supplier} · {data.central.find(w => w.id === selectedOrder.warehouseId)?.name}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="form-label" htmlFor="receipt-document">
                  Chứng từ / hóa đơn
                </label>
                <input
                  id="receipt-document"
                  required
                  maxLength={160}
                  className="form-input"
                  value={document}
                  onChange={(event) => setDocument(event.target.value)}
                />
                {canUseFiles && <AttachmentInput label="Tệp chứng từ" file={attachment} onChange={setAttachment} disabled={busy} />}
              </div>
              <div>
                <label className="form-label" htmlFor="receipt-receiver">
                  Người nhận *
                </label>
                <input id="receipt-receiver" className="form-input" value={receiver} readOnly required />
              </div>
            </div>
            <DataTable>
              <table className="w-full text-sm text-left">
                <thead>
                  <tr>
                    {[
                      "Nguyên liệu",
                      "Còn đặt",
                      "Thực nhận",
                      "Mã lô",
                      "Ngày SX",
                      "Hạn dùng",
                      "Đơn giá",
                      "Chất lượng",
                      "Ghi chú",
                    ].map((label) => (
                      <th key={label} className="px-2 py-2">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => {
                    const ingredient = getIngredient(data, line.ingredientId);
                    return (
                      <tr key={line.id} className="border-t border-[var(--border)]">
                        <td className="px-2 py-2">
                        {ingredient?.name}
                          <div className="text-xs text-[var(--muted)]">{ingredient?.baseUnit}</div>
                        </td>
                        <td className="px-2 py-2">
                        {line.remainingQuantity}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label={`Thực nhận ${ingredient?.name}`}
                            type="number"
                            required
                          min="0"
                            max={line.remainingQuantity}
                            step="0.001"
                            className="form-input w-28"
                            value={line.receivedQuantity}
                            onChange={(event) =>
                              setLines((current) =>
                                current.map((item) =>
                                  item.id === line.id
                                    ? { ...item, receivedQuantity: Number(event.target.value) }
                                    : item,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label={`Mã lô ${ingredient?.name}`}
                            className="form-input w-32"
                            value={line.lotCode}
                            onChange={(event) =>
                              setLines((current) =>
                                current.map((item) =>
                                  item.id === line.id ? { ...item, lotCode: event.target.value } : item,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <DatePicker
                            aria-label={`Ngày SX ${ingredient?.name}`}
                            className="min-w-[145px]"
                            value={line.manufactureDate}
                            onChange={(event) =>
                              setLines((current) =>
                                current.map((item) =>
                                  item.id === line.id
                                    ? { ...item, manufactureDate: event.target.value }
                                    : item,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          {ingredient?.shelfLifeDays === null ? (
                            <span className="text-xs text-[var(--muted)]">Không áp dụng</span>
                          ) : (
                            <DatePicker
                              aria-label={`Hạn dùng ${ingredient?.name}`}
                              className="min-w-[145px]"
                              value={line.expiryDate}
                              onChange={(event) =>
                                setLines((current) =>
                                  current.map((item) =>
                                    item.id === line.id ? { ...item, expiryDate: event.target.value } : item,
                                  ),
                                )
                              }
                            />
                          )}
                        </td>
                        <td className="px-2 py-2">
                        {line.unitPrice.toLocaleString("vi-VN", { maximumFractionDigits: 6 })}
                        </td>
                        <td className="px-2 py-2">
                          <select
                            aria-label={`Chất lượng ${ingredient?.name}`}
                            className="form-input form-select"
                            value={line.quality}
                            onChange={(event) =>
                              setLines((current) =>
                                current.map((item) =>
                                  item.id === line.id
                                    ? { ...item, quality: event.target.value as "pass" | "fail" }
                                    : item,
                                ),
                              )
                            }
                          >
                            <option value="pass">Đạt</option>
                            <option value="fail">Không đạt</option>
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label={`Ghi chú ${ingredient?.name}`}
                            className="form-input min-w-[120px]"
                            value={line.note}
                            onChange={(event) =>
                              setLines((current) =>
                                current.map((item) =>
                                  item.id === line.id ? { ...item, note: event.target.value } : item,
                                ),
                              )
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DataTable>
            <div>
              <label className="form-label" htmlFor="receipt-note">
                Biên bản / ghi chú chung
              </label>
              <textarea
                id="receipt-note"
                rows={2}
                className="form-input form-textarea"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-[var(--danger)]">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} className="btn btn-secondary" onClick={close}>
                Hủy
              </button>
              <button type="submit" disabled={busy} className="btn btn-primary">
                Xác nhận kiểm nhận
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

import { formatQuantity } from "../shared/formatters";
import { useCallback, useState, type FormEvent } from "react";
import Modal from "../../components/common/Modal";
import { ConfirmInline } from "../../components/shared/ui-kit";
import { useToast } from "../../components/common/useToast";
import { formatDateTime } from "../../utils/format";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { stockError } from "../inventory/stock-api";
import {
  documentCode,
  getReturn,
  loadDetail,
  money,
  paymentLimits,
  postInventory,
  purchaseRights,
  statuses,
  usePurchaseAction,
  validMoney,
  validQty,
  type SupplierReturn,
} from "./purchase-api";

type Detail = Awaited<ReturnType<typeof loadDetail>>;
type Source = Detail["sources"][number];
type Action = "cancel" | "payments" | "refunds" | "return";
const titles = {
  cancel: "Hủy đơn",
  payments: "Ghi nhận thanh toán",
  refunds: "Ghi nhận tiền hoàn",
  return: "Lập phiếu trả",
};
const settlements = { CREDIT: "Giảm trừ", REPLACEMENT: "Đổi hàng", RETURN_ONLY: "Chỉ trả hàng cách ly" };
const states = { DRAFT: "Bản nháp", CONFIRMED: "Đã xác nhận", CANCELLED: "Đã hủy" };
const sourceName = (s: Source) =>
  [s.receipt, s.lot?.itemName, s.lot?.code, s.qualityAtReceipt === "QUARANTINE" ? "Cách ly" : ""]
    .filter(Boolean)
    .join(" · ");

export default function PurchaseDetails({
  id,
  close,
  refresh,
}: {
  id: string;
  close: () => void;
  refresh: () => void;
}) {
  const [view, setView] = useState<{ action?: Action; returnId?: string }>({});
  const detail = useInventoryQuery(
    useCallback(() => loadDetail(id), [id]),
    stockError,
  );
  const selected = useInventoryQuery(
    useCallback(async () => (view.returnId ? getReturn(view.returnId) : null), [view.returnId]),
    stockError,
  );
  const { actor, admin, manage, read } = purchaseRights();
  const reload = () => {
    setView({});
    detail.reload();
    refresh();
  };
  const { busy, run } = usePurchaseAction(reload);
  const toast = useToast();
  const data = detail.data;
  const order = data?.order;
  const doc = selected.data;
  const active = order && ["PLACED", "PARTIAL", "RECEIVED"].includes(order.status);
  const available = data?.sources.filter((s) => s.available > 0) ?? [];
  const back = () => setView({});
  function write(path: string, body: unknown, message: string) {
    void run(() => postInventory(path, body), message, reload, reload);
  }
  function changeReturn(row: SupplierReturn, action: "confirm" | "cancel") {
    if (row.status !== "DRAFT" || row.purchaseOrderId !== id || busy) return;
    if (action === "confirm" ? !manage : !admin && actor?.id !== row.createdBy) return;
    write(
      "supplier-returns/" + row.id + "/" + action,
      { lockVersion: row.lockVersion },
      action === "confirm" ? "Đã xác nhận trả hàng." : "Đã hủy phiếu trả.",
    );
  }
  const action = view.action;
  const canCancel = manage && order && ["DRAFT", "PLACED"].includes(order.status) && Number(order.paid) === 0;
  const canPay = manage && active && Number(order.debtVnd) > 0;
  const canRefund = manage && active && Number(order.refundDueVnd) > 0;
  const canReturn = read && active && available.length > 0;
  const { min: minPaid, max: maxPaid } = order ? paymentLimits(order) : { min: 0, max: 0 };
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || !order || busy) return;
    const form = new FormData(event.currentTarget);
    const field = (key: string) => String(form.get(key) ?? "").trim();
    const reason = field("reason");
    const code = field("code");
    if (!reason || ((action === "return" || action === "refunds") && !code))
      return toast.warning("Nhập đầy đủ mã và lý do.");
    const path = "purchase-orders/" + id + "/" + action;
    const common = { lockVersion: order.lockVersion, reason };
    if (action === "cancel" && canCancel) write(path, common, "Đã hủy đơn mua.");
    if (action === "payments" && canPay) {
      const paid = field("paid");
      if (!validMoney(paid) || Number(paid) < minPaid || Number(paid) > maxPaid)
        return toast.warning("Tổng đã trả phải tăng và không vượt " + money(maxPaid) + ".");
      write(path, { ...common, paid }, "Đã ghi nhận thanh toán.");
    }
    if (action === "refunds" && canRefund) {
      const amount = field("amount");
      if (!validMoney(amount) || Number(amount) <= 0 || Number(amount) > Number(order.refundDueVnd))
        return toast.warning("Kiểm tra số tiền nhà cung cấp đã hoàn.");
      write(path, { ...common, code, amount }, "Đã ghi nhận tiền hoàn.");
    }
    if (action === "return" && canReturn) {
      const settlement = field("settlement");
      if (!(settlement in settlements)) return toast.warning("Chọn phương án trả hàng.");
      const lines: { receiptLineId: string; quantity: string }[] = [];
      for (const s of available) {
        const quantity = field(s.id);
        if (!quantity) continue;
        if (!validQty(quantity) || Number(quantity) <= 0 || Number(quantity) > s.available)
          return toast.warning("Kiểm tra lượng trả của lô " + s.lot?.code + ".");
        if ((s.qualityAtReceipt === "QUARANTINE") !== (settlement === "RETURN_ONLY"))
          return toast.warning("Chọn “Chỉ trả hàng cách ly” cho lô cách ly. Lập phiếu riêng cho hàng đạt.");
        lines.push({ receiptLineId: s.id, quantity });
      }
      if (!lines.length || lines.length > 100) return toast.warning("Chọn từ 1 đến 100 dòng để trả.");
      void run(
        () => postInventory("supplier-returns", { purchaseOrderId: id, code, reason, settlement, lines }),
        "Đã tạo phiếu trả nháp.",
      );
    }
  }
  return (
    <Modal
      isOpen
      size="lg"
      title={"Đơn mua" + (order ? " · " + order.code : "")}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <InventoryError message={detail.error} retry={detail.reload} />
      {detail.loading && <p role="status">Đang tải đơn mua…</p>}
      {data && order && (
        <div className="space-y-4 text-sm" style={{ overflowWrap: "anywhere" }}>
          <div className="flex flex-wrap justify-between gap-2">
            <strong>{statuses[order.status]}</strong>
            <span>Tổng đơn · {money(order.total)}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl border border-[var(--border)] p-3">
            {Object.entries({
              "Đã trả lũy kế": order.paid,
              "Giảm trừ": order.creditVnd,
              "Đã hoàn": order.refundedVnd,
              "Sau giảm trừ": order.netTotalVnd,
              ...(active ? {"Còn phải trả": order.debtVnd, "Chờ NCC hoàn": order.refundDueVnd} : {}),
            }).map(([label, value]) => (
              <div key={label}>
                <div className="text-xs text-[var(--muted)]">{label}</div>
                <strong>{money(value)}</strong>
              </div>
            ))}
          </div>
          {action ? (
            <form key={action} onSubmit={submit}>
              <fieldset disabled={busy} className="space-y-3">
                <h3 className="font-semibold">{titles[action]}</h3>
                {(action === "refunds" || action === "return") && <CodeField refund={action === "refunds"} />}
                {action === "payments" && (
                  <label className="form-label">
                    Tổng đã trả mới (tối đa {money(maxPaid)})
                    <input
                      className="form-input"
                      name="paid"
                      required
                      type="number"
                      min={minPaid}
                      max={maxPaid}
                      step="0.01"
                    />
                  </label>
                )}
                {action === "refunds" && (
                  <label className="form-label">
                    Số tiền đã nhận từ nhà cung cấp (đ)
                    <input
                      className="form-input"
                      name="amount"
                      required
                      type="number"
                      min="0.01"
                      max={order.refundDueVnd}
                      step="0.01"
                    />
                  </label>
                )}
                {action === "return" && (
                  <>
                    <label className="form-label">
                      Phương án
                      <select name="settlement" required className="form-input form-select">
                        <option value="">Chọn phương án</option>
                        <option value="CREDIT">Giảm trừ</option>
                        <option value="REPLACEMENT">Đổi hàng</option>
                        <option value="RETURN_ONLY">Chỉ trả hàng cách ly</option>
                      </select>
                    </label>
                    <p>Nhập lượng trả ở những dòng cần trả. Lô cách ly chỉ giảm tồn kho.</p>
                    {available.map((s) => (
                      <label key={s.id} className="form-label">
                        {sourceName(s)} · Tối đa {formatQuantity(s.available)} {s.lot?.baseUnit}
                        <input
                          className="form-input"
                          type="number"
                          name={s.id}
                          min="0.001"
                          max={s.available}
                          step="0.001"
                          placeholder="Lượng trả"
                        />
                      </label>
                    ))}
                  </>
                )}
                <label className="form-label">
                  Lý do *
                  <textarea
                    className="form-input"
                    name="reason"
                    required
                    maxLength={action === "return" || action === "refunds" ? 2000 : 1000}
                    rows={2}
                  />
                </label>
                <div className="flex justify-end flex-wrap gap-2">
                  <button className="btn btn-secondary" type="button" onClick={back}>
                    Quay lại
                  </button>
                  <button className={action === "cancel" ? "btn btn-danger" : "btn btn-primary"}>
                    {action === "cancel"
                      ? "Xác nhận hủy đơn"
                      : action === "return"
                        ? "Lưu nháp"
                        : titles[action]}
                  </button>
                </div>
              </fieldset>
            </form>
          ) : view.returnId ? (
            <>
              <InventoryError message={selected.error} retry={selected.reload} />
              {selected.loading && <p role="status">Đang tải phiếu trả…</p>}
              {doc && doc.purchaseOrderId === id && (
                <>
                  <h3 className="font-semibold">
                    {doc.code} · {states[doc.status]} · {settlements[doc.settlement]}
                  </h3>
                  <p>
                    Người lập · {actor?.id === doc.createdBy ? actor.fullName : doc.createdBy} · Phiên bản{" "}
                    {doc.lockVersion}
                  </p>
                  <p>Lý do · {doc.reason}</p>
                  {doc.lines.map((line) => {
                    const s = data.sources.find((v) => v.id === line.receiptLineId);
                    return (
                      <div key={line.receiptLineId} className="border-b border-[var(--border)] pb-2">
                        <strong>{s ? sourceName(s) : line.receiptLineId}</strong>
                        <div>
                          Trả {formatQuantity(line.quantity)} {s?.lot?.baseUnit}{" "}
                          {doc.status === "CONFIRMED" && " · Giảm trừ " + money(line.creditVnd)}
                        </div>
                      </div>
                    );
                  })}
                  {doc.status === "DRAFT" && (
                    <p>
                      Xác nhận sẽ trừ hàng khỏi kho.{" "}
                      {doc.settlement === "CREDIT" && "Giá trị hàng trả được giảm trừ vào đơn mua."}
                      {doc.settlement === "REPLACEMENT" && "Lượng hàng đạt đã trả sẽ được mở lại để nhận bù."}
                      {doc.settlement === "RETURN_ONLY" && "Công nợ và lượng cần nhận của đơn mua giữ nguyên."}
                    </p>
                  )}
                  {doc.status === "DRAFT" && !busy && (
                    <div className="flex flex-wrap gap-2">
                      {manage && (
                        <ConfirmInline
                          triggerLabel="Xác nhận trả hàng"
                          tone="primary"
                          confirmText="Trừ tồn và chốt phiếu?"
                          onConfirm={() => changeReturn(doc, "confirm")}
                        />
                      )}
                      {(admin || actor?.id === doc.createdBy) && (
                        <ConfirmInline
                          triggerLabel="Hủy phiếu trả"
                          tone="danger"
                          confirmText="Hủy phiếu nháp?"
                          onConfirm={() => changeReturn(doc, "cancel")}
                        />
                      )}
                    </div>
                  )}
                </>
              )}
              <button disabled={busy} className="btn btn-secondary" onClick={back}>
                Quay lại
              </button>
            </>
          ) : (
            <>
              <div className="flex gap-2 flex-wrap">
                {canPay && (
                  <button className="btn btn-primary" onClick={() => setView({ action: "payments" })}>
                    {titles.payments}
                  </button>
                )}
                {canRefund && (
                  <button className="btn btn-primary" onClick={() => setView({ action: "refunds" })}>
                    {titles.refunds}
                  </button>
                )}
                {canReturn && (
                  <button className="btn btn-secondary" onClick={() => setView({ action: "return" })}>
                    {titles.return}
                  </button>
                )}
                {canCancel && (
                  <button className="btn btn-danger" onClick={() => setView({ action: "cancel" })}>
                    {titles.cancel}
                  </button>
                )}
              </div>
              {data.returns.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-semibold">Phiếu trả nhà cung cấp</h3>
                  {data.returns.map((r) => (
                    <div className="flex flex-wrap items-center justify-between gap-2" key={r.id}>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => setView({ returnId: r.id })}
                      >
                        {r.code}
                      </button>
                      <span>
                        {settlements[r.settlement]} · {states[r.status]}
                        {r.status === "CONFIRMED" && " · " + money(r.creditVnd)}
                      </span>
                    </div>
                  ))}
                </section>
              )}
              {data.refunds.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-semibold">Tiền nhà cung cấp đã hoàn</h3>
                  {data.refunds.map((r) => (
                    <div key={r.id}>
                      <strong>
                        {r.code} · {money(r.amount)}
                      </strong>
                      <p>
                        {formatDateTime(r.createdAt)} · {r.reason}
                      </p>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

function CodeField({ refund }: { refund: boolean }) {
  const [code] = useState(() => documentCode(refund ? "HT" : "TNCC"));
  return (
    <label className="form-label">
      {refund ? "Mã chứng từ" : "Mã phiếu trả"} *
      <input className="form-input" name="code" required maxLength={80} defaultValue={code} />
    </label>
  );
}

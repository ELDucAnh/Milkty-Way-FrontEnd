import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatCurrency, formatDateTime } from "../../utils/format";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate, inBranchScope } from "../shared/operations-api";
import { orderPaymentMethods } from "./order-api";
import { canReconcileTerminal, listShifts, paymentError, reconcileShift, type Reconciliation } from "./payment-api";

export function useReconciliation(shiftId?: string, allowed = true) {
  const paymentAccess = allowed && canOperate("payments.read");
  const load = useCallback(() => shiftId && paymentAccess
    ? reconcileShift(shiftId) : Promise.resolve(null), [shiftId, paymentAccess]);
  const query = useInventoryQuery(load, paymentError);
  useEffect(() => {
    if (!shiftId || !paymentAccess) return;
    window.addEventListener("focus", query.reload);
    return () => window.removeEventListener("focus", query.reload);
  }, [shiftId, paymentAccess, query.reload]);
  return query;
}

export function ShiftPayments({ query }: { query: ReturnType<typeof useReconciliation> }) {
  if (query.error) return <InventoryError message={query.error} retry={query.reload} />;
  if (query.loading) return <p role="status" className="text-sm">Đang đối soát ca…</p>;
  return query.data && <Breakdown data={query.data} />;
}

function Breakdown({ data }: { data: Reconciliation }) {
  return <details className="text-sm my-2">
    <summary className="cursor-pointer font-semibold">Đối soát thanh toán · Mô phỏng</summary>
    <div className="overflow-x-auto">
      <table className="w-full text-left whitespace-nowrap">
        <thead><tr>{["Phương thức", "Đã thu", "Hoàn", "Thu ròng", "Đã hủy", "Đang chờ"].map(title =>
          <th key={title} className="p-2">{title}</th>)}</tr></thead>
        <tbody>{data.methods.map(row => <tr key={row.method} className="border-t border-[var(--border)]">
          <td className="p-2">{orderPaymentMethods[row.method]}</td>
          <td className="p-2">{formatCurrency(row.succeededVnd)}</td>
          <td className="p-2">{formatCurrency(row.refundedVnd)}</td>
          <td className="p-2">{formatCurrency(row.netVnd)}</td>
          <td className="p-2">{formatCurrency(row.voidedVnd)}</td>
          <td className="p-2">{row.pendingCount}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p>Đầu ca {formatCurrency(data.openingCashVnd)} · Dự kiến {formatCurrency(data.expectedCashVnd)}
      {data.closingCashVnd !== null && <> · Thực đếm {formatCurrency(data.closingCashVnd)}</>}
      {data.differenceVnd !== null && <> · Chênh lệch {formatCurrency(data.differenceVnd)}</>}
    </p>
  </details>;
}

export function PaymentInbox({ branch, branches }: { branch: string; branches: { id: string; code: string }[] }) {
  const load = useCallback(async () => {
    const scoped = branches.filter(b => inBranchScope(b.id) && (branch === "ALL" || b.code === branch));
    const groups = await Promise.all(scoped.map(async b =>
      (await listShifts(b.id)).filter(row => canReconcileTerminal(row.terminalId)).map(row => ({ ...row, branchCode: b.code }))));
    return groups.flat().sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  }, [branch, branches]);
  const shifts = useInventoryQuery(load, paymentError);
  const [selected, setSelected] = useState("");
  const shift = shifts.data?.find(s => s.id === selected) ?? shifts.data?.[0];
  const query = useReconciliation(shift?.id);
  return <section className="card mb-6">
    <h2 className="card-title">Đối soát tiền theo ca</h2>
    <InventoryError message={shifts.error} retry={shifts.reload} />
    {shifts.loading && <p role="status">Đang tải danh sách ca…</p>}
    {shifts.data?.length === 0 && <p className="text-sm mt-3">Chưa có ca trong phạm vi đã chọn.</p>}
    {shift && <div className="flex flex-wrap items-center gap-2 mt-3">
      <select className="form-input form-select !w-auto" aria-label="Ca đối soát" value={shift.id}
        onChange={e => setSelected(e.target.value)}>
        {shifts.data?.map(s => <option key={s.id} value={s.id}>
          {s.branchCode} · {s.terminalCode} · {formatDateTime(s.openedAt)} · {s.closedAt ? "Đã đóng" : s.status === "HANDOVER_PENDING" ? "Chờ xác nhận" : "Đang mở"}
        </option>)}
      </select>
      <Link className="btn btn-secondary btn-sm" to={`/sales/shifts?shiftId=${shift.id}`}>Xem biên bản</Link>
      <button type="button" className="btn btn-secondary btn-sm" onClick={shifts.reload}>Tải lại</button>
    </div>}
    {shift && <ShiftPayments query={query} />}
  </section>;
}

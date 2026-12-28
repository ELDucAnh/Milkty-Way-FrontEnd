import { useCallback } from "react";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { allOperationRows, operationPage } from "../shared/operations-api";
import { formatCurrency, formatDateTime } from "./sales-support";

interface BackendLoyaltyEntry {
  id: string;
  type: "EARN" | "REVOKE" | "REDEEM" | "ADJUST";
  points: number;
  balanceAfter: number;
  note: string;
  expiresAt: string | null;
  createdAt: string;
  order: { id: string; code: string; totalVnd: number } | null;
}

interface PointTransaction {
  id: string;
  invoiceId: string;
  createdAt: string;
  action: string;
  amount: number;
  points: number;
  balance: number;
}

const LOYALTY_TYPE_LABEL: Record<BackendLoyaltyEntry["type"], string> = {
  EARN: "Tích điểm đơn hàng",
  REVOKE: "Thu hồi điểm hoàn đơn",
  REDEEM: "Đổi điểm ưu đãi",
  ADJUST: "Điều chỉnh điểm",
};

export default function LoyaltyHistoryTable({ customerId, search = "" }: { customerId: string; search?: string }) {
  const loadTransactions = useCallback(() => allOperationRows<BackendLoyaltyEntry>(
    (page, size) => operationPage(`/customers/${encodeURIComponent(customerId)}/loyalty-transactions`, page, {}, size),
  ), [customerId]);
  const historyQuery = useInventoryQuery(loadTransactions);
  if (historyQuery.error) return <InventoryError message={historyQuery.error} retry={historyQuery.reload} />;

  const selectedHistory: PointTransaction[] = (historyQuery.data ?? []).map((tx) => ({
    id: tx.id,
    invoiceId: tx.order?.code ?? "—",
    createdAt: formatDateTime(tx.createdAt),
    action: tx.note || LOYALTY_TYPE_LABEL[tx.type] || tx.type,
    amount: tx.order?.totalVnd ?? 0,
    points: tx.points,
    balance: tx.balanceAfter,
  }));

  const query = search.toLocaleLowerCase("vi-VN");
  const filteredHistory = selectedHistory.filter(tx =>
    !query || `${tx.invoiceId} ${tx.action} ${tx.createdAt}`.toLocaleLowerCase("vi-VN").includes(query),
  );

  return (
    <div className="overflow-x-auto">
      <table className="data-table w-full">
        <thead>
          <tr>
            <th>Thời Gian</th>
            <th>Hóa Đơn Tham Chiếu</th>
            <th>Nội Dung Giao Dịch</th>
            <th className="text-right">Giá Trị Đơn</th>
            <th className="text-center">Biến Động Điểm</th>
            <th className="text-right">Số Dư Sau GD</th>
          </tr>
        </thead>
        <tbody>
          {historyQuery.loading ? (
            <tr>
              <td colSpan={6} className="text-center py-6 text-[var(--muted)]" role="status">
                Đang tải lịch sử điểm…
              </td>
            </tr>
          ) : filteredHistory.length === 0 ? (
            <tr>
              <td colSpan={6} className="text-center py-6 text-[var(--muted)]">
                {search
                  ? `Không tìm thấy hóa đơn / giao dịch nào khớp với "${search}".`
                  : "Chưa có giao dịch tích điểm nào cho hội viên này."}
              </td>
            </tr>
          ) : filteredHistory.map((tx) => (
            <tr key={tx.id}>
              <td className="text-xs text-[var(--muted)] whitespace-nowrap">{tx.createdAt}</td>
              <td>
                <span className="font-mono text-xs text-[var(--muted)]">{tx.invoiceId}</span>
              </td>
              <td className="text-sm font-medium">{tx.action}</td>
              <td className="text-right font-semibold text-xs">
                {tx.amount > 0 ? formatCurrency(tx.amount) : "—"}
              </td>
              <td className="text-center font-bold">
                <span className={tx.points >= 0 ? "text-emerald-600" : "text-red-500"}>
                  {tx.points > 0 ? `+${tx.points}` : tx.points}
                </span>
              </td>
              <td className="text-right font-bold text-[var(--primary)]">
                {tx.balance.toLocaleString("vi-VN")} điểm
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

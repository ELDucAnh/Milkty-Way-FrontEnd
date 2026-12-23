import Badge, { type BadgeVariant } from "../../components/common/Badge";
import type { DataTableColumn } from "../../components/common/DataTable";
import { orderChannels, orderPaymentStatuses, orderStatuses, type OrderSummary } from "./order-api";
import { formatCurrency, formatDateTime } from "./sales-support";

const channelVariants = { COUNTER: "gray", TAKEAWAY: "info", ONLINE: "purple" } as const;
const paymentVariants: Record<OrderSummary["paymentStatus"], BadgeVariant> = {
    UNPAID: "warning", PAID: "success", VOIDED: "gray", PARTIALLY_REFUNDED: "warning", REFUNDED: "info",
};

export const orderColumns: DataTableColumn<OrderSummary>[] = [
    {
        id: "code", header: "Mã đơn", className: "whitespace-nowrap",
        render: row => <div>
            <span className="font-mono font-bold text-[var(--primary)]">{row.code}</span>
            <div className="text-xs text-[var(--muted)]">{orderStatuses[row.status]}</div>
        </div>,
    },
    { id: "branch", header: "Chi nhánh", render: row => row.branch.code },
    {
        id: "customer", header: "Khách hàng",
        render: row => <div>
            <div className="font-semibold text-sm">{row.customerName || row.recipientName || "Khách vãng lai"}</div>
            {row.customerPhone && <div className="text-xs text-[var(--muted)]">{row.customerPhone}</div>}
        </div>,
    },
    { id: "channel", header: "Kênh bán", render: row => <Badge variant={channelVariants[row.channel]}>{orderChannels[row.channel]}</Badge> },
    { id: "time", header: "Thời gian", render: row => formatDateTime(row.createdAt) },
    { id: "total", header: "Tổng tiền", className: "whitespace-nowrap", render: row => <strong>{formatCurrency(row.totalVnd)}</strong> },
    {
        id: "payment", header: "Thanh toán",
        render: row => <Badge variant={paymentVariants[row.paymentStatus]}>{orderPaymentStatuses[row.paymentStatus]}</Badge>,
    },
];

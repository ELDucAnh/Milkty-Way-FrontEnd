import { ApiError } from "../../utils/backend-auth";
import { inventoryError } from "../inventory/inventory-api";
import { operationPage, readOperation, writeOperation } from "../shared/operations-api";

export const orderChannels = { COUNTER: "Tại quầy", TAKEAWAY: "Mang đi", ONLINE: "Trực tuyến" } as const;
export const orderStatuses = {
    AWAITING_PAYMENT: "Chờ thanh toán",
    PENDING_CONFIRMATION: "Chờ tiếp nhận",
    CONFIRMED: "Đã tiếp nhận",
    PREPARING: "Đang pha chế",
    READY: "Sẵn sàng",
    DELIVERING: "Đang giao",
    COMPLETED: "Hoàn tất",
    CANCELLED: "Đã hủy",
} as const;
export const orderPaymentStatuses = {
    UNPAID: "Chưa thanh toán",
    PAID: "Đã thanh toán",
    VOIDED: "Đã hủy khoản thu",
    PARTIALLY_REFUNDED: "Hoàn một phần",
    REFUNDED: "Đã hoàn tiền",
} as const;
export const orderPaymentMethods = {
    CASH: "Tiền mặt", CARD: "Thẻ ngân hàng", BANK_TRANSFER: "Chuyển khoản", MOMO: "MoMo", COD: "Thu khi giao hàng",
} as const;
export const staffCancelReasons = {
    STORE_CANCELLED: "Cửa hàng hủy đơn", OUT_OF_STOCK: "Hết món hoặc nguyên liệu", DELIVERY_FAILED: "Giao hàng thất bại",
} as const;
export const orderCancelReasons = {
    ...staffCancelReasons, CUSTOMER_REQUEST: "Khách yêu cầu hủy", STORE_REJECTED: "Cửa hàng từ chối đơn",
    PAYMENT_EXPIRED: "Quá hạn thanh toán", CONFIRMATION_TIMEOUT: "Quá hạn tiếp nhận",
} as const;
export type StaffCancelReason = keyof typeof staffCancelReasons;

export type OrderStatus = keyof typeof orderStatuses;
type OrderPaymentMethod = keyof typeof orderPaymentMethods;
type OrderHeader = {
    id: string;
    code: string;
    queueNumber: number;
    branch: { id: string; code: string; name: string };
    channel: keyof typeof orderChannels;
    status: OrderStatus;
    paymentStatus: keyof typeof orderPaymentStatuses;
    preparation: "WAITING" | "PREPARING" | "READY" | null;
    delivery: "PICKUP" | "WAITING" | "DELIVERING" | "DELIVERED" | null;
    createdAt: string;
    totalVnd: number;
};

export type OrderSummary = OrderHeader & {
    customerName: string | null;
    customerPhone: string | null;
    recipientName: string | null;
    hasPendingCancelRequest: boolean;
};

export type OrderDetail = OrderHeader & {
confirmDueAt?:string|null;
    paymentDueAt: string | null;
    terminalId: string | null;
    paymentMethod: OrderPaymentMethod;
    customer: { name: string | null; phone: string | null; tier: string | null } | null;
    recipient: { name: string | null; phone: string | null; address: string | null } | null;
    shiftId: string | null;
    createdById: string | null;
    items: Array<{
        id: string;
        variantId: string;
    productId: string;
        productName: string;
        sizeCode: string;
        quantity: number;
        unitPriceVnd: number;
        lineTotalVnd: number;
        note: string;
        options: Array<{ optionValueId: string; name: string; quantity: number; isDefaultApplied?: boolean; unitPriceVnd?: number }>;
    }>;
    subtotalVnd: number;
    memberDiscountVnd: number;
    promotionDiscountVnd?: number;
    manualDiscountVnd?: number;
    manualDiscount?: { percent: number; reason: string; byId: string | null } | null;
    shippingFeeVnd: number;
    note: string;
    cancelReason: keyof typeof orderCancelReasons | null;
    cancelNote: string | null;
    pendingCancelRequest: { id: string; reason: string; createdAt: string } | null;
    payments: Array<{
        id: string;
        method: OrderPaymentMethod;
        status: "PENDING" | "SUCCEEDED" | "FAILED" | "CANCELLED" | "VOIDED";
        amountVnd: number;
        tenderedVnd: number | null;
        changeVnd: number | null;
    }>;
    timeline: Array<{ fromStatus: OrderStatus | null; toStatus: OrderStatus; note: string; at: string }>;
};

export type PendingCancelRequest = NonNullable<OrderDetail["pendingCancelRequest"]> & {
    order: Pick<OrderHeader, "id" | "code" | "status" | "totalVnd">;
};

type OrderCounts = Record<"PENDING_CONFIRMATION" | "CONFIRMED" | "PREPARING" | "READY" | "DELIVERING" | "pendingCancelRequests", number>;

const ordersPath = "/orders";
const cancelRequestsPath = "/order-cancel-requests";
type OrdersMeta = {
    page: number;
    pageSize: number;
    total: number;
    summary?: {
        netSalesVnd: number;
        grossProfitVnd: number;
    };
};

export const listOrders = (page: number, filters: Record<string, string>, pageSize: number) =>
    operationPage<OrderSummary, OrdersMeta>(ordersPath, page, filters, pageSize);

export const paymentCountStatuses = ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"] as const;
export async function countOrdersByPayment(filters: Record<string, string>) {
    if (filters.paymentStatus) return null;
    return Promise.all(paymentCountStatuses.map(async paymentStatus =>
        (await listOrders(1, { ...filters, paymentStatus }, 1)).meta?.total));
}

export const getOrder = (idOrCode: string) => readOperation<OrderDetail>(`${ordersPath}/${encodeURIComponent(idOrCode)}`);
export function orderDiscountVnd(order: { memberDiscountVnd: number; promotionDiscountVnd?: number; manualDiscountVnd?: number }) {
    // BE has already removed the member share when a promotion excludes it.
    return order.memberDiscountVnd + (order.promotionDiscountVnd ?? 0) + (order.manualDiscountVnd ?? 0);
}

export const orderBillPath = (code: string) => `/invoices/invoice-details?${new URLSearchParams({ orderCode: code })}`;
export const getOrderCounts = (branchId: string) => {
    const query = branchId ? `?${new URLSearchParams({ branchId })}` : "";
    return readOperation<OrderCounts>(`${ordersPath}/counts${query}`);
};

export const acceptOnlineOrder = (id: string, expectedStatus: OrderStatus) =>
    writeOperation<OrderDetail>(`${ordersPath}/${encodeURIComponent(id)}/accept`, "POST", { expectedStatus });
export const rejectOnlineOrder = (id: string, expectedStatus: OrderStatus, note: string) =>
    writeOperation<OrderDetail>(`${ordersPath}/${encodeURIComponent(id)}/reject`, "POST", { expectedStatus, note });
export type OrderProgress = "START" | "READY" | "DISPATCH" | "COMPLETE";
export const progressOrder = (id: string, action: OrderProgress, expectedStatus: OrderStatus, shiftId?: string) =>
    writeOperation<OrderDetail>(`${ordersPath}/${encodeURIComponent(id)}/progress`, "POST", { action, expectedStatus, shiftId });

export type CodShift = { id: string; terminalCode: string };

export function requiredCodShifts(error: unknown): CodShift[] | undefined {
    if (!(error instanceof ApiError) || error.status !== 409 || error.code !== "OR_SHIFT_REQUIRED") return;
    const shifts = error.details?.shifts;
    if (!Array.isArray(shifts)) return;
    const options = shifts.filter((shift): shift is CodShift =>
        !!shift && typeof shift.id === "string" && !!shift.id &&
        typeof shift.terminalCode === "string" && !!shift.terminalCode);
    return options.length ? options : undefined;
}

export const cancelOrder = (id: string, expectedStatus: OrderStatus, reason: StaffCancelReason, note: string) =>
    writeOperation<OrderDetail>(`${ordersPath}/${encodeURIComponent(id)}/cancel`, "POST", { expectedStatus, reason, note });
export const listCancelRequests = (page: number, branchId: string, pageSize: number) =>
    operationPage<PendingCancelRequest>(cancelRequestsPath, page, { branchId, status: "PENDING" }, pageSize);
export const reviewCancelRequest = (id: string, action: "approve" | "reject", note: string) =>
    writeOperation<OrderDetail>(`${cancelRequestsPath}/${encodeURIComponent(id)}/${action}`, "POST", { note });

export function orderReadError(error: unknown) {
    if (error instanceof ApiError && error.status === 404) return "Không tìm thấy đơn hàng trong phạm vi của bạn.";
    if (error instanceof ApiError && error.code?.startsWith("OR_")) return error.message;
    return inventoryError(error);
}

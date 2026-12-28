import { ApiError } from "../../utils/backend-auth";
import { formatDateTime } from "../../utils/format";
import { getOrder, type OrderDetail } from "../sales/order-api";
import { allOperationRows, canOperate, operationPage, readOperation, writeOperation } from "../shared/operations-api";

export interface Invoice {
  id: string;
  code: string;
  orderId: string;
  orderCode: string;
  issuedAt: string;
  issuedBy: { fullName: string };
  branch: { id: string; name: string; code: string; address: string };
  customer: { name: string | null; phone: string | null; tier: string | null };
  buyer: { name: string | null; taxCode: string | null; address: string | null; email: string | null };
  paymentStatus: OrderDetail["paymentStatus"];
  subtotalVnd: number;
  discountVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  refundedVnd: number;
  netTotalVnd: number;
}

const invoicePath = (orderId: string) => `/orders/${encodeURIComponent(orderId)}/invoice`;

export function canIssue(order: OrderDetail) {
  return canOperate("invoices.issue") && order.status !== "CANCELLED" &&
    ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"].includes(order.paymentStatus);
}

export type InvoiceBuyerInput = {
  name?: string | null;
  taxCode?: string | null;
  address?: string | null;
  email?: string | null;
};

export const issueInvoice = (orderId: string, buyer?: InvoiceBuyerInput) => {
  const hasBuyer = !!buyer && Object.values(buyer).some((v) => v != null && v !== "");
  return writeOperation<Invoice>(invoicePath(orderId), "POST", hasBuyer ? { buyer } : {});
};

export async function loadBill(code: string) {
  const order = await getOrder(code);
  try {
    const invoice = await readOperation<Invoice>(invoicePath(order.id));
    return { order, invoice };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { order, invoice: null };
    throw error;
  }
}

export async function loadIssuedInvoice(id: string) {
  const { order, ...invoice } = await readOperation<Invoice & { order: OrderDetail }>(`/invoices/${encodeURIComponent(id)}`);
  return { order, invoice };
}

export async function listInvoices(filters: { q: string; branchId: string; from: string; to: string }) {
  // Status filtering and totals cover the whole selection, not just the visible page.
  const invoices = await allOperationRows<Invoice>((page, size) => operationPage("/invoices", page, filters, size));
  return invoices.map(invoice => {
    const name = invoice.buyer.name || invoice.customer.name || "Khách vãng lai";
    const fullRefund = invoice.paymentStatus === "REFUNDED";
    const partial = invoice.paymentStatus === "PARTIALLY_REFUNDED";
    const voided = invoice.paymentStatus === "VOIDED";
    return {
      id: invoice.code, orderId: invoice.orderCode, customerName: name,
      customerPhone: invoice.customer.phone || "—", tier: invoice.customer.tier || "—",
      initials: name.split(/\s+/).slice(-2).map(word => word[0]).join(""),
      branch: `${invoice.branch.code} · ${invoice.branch.name}`, date: formatDateTime(invoice.issuedAt),
      total: invoice.totalVnd, paid: invoice.netTotalVnd, refundedAmount: invoice.refundedVnd,
      netTotal: invoice.refundedVnd ? invoice.netTotalVnd : undefined,
      status: voided ? "Đã hủy" : fullRefund ? "Đã Hoàn Tiền" : partial ? "Hoàn Một Phần / Đã Điều Chỉnh" : "Đã Thanh Toán",
      statusVariant: voided || fullRefund ? "danger" : partial ? "warning" : "success",
    } as const;
  });
}

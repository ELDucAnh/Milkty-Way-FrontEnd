import { ApiError, staffRequest } from "../../utils/backend-auth";
import { orderPaymentStatuses, orderStatuses, type OrderDetail } from "./order-api";
import { posApiError, type CartLine } from "./pos-catalog-api";

export type PosPayment = { method: "CASH"; tenderedVnd: number } | { method: "CARD" | "BANK_TRANSFER"; defer?: true };
export const POS_CHANNEL = "COUNTER";
export const MAX_POS_MONEY = 100_000_000;

type QuotedLine = {
  index: number;
  status: "OK" | "INVALID";
  errors: Array<{ code: string; message: string }>;
  priceChanged: boolean;
  lineTotalVnd: number | null;
  snapshot: { unitPriceVnd: number } | null;
};

type PromotionResult = {
  code: string;
  result: "APPLIED" | "NOT_SELECTED" | "REJECTED";
  reason: { code: string; message: string } | null;
};

export type CartQuote = {
  isValid: boolean;
  lines: QuotedLine[];
  member: { name: string | null; tier: string; points: number } | null;
  subtotalVnd: number;
  memberDiscountVnd: number;
  memberDiscountSuppressed?: boolean;
  promotionDiscountVnd?: number;
  promotions?: PromotionResult[];
  shippingFeeVnd: number;
  totalVnd: number;
};

export type CheckoutAttempt = { key: string; body: string };
type CheckoutDraft = { items: CartLine[]; quote: CartQuote; channel: typeof POS_CHANNEL | "TAKEAWAY"; customerPhone: string };
export type PendingCheckout = CheckoutAttempt & CheckoutDraft & { orderId?: string; paymentKey?: string };

function orderLine({ variantId, quantity, options, clientUnitPriceVnd }: CartLine) {
  return {
    variantId, quantity,
    options: options.map(({ optionValueId, quantity }) => ({
      optionValueId, ...(quantity !== 1 ? { quantity } : {}),
    })),
    ...(clientUnitPriceVnd <= MAX_POS_MONEY ? { clientUnitPriceVnd } : {}),
  };
}

function encodeOrderBody(payload: object) {
  const body = JSON.stringify(payload);
  if (new TextEncoder().encode(body).byteLength > 16 * 1024) {
    throw new ApiError(413, "POS_BODY_TOO_LARGE", "Giỏ hàng vượt giới hạn cho phép. Vui lòng giảm số dòng, tùy chọn hoặc ghi chú.");
  }
  return body;
}

type PromotionFeedback = Pick<CartQuote, "promotions" | "memberDiscountSuppressed">;

export function promotionRejection(feedback: PromotionFeedback | null) {
  if (!feedback) return "";
  const rejected = (feedback.promotions ?? []).filter(item => item.result === "REJECTED")
    .map(item => `${item.code} — ${item.reason?.message || "Mã không áp dụng được."}`).join(" ");
  return rejected ? [rejected, promotionNotice(feedback)].filter(Boolean).join(" ") : "";
}

export function promotionNotice(quote: PromotionFeedback) {
  const skipped = quote.promotions?.filter(item => item.result === "NOT_SELECTED")
    .map(item => `${item.code} — ${item.reason?.message || "Mã không được chọn."}`) ?? [];
  if (quote.memberDiscountSuppressed) skipped.push("Mã này không cộng dồn với giảm giá hội viên.");
  return skipped.join(" ");
}

function discounts(customerPhone: string, promotionCodes: string[]) {
  return {
    ...(customerPhone ? { customerPhone } : {}),
    ...(promotionCodes.length ? { promotionCodes } : {}),
  };
}

export async function quotePosCart(branchId: string, lines: CartLine[], customerPhone: string, promotionCodes: string[]) {
  const body = encodeOrderBody({ branchId, channel: POS_CHANNEL, lines: lines.map(orderLine), ...discounts(customerPhone, promotionCodes) });
  return (await staffRequest<CartQuote>("/orders/quote", { method: "POST", body })).data;
}

export function preparePosCheckout(input: {
  terminalId: string;
  lines: CartLine[];
  customerPhone: string;
  promotionCodes: string[];
  note: string;
  payment: PosPayment;
  expectedTotalVnd: number;
}): CheckoutAttempt {
  const { lines, customerPhone, promotionCodes, ...fields } = input;
  return {
    key: crypto.randomUUID(),
    body: encodeOrderBody({
      ...fields, channel: POS_CHANNEL, ...discounts(customerPhone, promotionCodes),
      lines: lines.map(line => ({ ...orderLine(line), note: line.note })),
    }),
  };
}

export async function submitPosCheckout({ key, body }: CheckoutAttempt) {
  return (await staffRequest<OrderDetail>("/pos/orders", { method: "POST", headers: { "Idempotency-Key": key }, body })).data;
}

export function posOrderResultLabel(order: OrderDetail) {
  if (order.status === "CANCELLED") return orderStatuses.CANCELLED;
  if (order.totalVnd === 0 && order.paymentStatus === "PAID") return "Đã lập đơn";
  return orderPaymentStatuses[order.paymentStatus];
}

export function readPosAttempt(storageKey: string): PendingCheckout | null {
  const raw = sessionStorage.getItem(storageKey);
  if (raw === null) return null;
  const value = JSON.parse(raw) as PendingCheckout | null;
  if (!value || typeof value.key !== "string" || typeof value.body !== "string" || !value.body ||
    !Array.isArray(value.items) || !Array.isArray(value.quote?.lines) ||
    (value.channel !== POS_CHANNEL && value.channel !== "TAKEAWAY") || typeof value.customerPhone !== "string") {
    throw new Error("Không đọc được yêu cầu thanh toán đã lưu.");
  }
  return value;
}

export function posOrderError(error: unknown) {
  if (error instanceof ApiError && error.code === "PM_PROMOTION_REJECTED") {
    const results = error.details?.promotions;
    return (Array.isArray(results) && promotionRejection({ promotions: results })) || error.message;
  }
  if (error instanceof ApiError && error.code &&
    (error.code.startsWith("OR_") || error.code === "POS_BODY_TOO_LARGE")) return error.message;
  if (error instanceof ApiError && error.status === 413) return "Giỏ hàng vượt giới hạn cho phép.";
  return posApiError(error);
}

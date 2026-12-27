import { ApiError, getBackendBranchId, getBackendStaff, getBackendTerminalId, staffRequest } from "../../utils/backend-auth";
import { getTerminalStatus } from "./cash-handover-api";
import { orderPaymentStatuses, orderStatuses, type OrderDetail } from "./order-api";
import { posApiError, type CartLine } from "./pos-catalog-api";

export type PosPayment = { method: "CASH"; tenderedVnd: number } | { method: "CARD" | "BANK_TRANSFER" };
export const POS_CHANNEL = "COUNTER";
export const MAX_POS_MONEY = 100_000_000;

type QuotedLine = {
  index: number;
  status: "OK" | "INVALID";
  errors: Array<{ code: string; message: string }>;
  priceChanged: boolean;
  lineTotalVnd: number | null;
  snapshot: { unitPriceVnd: number; productName?: string; sizeCode?: string; options?: { optionValueId: string; name: string }[] } | null;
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
  manualDiscountVnd?: number;
  promotions?: PromotionResult[];
  shippingFeeVnd: number;
  totalVnd: number;
};

export type CheckoutAttempt = { key: string; body: string };
export type DraftRef = { id: string; lockVersion: number };
export type PosChannel = typeof POS_CHANNEL | "TAKEAWAY";
export type ManualDiscount = { percent: number; reason: string };
type CheckoutDraft = { draft?: DraftRef; note?: string; items: CartLine[]; quote: CartQuote; channel: PosChannel; customerPhone: string; manualDiscount?: ManualDiscount };
export type PendingCheckout = CheckoutAttempt & CheckoutDraft & { orderId?: string; paymentKey?: string };

function orderLine({ variantId, quantity, options, clientUnitPriceVnd }: CartLine) {
  return {
    variantId, quantity,
    options: options.map(({ optionValueId, quantity }) => ({
      optionValueId, ...(quantity !== 1 ? { quantity } : {}),
    })),
    ...(clientUnitPriceVnd !== null && clientUnitPriceVnd <= MAX_POS_MONEY ? { clientUnitPriceVnd } : {}),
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
  return rejected ? [
    rejected, appliedPromotionNotice(feedback), promotionNotice(feedback),
    "Bỏ mã bị từ chối và áp dụng lại trước khi thanh toán.",
  ].filter(Boolean).join(" ") : "";
}

export function appliedPromotionNotice(feedback: PromotionFeedback) {
  const codes = feedback.promotions?.filter(item => item.result === "APPLIED").map(item => item.code) ?? [];
  return codes.length ? `Mã được áp dụng: ${codes.join(", ")}.` : "";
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

export async function quotePosCart(branchId: string, lines: CartLine[], customerPhone: string, promotionCodes: string[],
  channel: PosChannel = POS_CHANNEL, manualDiscount?: ManualDiscount) {
  const body = encodeOrderBody({ branchId, channel, lines: lines.map(orderLine), ...discounts(customerPhone, promotionCodes), manualDiscount });
  return (await staffRequest<CartQuote>("/orders/quote", { method: "POST", body })).data;
}

export function preparePosCheckout(input: {
  terminalId: string;
  expectedShiftId: string;
  lines: CartLine[];
  customerPhone: string;
  promotionCodes: string[];
  manualDiscount?: ManualDiscount;
  note: string;
  draft?: DraftRef;
  channel?: PosChannel;
  payment: PosPayment;
  expectedTotalVnd: number;
}): CheckoutAttempt {
  const { lines, customerPhone, promotionCodes, ...fields } = input;
  return {
    key: crypto.randomUUID(),
    body: encodeOrderBody({
      channel: POS_CHANNEL, ...fields, ...discounts(customerPhone, promotionCodes),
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
  if (error instanceof ApiError && error.code === "OR_SHIFT_NOT_OPEN") {
    if (error.details?.handoverPending === true) return "Ca đang chờ bàn giao. Chờ xử lý bàn giao trước khi thanh toán.";
    if (typeof error.details?.currentShiftId === "string") return "Ca đã thay đổi. Kiểm tra ca mới và xác nhận thanh toán lại.";
  }
  if (error instanceof ApiError && error.code === "PM_PROMOTION_REJECTED") {
    const results = error.details?.promotions;
    return (Array.isArray(results) && promotionRejection({ promotions: results })) || error.message;
  }
  if (error instanceof ApiError && error.code &&
    (error.code.startsWith("OR_") || error.code === "POS_BODY_TOO_LARGE")) return error.message;
  if (error instanceof ApiError && error.status === 413) return "Giỏ hàng vượt giới hạn cho phép.";
  return posApiError(error);
}

type DraftLine = {
  variantId: string;
  quantity: number;
  options: { optionValueId: string; quantity?: number }[];
  note: string;
  display: { productName: string; sizeCode: string; options: { optionValueId: string; name: string }[] } | null;
};
export type PosDraft = DraftRef & {
  heldBy: { id: string };
  code: string; label: string; channel: PosChannel; note: string;
  lines: DraftLine[]; customerPhone: string | null; promotionCodes: string[];
  cupCount: number; subtotalVnd: number | null; status: "HELD" | "CLAIMED" | "CONVERTED" | "DISCARDED";
  claimExpiresAt: string | null;
};
export type ResumedDraft = { draft: PosDraft; quote: CartQuote };

const draftsPath = "/pos/drafts";
export const draftPageSize = 10;
export function listDrafts(branchId: string, q = "", page = 1) {
  const params = new URLSearchParams({ branchId, status: "ACTIVE", page: String(page), pageSize: String(draftPageSize) });
  if (q) params.set("q", q);
  return staffRequest<PosDraft[]>(draftsPath + "?" + params);
}

export async function getDraft(id: string) {
  return (await staffRequest<PosDraft>(draftsPath + "/" + encodeURIComponent(id))).data;
}

export async function checkPosTerminal(branchId: string, terminalId: string) {
  const matchesSession = () => getBackendBranchId() === branchId && getBackendTerminalId() === terminalId;
  const changed = () => new ApiError(409, "OR_TERMINAL_MISMATCH", "Quầy POS đã thay đổi hoặc đang tạm ngưng. Kiểm tra phân công và trạng thái quầy.");
  if (!matchesSession()) throw changed();
  const state = await getTerminalStatus(terminalId);
  if (!matchesSession() || state.terminal.id !== terminalId || state.terminal.branchId !== branchId ||
      !state.terminal.isActive || state.status === "INACTIVE") throw changed();
  return state;
}

export async function resumeDraft({ id, lockVersion }: DraftRef, branchId: string, terminalId: string) {
  await checkPosTerminal(branchId, terminalId);
  return (await staffRequest<ResumedDraft>(draftsPath + "/" + encodeURIComponent(id) + "/resume", {
    method: "POST", body: JSON.stringify({ lockVersion, terminalId }),
  })).data;
}

export function discardDraft({ id, lockVersion }: DraftRef, reason: string) {
  return staffRequest<PosDraft>(draftsPath + "/" + encodeURIComponent(id) + "/discard", {
    method: "POST", body: JSON.stringify({ lockVersion, reason }),
  });
}

type HoldInput = {
  terminalId: string; channel: PosChannel; items: CartLine[]; note: string;
  customerPhone: string; promotionCodes: string[]; draft?: DraftRef;
};
export type PendingHold = CheckoutAttempt & HoldInput;

export function prepareHold(input: HoldInput) {
  const { draft, terminalId, items, customerPhone, channel, note, promotionCodes } = input;
  return encodeOrderBody({
    channel, note, promotionCodes,
    ...(draft ? { lockVersion: draft.lockVersion, customerPhone: customerPhone || null } :
      { terminalId, ...(customerPhone ? { customerPhone } : {}) }),
    lines: items.map(line => ({ ...orderLine(line), note: line.note })),
  });
}

export function readPendingHold(storageKey: string, terminalId: string): PendingHold | null {
  const raw = sessionStorage.getItem(storageKey);
  if (raw === null) return null;
  const hold: PendingHold = JSON.parse(raw);
  if (!hold || hold.terminalId !== terminalId || typeof hold.key !== "string" || !hold.key ||
      !Array.isArray(hold.items) || !hold.items.length || !Array.isArray(hold.promotionCodes) ||
      typeof hold.customerPhone !== "string" || typeof hold.note !== "string" ||
      (hold.channel !== POS_CHANNEL && hold.channel !== "TAKEAWAY") ||
      (hold.draft && (!hold.draft.id || !Number.isInteger(hold.draft.lockVersion))) ||
      hold.body !== prepareHold(hold)) {
    throw new Error("Yêu cầu giữ đơn đã lưu không hợp lệ.");
  }
  return hold;
}

export function uncertainHold(error: unknown) {
  return !(error instanceof ApiError) || error.status === 408 || error.status >= 500;
}

// PATCH uses a version instead of an idempotency key. Only acknowledge our exact saved revision.
function matchesHold(saved: PosDraft, input: HoldInput, staffId: string) {
  const phone = input.customerPhone.replace(/[\s.()-]/g, "").replace(/^\+?84(?=\d{9}$)/, "0");
  return saved.status === "HELD" && saved.heldBy.id === staffId &&
    saved.channel === input.channel && saved.note === input.note && (saved.customerPhone ?? "") === phone &&
    JSON.stringify(saved.promotionCodes) === JSON.stringify(input.promotionCodes) &&
    saved.lines.length === input.items.length && saved.lines.every((line, i) => {
      const item = input.items[i];
      return line.variantId === item.variantId && line.quantity === item.quantity && line.note === item.note.trim() &&
        line.options.length === item.options.length && line.options.every((option, j) =>
          option.optionValueId === item.options[j].optionValueId && (option.quantity ?? 1) === item.options[j].quantity);
    });
}

export async function saveDraft(attempt: PendingHold, retry = false) {
  const { body, key, draft } = attempt;
  if (!draft) {
    try {
      return (await staffRequest<PosDraft>(draftsPath, {
        method: "POST", body, headers: { "Idempotency-Key": key },
      })).data;
    } catch (error) {
      // A replay conflicts when another cashier has already taken over this saved cart.
      if (retry && error instanceof ApiError && error.status === 409 && error.code === "OR_IDEMPOTENCY_CONFLICT") return null;
      throw error;
    }
  }
  const staffId = getBackendStaff()?.id;
  const checkSaved = async () => {
    const saved = await getDraft(draft.id);
    if (saved.lockVersion === draft.lockVersion) return null;
    if (staffId && saved.id === draft.id && saved.lockVersion === draft.lockVersion + 1 &&
        matchesHold(saved, attempt, staffId)) return saved;
    throw new ApiError(409, "OR_VERSION_CONFLICT", "Đơn giữ đã thay đổi. Giỏ tại quầy chưa bị xóa. Kiểm tra lại trong Đơn giữ.");
  };
  if (retry) {
    const saved = await checkSaved();
    if (saved) return saved;
  }
  try {
    return (await staffRequest<PosDraft>(draftsPath + "/" + encodeURIComponent(draft.id), { method: "PATCH", body })).data;
  } catch (error) {
    if (!uncertainHold(error) && !(error instanceof ApiError && error.code === "OR_VERSION_CONFLICT")) throw error;
    const saved = await checkSaved();
    if (saved) return saved;
    throw error;
  }
}

export function restoredLines({ draft, quote }: ResumedDraft): CartLine[] {
  return draft.lines.map((line, index) => {
    const snapshot = quote.lines[index]?.snapshot;
    return {
      id: crypto.randomUUID(), variantId: line.variantId, quantity: line.quantity, note: line.note,
      productName: snapshot?.productName ?? line.display?.productName ?? "Món chưa báo giá được",
      variantLabel: snapshot?.sizeCode ?? line.display?.sizeCode ?? "",
      clientUnitPriceVnd: snapshot?.unitPriceVnd ?? null,
      options: line.options.map(({ optionValueId, quantity }) => ({
        optionValueId, quantity: quantity ?? 1,
        name: (snapshot?.options ?? line.display?.options)?.find(o => o.optionValueId === optionValueId)?.name ?? "Tùy chọn",
      })),
    };
  });
}

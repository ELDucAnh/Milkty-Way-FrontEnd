import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/pages/sales/sales-return-api.ts"],
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "returns-api-recorder",
    setup(builder) {
      builder.onLoad({ filter: /backend-auth\.ts$/ }, () => ({
        contents: `
          export class ApiError extends Error {
            constructor(status, code, message, details) {
              super(message);
              Object.assign(this, { status, code, details });
            }
          }
          globalThis.ReturnTestApiError = ApiError;
          export const getBackendStaff = () => ({ id: globalThis.returnActor });
          export const staffRequest = (...args) => globalThis.returnRequest(...args);
          export const staffResponse = staffRequest;
          export const getScopeBranches = () => [];
        `,
      }));
      builder.onLoad({ filter: /operations-api\.ts$/ }, () => ({
        contents: `
          export const readOperation = (...args) => ["GET", ...args];
          export const writeOperation = (...args) => args;
          export const operationPage = (...args) => ["LIST", ...args];
          export const allOperationRows = () => { throw new Error("Unexpected inventory request"); };
        `,
      }));
    },
  }],
});
const api = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const row = { id: "ret-a", lockVersion: 3, order: { id: "original" }, branch: { id: "branch-a" },
  replacementLines: [{ variantId: "tea-M", quantity: 2, options: [{ optionValueId: "iced" }, { optionValueId: "pearl", quantity: 2 }] }],
  replacementTotalVnd: 45000 };
const complete = { lockVersion: 4, shiftId: "shift-a", replacementOrderId: "replacement" };
assert.deepEqual(api.getReturnableItems("order-a"), ["GET", "/orders/order-a/returnable-items"]);
assert.deepEqual(api.getSalesReturn(row.id), ["GET", "/returns/ret-a"]);
assert.deepEqual(api.listReturns(2, { orderId: "original", status: "APPROVED" }, 10),
  ["LIST", "/returns", 2, { orderId: "original", status: "APPROVED" }, 10]);
const create = {
  orderId: "original", mode: "EXCHANGE", reason: "Kiểm tra hàng trả",
  lines: [{ orderItemId: "item-a", quantity: 1, disposition: "NO_RESTOCK" }], replacementLines: row.replacementLines,
};
const pendingRequests = new Map();
Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
  getItem: key => pendingRequests.get(key) ?? null,
  setItem: (key, value) => pendingRequests.set(key, value),
  removeItem: key => pendingRequests.delete(key),
} });
globalThis.returnActor = "staff-a";
let firstRequest;
globalThis.returnRequest = async (path, request) => {
  assert.equal(path, "/returns");
  firstRequest = request;
  throw new TypeError("lost response");
};
await assert.rejects(api.createSalesReturn(create), /lost response/);
assert.deepEqual(api.pendingSalesReturn(create.orderId).input, create);
await assert.rejects(api.createSalesReturn({ ...create, reason: "Lý do khác" }), /chờ xác nhận/);
globalThis.returnActor = "staff-b";
assert.equal(api.pendingSalesReturn(create.orderId), null);
globalThis.returnActor = "staff-a";
globalThis.returnRequest = async (path, request) => {
  assert.deepEqual(request, firstRequest);
  return { data: row };
};
assert.equal(await api.createSalesReturn(api.pendingSalesReturn(create.orderId).input), row);
assert.equal(api.pendingSalesReturn(create.orderId), null);
const lots = [{ lotId: "lot-a", lotCode: "LO-01", itemName: "Trà", unitCode: "kg", maxQuantity: "1.001" }];
const rejectRequest = (status, code) => async () => { throw new globalThis.ReturnTestApiError(status, code, "BE"); };
globalThis.returnRequest = rejectRequest(422, "OR_RETURN_RESTOCK_INVALID");
await assert.rejects(api.createSalesReturn(create), { code: "OR_RETURN_RESTOCK_INVALID" });
assert.equal(api.pendingSalesReturn(create.orderId), null);
globalThis.returnRequest = rejectRequest(503, "UNAVAILABLE");
await assert.rejects(api.createSalesReturn(create), { status: 503 });
const attempt = api.pendingSalesReturn(create.orderId);
assert.notEqual(attempt.key, firstRequest.headers["Idempotency-Key"]);
assert.equal(api.pendingSalesReturn("another-order"), null);
for (const [status, code] of [[422, "OR_RETURN_QUANTITY_EXCEEDED"], [409, "OR_IDEMPOTENCY_CONFLICT"], [409, "OR_VERSION_CONFLICT"], [403, "FORBIDDEN"]]) {
  globalThis.returnRequest = rejectRequest(status, code);
  await assert.rejects(api.createSalesReturn(create), { code });
  assert.deepEqual(api.pendingSalesReturn(create.orderId), attempt);
}
for (const code of ["OR_RETURN_ORDER_NOT_PAID", "OR_RETURN_ORDER_NOT_COMPLETED"]) {
  globalThis.returnRequest = rejectRequest(409, code);
  await assert.rejects(api.createSalesReturn(create), { code });
  assert.equal(api.pendingSalesReturn(create.orderId), null);
}
const stockLine = quantity => ({ disposition: "RESTOCK", stockItems: [{ lotId: "lot-a", quantity }] });
assert.equal(api.restockError([stockLine("0.501"), stockLine("0.500")], lots), "");
assert.match(api.restockError([stockLine("0.501"), stockLine("0.501")], lots), /LO-01.*1,001 kg/);
const lotFailure = (lotId, maxQuantity) => new globalThis.ReturnTestApiError(422, "OR_RETURN_RESTOCK_INVALID", "BE", { lotId, maxQuantity });
assert.match(api.returnError(lotFailure("lot-a", "0.325"), lots), /LO-01.*0,325 kg/);
assert.match(api.returnError(lotFailure("lot-a", "0.000"), lots), /LO-01.*0 kg/);
assert.doesNotMatch(api.returnError(lotFailure("unknown-id", "0.000"), lots), /unknown-id|LO-01/);
assert.match(api.restockError([stockLine("0.0001")], lots), /thập phân/);
assert.match(api.restockError([stockLine("1")], []), /không còn khả dụng/);
assert.match(api.restockError([stockLine("0")], lots), /dương/);
assert.match(api.restockError([{ disposition: "RESTOCK", stockItems: [] }], lots), /20 lô/);
assert.match(api.restockError([{ disposition: "RESTOCK", stockItems: Array(21).fill(stockLine("0.001").stockItems[0]) }], lots), /20 lô/);
assert.equal(api.restockError([{ disposition: "DISCARD" }, { disposition: "NO_RESTOCK" }], []), "");
assert.deepEqual(api.decideSalesReturn(row, "REJECT", " Chờ kiểm đếm "), [
  "/returns/ret-a/decision", "POST", { decision: "REJECT", lockVersion: 3, note: "Chờ kiểm đếm" },
]);
assert.deepEqual(api.completeSalesReturn(row.id, complete), ["/returns/ret-a/complete", "POST", complete]);

const item = { variantId: "tea-M", quantity: 1, options: [{ optionValueId: "pearl", quantity: 2 }, { optionValueId: "iced", quantity: 1 }] };
const replacement = {
  id: "replacement", branch: row.branch, channel: "COUNTER", status: "COMPLETED", paymentStatus: "PAID",
  totalVnd: 45000, items: [item, item],
};
assert(!api.replacementError(row, replacement));
assert(api.replacementError(row, { ...replacement, items: [item] }));
assert(api.replacementError(row, { ...replacement, totalVnd: 50000 }));
assert(api.replacementError(row, { ...replacement, branch: { id: "branch-b" } }));
assert(api.replacementError(row, { ...replacement, paymentStatus: "UNPAID" }));

const sugar = { optionValueId: "sugar-50", quantity: 1, unitPriceVnd: 0, isDefaultApplied: true };
const ice = { ...sugar, optionValueId: "ice-normal" };
const sale = options => ({ ...replacement, items: [{ ...item, quantity: 2, options }] });
const plain = { ...row, replacementLines: [{ variantId: "tea-M", quantity: 2, options: [] }] };
assert(!api.replacementError(plain, sale([sugar, ice])));
assert(!api.replacementError(row, sale([...item.options, sugar])));
assert(api.replacementError(plain, sale([{ ...sugar, isDefaultApplied: false }, ice])));
assert(api.replacementError(plain, sale([{ ...sugar, unitPriceVnd: 5000 }])));
assert(api.replacementError(plain, sale([{ ...ice, quantity: 2 }])));
assert(api.replacementError(row, sale([sugar, ice])));
assert(api.replacementError(plain, { ...sale([sugar]), totalVnd: 1 }));
const quoted = { ...plain, replacementSubtotalVnd: 45000, replacementLines: [{ ...plain.replacementLines[0], options: [ice, sugar] }] };
const discounted = { ...sale([sugar, ice]), subtotalVnd: 45000, totalVnd: 40000 };
assert.equal(api.replacementError(quoted, discounted), "");
assert.match(api.replacementError(quoted, { ...discounted, subtotalVnd: 46000 }), /Tạm tính/);
assert.match(api.replacementError(quoted, { ...discounted, items: [discounted.items[0], item] }), /từng dòng/);
assert.match(api.replacementError(quoted, { ...discounted, items: [
  { ...discounted.items[0], quantity: 1 }, { ...discounted.items[0], quantity: 1 },
] }), /từng dòng/);
assert.match(api.replacementError(quoted, sale([ice])), /tùy chọn/);
assert.match(api.replacementError({ ...plain, replacementSubtotalVnd: null }, discounted), /Phiếu cũ/);
assert.match(api.replacementError({ ...quoted, replacementOrder: { id: "another" } }, discounted), /đã gắn/);
assert.match(api.returnError(new globalThis.ReturnTestApiError(422, "OR_RETURN_REPLACEMENT_REQUIRED", "BE")), /Nhập mã đơn/);
assert.match(api.returnError(new globalThis.ReturnTestApiError(422, "OR_RETURN_REPLACEMENT_INVALID", "BE", { reason: "ALREADY_LINKED" })), /đã gắn/);

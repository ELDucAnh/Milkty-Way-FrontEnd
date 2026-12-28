import assert from "node:assert/strict";
import { build } from "esbuild";

// Exercise the real staffRequest -> fetch boundary with an isolated session.
const bundled = await build({
  stdin: {
    contents: `export * from "./src/pages/sales/payment-api";
      export * from "./src/pages/sales/order-api";
      export { listStaff } from "./src/pages/shared/operations-api";`,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "test-session",
    setup(builder) {
      builder.onLoad({ filter: /backend-auth\.ts$/ }, async ({ path }) => {
        const { readFile } = await import("node:fs/promises");
        const source = await readFile(path, "utf8");
        return { loader: "ts", contents: source + `
          staff = { id: "cashier" } as BackendStaff;
          credentials = { accessToken: "test-token", expiresIn: 900 };
        ` };
      });
    },
  }],
});
const source = "data:text/javascript;base64," + Buffer.from(bundled.outputFiles[0].text).toString("base64");
const api = await import(source);
const assigned = { branchId: "cn01", terminalId: "assigned" };
const other = { ...assigned, terminalId: "other" };
const differentBranch = { branchId: "cn02", terminalId: "other" };
const pos = { role: "POS_STAFF", assignments: [assigned] };
const branchOnly = { ...pos, assignments: [{ ...assigned, terminalId: null }] };
assert.equal(api.canUsePaymentShift(assigned, pos), true);
assert.equal(api.canUsePaymentShift(other, pos), false);
assert.equal(api.canUsePaymentShift(other, branchOnly), true);
assert.equal(api.canUsePaymentShift(differentBranch, branchOnly), false);
assert.equal(api.canUsePaymentShift(other, { ...pos, role: "BRANCH_MANAGER" }), true);
assert.equal(api.canUsePaymentShift(differentBranch, { ...pos, role: "BRANCH_MANAGER" }), false);
assert.equal(api.canUsePaymentShift(differentBranch, { role: "ADMIN", assignments: [] }), true);
assert.equal(api.canUsePaymentShift(other, null), false);
const storage = new Map();
globalThis.sessionStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
const requests = [];
let status = 200;
let data = {};
globalThis.fetch = async (url, options) => {
  assert.equal(options.headers.get("X-Requested-With"), "MilktyWay");
  assert.equal(options.headers.get("Authorization"), "Bearer test-token");
  requests.push({
    path: new URL(url).pathname, method: options.method ?? "GET",
    key: options.headers.get("Idempotency-Key"),
    body: options.body && JSON.parse(options.body),
  });
  if (!status) throw new TypeError("Lost response");
  return Response.json(status >= 400 ? { error: { code: "PA_SHIFT_CLOSED" } } : { data }, { status });
};
const paymentFetch = globalThis.fetch;
const filters = { branchId: crypto.randomUUID(), q: "CN01 + trà", channel: "COUNTER", paymentStatus: "" };
const totals = { PAID: 308, PARTIALLY_REFUNDED: 9, REFUNDED: 0 };
const pages = [];
globalThis.fetch = async (url, options) => {
  const { pathname, searchParams } = new URL(url);
  assert.equal(options.method ?? "GET", "GET");
  if (pathname.endsWith("/users")) {
    const page = Number(searchParams.get("page"));
    assert.equal(searchParams.get("pageSize"), "100");
    pages.push(page);
    return Response.json({ data: [{ id: page }], meta: { total: 101 } });
  }
  assert.equal(pathname, "/api/v1/orders");
  const paymentStatus = searchParams.get("paymentStatus");
  assert.deepEqual(Object.fromEntries(searchParams), { ...filters, page: "1", pageSize: "1", paymentStatus });
  return Response.json({ data: [], meta: { total: totals[paymentStatus] } });
};
assert.deepEqual(await api.countOrdersByPayment(filters), [308, 9, 0]);
assert.deepEqual(await api.listStaff(), [{ id: 1 }, { id: 2 }]);
assert.deepEqual(pages, [1, 2]);
globalThis.fetch = async () => Response.json({ error: {} }, { status: 503 });
assert.equal(await api.countOrdersByPayment({ ...filters, paymentStatus: "PAID" }), null);
await assert.rejects(api.countOrdersByPayment(filters), { status: 503 });
await assert.rejects(api.listStaff(), { status: 503 });
assert.equal(api.orderBillPath("CN01 + trà"), "/invoices/invoice-details?orderCode=CN01+%2B+tr%C3%A0");

const currentTerminal = { id: "current", branchId: "cn01", code: "Q1", isActive: true };
const currentShift = { id: "current-shift", branchId: "cn01", terminalId: "current", openedAt: "2026-12-26", closedAt: null };
let terminalStatus = "OPEN";
globalThis.fetch = async url => {
  const { pathname, searchParams } = new URL(url);
  if (pathname.endsWith("/pos-terminals/current/status")) {
    return Response.json({ data: { terminal: currentTerminal, status: terminalStatus, shift: currentShift } });
  }
  assert.equal(searchParams.get("branchId"), "cn01");
  if (pathname.endsWith("/pos-terminals")) {
    return Response.json({ data: [currentTerminal, { ...currentTerminal, id: "inactive", isActive: false }] });
  }
  assert.equal(searchParams.get("status"), "OPEN");
  return Response.json({ data: [
    currentShift,
    { ...currentShift, id: "pending", status: "HANDOVER_PENDING" },
    { ...currentShift, id: "old", terminalId: "archived" },
    { ...currentShift, id: "inactive-shift", terminalId: "inactive" },
  ] });
};
assert.deepEqual(await api.listCurrentOpenShifts("cn01"), [currentShift]);
await api.checkPaymentShift(currentShift);
terminalStatus = "HANDOVER_PENDING";
await assert.rejects(api.checkPaymentShift(currentShift), { status: 409, code: "PA_SHIFT_CLOSED" });
globalThis.fetch = paymentFetch;

const order = crypto.randomUUID(), id = crypto.randomUUID(), shift = crypto.randomUUID();
const key = crypto.randomUUID();
const create = () => api.createPayment(order, "CARD", undefined, key);
status = 0;
await assert.rejects(create);
assert.deepEqual(requests.at(-1), {
  path: `/api/v1/orders/${order}/payments`, method: "POST", key, body: { method: "CARD" },
});
assert.equal(api.pendingCreation(order).key, key);
status = 200;
data = [{ id, status: "PENDING", refunds: [] }];
assert.deepEqual(await api.listPayments(order), data);
assert.equal(api.pendingCreation(order), null);
assert.equal(requests.at(-1).path, `/api/v1/orders/${order}/payments`);
data = { id, status: "FAILED", failureReason: "PAYMENT_EXPIRED" };
assert.equal((await api.getPayment(id)).status, "FAILED");
assert.equal(requests.at(-1).path, `/api/v1/payments/${id}`);
await api.cancelPayment(id);
assert.equal(requests.at(-1).path, `/api/v1/payments/${id}/cancel`);
for (const action of ["confirm", "verify"]) {
  const input = { outcome: "SUCCEEDED", tenderedVnd: 50000, note: "Đủ tiền" };
  await api.settlePayment(id, action, input);
  assert.deepEqual(requests.at(-1), { method: "POST", path: `/api/v1/payments/${id}/${action}`, body: input, key: null });
}
const input = { amountVnd: 10000, reason: "Hoàn một phần", shiftId: shift };
status = 0;
await assert.rejects(api.refundPayment(id, input));
const first = requests.at(-1);
assert.equal(first.path, `/api/v1/payments/${id}/refunds`);
assert.ok(first.key && first.key !== key);
assert.deepEqual(api.pendingRefund(id), { key: first.key, input });
await assert.rejects(api.refundPayment(id, { ...input, amountVnd: 20000 }));
assert.equal(requests.at(-1), first);
status = 200;
await api.refundPayment(id, input);
assert.deepEqual(requests.at(-1), first);
assert.equal(api.pendingRefund(id), null);
status = 409;
await assert.rejects(api.refundPayment(id, input), { code: "PA_SHIFT_CLOSED" });
assert.notEqual(requests.at(-1).key, first.key);
assert.equal(storage.size, 0);
for (const refundableVnd of [0, 5000]) {
  globalThis.fetch = async () => Response.json({ error: {
    code: "PA_REFUND_EXCEEDS_PAYMENT", message: "Vượt số dư.",
    details: { reservedVnd: 15000, refundableVnd },
  } }, { status: 422 });
  await assert.rejects(api.refundPayment(id, input), error =>
    api.paymentError(error) === `Giao dịch đang giữ 15.000 đ cho phiếu trả. Có thể hoàn riêng tối đa ${refundableVnd.toLocaleString("vi-VN")} đ.`);
  assert.equal(api.pendingRefund(id), null);
}
globalThis.fetch = paymentFetch;
const paid = { status: "SUCCEEDED", amountVnd: 40000, refunds: [input, input] };
assert.equal(api.refundable(paid), 20000);
assert.equal(api.refundable({ ...paid, status: "VOIDED" }), 0);
status = 200;
data = { shiftId: shift, differenceVnd: null, expectedCashVnd: 500000 };
assert.deepEqual(await api.reconcileShift(shift), data);
assert.equal(requests.at(-1).path, `/api/v1/cash-shifts/${shift}/reconciliation`);
assert.equal(requests.some(r => r.path.endsWith("/mock")), false);
console.log("PASS Payment: 8 endpoints, request headers, lost responses, retry keys, refunds, expiry and reconciliation");

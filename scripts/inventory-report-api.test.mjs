import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";

const bundle = await build({
  stdin: {
    contents: 'export * from "./src/pages/reports/inventory-report-api"; export { formatQuantity } from "./src/pages/shared/formatters";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "report-session",
      setup(builder) {
        builder.onLoad({ filter: /backend-auth\.ts$/ }, async ({ path }) => ({
          loader: "ts",
          contents:
            (await readFile(path, "utf8")) +
            `
 staff = {id:"staff"} as BackendStaff
 credentials = {accessToken:"report-test",expiresIn:900};
 `,
        }));
      },
    },
  ],
});
const api = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
assert.equal(api.formatQuantity("192.000"), "192");
assert.equal(api.formatQuantity("1234.125"), "1.234,125");
assert.equal(api.formatQuantity("-0.010"), "-0,01");
assert.equal(api.formatQuantity("0.000"), "0");
assert.equal(api.formatQuantity(null), "—");
assert.equal(api.formatQuantity(""), "—");
const period = { dateFrom: "2024-01-01", dateTo: "2024-12-31", warehouseId: "w" };
assert.equal(api.periodError(period), "");
assert(api.periodError({ ...period, dateTo: "2025-01-01" }));
assert(api.periodError({ ...period, dateTo: "2023-12-31" }));
assert(api.periodError({ ...period, dateTo: "" }));
const row = {
  opening: "0.100",
  received: "0.200",
  produced: "1",
  transferIn: "2",
  transferOut: "1",
  used: "1",
  returned: "0.001",
  wasted: "0.1",
  adjustment: "-0.002",
  closing: "1.197",
};
assert(api.balanced(row));
assert(!api.balanced({ ...row, closing: "1.198" }));
const sc = {
  deliveryCount: 1,
  onTimeRate: 100,
  qualityPassRate: 0,
  averageLeadTimeDays: 0,
  inspectedLines: 2,
  unassessedLines: 0,
  tier: "C",
};
const missing = {
  deliveryCount: 0,
  onTimeRate: null,
  qualityPassRate: null,
  averageLeadTimeDays: null,
  inspectedLines: 0,
  unassessedLines: 0,
  tier: null,
};
assert.equal(api.scoreSummary([missing]).onTime, null);
const stats = api.scoreSummary([
  sc,
  missing,
  {
    ...sc,
    deliveryCount: 3,
    onTimeRate: 0,
    averageLeadTimeDays: 4,
    qualityPassRate: 100,
    inspectedLines: 6,
    unassessedLines: 2,
  },
]);
assert.deepEqual(stats, {
  onTime: 25,
  quality: 75,
  lead: 3,
  deliveries: 4,
  unknown: 2,
  active: 2,
  graded: 0,
});
const vendor = {
  supplierId: "s",
  orderCount: 2,
  total: "100.00",
  paid: "100.00",
  debt: "10.00",
  refundDueVnd: "10.00",
  creditVnd: "0",
  refundedVnd: "0",
};
const po = {
  status: "RECEIVED",
  supplierId: "s",
  netTotalVnd: "50",
  netPaidVnd: "40",
  debtVnd: "10",
  refundDueVnd: "0",
  creditVnd: "0",
  refundedVnd: "0",
};
const receipt = { passedLines: 2, quarantinedLines: 1, unassessedLines: 4 };
const data = {
  "reports/stock": [row, row],
  "reports/suppliers": [missing, sc],
  "reports/receipts": [receipt, { ...receipt, passedLines: 1, quarantinedLines: 2 }],
  "purchase-orders": [
    { ...po, status: "CANCELLED" },
    { ...po, status: "DRAFT" },
    po,
    { ...po, netPaidVnd: "60", debtVnd: "0", refundDueVnd: "10" },
  ],
};
const calls = [];
globalThis.fetch = async (url, options) => {
  assert.equal(options.headers.get("Authorization"), "Bearer report-test");
  assert.equal(options.method ?? "GET", "GET");
  const { pathname, searchParams } = new URL(url);
  const resource = pathname.split("/api/v1/inventory/")[1];
  const { page, pageSize, ...params } = Object.fromEntries(searchParams);
  assert.deepEqual(params, period);
  calls.push(resource);
  if (resource === "reports/purchases") {
    assert.equal(page, undefined);
    return Response.json({ data: { ...vendor, suppliers: [vendor] } });
  }
  assert.equal(pageSize, "100");
  const records = data[resource];
  return Response.json({
    data: page === "1" ? records.slice(0, -1) : records.slice(-1),
    meta: { page: Number(page), total: 101, pageSize: 100 },
  });
};
assert.equal((await api.stockPeriod(period)).length, 2);
assert.equal((await api.supplierScores(period))[1].onTimeRate, 100);
const report = await api.purchaseReport(period);
assert.equal(report.rate, 50);
assert.equal(report.qc.unknown, 8);
assert.equal(report.orders.length, 2);
assert.equal(report.mismatched, false);
assert.equal(calls.length, 9);
vendor.debt = "0";
assert.equal((await api.purchaseReport(period)).mismatched, true);
globalThis.fetch = async (url) => {
  const { pathname, searchParams } = new URL(url);
  assert.equal(pathname, "/api/v1/inventory/reports/stock");
  assert.deepEqual(Object.fromEntries(searchParams), {
    page: "2", pageSize: "15", ...period, groupBy: "LOT", lotId: "lot-1",
  });
  return Response.json({ data: [{ lotId: "lot-1", lotCode: "LO-01" }], meta: { total: 16 } });
};
const byLot = await api.stockPeriodPage(period, 2, "LOT", "lot-1");
assert.equal(byLot.data[0].lotCode, "LO-01");
assert.equal(byLot.meta.total, 16);
globalThis.fetch = async () =>
  Response.json({ error: { code: "IN_REPORT_RANGE_INVALID", message: "Invalid" } }, { status: 422 });
await assert.rejects(api.stockPeriod(period), (e) => e.status === 422);

// Detail is scoped to one PO across its lifetime, independent of the report period.
const detail = {
  ...po, id: "p", total: "50.00", paid: "40", netPaidVnd: "39.70", refundedVnd: "0.30",
  creditVnd: "0.75", netTotalVnd: "49.25",
};
const credit = { purchaseOrderId: "p", status: "CONFIRMED", settlement: "CREDIT", creditVnd: "0.25" };
let mode = "normal";
const requests = [];
globalThis.fetch = async (url, options) => {
  const { pathname, searchParams } = new URL(url);
  const path = pathname.split("/api/v1/inventory/")[1];
  requests.push(path);
  assert.equal(options.method ?? "GET", "GET");
  assert.equal(options.headers.get("Authorization"), "Bearer report-test");
  const denied = () => Response.json({ error: { code: "FORBIDDEN" } }, { status: 403 });
  if (path === "purchase-orders/p") return mode === "order denied" ? denied() : Response.json({ data: detail });
  if (path === "purchase-orders/p/refunds") {
    if (mode === "refund denied") return denied();
    const amount = mode === "retry" ? "0.21" : "0.20";
    if (mode === "retry") mode = "normal";
    return Response.json({ data: ["0.10", amount].map(value => ({ purchaseOrderId: "p", amount: value })) });
  }
  assert.equal(path, "supplier-returns");
  const { page, ...params } = Object.fromEntries(searchParams);
  assert.deepEqual(params, { purchaseOrderId: "p", pageSize: "100" });
  if (page === "2" && mode === "return denied") return denied();
  const rows = page === "1"
    ? [credit, { ...credit, status: "DRAFT" }, { ...credit, status: "CANCELLED" }, { ...credit, settlement: "REPLACEMENT" }]
    : [{ ...credit, creditVnd: mode === "mismatch" ? "0.51" : "0.50" }];
  return Response.json({ data: rows, meta: { total: 101, pageSize: 100, page: Number(page) } });
};
for (const [scenario, check, reads] of [
  ["normal", "matched", 1], ["retry", "matched", 2], ["mismatch", "mismatch", 2],
  ["refund denied", "unavailable", 1], ["return denied", "unavailable", 1],
]) {
  mode = scenario;
  requests.length = 0;
  const result = await api.purchaseDetail("p");
  assert.equal(result.check, check);
  assert.deepEqual(result.order, detail);
  assert.equal(requests.filter(path => path === "purchase-orders/p").length, reads);
  assert.equal(requests.filter(path => path === "supplier-returns").length, reads * 2);
  assert.equal(requests.length, reads * 4);
}
mode = "order denied";
await assert.rejects(api.purchaseDetail("p"), e => e.status === 403);
console.log("PASS 7A purchase detail, partial refunds, paginated credits, retry and access errors");
console.log(
  "PASS 4B: authenticated reports, dates, page 2, exact stock, independent liabilities, QC, weighted rates, errors",
);

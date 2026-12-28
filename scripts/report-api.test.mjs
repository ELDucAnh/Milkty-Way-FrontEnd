import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const bundle = await build({
  stdin: {
    contents: `
      export * from "./src/pages/reports/report-api";
      export * from "./src/pages/expenses/expense-api";
      export * from "./src/pages/invoices/invoice-api";
      export { netRevenue, averageOrder } from "./src/pages/sales/useDashboardReports";
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "report-session",
    setup(builder) {
      builder.onLoad({ filter: /backend-auth\.ts$/ }, async ({ path }) => ({
        loader: "ts",
        contents: await readFile(path, "utf8") + `
          staff = { id: "manager", permissions: ["invoices.issue"] } as BackendStaff;
          credentials = { accessToken: "report-token", expiresIn: 900 };
        `,
      }));
    },
  }],
});
const api = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
assert.equal(api.vietnamToday(new Date("2026-12-31T17:00:00Z")), "2027-01-01");
assert.deepEqual(api.salesPeriod("day", "2026-12-20"), { from: "2026-12-20", to: "2026-12-20" });
assert.deepEqual(api.salesPeriod("week", "2027-01-03"), { from: "2026-12-28", to: "2027-01-03" });
assert.deepEqual(api.salesPeriod("month", "2028-02-29"), { from: "2028-02-01", to: "2028-02-29" });
assert.equal(api.shiftMonth("2027-01", -5), "2026-08");

const requests = [];
let reply;
globalThis.fetch = async (url, options) => {
  assert.equal(options.headers.get("Authorization"), "Bearer report-token");
  assert.equal(options.headers.get("X-Requested-With"), "MilktyWay");
  const { pathname, searchParams } = new URL(url);
  requests.push({
    path: pathname, method: options.method ?? "GET", filters: Object.fromEntries(searchParams),
    body: options.body && JSON.parse(options.body),
  });
  return reply();
};
const fields = {
  amountVnd: 120000, category: "UTILITIES", description: "Chi phí điện", expenseDate: "2026-12-20", attachmentName: null,
};
const item = { ...fields, id: crypto.randomUUID(), lockVersion: 0 };
const branchId = crypto.randomUUID();
const filters = { branchId, q: "Điện & nước", status: "PENDING", category: "", from: undefined };
const applied = { branchId, q: filters.q, status: filters.status };
const summary = { count: 30, totalVnd: 9000000 };
reply = () => Response.json({ data: [item], meta: { summary } });
const page = await api.listExpenses(api.queryString(filters), 2);
assert.deepEqual(page.meta.summary, summary);
assert.deepEqual(requests.pop(), {
  path: "/api/v1/expenses", method: "GET", filters: { ...applied, page: "2", pageSize: "15" }, body: undefined,
});
reply = () => Response.json({ data: item });
const path = "/api/v1/expenses/" + item.id;
assert.deepEqual(await api.saveExpense(branchId, fields, null), item);
assert.deepEqual(requests.pop(), { path: "/api/v1/expenses", method: "POST", filters: {}, body: { ...fields, branchId } });
await api.saveExpense(branchId, fields, item);
assert.deepEqual(requests.pop(), { path, method: "PATCH", filters: {}, body: { ...fields, lockVersion: 0 } });
for (const action of ["approve", "reject", "void"]) {
  await api.processExpense({ ...item, lockVersion: 2 }, action, "  Lý do  ");
  assert.deepEqual(requests.pop(), {
    path: path + "/" + action, method: "POST", filters: {},
    body: { lockVersion: 2, [action === "void" ? "reason" : "note"]: "Lý do" },
  });
}
reply = () => new Response(null, { status: 204 });
await api.processExpense(item, "delete", "");
assert.deepEqual(requests.pop(), { path, method: "DELETE", filters: { lockVersion: "0" }, body: undefined });
reply = () => Response.json({ error: { code: "RP_VERSION_CONFLICT", message: "Phiếu đã thay đổi." } }, { status: 409 });
await assert.rejects(api.processExpense(item, "approve", ""), error => api.reportError(error) === "Phiếu đã thay đổi.");
assert.equal(requests.length, 1);

const downloads = [];
globalThis.document = { createElement: () => ({ click() { downloads.push(this.download); } }) };
globalThis.window = { setTimeout: fn => fn() };
reply = () => new Response("Mã phiếu,Ngày chi\r\n", {
  headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="test.csv"' },
});
await api.downloadCsv("expenses", filters);
assert.deepEqual(requests.pop(), { path: "/api/v1/reports/export", method: "GET", filters: { report: "expenses", ...applied }, body: undefined });
reply = () => Response.json({ data: [] });
await assert.rejects(api.downloadCsv("sales", {}), /Invalid CSV/);
reply = () => new Response("", { headers: { "Content-Type": "text/csv" } });
await assert.rejects(api.downloadCsv("sales", {}), /Empty CSV/);
assert.deepEqual(downloads, ["test.csv"]);
const scope = { branchId, from: "2026-12-01", to: "2026-12-28" };
const createUrl = URL.createObjectURL;
let savedCsv;
URL.createObjectURL = blob => {
  savedCsv = blob;
  return createUrl(blob);
};
for (const [report, params, columns] of [
  ["sales", { groupBy: "day" }, "Giảm thủ công,Tiền hoàn,Doanh thu thuần"],
  ["orders", { channel: "COUNTER" }, "Mã đơn,Giảm thủ công"],
  ["customers", { limit: "5000" }, "Tên,Doanh thu thuần"],
]) {
  const csv = "\uFEFF" + columns + "\r\n";
  reply = () => new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
  await api.downloadCsv(report, { ...scope, ...params });
  assert.deepEqual(requests.pop(), {
    method: "GET", path: "/api/v1/reports/export", filters: { report, ...scope, ...params }, body: undefined,
  });
  assert.equal(downloads.at(-1), report + ".csv");
  assert.deepEqual(Buffer.from(await savedCsv.arrayBuffer()), Buffer.from(csv));
}
URL.createObjectURL = createUrl;
console.log("PASS report periods, expenses, version conflicts and authenticated CSV");

const totals = { grossSalesVnd: 100, discountVnd: 10, refundedVnd: 20, netSalesVnd: 70, averageOrderVnd: 23 };
assert.equal(api.netRevenue(totals), 70);
assert.equal(api.averageOrder(totals), 23);
assert.equal(api.netRevenue({ ...totals, netSalesVnd: 90 }), 90);
const order = { id: "ord", status: "COMPLETED", paymentStatus: "PAID" };
const invoice = {
  code: "HD-01", orderCode: "DH-01", orderId: "ord", customer: {}, buyer: {}, branch: {},
  issuedAt: "2026-12-01T12:00:00Z", paymentStatus: "PARTIALLY_REFUNDED", totalVnd: 100,
  refundedVnd: 30, netTotalVnd: 70,
};
for (const paymentStatus of ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"]) {
  assert.ok(api.canIssue({ ...order, paymentStatus }));
}
assert.ok(!api.canIssue({ ...order, status: "CANCELLED" }));
assert.ok(!api.canIssue({ ...order, paymentStatus: "UNPAID" }));
const failure = status => Response.json({ error: { code: "OR_TEST" } }, { status });
reply = () => requests.at(-1).path.endsWith("/invoice") ? failure(404) : Response.json({ data: order });
assert.deepEqual(await api.loadBill("DH-01"), { order, invoice: null });
assert.ok(requests.slice(-2).every(req => req.method === "GET"));
assert.equal(requests.at(-1).path, "/api/v1/orders/ord/invoice");
for (const status of [403, 500]) {
  reply = () => requests.at(-1).path.endsWith("/invoice") ? failure(status) : Response.json({ data: order });
  await assert.rejects(api.loadBill("DH-01"), e => e.status === status);
}
reply = () => failure(404);
await assert.rejects(api.loadIssuedInvoice("missing"), e => e.status === 404);
reply = () => failure(409);
await assert.rejects(api.issueInvoice(order.id), e => e.status === 409);
for (const status of [201, 200]) {
  reply = () => Response.json({ data: invoice }, { status });
  assert.deepEqual(await api.issueInvoice(order.id), invoice);
  assert.equal(requests.at(-1).method, "POST");
  assert.deepEqual(requests.at(-1).body, {});
}
reply = () => Response.json({ data: { ...invoice, order } });
assert.deepEqual(await api.loadIssuedInvoice(invoice.code), { invoice, order });
assert.equal(requests.at(-1).path, "/api/v1/invoices/HD-01");
const selection = { q: "DH", branchId: "branch", from: "2026-12-01", to: "2026-12-31" };
reply = () => Response.json({ data: [invoice], meta: { total: 101 } });
const rows = await api.listInvoices(selection);
assert.equal(rows.length, 2);
assert.equal(rows[0].paid, 70);
assert.deepEqual(requests.at(-1).filters, { ...selection, page: "2", pageSize: "100" });
const channel = (key, netSalesVnd) => ({ key, netSalesVnd });
assert.deepEqual(api.channelShares([channel("COUNTER", 558), channel("TAKEAWAY", 146), channel("ONLINE", 296)]),
  { offline: 70.4, online: 29.6 });
assert.deepEqual(api.channelShares([channel("ONLINE", 12)]), { offline: 0, online: 100 });
assert.deepEqual(api.channelShares([channel("COUNTER", 10)]), { offline: 100, online: 0 });
assert.equal(api.channelShares([channel("ONLINE", 0)]), null);
assert.equal(api.channelShares([channel("ONLINE", -1), channel("COUNTER", 10)]), null);
console.log("PASS report totals and four staff invoice endpoints");

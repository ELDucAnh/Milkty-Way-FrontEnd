import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const bundle = await build({
  stdin: {
    contents: 'export * from "./src/pages/reports/report-api"; export * from "./src/pages/expenses/expense-api";',
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "report-session",
    setup(builder) {
      builder.onLoad({ filter: /backend-auth\.ts$/ }, async ({ path }) => ({
        loader: "ts",
        contents: await readFile(path, "utf8") + `
          staff = { id: "manager" } as BackendStaff;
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
console.log("PASS report periods, expenses, version conflicts and authenticated CSV");

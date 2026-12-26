import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";

const bundle = await build({
  stdin: {
    contents: `export * from "./src/pages/inventory/count-api"
export {vietnamToday} from "./src/pages/reports/report-api"`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "warehouse-session",
      setup(builder) {
        builder.onLoad({ filter: /backend-auth\.ts$/ }, async ({ path }) => ({
          loader: "ts",
          contents:
            (await readFile(path, "utf8")) +
            `
 staff = {id:"staff",role:"INVENTORY_STAFF",permissions:["inventory.read"]} as BackendStaff
 credentials = {accessToken:"workflow-test",expiresIn:900};
 `,
        }));
      },
    },
  ],
});
const api = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
const lot = {
  id: "lot",
  code: "L",
  inventoryItemId: "tea",
  warehouseId: "w",
  quality: "PASS",
  quantity: "4.111",
  reservedQuantity: "2.11",
  expiryDate: null,
  isLocked: false,
};
const earlier = { ...lot, id: "first", expiryDate: "2099-03-15" };
assert.equal(api.issueLimit(lot, [earlier, lot], "USE", "FORCE"), 0);
assert.equal(api.issueLimit(lot, [earlier, lot], "USE", "WARN"), 2.001);
assert.equal(api.issueLimit(lot, [{ ...earlier, isLocked: true }, lot], "USE", "FORCE"), 2.001);
for (const invalid of [{ isLocked: true }, { quality: "QUARANTINE" }, { expiryDate: "2000-01-01" }]) {
  assert.equal(api.issueLimit({ ...lot, ...invalid }, [], "USE", "WARN"), 0);
  assert.equal(api.issueLimit({ ...lot, ...invalid }, [], "WASTE", "FORCE"), 2.001);
}
const calls = [];
globalThis.fetch = async (url, opts) => {
  assert.equal(opts.headers.get("Authorization"), "Bearer workflow-test");
  const { pathname, searchParams } = new URL(url);
  const path = pathname.split("/api/v1/inventory/")[1];
  const query = Object.fromEntries(searchParams);
  calls.push([path, opts.method ?? "GET", opts.body && JSON.parse(opts.body)]);

  if (path === "count-sheet")
    return Response.json({
      data: [{ id: query.page, quantity: null }],
      meta: { total: 101, pageSize: 100, page: Number(query.page) },
    });
  if (path === "settings")
    return Response.json({ data: { value: { countMode: "OPEN", countApproval: "MANAGER" } } });
  if (path === "counts") return Response.json({ data: [{ id: "linked" }, { id: "free" }] });
  if (path === "reconciliations" && !opts.body)
    return Response.json({ data: [{ id: "r", countIds: ["linked"] }] });
  if (path === "reconciliations/r/approve")
    return Response.json({ error: { code: "IN_VERSION_CONFLICT", message: "changed" } }, { status: 409 });
  return Response.json({ data: [] });
};
const data = await api.loadCounting();
assert.equal(data.blind, true);
const approver = { read: true, actor: { role: "BRANCH_MANAGER", permissions: ["inventory.approveCount"] } };
assert.equal(api.canApproveCount(approver, data.countApproval), true);
assert.equal(api.canApproveCount(approver, "ADMIN"), false);
assert.equal(api.canApproveCount({ ...approver, read: false }, data.countApproval), false);
approver.actor.role = "ADMIN";
assert.equal(api.canApproveCount(approver, "ADMIN"), true);
approver.actor.permissions = [];
assert.equal(api.canApproveCount(approver, data.countApproval), false);
approver.actor.role = "INVENTORY_STAFF";
assert.equal(api.canApproveCount(approver, data.countApproval), false);
assert.equal(data.lots.size, 2);
assert.deepEqual(data.standalone, [{ id: "free" }]);
const line = { lotId: "lot", lotVersion: 2, counted: "0", reason: "OK" };
const draft = {
  warehouseId: "w",
  date: api.vietnamToday(),
  shift: "Ca tối",
  openerId: "staff",
  note: "",
  handoverReason: "",
  lines: [line],
};
const rec = { id: "r", lockVersion: 8 };
const before = calls.length;
for (const lines of [
  [],
  [line, line],
  [{ ...line, counted: "1.1234" }],
  [{ ...line, counted: "-1" }],
  [{ ...line, reason: " " }],
  Array.from({ length: 101 }, (_, i) => ({ ...line, lotId: String(i) })),
]) {
  await assert.rejects(api.saveDraft({ ...draft, lines }, null));
}
assert.equal(calls.length, before);
await api.saveDraft(
  {
    ...draft,
    lines: [
      { ...line, stale: true, theoretical: "20" },
      { ...line, lotId: "other", counted: "" },
    ],
  },
  null,
);
assert.deepEqual(calls.at(-1), ["reconciliations", "POST", draft]);
await api.saveDraft(draft, rec);
assert.deepEqual(calls.at(-1), ["reconciliations/r", "PATCH", { ...draft, lockVersion: 8 }]);
for (const action of ["submit", "withdraw", "delete"]) {
  await api.changeRecord(rec, action);
  assert.deepEqual(
    calls.at(-1),
    action === "delete"
      ? ["reconciliations/r", "DELETE", { lockVersion: 8 }]
      : ["reconciliations/r/" + action, "POST", { lockVersion: 8 }],
  );
}
await assert.rejects(api.changeRecord(rec, "approve"), (err) => err.status === 409);
await api.changeRecord({ id: "other", lockVersion: 4 }, "approve");
assert.deepEqual(calls.at(-1), ["reconciliations/other/approve", "POST", { lockVersion: 4 }]);
console.log(
  "PASS 5B: scoped sheets, blind mode, FEFO, reserved stock, linked counts, drafts and transitions",
);

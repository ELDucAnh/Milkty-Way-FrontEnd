import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";

const bundle = await build({
  stdin: {
    contents: `export * from "./src/pages/inventory/workflow-api"
 export * from "./src/pages/distribution/planning-api"
 export * from "./src/pages/production/batch-api"`,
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
assert.equal(api.availableLotQuantity(lot), 2.001);
for (const patch of [
  { isLocked: true },
  { quality: "QUARANTINE" },
  { expiryDate: "2026-12-01" },
  { reservedQuantity: "5" },
]) {
  assert.equal(api.availableLotQuantity({ ...lot, ...patch }, "2026-12-01"), 0);
}
assert.equal(api.inputNeed(1, 1, 3), 0.334);
assert.equal(api.inputNeed(0.001, 0.001, 100), 0.001);
const plan = { id: "p", lines: [{ ingredientId: "tea", approvedQuantity: "4.001" }] };
const ticket = {
  date: "2026-12-22",
  id: "t",
  lockVersion: 11,
  planId: "p",
  status: "DISCREPANCY",
  destinationId: "branch",
  lines: [
    {
      id: "line",
      ingredientId: "tea",
      lotId: "lot",
      sentQuantity: 1,
      receivedQuantity: 0.5,
      destinationLotId: "to",
    },
  ],
};
assert.deepEqual(api.planLots(plan, [ticket], [lot, { ...lot, id: "next" }]), [
  { lotId: "lot", quantity: "2.001" },
  { lotId: "next", quantity: "1" },
]);
assert.deepEqual(api.planLots(plan, [ticket], [{ ...lot, quality: "QUARANTINE" }]), []);
const batch = { outputLotId: "lot", unit: "g" };
const transfers = [
  ticket,
  { ...ticket, lines: [{ ...ticket.lines[0], sentQuantity: 0 }] },
  { ...ticket, lines: [{ ...ticket.lines[0], lotId: "other" }] },
];
const d = api.distributionsFor(batch, transfers, [{ ...lot, id: "to", quantity: "0.100" }]);
assert.equal(d.length, 1);
assert.equal(d[0].allocatedQuantity, 1);
assert.equal(d[0].receivedQuantity, 0.5);
assert.equal(d[0].remainingCounterQuantity, "0.100");
assert.equal(api.relativeDateISO(29, "2024-02-01"), "2024-03-01");
const calls = [];
globalThis.fetch = async (url, opts) => {
  assert.equal(opts.headers.get("Authorization"), "Bearer workflow-test");
  const { pathname, searchParams } = new URL(url);
  const path = pathname.split("/api/v1/inventory/")[1];
  const query = Object.fromEntries(searchParams);
  calls.push([path, opts.method ?? "GET", opts.body && JSON.parse(opts.body)]);
  if (path === "distribution-matrix") {
    assert.equal(query.dateFrom, "2026-12-01");
    assert.equal(query.dateTo, "2026-12-30");
    return Response.json({
      data: [{ page: query.page }],
      meta: { total: 201, pageSize: 100, page: Number(query.page) },
    });
  }
  if (path === "distribution-history") return Response.json({ data: [{ ...ticket, status: query.status }] });
  if (path === "lots") return Response.json({ data: [lot] });
  if (path === "transfers/t/dispatch")
    return Response.json({ error: { code: "IN_VERSION_CONFLICT", message: "changed" } }, { status: 409 });
  return Response.json({ data: {} });
};
assert.deepEqual(
  (await api.matrix("2026-12-01", "2026-12-30")).map((x) => x.page),
  ["1", "2", "3"],
);
assert.deepEqual((await api.loadHistory()).map((x) => x.actionType).sort(), [
  "discrepancy",
  "in-transit",
  "received",
]);
await api.saveFlow("fixed-plans", { lockVersion: null }, "PUT");
assert.deepEqual(calls.at(-1), ["fixed-plans", "PUT", { lockVersion: null }]);
for (const action of ["promote", "expire"]) {
  await api.transition("plan-overrides", { id: "override", lockVersion: 4 }, action);
  assert.deepEqual(calls.at(-1), ["plan-overrides/override/" + action, "POST", { lockVersion: 4 }]);
}
const lines = [{ id: "item", approvedQuantity: "3.25" }];
await api.transition("plans", { id: "shift", lockVersion: 3 }, "approve", { lines });
assert.deepEqual(calls.at(-1), ["plans/shift/approve", "POST", { lockVersion: 3, lines }]);
await api.transition("transfers", ticket, "receive", {
  lines: [{ id: "line", receivedQuantity: "0" }],
  reason: "short",
});
assert.deepEqual(calls.at(-1), [
  "transfers/t/receive",
  "POST",
  { lockVersion: 11, lines: [{ id: "line", receivedQuantity: "0" }], reason: "short" },
]);
await assert.rejects(api.transition("transfers", ticket, "dispatch"), (e) => e.status === 409);
assert.equal(calls.filter(([path]) => path === "transfers/t/dispatch").length, 1);
console.log(
  "PASS 5A: FEFO availability, rounding, split lots, approved balance, trace, history, pagination, versions and conflict",
);

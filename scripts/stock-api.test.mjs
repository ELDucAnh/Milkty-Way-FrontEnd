import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: ["src/pages/inventory/stock-api.ts"],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "inventory-session",
      setup(builder) {
        builder.onLoad({ filter: /backend-auth\.ts$/ }, async ({ path }) => ({
          loader: "ts",
          contents:
            (await readFile(path, "utf8")) +
            `
          staff = { id: "inventory" } as BackendStaff;
          credentials = { accessToken: "test-token", expiresIn: 900 };
        `,
        }));
      },
    },
  ],
});
const api = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
const seen = new Set();
let respond;
globalThis.fetch = async (url, options) => {
  assert.equal(options.headers.get("Authorization"), "Bearer test-token");
  assert.equal(options.headers.get("X-Requested-With"), "MilktyWay");
  const { pathname, searchParams } = new URL(url);
  const method = options.method ?? "GET";
  const key = method + " " + pathname;
  seen.add(key);
  return respond(key, Object.fromEntries(searchParams), options.body && JSON.parse(options.body));
};

const position = { warehouseId: "w", inventoryItemId: "i" };
const lot = { ...position, id: "l", lockVersion: 0, quality: "PASS", isLocked: false };
const warehouse = { code: "WH-01", name: "Quầy", kind: "COUNTER", branchId: "b" };
const unit = { name: "Túi", baseUnitId: "u", inventoryItemId: "i", factor: "2.000001", example: "" };
const policy = { ...position, minimum: "0.125", lockVersion: null };
const mute = { ...position, reason: "Test", lockVersion: 0, isActive: false };
const settings = { lockVersion: 0, value: { minimumShelfLifeDays: 7, countMode: "OPEN", fefo: "WARN" } };
const shortage = {
  clientRequestId: "key",
  branchId: "b",
  productId: "p",
  priority: "URGENT",
  reason: "Test",
};
const page = { page: "1", pageSize: "100" };
const qc = { lockVersion: 0, quality: "QUARANTINE", isLocked: true, reason: "Test" };
const edit = { factor: "1.234567", lockVersion: 0, isActive: true, example: "" };
const decision = { lockVersion: 0, status: "RESOLVED", resolution: "Done" };
const cases = [
  ["GET", "warehouses", api.listWarehouses],
  ["POST", "warehouses", () => api.createWarehouse(warehouse), warehouse],
  ["GET", "balances", () => api.listBalances("w"), { ...page, warehouseId: "w" }],
  ["GET", "summary", () => api.getSummary("w"), { warehouseId: "w" }],
  [
    "GET",
    "lots",
    () => api.listLots({ ...position, status: "EXPIRING" }),
    { ...page, ...position, status: "EXPIRING" },
  ],
  ["GET", "lots/l", () => api.getLot(lot.id)],
  ["PATCH", "lots/l/quality", () => api.setQuality(lot.id, qc), qc],
  ["GET", "stock-policy", () => api.getPolicy(position), position],
  ["PUT", "stock-policy", () => api.savePolicy(policy), policy],
  ["GET", "threshold-mutes", api.listMutes, page],
  ["PUT", "threshold-mutes", () => api.saveMute(mute), mute],
  ["GET", "settings", api.getSettings],
  ["GET", "settings", () => api.getReceivingWindow("w", "2026-12-25", "Ca sáng"),
    { warehouseId: "w", date: "2026-12-25", shift: "Ca sáng" }],
  [
    "PUT",
    "settings",
    () => api.saveSettings(settings, { fefo: "FORCE" }),
    { lockVersion: 0, value: { ...settings.value, fefo: "FORCE" } },
  ],
  ["GET", "unit-conversions", api.listConversions],
  ["POST", "unit-conversions", () => api.createConversion(unit), unit],
  ["PATCH", "unit-conversions/u", () => api.updateConversion("u", edit), edit],
  [
    "POST",
    "convert",
    () => api.convert("u", "i", "1.025"),
    { conversionId: "u", inventoryItemId: "i", quantity: "1.025" },
  ],
  ["POST", "shortages", () => api.reportShortage(shortage), shortage],
  ["GET", "shortages", () => api.listShortages({}), page],
  [
    "PATCH",
    "shortages/s",
    () => api.resolveShortage({ id: "s", lockVersion: 0 }, "RESOLVED", "Done"),
    decision,
  ],
];
for (const [method, path, run, expected = {}] of cases) {
  respond = (key, query, body) => {
    assert.equal(key, method + " /api/v1/inventory/" + path);
    assert.deepEqual(method === "GET" ? query : body, expected);
    return Response.json({ data: [lot], meta: { total: 1 } });
  };
  await run();
}
assert.equal(seen.size, 20);
assert.equal(settings.value.fefo, "WARN");
respond = (_, query) => Response.json({ data: [query.page], meta: { total: 201 } });
assert.deepEqual(await api.listBalances(), ["1", "2", "3"]);
for (const status of [403, 404, 409, 422, 500]) {
  let attempts = 0;
  respond = () => {
    attempts++;
    return Response.json({ error: { code: "IN_TEST", message: "Rejected" } }, { status });
  };
  await assert.rejects(api.savePolicy(policy), (e) => e.status === status && !!api.stockError(e));
  assert.equal(attempts, 1);
}
const locations = ["CENTRAL", "COUNTER", "COUNTER", "COUNTER"].map((kind, index) => ({
  kind, id: String(index), isActive: index !== 3,
}));
const writes = [];
respond = (key, query, body) => {
  if (key.startsWith("GET")) return Response.json({ data: {
    ...query, id: "policy", minimum: query.warehouseId, lockVersion: Number(query.warehouseId),
  } });
  writes.push(body);
  return Response.json({ data: body });
};
const groups = await api.loadThresholdGroups(locations, "i");
assert.deepEqual(groups.map(g => [g.label, g.minimum]), [["Tại kho tổng", "0"], ["Tại chi nhánh", ""]]);
await api.saveThresholdGroup(groups[1].policies, "7");
assert.deepEqual(writes, [1, 2].map(n => ({
  warehouseId: String(n), inventoryItemId: "i", minimum: "7", lockVersion: n,
})));
respond = (_, query, body) => body.warehouseId === "2" ? Response.json({ error: { code: "IN_TEST", message: "Rejected" } }, { status: 409 }) : Response.json({ data: body });
await assert.rejects(api.saveThresholdGroup(groups[1].policies, "8"), /1\/2/);
console.log(
  "PASS 20 inventory endpoints, headers, scoped filters, pagination, versions, settings merge and rejected writes",
);

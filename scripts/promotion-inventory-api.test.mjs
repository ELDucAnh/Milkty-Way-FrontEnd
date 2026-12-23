import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

// Exercise the FE request helpers without a running API or browser session.
const bundle = await build({
  stdin: {
    contents: 'export * from "./src/pages/sales/promotions-api"; export * from "./src/pages/inventory/inventory-api";',
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "staff-session",
    setup(builder) {
      builder.onLoad({ filter: /backend-auth\.ts$/ }, async ({ path }) => ({
        loader: "ts",
        contents: await readFile(path, "utf8") + `
          staff = { id: "test-admin" } as BackendStaff;
          credentials = { accessToken: "test-token", expiresIn: 900 };
        `,
      }));
    },
  }],
});
const api = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const requests = [];
let respond;
globalThis.fetch = async (url, options) => {
  assert.equal(options.headers.get("Authorization"), "Bearer test-token");
  assert.equal(options.headers.get("X-Requested-With"), "MilktyWay");
  const { pathname, search } = new URL(url);
  requests.push([options.method ?? "GET", pathname + search, options.body && JSON.parse(options.body)]);
  return respond();
};

const branchId = crypto.randomUUID();
const suggestions = [{ code: "MON1", name: "Khuyến mãi tại quầy" }];
respond = () => Response.json({ data: suggestions });
assert.deepEqual(await api.availableCounterPromotions(branchId), suggestions);
assert.deepEqual(requests.pop(), ["GET", "/api/v1/promotions/available?branchId=" + branchId + "&channel=COUNTER", undefined]);

const draft = { id: crypto.randomUUID(), status: "DRAFT", lockVersion: 0 };
for (const status of ["ACTIVE", "ENDED"]) {
  assert.throws(() => api.deletePromotionDraft({ ...draft, status }), /nháp/);
}
assert.equal(requests.length, 0);
respond = () => new Response(null, { status: 204 });
await api.deletePromotionDraft(draft);
assert.deepEqual(requests.pop(), ["DELETE", "/api/v1/promotions/" + draft.id + "?lockVersion=0", undefined]);

const item = {
  id: crypto.randomUUID(), name: "Trà", storage: "Khô", minimum: "10.000",
  shelfLifeDays: 30, lockVersion: 6, group: "TEA", code: "TEA1",
};
const changes = values => api.inventoryItemChanges(item, { ...item, ...values });
assert.deepEqual(changes({ minimum: "10", name: " Trà ".normalize("NFD"), storage: " Khô " }), {});
assert.deepEqual(changes({ shelfLifeDays: null }), { shelfLifeDays: null });
assert.deepEqual(changes({ minimum: "0" }), { minimum: "0" });
assert.deepEqual(changes({ storage: "  " }), { storage: "" });
const fields = { name: "Trà đào", storage: "Mát", shelfLifeDays: 40, minimum: "0.125" };
const patch = changes({ ...fields, storage: " Mát ", code: "OTHER", group: "SYRUP" });
assert.deepEqual(patch, fields);
respond = () => Response.json({ data: { ...item, ...fields, lockVersion: 7 } });
assert.equal((await api.updateInventoryItem(item, patch)).lockVersion, 7);
assert.deepEqual(requests.pop(), ["PATCH", "/api/v1/inventory/items/" + item.id, { ...fields, lockVersion: 6 }]);

for (const [send, code] of [
  [() => api.deletePromotionDraft(draft), "PM_VERSION_CONFLICT"],
  [() => api.updateInventoryItem(item, patch), "IN_VERSION_CONFLICT"],
]) {
  respond = () => Response.json({ error: { code } }, { status: 409 });
  await assert.rejects(send, { status: 409, code });
  assert.equal(requests.splice(0).length, 1);
}
console.log("PASS POS suggestions, draft deletion, inventory fields and version conflicts");

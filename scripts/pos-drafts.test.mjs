import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/pages/sales/pos-order-api.ts"],
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "test-session",
    setup(builder) {
      builder.onLoad({ filter: /backend-auth\.ts$/ }, async ({ path }) => ({
        loader: "ts", contents: await readFile(path, "utf8") + `
          staff = { id: "cashier" } as BackendStaff;
          credentials = { accessToken: "test-token", expiresIn: 900 };
        `,
      }));
    },
  }],
});
const pos = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

const input = {
  terminalId: "q1", channel: "TAKEAWAY", note: "Mang đi", customerPhone: "", promotionCodes: [],
  items: [{
    variantId: "tea", note: "Ít đá", quantity: 2, clientUnitPriceVnd: 42000,
    options: [{ optionValueId: "pearls", name: "Trân châu", quantity: 2 }],
  }],
};
const held = JSON.parse(pos.prepareHold(input));
assert.equal(held.terminalId, "q1");
assert.equal(held.lines[0].note, "Ít đá");
assert.deepEqual(held.lines[0].options, [{ optionValueId: "pearls", quantity: 2 }]);
assert.ok(!("customerPhone" in held));
assert.ok(!("payment" in held));

const draft = { id: "held-1", lockVersion: 3 };
const patch = JSON.parse(pos.prepareHold({ ...input, draft }));
assert.equal(patch.lockVersion, 3);
assert.equal(patch.customerPhone, null);
assert.ok(!("terminalId" in patch));

const lines = pos.restoredLines({
  draft: { lines: [{ ...held.lines[0], display: null }, { ...held.lines[0], display: null }] },
  quote: { lines: [{ snapshot: null }, { snapshot: {
    productName: "Trà sữa", sizeCode: "M", unitPriceVnd: 45000, options: input.items[0].options,
  } }] },
});
assert.notEqual(lines[0].id, lines[1].id);
assert.equal(lines[0].clientUnitPriceVnd, null);
assert.equal(lines[1].clientUnitPriceVnd, 45000);
assert.deepEqual(lines[1].options, input.items[0].options);
assert.equal(lines[1].productName, "Trà sữa");
assert.ok(!("clientUnitPriceVnd" in JSON.parse(pos.prepareHold({ ...input, items: lines })).lines[0]));

const sale = {
  terminalId: "q2", expectedShiftId: "shift-a", lines: [lines[1]], customerPhone: "", promotionCodes: [], note: input.note,
  payment: { method: "CASH", tenderedVnd: 100000 }, expectedTotalVnd: 90000,
};
const body = JSON.parse(pos.preparePosCheckout({ ...sale, channel: input.channel, draft }).body);
assert.deepEqual(body.draft, draft);
assert.equal(body.expectedShiftId, "shift-a");
assert.equal(body.channel, "TAKEAWAY");
assert.equal(body.lines[0].quantity, 2);
const fresh = JSON.parse(pos.preparePosCheckout(sale).body);
assert.ok(!("draft" in fresh));
assert.equal(fresh.channel, "COUNTER");
assert.equal(fresh.expectedShiftId, "shift-a");
assert.ok(!("manualDiscount" in fresh));
const manualDiscount = { percent: 10, reason: "Điều chỉnh tại quầy" };
assert.deepEqual(JSON.parse(pos.preparePosCheckout({ ...sale, draft, manualDiscount }).body).manualDiscount, manualDiscount);

for (const payload of [body, { ...body, expectedShiftId: undefined }]) {
  const original = { key: "original-checkout", body: JSON.stringify(payload), items: sale.lines,
    quote: { lines: [] }, channel: input.channel, customerPhone: "" };
  globalThis.sessionStorage = { getItem: () => JSON.stringify(original) };
  globalThis.fetch = async (url, init) => {
    assert.ok(url.endsWith("/pos/orders"));
    assert.equal(init.headers.get("Idempotency-Key"), original.key);
    assert.equal(init.body, original.body);
    return Response.json({ data: { id: "saved-order" } });
  };
  assert.equal((await pos.submitPosCheckout(pos.readPosAttempt("slot"))).id, "saved-order");
}
console.log("PASS POS drafts: hold, edit, missing price, restored options, linked and ordinary checkout");

const attempt = { ...input, key: "hold-key", body: pos.prepareHold(input) };
let stored = JSON.stringify(attempt);
globalThis.sessionStorage = { getItem: () => stored };
const retry = pos.readPendingHold("slot", "q1");
assert.deepEqual(retry, attempt);
assert.throws(() => pos.readPendingHold("slot", "q2"));
stored = JSON.stringify({ ...attempt, body: "{}" });
assert.throws(() => pos.readPendingHold("slot", "q1"));
globalThis.fetch = async (_, init) => {
  assert.equal(init.method, "POST");
  assert.equal(init.headers.get("Idempotency-Key"), attempt.key);
  assert.equal(init.body, attempt.body);
  return Response.json({ data: draft });
};
assert.deepEqual(await pos.saveDraft(retry), draft);
globalThis.fetch = async () => Response.json({ error: { code: "OR_IDEMPOTENCY_CONFLICT" } }, { status: 409 });
await assert.rejects(pos.saveDraft(retry), { code: "OR_IDEMPOTENCY_CONFLICT" });
assert.equal(await pos.saveDraft(retry, true), null);

const edit = { ...input, draft, key: "edit", body: pos.prepareHold({ ...input, draft }) };
const saved = { ...patch, id: draft.id, lockVersion: 4, heldBy: { id: "cashier" }, status: "HELD" };
let latest = saved, lost = true, writes = 0;
globalThis.fetch = async (url, init) => {
  assert.ok(url.endsWith("/pos/drafts/held-1"));
  if (init.method === "PATCH") {
    writes++;
    assert.equal(init.body, edit.body);
    if (lost) throw new TypeError("lost response");
    return Response.json({ error: { code: "OR_VERSION_CONFLICT" } }, { status: 409 });
  }
  return Response.json({ data: latest });
};
assert.deepEqual(await pos.saveDraft(edit), saved);
assert.deepEqual(await pos.saveDraft(edit, true), saved);
assert.equal(writes, 1);
latest = { ...saved, lockVersion: 3 };
await assert.rejects(pos.saveDraft(edit), pos.uncertainHold);
lost = false;
latest = saved;
assert.deepEqual(await pos.saveDraft(edit), saved);
for (const change of [
  { heldBy: { id: "other" } }, { lockVersion: 5 }, { status: "CLAIMED" },
  { note: "Khác" }, { promotionCodes: ["NEW"] }, { customerPhone: "0901234567" },
  { lines: [{ ...patch.lines[0], quantity: 3 }] }, { lines: [{ ...patch.lines[0], options: [] }] },
]) {
  latest = { ...saved, ...change };
  await assert.rejects(pos.saveDraft(edit), { code: "OR_VERSION_CONFLICT" });
}
console.log("PASS POS hold recovery: replay after reload, lost PATCH, version, ownership and content checks");

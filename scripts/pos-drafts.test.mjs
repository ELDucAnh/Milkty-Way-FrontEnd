import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/pages/sales/pos-order-api.ts"],
  bundle: true, write: false, platform: "node", format: "esm",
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
  terminalId: "q2", lines: [lines[1]], customerPhone: "", promotionCodes: [], note: input.note,
  payment: { method: "CASH", tenderedVnd: 100000 }, expectedTotalVnd: 90000,
};
const body = JSON.parse(pos.preparePosCheckout({ ...sale, channel: input.channel, draft }).body);
assert.deepEqual(body.draft, draft);
assert.equal(body.channel, "TAKEAWAY");
assert.equal(body.lines[0].quantity, 2);
const fresh = JSON.parse(pos.preparePosCheckout(sale).body);
assert.ok(!("draft" in fresh));
assert.equal(fresh.channel, "COUNTER");
console.log("PASS POS drafts: hold, edit, missing price, restored options, linked and ordinary checkout");

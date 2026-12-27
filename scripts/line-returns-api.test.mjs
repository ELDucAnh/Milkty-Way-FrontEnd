import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/pages/sales/sales-return-api.ts"],
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "returns-api-recorder",
    setup(builder) {
      builder.onLoad({ filter: /operations-api\.ts$/ }, () => ({
        contents: `
          export const readOperation = (...args) => ["GET", ...args];
          export const writeOperation = (...args) => args;
          export const operationPage = (...args) => ["LIST", ...args];
          export const allOperationRows = () => { throw new Error("Unexpected inventory request"); };
        `,
      }));
    },
  }],
});
const api = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const row = { id: "ret-a", lockVersion: 3, order: { id: "original" }, branch: { id: "branch-a" },
  replacementLines: [{ variantId: "tea-M", quantity: 2, options: [{ optionValueId: "iced" }, { optionValueId: "pearl", quantity: 2 }] }],
  replacementTotalVnd: 45000 };
const complete = { lockVersion: 4, shiftId: "shift-a", replacementOrderId: "replacement" };
assert.deepEqual(api.getReturnableItems("order-a"), ["GET", "/orders/order-a/returnable-items"]);
assert.deepEqual(api.getSalesReturn(row.id), ["GET", "/returns/ret-a"]);
assert.deepEqual(api.listReturns(2, { orderId: "original", status: "APPROVED" }, 10),
  ["LIST", "/returns", 2, { orderId: "original", status: "APPROVED" }, 10]);
const create = {
  orderId: "original", mode: "EXCHANGE", reason: "Kiểm tra hàng trả",
  lines: [{ orderItemId: "item-a", quantity: 1, disposition: "NO_RESTOCK" }], replacementLines: row.replacementLines,
};
assert.deepEqual(api.createSalesReturn(create), ["/returns", "POST", create]);
assert.deepEqual(api.decideSalesReturn(row, "REJECT", " Chờ kiểm đếm "), [
  "/returns/ret-a/decision", "POST", { decision: "REJECT", lockVersion: 3, note: "Chờ kiểm đếm" },
]);
assert.deepEqual(api.completeSalesReturn(row.id, complete), ["/returns/ret-a/complete", "POST", complete]);

const item = { variantId: "tea-M", quantity: 1, options: [{ optionValueId: "pearl", quantity: 2 }, { optionValueId: "iced", quantity: 1 }] };
const replacement = {
  id: "replacement", branch: row.branch, channel: "COUNTER", status: "COMPLETED", paymentStatus: "PAID",
  totalVnd: 45000, items: [item, item],
};
assert(api.matchesReplacement(row, replacement));
assert(!api.matchesReplacement(row, { ...replacement, items: [item] }));
assert(!api.matchesReplacement(row, { ...replacement, totalVnd: 50000 }));
assert(!api.matchesReplacement(row, { ...replacement, branch: { id: "branch-b" } }));
assert(!api.matchesReplacement(row, { ...replacement, paymentStatus: "UNPAID" }));

const sugar = { optionValueId: "sugar-50", quantity: 1, unitPriceVnd: 0, isDefaultApplied: true };
const ice = { ...sugar, optionValueId: "ice-normal" };
const sale = options => ({ ...replacement, items: [{ ...item, quantity: 2, options }] });
const plain = { ...row, replacementLines: [{ variantId: "tea-M", quantity: 2, options: [] }] };
assert(api.matchesReplacement(plain, sale([sugar, ice])));
assert(api.matchesReplacement(row, sale([...item.options, sugar])));
assert(!api.matchesReplacement(plain, sale([{ ...sugar, isDefaultApplied: false }, ice])));
assert(!api.matchesReplacement(plain, sale([{ ...sugar, unitPriceVnd: 5000 }])));
assert(!api.matchesReplacement(plain, sale([{ ...ice, quantity: 2 }])));
assert(!api.matchesReplacement(row, sale([sugar, ice])));
assert(!api.matchesReplacement(plain, { ...sale([sugar]), totalVnd: 1 }));

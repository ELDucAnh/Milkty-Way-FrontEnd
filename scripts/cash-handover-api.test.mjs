import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/pages/sales/cash-handover-api.ts"],
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "handover-api-recorder",
    setup(builder) {
      builder.onLoad({ filter: /operations-api\.ts$/ }, () => ({
        contents: `
          export const readOperation = path => {
            globalThis.handoverCalls.push(["GET", path]);
            return globalThis.preview;
          };
          export const writeOperation = (path, method, body) => globalThis.handoverCalls.push([method, path, body]);
          export const allOperationRows = () => { throw new Error("Unexpected inventory request"); };
          export const operationPage = allOperationRows;
        `,
      }));
    },
  }],
});
const api = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
globalThis.handoverCalls = [];
const body = {
  reviewerId: "reviewer", closingCashVnd: 250001, note: "Đếm lại khi bàn giao",
  inventory: [{ lotId: "lot", countedQuantity: "0.125" }],
};
await api.getTerminalStatus("q2");
const preview = globalThis.preview = {
  shift: { id: "ca2", status: "OPEN", openingCashVnd: 200000 },
  cashReceivedVnd: 50001, cashRefundedVnd: 0, expectedCashVnd: 250001, pendingCount: 0,
};
await api.requestHandover(preview, body);
await api.confirmHandover("ca2", "h2", true);
await api.withdrawHandover("ca2", "h2");
assert.deepEqual(globalThis.handoverCalls, [
  ["GET", "/pos-terminals/q2/status"],
  ["GET", "/cash-shifts/ca2/handover-preview"],
  ["POST", "/cash-shifts/ca2/handover/request", body],
  ["POST", "/cash-shifts/ca2/handover/confirm", {
    handoverId: "h2", confirmCash: true, confirmInventory: true, confirmRecount: true,
  }],
  ["POST", "/cash-shifts/ca2/handover/withdraw", { handoverId: "h2" }],
]);
for (const change of [
  { expectedCashVnd: 289001 }, { pendingCount: 1 }, { cashReceivedVnd: 50002, cashRefundedVnd: 1 },
  { shift: { ...preview.shift, status: "HANDOVER_PENDING" } }, { shift: { ...preview.shift, status: "CLOSED" } },
]) {
  globalThis.preview = { ...preview, ...change };
  globalThis.handoverCalls = [];
  await assert.rejects(api.requestHandover(preview, body), { status: 409, code: "BR_HANDOVER_CONFLICT" });
  assert.deepEqual(globalThis.handoverCalls, [["GET", "/cash-shifts/ca2/handover-preview"]]);
}
assert.equal(api.shiftStatus({ status: "HANDOVER_PENDING", closedAt: null }), "HANDOVER_PENDING");
assert.equal(api.shiftStatus({ closedAt: null, handover: null }), "OPEN");
assert.equal(api.shiftStatus({ closedAt: "2026-12-25", handover: { id: "h2" } }), "CLOSED");
const manager = { id: "m", role: "BRANCH_MANAGER", permissions: ["shifts.verifyHandover", "shifts.close"] };
const cashier = { id: "p", role: "POS_STAFF", permissions: ["shifts.close"] };
const pending = { status: "HANDOVER_PENDING", handover: { requesterId: "p", reviewerId: "m" } };
assert.equal(api.handoverMode(preview.shift, cashier), "send");
assert.equal(api.handoverMode(preview.shift, manager), "send");
assert.equal(api.handoverMode(pending, cashier), "sent");
assert.equal(api.handoverMode(pending, manager), "review");
assert.equal(api.handoverMode(pending, { ...manager, id: "other" }), "view");
assert.equal(api.handoverMode(pending, { ...manager, permissions: [] }), "view");
assert.equal(api.handoverMode(pending, { ...manager, role: "ADMIN" }), "view");
assert.equal(api.handoverMode({ ...pending, status: "CLOSED" }, manager), "view");
assert.equal(api.handoverMode({ ...pending, handover: { requesterId: "m", reviewerId: "m" } }, manager), "sent");
console.log("PASS 9B terminal status, handover routes and state transitions");

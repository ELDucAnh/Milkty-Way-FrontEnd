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
          export const listTerminals = branchId => {
            globalThis.handoverCalls.push(["GET", "/pos-terminals", branchId]);
            return globalThis.terminals;
          };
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
  eligibleReviewers: [
    { id: "reviewer", fullName: "Nguyễn An", employeeCode: "QL01" },
    { id: "twin", fullName: "Nguyễn An", employeeCode: "QL02" },
  ],
};
await api.requestHandover(preview, body);
await api.confirmHandover("ca2", "h2", true);
await api.withdrawHandover("ca2", "h2");
await api.rejectHandover("ca2", "h2", "  Kiểm đếm lại tiền mặt  ");
assert.deepEqual(globalThis.handoverCalls, [
  ["GET", "/pos-terminals/q2/status"],
  ["GET", "/cash-shifts/ca2/handover-preview"],
  ["POST", "/cash-shifts/ca2/handover/request", body],
  ["POST", "/cash-shifts/ca2/handover/confirm", {
    handoverId: "h2", confirmCash: true, confirmInventory: true, confirmRecount: true,
  }],
  ["POST", "/cash-shifts/ca2/handover/withdraw", { handoverId: "h2" }],
  ["POST", "/cash-shifts/ca2/handover/reject", { handoverId: "h2", reason: "Kiểm đếm lại tiền mặt" }],
]);
globalThis.handoverCalls = [];
for (const reason of ["   ", "a".repeat(api.handoverRejectionMaxLength + 1)]) {
  assert.throws(() => api.rejectHandover("ca2", "h2", reason), { status: 422, code: "BR_INVALID_REJECTION_REASON" });
}
assert.deepEqual(globalThis.handoverCalls, []);
await api.rejectHandover("ca2", "h2", "a".repeat(api.handoverRejectionMaxLength));
assert.equal(globalThis.handoverCalls.length, 1);
for (const change of [
  { expectedCashVnd: 289001 }, { pendingCount: 1 }, { cashReceivedVnd: 50002, cashRefundedVnd: 1 },
  { shift: { ...preview.shift, status: "HANDOVER_PENDING" } }, { shift: { ...preview.shift, status: "CLOSED" } },
]) {
  globalThis.preview = { ...preview, ...change };
  globalThis.handoverCalls = [];
  await assert.rejects(api.requestHandover(preview, body), { status: 409, code: "BR_HANDOVER_CONFLICT" });
  assert.deepEqual(globalThis.handoverCalls, [["GET", "/cash-shifts/ca2/handover-preview"]]);
}
for (const eligibleReviewers of [[], [preview.eligibleReviewers[1]], undefined]) {
  globalThis.preview = { ...preview, eligibleReviewers };
  globalThis.handoverCalls = [];
  await assert.rejects(api.requestHandover(preview, body), { status: 422, code: "BR_INVALID_REVIEWER" });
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

const current = { id: "q2", branchId: "cn01", code: "Q2", isActive: true };
globalThis.terminals = [current];
globalThis.preview = { terminal: current, status: "AVAILABLE", shift: null };
globalThis.handoverCalls = [];
await api.openCashShift(current, null, { openingCashVnd: 200000 });
assert.deepEqual(globalThis.handoverCalls, [
  ["GET", "/pos-terminals", "cn01"],
  ["GET", "/pos-terminals/q2/status"],
  ["POST", "/cash-shifts/open", { terminalId: "q2", openingCashVnd: 200000 }],
]);
for (const status of ["OPEN", "HANDOVER_PENDING", "INACTIVE"]) {
  globalThis.handoverCalls = [];
  globalThis.preview = { terminal: current, status };
  await assert.rejects(api.openCashShift(current, null, {}), { code: "BR_SHIFT_TERMINAL_CHANGED" });
  assert.equal(globalThis.handoverCalls.length, 2);
  assert(globalThis.handoverCalls.every(([method]) => method === "GET"));
}
globalThis.handoverCalls = [];
await assert.rejects(api.openCashShift({ ...current, id: "archived" }, null, {}), { code: "BR_SHIFT_TERMINAL_CHANGED" });
await assert.rejects(api.openCashShift(current, "archived", {}), { code: "BR_SHIFT_TERMINAL_CHANGED" });
assert.deepEqual(globalThis.handoverCalls, [
  ["GET", "/pos-terminals", "cn01"],
  ["GET", "/pos-terminals", "cn01"],
]);
console.log("PASS terminal status, opening only at an available current terminal, and handover transitions");

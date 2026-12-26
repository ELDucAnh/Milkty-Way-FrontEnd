import assert from "node:assert/strict";
import { build } from "esbuild";

// Only the session and HTTP transport are substituted. Exercise the FE loaders and mapping.
let actor;
globalThis.purchaseTestActor = () => actor;
const bundle = await build({
  entryPoints: ["src/pages/purchases/purchase-api.ts"],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "purchase-session",
      setup(builder) {
        builder.onLoad({ filter: /backend-auth\.ts$/ }, () => ({
          loader: "js",
          contents: `
      export class ApiError extends Error {}
      export const staffResponse=()=>{throw new Error("Unexpected report request")};
      export const getBackendStaff=globalThis.purchaseTestActor;
      export const getScopeBranches=()=>[];
      export const getScopeTerminals=()=>[];
      export const staffRequest=(...args)=>globalThis.purchaseTestRequest(...args);
    `,
        }));
        builder.onLoad({ filter: /useToast\.ts$/ }, () => ({ contents: "export function useToast() {}" }));
      },
    },
  ],
});
const api = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
for (const [role, admin, manage, receive] of [
  ["ADMIN", true, true, true],
  ["BRANCH_MANAGER", false, false, false],
  ["INVENTORY_STAFF", false, false, true],
  ["POS_STAFF", false, false, false],
]) {
  actor = { id: "a", role, permissions: ["inventory.read", ...(manage ? ["inventory.purchaseManage"] : []), ...(receive ? ["inventory.receive"] : [])] };
  assert.deepEqual(api.purchaseRights(), { actor, read: true, admin, manage, receive });
  actor.permissions = ["inventory.read"];
  assert.deepEqual(api.purchaseRights(), { actor, read: true, admin, manage: false, receive: false });
  actor.permissions = [];
  assert.deepEqual(api.purchaseRights(), { actor, read: false, admin: false, manage: false, receive: false });
}
assert.equal(api.lineTotal("0.001", "5.000000"), 0.01);
assert.equal(api.lineTotal("0.001", "4.999999"), 0);
assert.equal(api.difference("1.001", "0.999"), 0.002);
assert(!api.validMoney("1.001") && !api.validMoney("-1") && !api.validQty("0.0001") && !api.validCost("1e3"));
const order = {
  id: "p",
  lockVersion: 7,
  supplierId: "s",
  lines: [
    {
      id: "pl",
      inventoryItemId: "i",
      orderedQuantity: "4.000",
      receivedQuantity: "3.000",
      unitPrice: "0.123456",
    },
  ],
};
const lot = {
  warehouseId: "w",
  inventoryItemId: "i",
  quality: "QUARANTINE",
  quantity: "3.000",
  reservedQuantity: "0.500",
};
const line = { purchaseLineId: "pl", quantity: "3.000", qualityAtReceipt: "PASS", lot };
const receipts = [
  {
    id: "r",
    code: "R",
    receivedBy: "a",
    lines: [
      { ...line, id: "credited" },
      { ...line, id: "reserved" },
      { ...line, id: "legacy", qualityAtReceipt: null },
      { ...line, id: "empty", quantity: "0", lot: null },
      { ...line, id: "other", purchaseLineId: "other" },
    ],
  },
];
const returns = ["CONFIRMED", "DRAFT", "CANCELLED"].map((status) => ({
  status,
  lines: [{ receiptLineId: "credited", quantity: "1.000" }],
}));
let pages = [];
globalThis.purchaseTestRequest = async (path, options) => {
  const { pathname, searchParams: q } = new URL(path, "https://test.invalid");
  const resource = pathname.slice("/inventory/".length);
  if (resource === "purchase-orders/p/place") {
    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), { lockVersion: 7 });
    return { data: { ...order, status: "PLACED" } };
  }
  if (resource === "supplier-returns") assert.equal(q.get("purchaseOrderId"), "p");
  if (resource === "suppliers") {
    pages.push(q.get("page"));
    assert.equal(q.get("pageSize"), "100");
    return { data: q.get("page") === "1" ? [] : [{ id: "s", name: "Tea" }], meta: { total: 101 } };
  }
  const data = {
    "purchase-orders/p": order,
    "purchase-orders": [order],
    "purchase-orders/p/refunds": [{ amount: "1.00" }],
    "supplier-returns": returns,
    receipts,
    items: [{ id: "i", baseUnit: "g" }],
    lots: [lot],
    warehouses: [
      { id: "w", kind: "CENTRAL", isActive: true },
      { id: "x", kind: "KITCHEN", isActive: true },
    ],
  };
  assert(resource in data, resource);
  return { data: data[resource] };
};
actor = { id: "a", fullName: "Staff" };
const view = await api.loadReceiving();
assert.deepEqual(pages, ["1", "2"]);
assert.equal(view.purchaseOrders[0].supplier, "Tea");
assert.equal(view.purchaseOrders[0].lines[0].remainingQuantity, 1);
assert.equal(view.central.length, 1);
assert.equal(view.receipts[0].purchaseOrderId, "p");
assert.equal(view.receipts[0].receiver, "Staff");
assert.equal(view.receipts[0].lines[0].quality, "pass");
assert.equal(view.receipts[0].lines[2].quality, "unknown");
assert.equal(view.receipts[0].lines[3].ingredientId, "i");
const detail = await api.loadDetail("p");
assert.deepEqual(api.paymentLimits({paid:"30.10", netTotalVnd:"80.20", refundedVnd:"10.10"}), {min:30.11, max:90.30});
const fullyPaid = api.paymentLimits({paid:"100.00", netTotalVnd:"80.00", refundedVnd:"20.00"});
assert.ok(fullyPaid.min > fullyPaid.max);
assert.deepEqual(
  detail.sources.map((s) => s.available),
  [2, 2.5, 0, 0],
);
assert.equal(detail.refunds[0].amount, "1.00");
assert.equal((await api.placeOrder(order)).status, "PLACED");
globalThis.purchaseTestRequest = async () => {
  throw new Error("version conflict");
};
await assert.rejects(api.placeOrder(order), /version conflict/);
console.log("PASS 4A roles, rounding, pagination, PO versions, receipt QC, returns and refunds");

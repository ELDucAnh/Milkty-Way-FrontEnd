import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src/pages/users/permissions-api.ts"],
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "permissions-request-recorder",
    setup(builder) {
      builder.onLoad({ filter: /operations-api\.ts$/ }, () => ({
        contents: `
          export const readOperation = path => globalThis.permissionCalls.push(["GET", path]);
          export const writeOperation = (path, method, body) => globalThis.permissionCalls.push([method, path, body]);
          export const operationPage = (path, page, filters) => globalThis.permissionCalls.push(["GET", path, page, filters]);
        `,
      }));
    },
  }],
});
const api = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
globalThis.permissionCalls = [];
const entries = [
  { role: "ADMIN", permission: "inventory.count", allowed: true, editable: true },
  { role: "BRANCH_MANAGER", permission: "inventory.purchaseManage", allowed: false, editable: false },
  { role: "POS_STAFF", permission: "audit.read", allowed: false, editable: true },
];
const matrix = { lockVersion: 7, entries };
const edits = Object.fromEntries(entries.map(entry => [api.permissionKey(entry), entry.role !== "ADMIN" && entry.role !== "POS_STAFF"]));
const changes = api.matrixChanges(matrix, edits);
assert.deepEqual(changes, [{ role: "ADMIN", permission: "inventory.count", allowed: false }]);
await api.getPermissionMatrix();
await api.savePermissionMatrix(7, "Kiểm thử quyền", changes);
await api.resetPermissionMatrix(8, "Khôi phục mặc định");
await api.listAuditLogs(2, { action: "PERMISSION_MATRIX_RESET", scope: "CHAIN" });
assert.deepEqual(globalThis.permissionCalls, [
  ["GET", "/permissions/matrix"],
  ["PATCH", "/permissions/matrix", { lockVersion: 7, reason: "Kiểm thử quyền", changes }],
  ["POST", "/permissions/matrix/reset", { lockVersion: 8, reason: "Khôi phục mặc định" }],
  ["GET", "/audit-logs", 2, { action: "PERMISSION_MATRIX_RESET", scope: "CHAIN" }],
]);
console.log("PASS 9C matrix changes, locked cells, versioned writes and audit filters");

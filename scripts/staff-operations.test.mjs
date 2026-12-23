import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";

const bundle = await build({
  stdin: {
    contents: `export * from "./src/pages/users/roster-api";
export {openingAmount} from "./src/pages/settings/chain-settings";
export {myProfile,mySessions,loadStaffProfile} from "./src/pages/users/StaffProfile";
export {staffRequest,getBackendStaff} from "./src/utils/backend-auth"`,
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
const actor = { id: "one", role: "POS_STAFF", assignments: [{ branchId: "b" }] };
const other = { ...actor, id: "two" };
const manager = { ...actor, id: "boss", role: "BRANCH_MANAGER" };
const shift = {
  id: "s",
  userId: "one",
  branchId: "b",
  lockVersion: 1,
  status: "SCHEDULED",
  startsAt: new Date(Date.now() + 3600000).toISOString(),
};
const request = {
  status: "PENDING_ACCEPTANCE",
  shift,
  shiftVersion: 1,
  requesterId: "one",
  replacementId: "two",
};
const accepted = { ...request, status: "PENDING_APPROVAL" };
const from = api.vnTime("2027-01-01T08:00");
assert.equal(api.shiftTimeError(from, api.vnTime("2027-01-02T08:00"), 0), "");
assert.ok(api.shiftTimeError(from, api.vnTime("2027-01-02T08:01"), 0));
assert.ok(api.shiftTimeError(from, from, 0));
assert.ok(api.shiftTimeError(from, api.vnTime("2027-01-01T09:00"), Date.parse(from)));
assert.deepEqual(api.decisions({ ...request, shift: { ...shift, startsAt: "2000-01-01T00:00:00Z" } }, other), ["DECLINE"]);
assert.deepEqual(api.decisions(request, actor), ["CANCEL"]);
assert.deepEqual(api.decisions(request, other), ["ACCEPT", "DECLINE"]);
assert.deepEqual(api.decisions(request, manager), ["REJECT"]);
assert.deepEqual(api.decisions(accepted, manager), ["APPROVE", "REJECT"]);
assert.deepEqual(api.decisions(accepted, { ...manager, id: "two" }), ["DECLINE"]);
assert.deepEqual(api.decisions(accepted, { ...manager, id: "one" }), ["CANCEL"]);
assert.deepEqual(api.decisions(accepted, { ...manager, assignments: [] }), []);
assert.deepEqual(api.decisions({ ...accepted, shiftVersion: 0 }, manager), ["REJECT"]);
assert.deepEqual(api.decisions({ ...accepted, shift: { ...shift, status: "CANCELLED" } }, manager), [
  "REJECT",
]);
for (const status of ["APPROVED", "REJECTED", "CANCELLED"])
  for (const user of [manager, actor, other])
    assert.deepEqual(api.decisions({ ...accepted, status }, user), []);
assert.deepEqual(api.openingAmount("", false), {});
assert.throws(() => api.openingAmount("", true));
for (const required of [true, false]) {
  assert.deepEqual(api.openingAmount("0", required), { openingCashVnd: 0 });
  assert.deepEqual(api.openingAmount("15000", required), { openingCashVnd: 15000 });
  for (const bad of ["-1", "1.2", "x", "2000000001"]) assert.throws(() => api.openingAmount(bad, required));
}
const calls = [];
globalThis.fetch = async (url, opts) => {
  const { pathname, searchParams: q } = new URL(url);
  calls.push(pathname);
  assert.equal(opts.headers.get("Authorization"), "Bearer workflow-test");
  if (pathname.endsWith("/password"))
    return Response.json({ error: { code: "SO_PASSWORD_INCORRECT", message: "Wrong" } }, { status: 401 });
  if (pathname.endsWith("/work-shifts")) {
    assert.equal(q.get("from"), "2026-12-31T17:00:00.000Z");
    assert.equal(q.get("to"), "2027-01-31T17:00:00.000Z");
  }
  return Response.json({
    data: [q.get("page")],
    meta: { page: Number(q.get("page")), pageSize: 100, total: 101 },
  });
};
const rows = await api.loadRoster("2027-01-01");
assert.deepEqual(rows.shifts, ["1", "2"]);
assert.deepEqual(rows.changes, ["1", "2"]);
await api.myProfile();
await api.mySessions();
await assert.rejects(
  api.staffRequest("/users/me/password", { method: "POST" }),
  (e) => e.code === "SO_PASSWORD_INCORRECT",
);
assert.deepEqual(calls.slice(4), [
  "/api/v1/users/me/profile",
  "/api/v1/users/me/sessions",
  "/api/v1/users/me/password",
]);
const current = api.getBackendStaff();
const start = calls.length;
assert.equal(await api.loadStaffProfile(actor), null);
Object.assign(current, { ...manager, permissions: ["users.read"] });
await api.loadStaffProfile(manager);
await api.loadStaffProfile(actor);
for (const target of [
  { ...actor, role: "ADMIN" },
  { ...actor, role: "BRANCH_MANAGER" },
  { ...actor, assignments: [] },
  { ...actor, assignments: [{ branchId: null }] },
  { ...actor, assignments: [{ branchId: "b" }, { branchId: "elsewhere" }] },
]) assert.equal(await api.loadStaffProfile(target), null);
current.role = "ADMIN";
await api.loadStaffProfile({ ...other, assignments: [] });
assert.deepEqual(calls.slice(start), [
  "/api/v1/users/me/profile", "/api/v1/users/one/profile", "/api/v1/users/two/profile",
]);
console.log("PASS 7A staff profile, self, role and assignment scope");
const writes = [];
globalThis.fetch = async (url, opts) => {
  const path = new URL(url);
  writes.push([opts.method ?? "GET", path.pathname + path.search, opts.body && JSON.parse(opts.body)]);
  return Response.json({data: []});
};
const input = {branchId:"b", userId:"one", startsAt:from, endsAt:api.vnTime("2027-01-01T10:00"), note:""};
await api.createShift(input);
await api.cancelShift(shift, "cancel");
await api.replacements("s");
await api.requestChange(shift, "two", "change", "retry-id");
await api.decideChange({...accepted, id:"req", lockVersion:2}, "APPROVE", "approved");
assert.deepEqual(writes, [
  ["POST", "/api/v1/staff/work-shifts", input],
  ["POST", "/api/v1/staff/work-shifts/s/cancel", {lockVersion:1,reason:"cancel"}],
  ["GET", "/api/v1/staff/shift-replacements?shiftId=s", undefined],
  ["POST", "/api/v1/staff/shift-changes", {shiftId:"s",shiftVersion:1,replacementId:"two",reason:"change",clientRequestId:"retry-id"}],
  ["POST", "/api/v1/staff/shift-changes/req/decision", {action:"APPROVE",lockVersion:2,reason:"approved"}],
]);
console.log("PASS 7E shift limits, versions and request payloads");
console.log(
  "PASS 6: independent approvals, versions, calendar, opening amounts, pagination, profiles and password retry",
);

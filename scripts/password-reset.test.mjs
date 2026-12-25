import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `export * from "./src/pages/auth/password-reset-flow";
      export { confirmStaffPasswordReset, requestStaffPasswordReset } from "./src/utils/backend-auth";`,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, platform: "node", format: "esm",
});
const api = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const calls = [];
const responses = [
  Response.json({ data: { expiresIn: 300, resendAfterSeconds: 60 } }, { status: 202 }),
  new Response(null, { status: 204 }),
  Response.json({ error: { code: "AUTH_RATE_LIMITED", details: { retryAfterSeconds: 37 } } }, { status: 429 }),
  Response.json({ error: { code: "AUTH_INVALID_OTP" } }, { status: 401 }),
];
const fetchBefore = globalThis.fetch;
globalThis.fetch = async (url, request) => {
  calls.push([new URL(url).pathname, request.method, JSON.parse(request.body), request.headers.get("X-Requested-With")]);
  return responses.shift();
};
try {
  const result = await api.sendResetCode(" OTP@example.test ");
  assert.equal(result.email, "otp@example.test");
  assert.equal(result.expiresAt - result.resendAt, 240_000);
  assert.equal(api.secondsRemaining(result.resendAt, result.resendAt - 100), 1);
  assert.equal(api.secondsRemaining(result.resendAt, result.resendAt + 100), 0);
  await api.confirmStaffPasswordReset(" OTP@example.test ", "012345", " raw test pass ");
  await assert.rejects(api.requestStaffPasswordReset("otp@example.test"), error => {
    assert.equal(api.secondsRemaining(api.resetRetryAt(error), Date.now()), 37);
    return true;
  });
  await assert.rejects(api.confirmStaffPasswordReset("otp@example.test", "000000", " raw test pass "), error => {
    assert.match(api.resetErrorMessage(error), /hết hạn|đã được sử dụng/);
    return true;
  });
  assert.deepEqual(calls.slice(0, 2), [
    ["/api/v1/auth/password-reset/request", "POST", { email: "otp@example.test" }, "MilktyWay"],
    ["/api/v1/auth/password-reset/confirm", "POST", { email: "otp@example.test", code: "012345", password: " raw test pass " }, "MilktyWay"],
  ]);
} finally {
  globalThis.fetch = fetchBefore;
}
console.log("PASS 9D OTP payload, resend and expiry clocks, empty success response and error mapping");

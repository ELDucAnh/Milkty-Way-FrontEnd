import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `export * from "./src/pages/shared/private-files-api";
      export { ApiError } from "./src/utils/backend-auth";`,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, platform: "node", format: "esm",
  plugins: [{
    name: "private-files-test",
    setup(builder) {
      builder.onLoad({ filter: /backend-auth\.ts$/ }, () => ({
        contents: `
          export class ApiError extends Error {
            constructor(status, code) { super(code); this.status = status; this.code = code; }
          }
          export const staffResponse = (path, request) => globalThis.privateFilesRequest(path, request);
        `,
      }));
    },
  }],
});
const api = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const file = new File(["%PDF-1.4"], "phiếu nhập.pdf", { type: "application/pdf" });
const uploaded = "attached-id";
const history = [];
globalThis.privateFilesRequest = async (path, request) => {
  history.push([path, request]);
  if (request.method === "POST") return Response.json({ data: { id: uploaded } }, { status: 201 });
  if (request.method === "DELETE") return new Response(null, { status: 204 });
  return new Response(file, { headers: { "Content-Type": file.type } });
};

assert.throws(() => api.validatePrivateFile(file, true), { code: "FILE_TYPE_INVALID" });
assert.throws(() => api.validatePrivateFile(new File([], "empty.pdf", { type: file.type })), { code: "FILE_SIZE_INVALID" });
assert.match(api.privateFileError(new api.ApiError(503, "FILES_UNAVAILABLE")), /chưa cấu hình kho/);
assert.equal(await api.withPrivateUpload(null, "RECEIPT", async id => id ?? "no file"), "no file");
assert.equal(history.length, 0);
assert.equal(await api.withPrivateUpload(file, "RECEIPT", async id => id), uploaded);
const url = new URL(history[0][0], "http://localhost");
assert.equal(url.pathname, "/files");
assert.equal(url.searchParams.get("purpose"), "RECEIPT");
assert.equal(url.searchParams.get("name"), file.name);
assert.equal(history[0][1].headers["Content-Type"], "application/pdf");
assert.strictEqual(history[0][1].body, file);
assert.equal(await (await api.readPrivateFile(uploaded)).text(), "%PDF-1.4");

const rejected = new api.ApiError(409, "IN_VERSION_CONFLICT");
await assert.rejects(api.withPrivateUpload(file, "RECEIPT", async () => { throw rejected; }), error => error === rejected);
assert.deepEqual(history.at(-1), ["/files/" + uploaded, { method: "DELETE" }]);
const uncertain = new TypeError("lost response");
await assert.rejects(api.withPrivateUpload(file, "RECEIPT", async () => { throw uncertain; }), error => error === uncertain);
assert.equal(history.at(-1)[1].method, "POST");
const limit = 5 * 1024 * 1024;
api.validatePrivateFile(new File([new Uint8Array(limit)], file.name, { type: file.type }));
const tooBig = new File([new Uint8Array(limit + 1)], file.name, { type: file.type });
const sent = history.length;
await assert.rejects(api.uploadPrivateFile(tooBig, "RECEIPT"), { code: "FILE_SIZE_INVALID" });
assert.equal(history.length, sent);
globalThis.privateFilesRequest = async () => { throw new api.ApiError(413, "PAYLOAD_TOO_LARGE"); };
await assert.rejects(api.uploadPrivateFile(file, "RECEIPT"), error => /tệp nhỏ hơn/.test(api.privateFileError(error)));
assert.equal(api.privateFileError(new api.ApiError(413, "PAYLOAD_TOO_LARGE")), undefined);
console.log("PASS 9E private file binary upload/download, validation, rejection cleanup and uncertain response");

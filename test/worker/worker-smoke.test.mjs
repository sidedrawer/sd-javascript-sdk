// Service-worker smoke test (AC-4): runs the BUILT bundles inside a `node:vm`
// context that only exposes globals an MV3 service worker has. No `process`,
// `window`, `document`, `XMLHttpRequest` or `Buffer`: any use of them in the
// shipped code fails here with a ReferenceError.
//
// Run after `npm run build`: `npm run test:worker`.
// The ESM case needs `vm.SourceTextModule` (`--experimental-vm-modules`).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const distUrl = new URL("../../dist/", import.meta.url);

const GATEWAY = "https://gateway.worker.test";
const BLOCKS = "https://blocks.worker.test";
const BLOCK_PATH =
  "/api/v2/blocks/sidedrawer/sidedrawer-id/sd/records/record-id/rec/upload";
const FINALIZE_PATH =
  "/api/v2/record-files/sidedrawer/sidedrawer-id/sd/records/record-id/rec/record-files";
const FILE_SIZE = 9 * 1024 * 1024; // 3 blocks of 4 MB (default chunk size)

const FORBIDDEN_GLOBALS = [
  "process",
  "window",
  "document",
  "XMLHttpRequest",
  "Buffer",
  "require",
  "module",
  "exports",
];

function createWorkerContext() {
  const calls = [];

  const fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const headers = new Headers(init.headers);

    calls.push({
      origin: url.origin,
      path: url.pathname,
      method: init.method,
      authorization: headers.get("authorization"),
    });

    const body =
      url.pathname === BLOCK_PATH
        ? {
            hash: `hash-${url.searchParams.get("order")}`,
            order: Number(url.searchParams.get("order")),
          }
        : { id: "file-1" };

    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const sandbox = {
    fetch,
    crypto: globalThis.crypto,
    Blob,
    File,
    FormData,
    Headers,
    Request,
    Response,
    AbortController,
    AbortSignal,
    DOMException,
    Event,
    EventTarget,
    TextEncoder,
    TextDecoder,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    structuredClone,
    console,
  };

  const context = vm.createContext(sandbox);
  context.self = context;

  return { context, calls };
}

function assertWorkerLike(context) {
  for (const name of FORBIDDEN_GLOBALS) {
    assert.equal(
      vm.runInContext(`typeof ${name}`, context),
      "undefined",
      `${name} must not exist in the worker context`
    );
  }
}

async function uploadAndAssert(SideDrawer, calls) {
  const sd = new SideDrawer({
    accessToken: "t1",
    baseUrl: GATEWAY,
    blocksBaseUrl: BLOCKS,
  });

  const progress = [];
  const result = await sd.files.upload({
    sidedrawerId: "sd",
    recordId: "rec",
    file: new Blob([new Uint8Array(FILE_SIZE)]),
    fileName: "file",
    uploadTitle: "file.bin",
    fileType: "document",
    progressSubscriber$: { next: (value) => progress.push(value) },
  });

  assert.equal(result.id, "file-1");

  const blockCalls = calls.filter((call) => call.path === BLOCK_PATH);
  const finalizeCalls = calls.filter((call) => call.path === FINALIZE_PATH);

  assert.equal(blockCalls.length, 3);
  assert.equal(finalizeCalls.length, 1);
  assert.equal(calls.length, 4);
  assert.ok(blockCalls.every((call) => call.origin === BLOCKS));
  assert.equal(finalizeCalls[0].origin, GATEWAY);
  assert.ok(calls.every((call) => call.method === "POST"));
  assert.ok(calls.every((call) => call.authorization === "Bearer t1"));
  // Per-block progress (no XHR): initial 0, one value per block, ends at 100.
  assert.equal(progress.length, 4);
  assert.equal(progress[0], 0);
  assert.equal(progress[3], 100);
  assert.deepEqual([...progress].sort((a, b) => a - b), progress);
}

test("UMD bundle uploads a 9 MB blob in a service-worker-like context", async () => {
  const { context, calls } = createWorkerContext();
  assertWorkerLike(context);

  const code = await readFile(new URL("index.browser.js", distUrl), "utf8");
  vm.runInContext(code, context, { filename: "index.browser.js" });

  assertWorkerLike(context);
  await uploadAndAssert(context.sidedrawer.SideDrawer, calls);
});

test(
  "ESM bundle uploads a 9 MB blob in a service-worker-like context",
  {
    // Never skip silently in CI: a missing flag must fail there.
    skip:
      typeof vm.SourceTextModule !== "function" &&
      !process.env.CI &&
      "needs --experimental-vm-modules",
  },
  async () => {
    const { context, calls } = createWorkerContext();
    assertWorkerLike(context);

    // Consumer-side rxjs, loaded separately: the SDK must not patch it.
    const rxjsUmdUrl = new URL(
      "dist/bundles/rxjs.umd.js",
      pathToFileURL(require.resolve("rxjs/package.json"))
    );
    vm.runInContext(await readFile(rxjsUmdUrl, "utf8"), context, {
      filename: "rxjs.umd.js",
    });
    const consumerRxjs = context.rxjs;
    delete context.rxjs;

    const code = await readFile(new URL("index.esm.js", distUrl), "utf8");
    const sdkModule = new vm.SourceTextModule(code, {
      context,
      identifier: "index.esm.js",
    });

    await sdkModule.link((specifier) => {
      throw new Error(`Unexpected import in ESM bundle: ${specifier}`);
    });
    await sdkModule.evaluate();

    assertWorkerLike(context);
    assert.equal(
      consumerRxjs.Observable.prototype.then,
      undefined,
      "ESM bundle must not patch the consumer's rxjs"
    );
    await uploadAndAssert(sdkModule.namespace.SideDrawer, calls);
  }
);

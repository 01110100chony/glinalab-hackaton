import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { correlateFactoryRequires, factoryRequires } from "./next-factory-requires.mjs";
import { captureBeforeMinify, hash } from "./next-server-preminify.mjs";

const { parse } = createRequire(import.meta.url)("acorn");
const tree = (code) => parse(code, { ecmaVersion: "latest", locations: true });
const pre = 'var __webpack_modules__ = { "./dist/a.js": (m, e, __webpack_require__) => { __webpack_require__("./dist/b.js"); }, "./dist/b.js": () => {} };';
const final = 'var n={"./dist/a.js"(m,e,r){r("./dist/b.js")},"./dist/b.js"(){}};';

test("links only the unique factory invocation in a residual interval", () => {
  const offset = final.indexOf('r("./dist/b.js")');
  const pending = [[1, offset, final.length, hash(final.slice(offset))]];
  const inspect = (input, output = final, intervals = pending) =>
    correlateFactoryRequires(output, factoryRequires(tree(output)), input, factoryRequires(tree(input), true), intervals);
  const proof = inspect(pre);
  assert.equal(proof.length, 1);
  assert.equal(proof[0].owner, "./dist/a.js");
  assert.equal(proof[0].target, "./dist/b.js");
  assert.equal(proof[0].final[3], hash('r("./dist/b.js")'));
  assert.equal(proof[0].before[3], hash('__webpack_require__("./dist/b.js")'));
  assert.deepEqual(inspect(pre.replace('__webpack_require__("./dist/b.js")', 'fake("./dist/b.js")')), []);
  assert.deepEqual(inspect(pre.replace('__webpack_require__("./dist/b.js");', '__webpack_require__("./dist/b.js"); __webpack_require__("./dist/b.js");')), []);
  assert.deepEqual(inspect(pre.replace('__webpack_require__("./dist/b.js");', '{ const __webpack_require__ = other; __webpack_require__("./dist/b.js"); }')), []);
  assert.deepEqual(inspect(pre.replace('__webpack_require__("./dist/b.js");', '__webpack_require__ = other; __webpack_require__("./dist/b.js");')), []);
  assert.deepEqual(inspect(pre, final, [[1, offset + 1, final.length, hash(final.slice(offset + 1))]]), []);
  assert.throws(() => inspect(pre, final, [[1, offset, final.length, hash("altered")]]), /Wrong unresolved interval digest/);
});

test("copies source and map one stage before the minifier and rejects a changed emitted asset", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "q10-premin-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const name = "app-page-turbo.runtime.prod.js";
  const seen = [];
  const capture = captureBeforeMinify({ Compilation: { PROCESS_ASSETS_STAGE_OPTIMIZE_SIZE: 400 } }, directory, [name], (_, asset) => {
    seen.push(asset);
    return { chunk: "553" };
  });
  let registered;
  let callback;
  const source = { sourceAndMap: () => ({ source: pre, map: { version: 3, sources: [], mappings: "" } }) };
  const asset = Object.freeze({ info: Object.freeze({ minimized: false }), source: Object.freeze(source) });
  capture.plugin.apply({ hooks: { thisCompilation: { tap: (_, fn) => fn({ getAsset: (requested) => {
    assert.equal(requested, name);
    return asset;
  }, hooks: { processAssets: { tap: (options, fn) => { registered = options; callback = fn; } } } }) } } });
  assert.equal(registered.stage, 399);
  callback();
  assert.deepEqual(seen, [name]);
  assert.equal(readFileSync(join(directory, "before-minify", name), "utf8"), pre);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, "before-minify", name + ".map"))), source.sourceAndMap().map);
  writeFileSync(join(directory, name), final);
  writeFileSync(join(directory, name + ".map"), "{}");
  assert.throws(() => capture.verify(), /Instrumented JS differs/);
  assert.equal(existsSync(join(directory, "chunk-graph.json")), false);
});

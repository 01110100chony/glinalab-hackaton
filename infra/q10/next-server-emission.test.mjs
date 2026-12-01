import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { compareGraphWithEmission, readChunkGraph } from "./next-server-chunk-graph.mjs";
import { verifyChunkGraphEvidence } from "./next-server-component-audit.mjs";
import { emissionScaffold, renderRuntimeTemplate } from "./next-server-emission.mjs";
import { hash } from "./next-server-preminify.mjs";

const { parse } = createRequire(import.meta.url)("acorn");

test("attributes the bootstrap and helpers without assigning the payload of either scope", () => {
  const name = "webpack/runtime/has_own_property";
  const ejs = '<%- HAS_OWN_PROPERTY %> = <%- returningFunction("Object.hasOwn(obj, prop)", "obj, prop") %>';
  const helper = "__webpack_require__.o = (obj, prop) => (Object.hasOwn(obj, prop))";
  assert.equal(renderRuntimeTemplate(ejs), helper);
  assert.throws(() => renderRuntimeTemplate(ejs.replace("HAS_OWN_PROPERTY", "OTHER")), /Unknown Rspack template operand/);
  const bootstrap = "var __webpack_module_cache__ = {};\nfunction __webpack_require__() {}\n";
  const generator = { bootstrap, helpers: { [name]: helper } };
  const code = `(() => {
var __webpack_modules__ = ({
  "./dist/module.js"() { return "ação"; },
});
${bootstrap}// ${name}
(() => {
${helper}
})();
var __webpack_exports__ = {};
// This entry needs to be wrapped in an IIFE because it needs to be in strict mode.
(() => {
"use strict";
const entryPayload = 123;

})();

module.exports = __webpack_exports__;
})()
;`;
  const measure = (text, mapped = helper) => emissionScaffold(text, parse(text, { ecmaVersion: "latest" }), generator, new Map([[name, mapped]]));
  const report = measure(code);
  assert.equal(report.rows.at(-1).end, code.length);
  assert.equal(report.rows.reduce((all, row) => all + row.bytes, 0), Buffer.byteLength(code));
  assert.ok(report.rows.every((row, index) => row.start === (report.rows[index - 1]?.end ?? 0)));
  assert.equal(report.rows.filter(({ kind }) => kind.endsWith("-payload")).length, 2);
  assert.equal(report.rows.find(({ kind }) => kind === name).sha256, hash(`// ${name}\n(() => {\n${helper}\n})();\n`));
  assert.throws(() => measure(code.replace("Object.hasOwn", "Reflect.has")), /Unexpected bytes/);
  assert.throws(() => measure(code, helper.replace("Object.hasOwn", "Reflect.has")), /differs from rendered upstream/);
  assert.throws(() => measure(code.replace(bootstrap, bootstrap + "globalThis.extra = 1;\n")), /Unexpected top-level/);
  assert.throws(() => measure(code + "\nvoid 1;"), /outside the main Rspack IIFE/);
});

test("reads all native members for the exact chunk and reports mismatched, missing and extra evidence", () => {
  const named = (name) => ({ identifier: () => name });
  const root = named("root");
  const child = named("child");
  const chunk = { id: "553", files: new Set(["verified.js", "verified.js.map"]) };
  const members = [root, child];
  const compilation = { chunks: [chunk, { id: "42", files: new Set(["other.js"]) }], chunkGraph: {
    getModuleId: () => null,
    getChunkModulesIterableBySourceType(selected, type) {
      assert.equal(selected, chunk);
      assert.equal(type, "javascript");
      return [{ ...named("concatenation"), rootModule: root, modules: members }];
    },
    getChunkEntryModulesIterable: () => [root],
  } };
  const result = readChunkGraph(compilation, "verified.js", ".", ".");
  assert.deepEqual(result.modules[0].members.map(({ identifier }) => identifier), ["child", "root"]);
  assert.throws(() => readChunkGraph(compilation, "missing.js", ".", "."), /single chunk/);
  members.pop();
  members.shift();
  assert.throws(() => readChunkGraph(compilation, "verified.js", ".", "."), /Missing native concatenation root/);

  const row = (path, digest = hash(path)) => ({ id: null, identifier: path, path, sha256: digest });
  const first = row("dist/first.js");
  const second = row("dist/second.cjs");
  const external = { id: "fs", path: null, identifier: 'external commonjs "node:fs"' };
  const graph = { entries: [first], modules: [{ root: first, members: [first, second] }, external] };
  const expected = { [first.path]: first.sha256, [second.path]: second.sha256 };
  const clean = { preMinOnly: [], graphOnly: [], mismatchedFiles: [], unmatchedExternalFactories: [], unclassifiedNativeModules: [] };
  assert.deepEqual(compareGraphWithEmission(graph, expected, { fs: "node:fs" }), clean);
  graph.modules[0].members = [first, row("dist/extra.js")];
  assert.deepEqual(compareGraphWithEmission(graph, { ...expected, [first.path]: hash("changed") }, { fs: "node:path" }), {
    preMinOnly: [second.path], graphOnly: ["dist/extra.js"], mismatchedFiles: [first.path], unmatchedExternalFactories: ["fs"],
    unclassifiedNativeModules: [external.identifier],
  });
});

test("binds the native graph to both emitted baselines and rejects a changed payload or graph", () => {
  const bundles = { "asset.js": { jsSha256: hash("final"), mapSha256: hash("map") } };
  const baseline = { upstreamCommit: "pinned", beforeMinify: { stage: 399, assets: { "asset.js": { jsSha256: hash("pre") } } }, bundles };
  const evidence = Buffer.from('{"asset.js":{"modules":[]}}');
  const replay = { ...baseline, beforeMinify: { ...baseline.beforeMinify, chunkGraphSha256: hash(evidence) } };
  assert.equal(verifyChunkGraphEvidence(baseline, replay, evidence).sha256, hash(evidence));
  assert.throws(() => verifyChunkGraphEvidence(baseline, replay, Buffer.from("{}")), /graph bytes differ/);
  assert.throws(() => verifyChunkGraphEvidence(baseline, { ...replay, bundles: {} }, evidence), /final asset differs/);
  assert.throws(() => verifyChunkGraphEvidence(baseline, { ...replay, beforeMinify: { ...replay.beforeMinify, assets: {} } }, evidence), /capture differs/);
});

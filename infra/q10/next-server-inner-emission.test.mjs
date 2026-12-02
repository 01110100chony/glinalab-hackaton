import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { attributionFindings } from "./check-runtime.mjs";
import { nextServerConditionFindings, resolutionEvidenceHash } from "./next-server-final-conditions.mjs";
import { assertNextSeedSwcHelpers, auditInnerEmission, classifyNativeExternals } from "./next-server-inner-emission.mjs";
import { hash } from "./next-server-preminify.mjs";
import proposal from "./next-server-review.json" with { type: "json" };

const { parse } = createRequire(import.meta.url)("acorn");
const bundlePath = "node_modules/next/dist/compiled/next-server";
const record = proposal.bundles[bundlePath];

test("attributes the expected Rspack inner wrapper shapes and rechecks their operands", () => {
  const capture = `
// NAMESPACE OBJECT: ./dist/page.js
var ns = {};
__webpack_require__.r(ns);
__webpack_require__.d(ns, { one: () => item });
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);
// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  part: () => item.part,
  default: () => imported_namespace_cache || (imported_namespace_cache = __webpack_require__.t(imported, 2))
});
var imported_default = /*#__PURE__*/__webpack_require__.n(imported);
Promise.resolve().then(__webpack_require__.t.bind(__webpack_require__, "./dist/other.js", 23));
`;
  function inspect(source) {
    const comments = [];
    const tree = parse(source, { ecmaVersion: "latest", onComment: comments });
    return auditInnerEmission(source, tree, comments, [{ start: 0, end: source.length, kind: "entry-payload" }],
      ["dist/page.js"], ["./dist/other.js"]);
  }
  assert.deepEqual(inspect(capture), { exportTables: 2, getters: { binding: 1, property: 1, "namespace-cache": 1 },
    namespaceMarks: 1, exportMarks: 1, compatibilityMarks: 1, namespaceFlags: 2, defaultInterop: 1, asyncNamespace: 1,
    namespaceOwners: ["dist/page.js"] });
  assert.throws(() => inspect(capture.replace("() => item.part", "() => effect()")), /Unrecognized export getter/);
  assert.throws(() => inspect(capture.replace("./dist/page.js", "./dist/new-component.js")), /Unknown namespace owner/);
  assert.throws(() => inspect(capture.replace(".d(ns,", ".d(other,")), /Wrong namespace export binding/);
  assert.throws(() => inspect(capture.replace("imported, 2", "imported, 3")), /Unrecognized export getter/);
  assert.throws(() => inspect(capture.replace("./dist/other.js", "./missing.js")), /Unknown async namespace operands/);
  assert.throws(() => inspect(capture.replace("require__.n", "require__.z")), /Unexpected Rspack helper/);
});

test("keeps only reviewed native external requests and Node builtins", () => {
  const known = new Set(["react/jsx-runtime"]);
  assert.deepEqual(classifyNativeExternals(['external node-commonjs "node:fs"', 'external commonjs2 "react/jsx-runtime"'], known), [
    { request: "node:fs", kind: "node-builtin" }, { request: "react/jsx-runtime", kind: "physical-resolution-required" },
  ]);
  assert.throws(() => classifyNativeExternals(['external commonjs "extra"'], known), /Unreviewed native external/);
  assert.throws(() => classifyNativeExternals(["unknown-helper"], known), /Unclassified native module/);
});

test("rejects externalized and inline helpers in the published Next inputs", () => {
  const helpers = new Set(["_jsx", "_interop_require_default"]);
  const inspect = (source) => assertNextSeedSwcHelpers("dist/esm/input.js", source, parse, helpers);
  assert.doesNotThrow(() => inspect('import { jsx as _jsx } from "react/jsx-runtime"; _jsx("main", {});'));
  assert.throws(() => inspect('import { _ } from "@swc/helpers/_/_jsx";'), /Potential external SWC helper/);
  assert.throws(() => inspect("function _interop_require_default1(value) { return value; }"), /Potential inline SWC helper/);
});

test("the proposed physical record rejects changed bytes, an unlisted asset and absent notices", () => {
  const staged = "THIRD-PARTY-NOTICES/q10/notices/";
  const notices = new Map(Object.entries(record.notices).map(([path, sha]) => {
    assert.equal(hash(readFileSync(new URL("notices/" + path, import.meta.url))), sha, path);
    return [staged + path, sha];
  }));
  assert.equal(notices.size, 26);
  const files = new Map(Object.entries(record.files));
  const identity = { name: record.name, version: null, declaredLicense: null };
  const check = () => attributionFindings(bundlePath, identity, { ...record, manifestVersion: null, declaredLicense: null },
    files, notices, proposal.requiredNextManifestSha256).map(({ code }) => code);
  assert.deepEqual(check(), []);
  files.set("pages-turbo.runtime.prod.js", hash("altered"));
  files.set("other.js", hash("extra"));
  notices.delete(staged + "next-server@16.4.6/adaptations/react-loadable@5.5.0/LICENSE");
  assert.deepEqual(check(), ["reviewed-package-file-mismatch", "reviewed-package-file-unexpected", "reviewed-package-notice-mismatch"]);
});

test("conditions are explicit and bound to the candidate, tar hash, external targets and notice owners", () => {
  const tarSha = hash("test archive");
  const candidate = "abc".repeat(13) + "d";
  const externals = { test: { source: "test.js", target: "dependency.js", noticeSha256: hash("notice") } };
  const policy = { ...proposal, tarConditions: { ...proposal.tarConditions, literalResolutionEvidenceSha256: resolutionEvidenceHash(externals) } };
  const entryPins = Object.entries(record.files).map(([name, sha]) => [bundlePath + "/" + name, sha]);
  const noticePins = Object.entries(record.notices).map(([name, sha]) => ["THIRD-PARTY-NOTICES/q10/notices/" + name, sha]);
  const report = { candidateSha: candidate, runtimeTarSha256: tarSha,
    attributionEvidence: { byteMatches: { nextServerBundles: true, nextServerNotices: true },
      sha256: Object.fromEntries([...entryPins, ...noticePins, ["node_modules/next/package.json", proposal.requiredNextManifestSha256]]),
      configuration: { customCacheHandlers: false, optimizeCss: false } },
    nextServerExternals: { status: "passed", evidence: externals } };
  const check = (recordedTar = tarSha) => nextServerConditionFindings(report, candidate, recordedTar, policy);
  assert.deepEqual(check(), []);
  assert.deepEqual(check(hash("another archive")), ["candidate-tar-binding"]);
  const reusedNotice = noticePins.find(([path]) => path.includes("/busboy@"));
  delete report.attributionEvidence.sha256[reusedNotice[0]];
  assert.deepEqual(check(), ["bundle-bytes-notices-or-next-manifest"]);
  report.attributionEvidence.sha256[reusedNotice[0]] = reusedNotice[1];
  report.attributionEvidence.configuration.optimizeCss = true;
  delete report.attributionEvidence.configuration.customCacheHandlers;
  report.nextServerExternals.evidence.test.target = "another.js";
  report.attributionEvidence.sha256[entryPins[0][0]] = hash("tampered");
  assert.deepEqual(check(), ["bundle-bytes-notices-or-next-manifest", "dynamic-import-configuration", "literal-externals-or-owners"]);
});

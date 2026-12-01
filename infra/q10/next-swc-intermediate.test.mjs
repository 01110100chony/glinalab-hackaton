import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { compareMapAnchors, intervalPoints, verifyRawOutput } from "./next-swc-intermediate.mjs";
import { hash } from "./next-server-preminify.mjs";

const { decode, encode } = createRequire(import.meta.url)("@jridgewell/sourcemap-codec");
const name = "fixture.js";
const input = "const a = item();\nconsume(a);";
const code = "let a=item();consume(a);";
const baseline = `${code}\n//# sourceMappingURL=${name}.map`;
const map = (source, sourceContent, points) => ({ version: 3, sources: [source], sourcesContent: [sourceContent], mappings: encode(points) });
const rawMap = map("<anon>", input, [[[0, 0, 0, 0], [6, 0, 0, 10], [13, 0, 1, 0]]]);
const result = { code, map: JSON.stringify(rawMap), diagnostics: [] };

test("retains the exact JS and witnesses a residual point in the pinned intermediary", () => {
  const { decoded, points } = verifyRawOutput(input, baseline, result, name, decode);
  assert.equal(points, 3);
  const original = "ต้นฉบับ";
  const before = map("/workspace/src/module.ts", original, [[[0, 0, 0, 0], [10, 0, 0, 2]], [[0, 0, 0, 4]]]);
  const published = map("webpack://next/./src/module.ts", original, [[[0, 0, 0, 0], [5], [13, 0, 0, 4]]]);
  assert.deepEqual(compareMapAnchors(decoded, before, published, decode), { matched: 2, missing: 0, divergent: 0, firstMismatch: null, exact: true });
  assert.deepEqual(intervalPoints(baseline, decoded, [1, 5, 13, hash(code.slice(5, 13))]), [{ column: 6, inputLine: 1, inputColumn: 10 }]);
});

test("rejects changed body bytes, embedded input and out-of-range raw coordinates", () => {
  assert.throws(() => verifyRawOutput(input, baseline, { ...result, code: code.replace("item", "xxxx") }, name, decode), /differs at byte 6/);
  assert.throws(() => verifyRawOutput(input, baseline + "\n", result, name, decode), /exact published source-map trailer/);
  assert.throws(() => verifyRawOutput(input, baseline, { ...result, map: JSON.stringify({ ...rawMap, sourcesContent: [input + " "] }) }, name, decode), /exact pre-minification input/);
  const invalid = map("<anon>", input, [[[0, 0, 1, 500]]]);
  assert.throws(() => verifyRawOutput(input, baseline, { ...result, map: JSON.stringify(invalid) }, name, decode), /Invalid pre-minification point/);
  assert.throws(() => intervalPoints(baseline, decode(rawMap.mappings), [1, 5, 13, hash("altered")]), /Residual interval differs/);
});

test("rejects missing or different composition anchors and source-content substitution", () => {
  const raw = decode(rawMap.mappings);
  const before = map("/workspace/src/module.ts", "typed source", [[[0, 0, 0, 0]], [[0, 0, 0, 4]]]);
  const altered = map("webpack://next/./src/module.ts", "typed source", [[[0, 0, 0, 0], [12, 0, 0, 2], [13, 0, 0, 5]]]);
  assert.deepEqual(compareMapAnchors(raw, before, altered, decode), { matched: 1, missing: 1, divergent: 1, firstMismatch: [1, 12], exact: false });
  assert.equal(compareMapAnchors(raw, before, { ...altered, sourcesContent: ["substitute"] }, decode).exact, false);
});

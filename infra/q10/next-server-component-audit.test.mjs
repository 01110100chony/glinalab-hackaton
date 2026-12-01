import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { compareSourceSets, emittedModuleNames, reconcileExternalLabels } from "./next-server-component-audit.mjs";
import { hash } from "./next-server-preminify.mjs";

const { parse } = createRequire(import.meta.url)("acorn");

test("collects physical factory IDs and real emitted comments, without counting strings as modules", () => {
  const capture = `var __webpack_modules__ = {
    "(react-server)/./dist/compiled/nanoid/index.cjs"() {},
    "node:path"(module) { module.exports = require("node:path"); }
  };
  const nearby = "// CONCATENATED MODULE: ./dist/esm/fake.js";
  ;// CONCATENATED MODULE: ./dist/esm/page.js
  // EXTERNAL MODULE: ./dist/esm/page.js + 1 modules
  `;
  assert.deepEqual(emittedModuleNames(capture, parse), { factoryCount: 2, concatenatedCount: 1,
    payload: ["dist/compiled/nanoid/index.cjs", "dist/esm/page.js"],
    external: ["./dist/esm/page.js + 1 modules"], externalFactoryRequests: { "node:path": "node:path" } });
  assert.throws(() => emittedModuleNames(capture.replace('require("node:path")', 'require(origin)'), parse), /Unknown external factory/);
  const emission = emittedModuleNames(capture, parse);
  assert.deepEqual(reconcileExternalLabels(emission, new Set()), []);
  assert.deepEqual(reconcileExternalLabels({ ...emission, external: [...emission.external, 'external "extra-dependency"'] }, new Set()), ["extra-dependency"]);
});

test("identifies both injected and changed component evidence", () => {
  const row = (name, text) => JSON.stringify([name, hash(text)]);
  const expected = new Set([row("src/page.ts", "original"), row("dist/compiled/a/index.cjs", "vendored")]);
  assert.deepEqual(compareSourceSets(expected, new Set(expected)), { missing: [], extra: [] });
  const adulterated = new Set([row("src/page.ts", "edited"), row("dist/compiled/a/index.cjs", "vendored"), row("src/extra.ts", "extra")]);
  assert.deepEqual(compareSourceSets(expected, adulterated), {
    missing: [row("src/page.ts", "original")], extra: [row("src/extra.ts", "extra"), row("src/page.ts", "edited")],
  });
});

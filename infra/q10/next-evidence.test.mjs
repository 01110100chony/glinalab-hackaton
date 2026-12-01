import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { externalNoticeEvidence } from "./next-external-notices.mjs";
import { generatedRanges } from "./next-generated-ranges.mjs";

const digest = (value) => createHash("sha256").update(value).digest("hex");

test("links a physical external to its manifest and notice while reporting missing files", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "q10-externals-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const component = "node_modules/next/dist/compiled/@opentelemetry/api";
  const target = `${component}/index.js`;
  const unknown = "node_modules/next/dist/compiled/unknown/index.js";
  const notice = `${component}/LICENSE`;
  const write = (name, content) => {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  write(`${component}/package.json`, "manifest");
  write(target, "compiled entry");
  const observe = () => externalNoticeEvidence(root, [target, unknown]);
  assert.deepEqual(observe(), {
    owners: { [target]: component, [unknown]: null },
    files: { [component]: { manifestSha256: digest("manifest"), notice, noticeSha256: null } },
  });
  write(notice, "notice");
  assert.equal(observe().files[component].noticeSha256, digest("notice"));
  write(notice, "modified");
  assert.notEqual(observe().files[component].noticeSha256, digest("notice"));
});

test("checks the factory bindings and matches only complete getter calls within an unmapped range", () => {
  const id = (name) => ({ type: "Identifier", name });
  const code = "r.d(e,{answer:()=>v});";
  const loc = { start: { line: 1, column: 0 }, end: { line: 1, column: code.length - 1 } };
  const property = (object, name) => ({ type: "MemberExpression", object: id(object), property: id(name) });
  const call = { type: "CallExpression", callee: property("r", "d"), loc, arguments: [id("e"), {
    type: "ObjectExpression", properties: [{ type: "Property", kind: "init", key: id("answer"),
      value: { type: "ArrowFunctionExpression", params: [], body: id("v") } }],
  }] };
  const factory = { type: "Property", method: true, key: { type: "Literal", value: "./dist/esm/fixture.js" }, value: {
    type: "FunctionExpression", params: [id("m"), id("e"), id("r")], body: { type: "BlockStatement", body: [call] },
  } };
  const observe = (mappings) => generatedRanges(code, mappings, "", factory, new Set());
  assert.equal(observe([[[0]]]).matched.exportGetters.length, 1);
  assert.equal(observe([[[0], [8, 0, 0, 0]]]).matched.exportGetters.length, 0);
  call.arguments[0] = id("foreign");
  assert.deepEqual(observe([[[0]]]).matched.exportGetters, []);
  call.callee = property("r", "r");
  call.arguments = [id("e")];
  assert.equal(observe([[[0]]]).matched.moduleNamespaces.length, 1);
  call.callee.object = id("otherRequire");
  assert.deepEqual(observe([[[0]]]).matched.moduleNamespaces, []);
});

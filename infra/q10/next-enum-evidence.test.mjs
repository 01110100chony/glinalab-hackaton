import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { enumFragments, originalEnums } from "./next-enum-evidence.mjs";
import { hash } from "./next-server-preminify.mjs";

const tooling = createRequire(import.meta.url);
const { parse } = tooling("acorn");
const ts = tooling("typescript");
const path = "src/enum.ts";
const original = "export enum Mode { Light = 0b10, Dark = 3 }";
const final = { sources: ["webpack://next/./" + path], sourcesContent: [original] };
const before = { sources: ["/workspace/packages/next/" + path], sourcesContent: [original] };
const ast = (code) => parse(code, { ecmaVersion: "latest", locations: true });

test("verifies enum declarations by both content maps and pinned source bytes", () => {
  const expected = [{ path, hash: hash(original), name: "Mode", members: [["Light", 2], ["Dark", 3]] }];
  assert.deepEqual(originalEnums(ts, final, before, () => original), expected);
  assert.deepEqual(originalEnums(ts, final, before, () => original.replace("Dark = 3", "Dark = 4")), []);
  const conflicting = { sources: [...before.sources, "src/enum.ts"], sourcesContent: [original, original + "\n"] };
  assert.deepEqual(originalEnums(ts, final, conflicting, () => original), []);
});

test("links numeric reverse mapping members across SWC shapes and rejects changed or split receivers", () => {
  const origins = originalEnums(ts, final, before, () => original);
  const capture = 'var m=function(Mode){Mode[Mode["Light"]=2]="Light";Mode[Mode["Dark"]=3]="Dark";return Mode}({});';
  const output = 'x[x.Light=2]="Light",x[x.Dark=3]="Dark";';
  const keys = (code, beforeMinify) => enumFragments(ast(code), origins, beforeMinify).map(({ key }) => key);
  assert.deepEqual(keys(output, false), keys(capture, true));
  assert.equal(keys(output, false).length, 2);
  assert.deepEqual(keys(output.replace("Dark=3", "Dark=4"), false), []);
  assert.deepEqual(keys(output.replace("x[x.Dark", "x[y.Dark"), false), []);
  assert.deepEqual(keys(capture.replace("function(Mode)", "function(External)"), true), []);
});

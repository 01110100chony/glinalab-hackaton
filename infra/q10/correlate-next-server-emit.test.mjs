import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { checkBundleAnchor, compareBytes, correlateSources, mappedSources } from "./correlate-next-server-emit.mjs";

const hash = (value) => createHash("sha256").update(value).digest("hex");

test("pins the hosted bytes, published JS, and published map independently", () => {
  const js = Buffer.from("bundle");
  const map = Buffer.from("map");
  const pins = { sha256: hash(js), sourceMapSha256: hash(map) };
  checkBundleAnchor(pins, pins.sha256, js, map);
  assert.throws(() => checkBundleAnchor(pins, hash("other"), js, map), /Hosted/);
  assert.throws(() => checkBundleAnchor(pins, pins.sha256, Buffer.from("other"), map), /Published bundle/);
  assert.throws(() => checkBundleAnchor(pins, pins.sha256, js, Buffer.from("other")), /Published source map/);
});

test("reports a byte divergence and leaves equal bytes unclassified by origin", () => {
  const first = Buffer.from("abcde");
  const second = Buffer.from("abZZde");
  assert.deepEqual(compareBytes(first, second), { exact: false, expectedBytes: 5, actualBytes: 6,
    actualSha256: hash(second), firstDifferentByte: 2, commonSuffixBytes: 2 });
  assert.equal(compareBytes(first, first).firstDifferentByte, null);
});

test("uses only referenced sources and rejects conflicting bytes for one path", () => {
  const map = { version: 3, sources: ["webpack://next/./src/a.ts", "src/unused.ts", "src/a.ts"], sourcesContent: ["a", "unused", "new"] };
  assert.deepEqual(mappedSources(map, [[[0], [2, 0, 0, 0]]]), new Map([["src/a.ts", hash("a")]]));
  assert.throws(() => mappedSources(map, [[[0, 0, 0, 0], [2, 2, 0, 0]]]), /Conflicting map source/);
  assert.throws(() => mappedSources({ ...map, sources: ["src/../../a.ts", "ignored", "other"] }, [[[0, 0, 0, 0]]]), /\.\.\/a/);
});

test("joins map and module record by path and source digest in deterministic order", () => {
  const published = new Map([["src/c.ts", hash("c")], ["src/b.ts", hash("b")], ["src/a.ts", hash("a")], ["src/e.ts", hash("e")]]);
  const replay = new Map([["src/d.ts", hash("d")], ["src/b.ts", hash("changed")], ["src/a.ts", hash("a")], ["src/e.ts", hash("e")]]);
  const records = [
    { module: "dist/z.js", source: "src/a.ts", sha256: hash("a") },
    { module: "dist/a.js", source: "src/a.ts", sha256: hash("a") },
    { module: "dist/e.js", source: "src/e.ts", sha256: hash("wrong") },
  ];
  const rows = correlateSources(published, replay, records);
  assert.deepEqual(rows.map(({ status }) => status), ["correlated", "source-diverged", "missing-in-replay", "extra-in-replay", "missing-module-record"]);
  assert.deepEqual(rows[0].modules, ["dist/a.js", "dist/z.js"]);
  assert.deepEqual(correlateSources(published, replay, records.toReversed()), rows);
});

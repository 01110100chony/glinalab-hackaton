import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import inventory from "./next-server-map-inventory.json" with { type: "json" };

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const shaPattern = /^[0-9a-f]{64}$/u;
const component = "node_modules/next/dist/compiled/next-server/";
const byKey = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function sourceKey(source) {
  const path = source.replace(/^webpack:\/\/next\//u, "").replace(/^\.\//u, "");
  assert.match(path, /^(?:[\w.@-]+\/)*[\w.@-]+$/u);
  assert.ok(!path.split("/").some((part) => part === "." || part === ".."), source);
  return path;
}

export function mappedSources(map, lines) {
  assert.equal(map.version, 3);
  assert.equal(map.sources.length, map.sourcesContent.length);
  const indices = new Set(lines.flatMap((line) => line.filter((segment) => segment.length > 1).map((segment) => segment[1])));
  const rows = new Map();
  for (const index of indices) {
    const name = sourceKey(map.sources[index]);
    const content = map.sourcesContent[index];
    assert.equal(typeof content, "string", name);
    const hash = sha256(content);
    assert.ok(!rows.has(name) || rows.get(name) === hash, `Conflicting map source: ${name}`);
    rows.set(name, hash);
  }
  return rows;
}

export function compareBytes(expected, actual) {
  const bound = Math.min(expected.length, actual.length);
  let first = 0;
  while (first < bound && expected[first] === actual[first]) first++;
  let suffix = 0;
  while (suffix < bound - first && expected.at(-1 - suffix) === actual.at(-1 - suffix)) suffix++;
  const exact = first === expected.length && first === actual.length;
  return { exact, expectedBytes: expected.length, actualBytes: actual.length,
    actualSha256: sha256(actual), firstDifferentByte: exact ? null : first, commonSuffixBytes: suffix };
}

export function correlateSources(reference, replay, records) {
  const moduleSources = new Map();
  for (const record of records) {
    const path = sourceKey(record.source);
    assert.match(record.sha256, shaPattern, path);
    const modulePath = sourceKey(record.module);
    const key = JSON.stringify([path, record.sha256]);
    if (!moduleSources.has(key)) moduleSources.set(key, new Set());
    moduleSources.get(key).add(modulePath);
  }
  const rows = [...new Set([...reference.keys(), ...replay.keys()])].sort(byKey).map((path) => {
    const publishedSha256 = reference.get(path) ?? null;
    const replaySha256 = replay.get(path) ?? null;
    const modules = [...(moduleSources.get(JSON.stringify([path, publishedSha256])) ?? [])].sort(byKey);
    const status = publishedSha256 === null ? "extra-in-replay" : replaySha256 === null ? "missing-in-replay"
      : replaySha256 !== publishedSha256 ? "source-diverged" : modules.length === 0 ? "missing-module-record" : "correlated";
    return { path, publishedSha256, replaySha256, modules, status };
  });
  return rows;
}

export function checkBundleAnchor(pins, runHash, code, map) {
  assert.equal(runHash, pins.sha256, "Hosted physical bundle differs from pin");
  assert.equal(sha256(code), pins.sha256, "Published bundle differs from pin");
  assert.equal(sha256(map), pins.sourceMapSha256, "Published source map differs from pin");
}

function run() {
  const [installedArg, reportPath, candidate, replayDir, ...extra] = process.argv.slice(2);
  assert.ok(installedArg && reportPath && /^[0-9a-f]{40}$/u.test(candidate) && !extra.length,
    "Usage: node correlate-next-server-emit.mjs <installed Next> <release report.json> <40-digit candidate SHA> [replay directory]");
  const installed = resolve(installedArg);
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  assert.equal(report.candidateSha, candidate);
  assert.equal(report.target, "linux/x64");
  assert.equal(report.phases.archive, "passed");
  assert.match(report.runtimeTarSha256, shaPattern);
  const tooling = createRequire(join(installed, "package.json"));
  assert.equal(tooling("@jridgewell/sourcemap-codec/package.json").version, inventory.tooling.codec);
  const { decode } = tooling("@jridgewell/sourcemap-codec");
  function mapRows(bytes, name) {
    const map = JSON.parse(bytes);
    assert.equal(map.file, name);
    return mappedSources(map, decode(map.mappings));
  }

  const bundles = {};
  const pinnedNames = Object.keys(inventory.bundles).sort(byKey);
  const records = replayDir ? JSON.parse(readFileSync(join(replayDir, "modules.json"), "utf8")) : {};
  assert.ok(records && Object.keys(records).every((name) => pinnedNames.includes(name)), "Unexpected bundle in module records");
  for (const name of pinnedNames) {
    const file = join(installed, "dist/compiled/next-server", name);
    const code = readFileSync(file);
    const map = readFileSync(file + ".map");
    const pins = inventory.bundles[name];
    checkBundleAnchor(pins, report.attributionEvidence.sha256[component + name], code, map);
    const sources = mapRows(map, name);
    assert.equal(sources.size, pins.mappedSources);
    const moduleRecord = records[name];
    const output = { publishedJs: pins.sha256, publishedMap: pins.sourceMapSha256, mappedSources: sources.size,
      mappedSourcesDigest: sha256(JSON.stringify([...sources].sort(([a], [b]) => byKey(a, b)))), status: "replay-missing" };
    if (replayDir) {
      const replayFile = join(replayDir, name);
      assert.equal(existsSync(replayFile), Boolean(moduleRecord), `Unpaired replay output: ${name}`);
      assert.equal(existsSync(replayFile + ".map"), Boolean(moduleRecord), `Unpaired replay map: ${name}`);
      if (moduleRecord) {
        const js = compareBytes(code, readFileSync(replayFile));
        const replayMap = readFileSync(replayFile + ".map");
        const sourceMap = compareBytes(map, replayMap);
        assert.equal(moduleRecord.jsSha256, js.actualSha256, `Module record JS digest: ${name}`);
        assert.equal(moduleRecord.mapSha256, sourceMap.actualSha256, `Module record map digest: ${name}`);
        const rows = correlateSources(sources, mapRows(replayMap, name), moduleRecord.sources);
        const correlated = rows.filter(({ status }) => status === "correlated").length;
        const status = !js.exact || !sourceMap.exact ? "diverged"
          : correlated === rows.length ? "mapped-sources-correlated" : "module-record-incomplete";
        Object.assign(output, { js, sourceMap, correlated, rows, status });
      }
    }
    bundles[name] = output;
  }
  console.log(JSON.stringify({ candidate, runtimeTarSha256: report.runtimeTarSha256, bundles }, null, 2));
  if (replayDir && !Object.values(bundles).every(({ status }) => status === "mapped-sources-correlated")) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) run();

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { generatedRanges } from "./next-generated-ranges.mjs";
import { correlateFactoryRequires, factoryRequires } from "./next-factory-requires.mjs";
import { assertPublished, hash } from "./next-server-preminify.mjs";
import { emittedFragments, partitionResiduals } from "./next-residual-coverage.mjs";
import { enumFragments, originalEnums } from "./next-enum-evidence.mjs";
import { replayJobs, upstreamCommit } from "./replay-next-server.mjs";
import inventory from "./next-server-map-inventory.json" with { type: "json" };

const args = process.argv.slice(2);
const transforms = args[0] === "--transforms";
const residual = transforms || args[0] === "--residual";
const [next, published, tag, capture, ...extra] = residual ? args.slice(1) : args;
assert.ok(next && published && tag && !extra.length,
  "Usage: [--residual|--transforms] <installed Next> <published JS/maps> <tag packages/next> [replay output profiles]");
assert.ok(!residual || capture, "Residual classification requires pre-minification evidence");
const tooling = createRequire(join(resolve(next), "package.json"));
const { parse, version } = tooling("acorn");
assert.equal(version, inventory.tooling.acorn);
assert.equal(tooling("@jridgewell/sourcemap-codec/package.json").version, inventory.tooling.codec);
const { decode } = tooling("@jridgewell/sourcemap-codec");
const ts = transforms && tooling("typescript");
if (ts) assert.equal(ts.version, "5.9.3");
const constants = readFileSync(join(tag, "src/server/lib/trace/constants.ts"), "utf8");
const tree = (code) => parse(code, { ecmaVersion: "latest", locations: true });
const bundles = {};

function matchedSourceHints(final, captured, mappings) {
  const originalDigests = new Set((captured?.sourcesContent ?? []).filter((content) => typeof content === "string").map((content) => hash(content)));
  const sources = new Set(final.sourcesContent.map((content, index) => typeof content === "string" && originalDigests.has(hash(content)) ? index : -1));
  return (line, from, to) => {
    const segments = mappings[line - 1] ?? [];
    const preceding = segments.findLast(([column]) => column < from);
    const following = segments.find(([column]) => column >= to);
    const index = preceding?.[1];
    return index !== undefined && following?.[1] === index && sources.has(index);
  };
}

const compatDigest = "f9ef4641e158384bec68a77c63d2d15ae99e033147046839124cb8b582d221c8";
function transformFragments(code, ast, map, before, capturedAst, capturedMap, external) {
  const compatRuntime = (value) => value.sources.some((name, i) => name.endsWith("webpack/runtime/compat_get_default_export")
    && hash(value.sourcesContent[i]) === compatDigest);
  const compat = compatRuntime(map) && compatRuntime(capturedMap);
  const beforeContents = new Set(capturedMap.sourcesContent);
  const shared = new Set(map.sourcesContent.filter((content) => beforeContents.has(content)));
  const witnessed = new Map();
  function approves(fragment) {
    if (fragment.kind !== "concatenatedImport" && fragment.kind !== "defaultExportCompat") return false;
    if (fragment.kind === "defaultExportCompat" && !compat) return false;
    if (!witnessed.has(fragment.request)) {
      const path = fragment.request;
      const safe = /^\.\/dist\/(?:[\w.@+-]+\/)*[\w.@+-]+\.m?js$/u.test(path);
      const file = safe && join(next, path);
      let source = null;
      if (external.has(path)) source = { external: path };
      if (file && existsSync(file)) {
        if (shared.has(readFileSync(file, "utf8"))) source = { module: path, sha256: hash(readFileSync(file)) };
        const input = file + ".map";
        if (!source && existsSync(input)) {
          const own = JSON.parse(readFileSync(input, "utf8"));
          const contents = own.sourcesContent ?? [];
          if (contents.length > 0 && contents.every((content) => typeof content === "string" && shared.has(content))) {
            source = { module: path, mapSha256: hash(readFileSync(input)), sources: contents.map((content) => hash(content)) };
          }
        }
      }
      witnessed.set(path, source);
    }
    return witnessed.get(fragment.request) !== null;
  }
  const fromTag = (path) => {
    const file = join(tag, path);
    return existsSync(file) ? readFileSync(file, "utf8") : null;
  };
  const enums = originalEnums(ts, map, capturedMap, fromTag);
  const final = emittedFragments(ast, code, false, true).filter(approves);
  const input = emittedFragments(capturedAst, before, true, true).filter(approves);
  return { final: [...final, ...enumFragments(ast, enums, false)], input: [...input, ...enumFragments(capturedAst, enums, true)],
    witnessed: Object.fromEntries([...witnessed].filter(([, row]) => row !== null)) };
}

for (const [profile, spec] of Object.entries(replayJobs)) {
  const output = capture && join(capture, profile);
  const manifest = output && JSON.parse(readFileSync(join(output, "emit-manifest.json"), "utf8"));
  if (manifest) {
    assert.equal(manifest.upstreamCommit, upstreamCommit);
    assert.equal(manifest.rspack, "1.6.7");
    assert.equal(manifest.job, spec.job);
    assert.equal(manifest.beforeMinify.stage, 399);
  }
  for (const retained of spec.retain) {
    const name = `${retained}-${spec.suffix}.runtime.prod.js`;
    const code = readFileSync(join(published, name), "utf8");
    const map = readFileSync(join(published, name + ".map"));
    assertPublished(name, code, map);
    const ast = tree(code);
    const external = new Set(inventory.bundles[name].externalCalls.map(({ request }) => request));
    const finalMap = JSON.parse(map);
    const mappings = decode(finalMap.mappings);
    const { unresolved } = generatedRanges(code, mappings, constants, ast, external);
    const final = factoryRequires(ast);
    let before = code;
    let inputs = final;
    let capturedAst;
    let capturedMap;
    if (output) {
      assert.equal(manifest.bundles[name].jsSha256, hash(code), `Manifest final JS differs: ${name}`);
      assert.equal(manifest.bundles[name].mapSha256, hash(map), `Manifest final map differs: ${name}`);
      const path = join(output, "before-minify", name);
      before = readFileSync(path, "utf8");
      const evidence = manifest.beforeMinify.assets[name];
      assert.equal(hash(before), evidence.jsSha256, `Captured JS differs: ${name}`);
      if (evidence.mapSha256 !== null) {
        const captureBytes = readFileSync(path + ".map");
        assert.equal(hash(captureBytes), evidence.mapSha256, `Captured map differs: ${name}`);
        if (residual) capturedMap = JSON.parse(captureBytes);
      }
      capturedAst = tree(before);
      inputs = factoryRequires(capturedAst, true);
    }
    const linked = correlateFactoryRequires(code, final, before, inputs, unresolved);
    const columns = linked.reduce((sum, { final: [, start, end] }) => sum + end - start, 0);
    const pending = unresolved.reduce((sum, [, start, end]) => sum + end - start, 0);
    bundles[name] = { jsSha256: hash(code), mapSha256: hash(map), pending, candidateOrLinkedColumns: columns,
      pendingAfterLink: capture ? pending - columns : pending,
      ranges: capture ? linked : linked.map(({ owner, target, interval, final }) => ({ owner, target, interval, final })) };
    if (residual) {
      let pieces = partitionResiduals(code, unresolved, linked, emittedFragments(ast, code), before,
        emittedFragments(capturedAst, before, true), matchedSourceHints(finalMap, capturedMap, mappings));
      if (transforms) {
        const evidence = transformFragments(code, ast, finalMap, before, capturedAst, capturedMap, external);
        const rest = partitionResiduals(code, pieces.filter((piece) => piece.unresolved).map(({ span }) => span), [], evidence.final, before,
          evidence.input, matchedSourceHints(finalMap, capturedMap, mappings));
        pieces = [...pieces.filter((piece) => !piece.unresolved), ...rest].sort((a, b) => a.span[0] - b.span[0] || a.span[1] - b.span[1]);
        bundles[name].transformSources = evidence.witnessed;
      }
      const coverage = {};
      for (const { category, span: [, from, to] } of pieces) coverage[category] = (coverage[category] ?? 0) + to - from;
      assert.equal(Object.values(coverage).reduce((sum, count) => sum + count, 0), pending);
      Object.assign(bundles[name], { coverage, unresolvedAfterClassification: pieces.filter((piece) => piece.unresolved)
        .reduce((sum, { span: [, from, to] }) => sum + to - from, 0), pieces });
    }
  }
}
console.log(JSON.stringify({ mode: transforms ? "transforms-classified" : residual ? "residual-classified" : capture ? "pre-minification-linked" : "candidates-only", bundles }, null, 2));

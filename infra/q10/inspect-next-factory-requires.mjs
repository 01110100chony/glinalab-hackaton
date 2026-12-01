import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { generatedRanges } from "./next-generated-ranges.mjs";
import { correlateFactoryRequires, factoryRequires } from "./next-factory-requires.mjs";
import { assertPublished, hash } from "./next-server-preminify.mjs";
import { replayJobs, upstreamCommit } from "./replay-next-server.mjs";
import inventory from "./next-server-map-inventory.json" with { type: "json" };

const [next, published, tag, capture, ...extra] = process.argv.slice(2);
assert.ok(next && published && tag && !extra.length,
  "Usage: <installed Next> <published JS/maps> <tag packages/next> [replay output profiles]");
const tooling = createRequire(join(resolve(next), "package.json"));
const { parse, version } = tooling("acorn");
assert.equal(version, inventory.tooling.acorn);
assert.equal(tooling("@jridgewell/sourcemap-codec/package.json").version, inventory.tooling.codec);
const { decode } = tooling("@jridgewell/sourcemap-codec");
const constants = readFileSync(join(tag, "src/server/lib/trace/constants.ts"), "utf8");
const tree = (code) => parse(code, { ecmaVersion: "latest", locations: true });
const bundles = {};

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
    const { unresolved } = generatedRanges(code, decode(JSON.parse(map).mappings), constants, ast, external);
    const final = factoryRequires(ast);
    let before = code;
    let inputs = final;
    if (output) {
      assert.equal(manifest.bundles[name].jsSha256, hash(code), `Manifest final JS differs: ${name}`);
      assert.equal(manifest.bundles[name].mapSha256, hash(map), `Manifest final map differs: ${name}`);
      const path = join(output, "before-minify", name);
      before = readFileSync(path, "utf8");
      const evidence = manifest.beforeMinify.assets[name];
      assert.equal(hash(before), evidence.jsSha256, `Captured JS differs: ${name}`);
      if (evidence.mapSha256 !== null) assert.equal(hash(readFileSync(path + ".map")), evidence.mapSha256, `Captured map differs: ${name}`);
      inputs = factoryRequires(tree(before), true);
    }
    const linked = correlateFactoryRequires(code, final, before, inputs, unresolved);
    const columns = linked.reduce((sum, { final: [, start, end] }) => sum + end - start, 0);
    const pending = unresolved.reduce((sum, [, start, end]) => sum + end - start, 0);
    bundles[name] = { jsSha256: hash(code), mapSha256: hash(map), pending, candidateOrLinkedColumns: columns,
      pendingAfterLink: capture ? pending - columns : pending,
      ranges: capture ? linked : linked.map(({ owner, target, interval, final }) => ({ owner, target, interval, final })) };
  }
}
console.log(JSON.stringify({ mode: capture ? "pre-minification-linked" : "candidates-only", bundles }, null, 2));

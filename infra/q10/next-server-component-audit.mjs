import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, isBuiltin } from "node:module";
import { join, posix, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertPublished, hash } from "./next-server-preminify.mjs";
import { emissionScaffold, loadGeneratorSources } from "./next-server-emission.mjs";
import { compareGraphWithEmission } from "./next-server-chunk-graph.mjs";
import { assertNextSeedSwcHelpers, auditInnerEmission, classifyNativeExternals, verifyInnerEmitterSources } from "./next-server-inner-emission.mjs";
import { replayJobs } from "./replay-next-server.mjs";
import inventory from "./next-server-map-inventory.json" with { type: "json" };

const manifests = {
  stable: "6006558ef1c61ad84fe422e833003ddeeb83658ad726a348dfb077325864d9c8",
  experimental: "5206c235bd5101062ed236c0da1b71f038c12353261b66c4b4cfdf8661cbc57e",
  pages: "4992f69cfa3f0eae8f4b088d6ad51068db68bc582857357df6af37817a64adb3",
};
const nativeManifests = {
  stable: "9631d9e09e2876c3a54e06e9e3bbb8d1725f8a1715e8f39ea2ea87ee98eccdf9",
  experimental: "dc65f76899ebafb07bf68a8f33c1767b6ccdcae1d3b0eb4faae921ab2d596c8c",
  pages: "9db769c4984b34e5b22b65c763d05bd77b0f8487c5bd936a75624d75f1039991",
};
const distFile = /^dist\/(?:[\w.@+-]+\/)*[\w.@+-]+\.[cm]?js$/u;
const ownFile = /^src\/(?:[\w@+-][\w.@+-]*\/)*[\w.@+-]+\.[cm]?[jt]sx?$/u;
const runtimePrefix = "webpack/runtime/";
const reviewedSource = new Map(inventory.nonNextSources.map(({ path, sha256 }) => [path, sha256]));
const canonicalId = (value) => value.replace(/^\(react-server\)\//u, "").replace(/^\.\//u, "");
const normalizeMapPath = (value) => value.split("/packages/next/").at(-1);
const physicalId = (value) => distFile.test(value) && value.split("/").every((part) => part !== "." && part !== "..");

function factoryRequest(node) {
  const [param] = node.value.params;
  const body = node.value.body.body.filter(({ directive }) => directive !== "use strict");
  const assignment = body[0]?.expression;
  const lhs = assignment?.left;
  const rhs = assignment?.right;
  assert.ok(body.length === 1 && param?.type === "Identifier" && assignment?.type === "AssignmentExpression"
    && assignment.operator === "=" && lhs.type === "MemberExpression" && !lhs.computed && lhs.object.name === param.name
    && lhs.property.name === "exports" && rhs.type === "CallExpression" && !rhs.optional && rhs.callee.name === "require"
    && rhs.arguments.length === 1 && rhs.arguments[0].type === "Literal" && typeof rhs.arguments[0].value === "string", `Unknown external factory: ${node.key.value}`);
  return rhs.arguments[0].value;
}

function walk(node, fn) {
  if (!node?.type) return;
  fn(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, fn));
    else if (value?.type) walk(value, fn);
  }
}

export function emittedModuleNames(text, parse, scaffold) {
  const concat = new Set();
  const external = new Set();
  const comments = [];
  const tree = parse(text, { ecmaVersion: "latest", onComment(block, body, start, end) {
    if (block) return;
    if (scaffold) comments.push({ type: "Line", value: body, start, end });
    const marker = /^ (CONCATENATED MODULE|EXTERNAL MODULE|DEFERRED EXTERNAL MODULE): (.+)$/u.exec(body);
    if (marker) (marker[1] === "CONCATENATED MODULE" && !marker[2].startsWith('external "') ? concat : external).add(marker[2]);
  } });
  const tables = [];
  walk(tree, (node) => {
    if (node.type === "VariableDeclarator" && node.id.name === "__webpack_modules__" && node.init?.type === "ObjectExpression") tables.push(node.init);
  });
  assert.equal(tables.length, 1, "Expected exactly one Rspack factory table");
  const wrappers = new Map();
  const factories = tables[0].properties.map((node) => {
    assert.ok(node.type === "Property" && !node.computed && node.method && typeof node.key.value === "string", "Unknown factory form");
    const id = node.key.value;
    if (!physicalId(canonicalId(id))) wrappers.set(id, factoryRequest(node));
    return id;
  });
  assert.equal(new Set(factories).size, factories.length);
  assert.ok([...concat].every((name) => physicalId(canonicalId(name))), "Unexpected concatenated identity");
  const payload = new Set([...concat, ...factories].map(canonicalId).filter(physicalId));
  return { payload: [...payload].sort(), factoryCount: factories.length, concatenatedCount: concat.size, external: [...external].sort(),
    externalFactoryRequests: Object.fromEntries([...wrappers].sort()), ...(scaffold && { scaffold: scaffold(tree, comments, payload, factories) }) };
}

export function reconcileExternalLabels(emission, knownRequests) {
  const explicitRequests = new Set(Object.values(emission.externalFactoryRequests));
  const internalIds = new Set(emission.payload);
  const unresolved = [];
  for (const label of emission.external) {
    if (Object.hasOwn(emission.externalFactoryRequests, label)) continue;
    const match = /^external "([^"\r\n]+)"$/u.exec(label);
    if (match) explicitRequests.add(match[1]);
    else if (!internalIds.has(canonicalId(label.replace(/ \+ [1-9]\d* modules$/u, "")))) unresolved.push(label);
  }
  for (const request of explicitRequests) if (!isBuiltin(request) && !knownRequests.has(request)) unresolved.push(request);
  return unresolved.sort();
}

export function compareSourceSets(expected, observed) {
  return { missing: [...expected].filter((item) => !observed.has(item)).sort(),
    extra: [...observed].filter((item) => !expected.has(item)).sort() };
}

function mappedPayload(read, names, checkNextSeed) {
  const tagged = new Set();
  const compiled = new Set();
  const physicalSha256 = {};
  for (const name of names) {
    const input = read.next(name);
    const digest = hash(input);
    physicalSha256[name] = digest;
    if (name.startsWith("dist/compiled/")) {
      assert.equal(digest, reviewedSource.get(name), `Unreviewed vendored input: ${name}`);
      compiled.add(JSON.stringify([name, digest]));
      continue;
    }
    if (checkNextSeed) checkNextSeed(name, input);
    const map = JSON.parse(read.next(name + ".map"));
    assert.equal(map.sources.length, map.sourcesContent.length);
    assert.ok(map.sources.length, name);
    for (const [index, ref] of map.sources.entries()) {
      const path = posix.normalize(posix.join(posix.dirname(name), map.sourceRoot ?? "", ref));
      assert.match(path, ownFile);
      const sourceDigest = hash(map.sourcesContent[index]);
      assert.equal(hash(read.tag(path)), sourceDigest, `Tag content differs: ${path}`);
      tagged.add(JSON.stringify([path, sourceDigest]));
    }
  }
  return { tagged, compiled, physicalSha256 };
}

export function verifyChunkGraphEvidence(baseline, witness, graphBytes) {
  for (const key of ["upstreamCommit", "pins", "seedSha256", "node", "pnpm", "rspack", "job"]) {
    assert.deepEqual(witness[key], baseline[key], `Native graph toolchain differs: ${key}`);
  }
  assert.equal(witness.beforeMinify.stage, baseline.beforeMinify.stage);
  assert.deepEqual(witness.beforeMinify.assets, baseline.beforeMinify.assets, "Native graph pre-minification capture differs");
  const publishedPins = (manifest) => Object.entries(manifest.bundles).map(([name, { jsSha256, mapSha256 }]) => [name, jsSha256, mapSha256]).sort();
  assert.deepEqual(publishedPins(witness), publishedPins(baseline), "Native graph final asset differs");
  const sha256 = hash(graphBytes);
  assert.equal(sha256, witness.beforeMinify.chunkGraphSha256, "Native graph bytes differ from manifest");
  const assets = JSON.parse(graphBytes);
  assert.deepEqual(Object.keys(assets).sort(), Object.keys(baseline.bundles).sort());
  return { sha256, assets };
}

function run() {
  const [artifact, installed, tag, rspackSources, graphArtifact, innerSources, ...extra] = process.argv.slice(2);
  assert.ok(artifact && installed && tag && !extra.length,
    "Usage: <run 46675798138 artifact> <official Next package> <tag packages/next> [pinned Rspack source directory] [native graph artifact] [inner emission source directory]");
  const generator = rspackSources ? loadGeneratorSources(rspackSources) : null;
  const innerEmitter = innerSources && verifyInnerEmitterSources(innerSources);
  const tooling = createRequire(join(resolve(installed), "package.json"));
  const { parse, version } = tooling("acorn");
  assert.equal(version, inventory.tooling.acorn);
  const checkedSeeds = new Set();
  const checkNextSeed = innerEmitter && ((name, input) => {
    if (checkedSeeds.has(name)) return;
    assertNextSeedSwcHelpers(name, input.toString("utf8"), parse, innerEmitter.helpers);
    checkedSeeds.add(name);
  });
  const read = { next: (path) => readFileSync(join(installed, path)), tag: (path) => readFileSync(join(tag, path)) };
  const bundles = {};
  for (const [profile, job] of Object.entries(replayJobs)) {
    const folder = join(artifact, "output", profile);
    const manifestBytes = readFileSync(join(folder, "emit-manifest.json"));
    assert.equal(hash(manifestBytes), manifests[profile]);
    const manifest = JSON.parse(manifestBytes);
    const native = graphArtifact && join(graphArtifact, "output", profile);
    const nativeManifest = native && readFileSync(join(native, "emit-manifest.json"));
    if (innerEmitter) assert.equal(hash(nativeManifest), nativeManifests[profile], "Unexpected native graph manifest");
    const graph = native && verifyChunkGraphEvidence(manifest, JSON.parse(nativeManifest), readFileSync(join(native, "chunk-graph.json")));
    for (const entry of job.retain) {
      const bundle = `${entry}-${job.suffix}.runtime.prod.js`;
      assertPublished(bundle, readFileSync(join(artifact, "compare", bundle)), readFileSync(join(artifact, "compare", bundle + ".map")));
      const js = readFileSync(join(folder, "before-minify", bundle));
      const mapBytes = readFileSync(join(folder, "before-minify", bundle + ".map"));
      assert.equal(hash(js), manifest.beforeMinify.assets[bundle].jsSha256);
      assert.equal(hash(mapBytes), manifest.beforeMinify.assets[bundle].mapSha256);
      if (graph) {
        assertPublished(bundle, readFileSync(join(graphArtifact, "compare", bundle)), readFileSync(join(graphArtifact, "compare", bundle + ".map")));
        assert.equal(hash(readFileSync(join(native, "before-minify", bundle))), hash(js));
        assert.equal(hash(readFileSync(join(native, "before-minify", bundle + ".map"))), hash(mapBytes));
      }
      const map = JSON.parse(mapBytes);
      assert.equal(map.sources.length, map.sourcesContent.length);
      const payload = new Set();
      const runtime = new Map();
      const runtimeSources = new Map();
      for (const [index, ref] of map.sources.entries()) {
        const path = normalizeMapPath(ref);
        const digest = hash(map.sourcesContent[index]);
        if (path.startsWith(runtimePrefix)) {
          assert.equal(digest, reviewedSource.get(path), `Unreviewed generator template: ${path}`);
          assert.ok(!runtime.has(path), `Duplicate runtime source: ${path}`);
          runtime.set(path, digest);
          runtimeSources.set(path, map.sourcesContent[index]);
        } else payload.add(JSON.stringify([path, digest]));
      }
      const jsText = js.toString("utf8");
      const emission = emittedModuleNames(jsText, parse, generator && ((tree, comments, inputs, factories) => {
        const report = emissionScaffold(jsText, tree, generator, runtimeSources);
        if (innerEmitter) report.inner = auditInnerEmission(jsText, tree, comments, report.rows, inputs, factories);
        return report;
      }));
      const { tagged, compiled, physicalSha256 } = mappedPayload(read, emission.payload, checkNextSeed);
      const mapped = new Set([...tagged, ...compiled]);
      assert.deepEqual(compareSourceSets(mapped, payload), { missing: [], extra: [] });
      assert.deepEqual([...runtime.keys()].sort(), [...reviewedSource.keys()].filter((path) => path.startsWith(runtimePrefix)).sort());
      const knownRequests = new Set(inventory.bundles[bundle].externalCalls.map(({ request }) => request));
      const externalGaps = reconcileExternalLabels(emission, knownRequests);
      const nativeGraph = graph && { manifestSha256: hash(nativeManifest), graphSha256: graph.sha256,
        ...compareGraphWithEmission(graph.assets[bundle], physicalSha256, emission.externalFactoryRequests) };
      if (innerEmitter) {
        for (const key of ["preMinOnly", "graphOnly", "mismatchedFiles", "unmatchedExternalFactories"]) {
          assert.deepEqual(nativeGraph[key], [], `Native graph mismatch ${key} for ${bundle}`);
        }
        assert.deepEqual(externalGaps, [], `Unexpected emitted external for ${bundle}`);
        const known = new Set(inventory.bundles[bundle].externalCalls
          .filter(({ target }) => !["missing", "nonliteral", "outside-snapshot"].includes(target)).map(({ request }) => request));
        nativeGraph.classifiedExternalLabels = classifyNativeExternals(nativeGraph.unclassifiedNativeModules, known);
      }
      bundles[bundle] = { factoryCount: emission.factoryCount, concatenatedCount: emission.concatenatedCount,
        physicalInputs: physicalSha256, nextSourceCount: tagged.size, vendoredSourceCount: compiled.size,
        runtimeTemplates: Object.fromEntries([...runtime].sort()), externalLabels: emission.external,
        externalFactoryRequests: emission.externalFactoryRequests, unresolvedExternalLabels: externalGaps,
        ...(emission.scaffold && { scaffold: emission.scaffold }), ...(nativeGraph && { nativeGraph }) };
    }
  }
  console.log(JSON.stringify({ scope: "pre-minification source and module cross-check",
    ...(generator && { rspackGeneratorSourcePins: generator.sourcePins }),
    ...(innerEmitter && { innerSourcePins: innerEmitter.sourcePins, nextSeedSwc: { inputs: checkedSeeds.size, helperCatalogue: innerEmitter.helpers.size } }),
    bundles }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) run();

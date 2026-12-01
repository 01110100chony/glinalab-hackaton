import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, isBuiltin } from "node:module";
import { join, posix, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertPublished, hash } from "./next-server-preminify.mjs";
import { replayJobs } from "./replay-next-server.mjs";
import inventory from "./next-server-map-inventory.json" with { type: "json" };

const manifests = {
  stable: "6006558ef1c61ad84fe422e833003ddeeb83658ad726a348dfb077325864d9c8",
  experimental: "5206c235bd5101062ed236c0da1b71f038c12353261b66c4b4cfdf8661cbc57e",
  pages: "4992f69cfa3f0eae8f4b088d6ad51068db68bc582857357df6af37817a64adb3",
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

export function emittedModuleNames(text, parse) {
  const concat = new Set();
  const external = new Set();
  const tree = parse(text, { ecmaVersion: "latest", onComment(block, body) {
    if (block) return;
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
    externalFactoryRequests: Object.fromEntries([...wrappers].sort()) };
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

function mappedPayload(read, names) {
  const tagged = new Set();
  const compiled = new Set();
  const physicalSha256 = {};
  for (const name of names) {
    const digest = hash(read.next(name));
    physicalSha256[name] = digest;
    if (name.startsWith("dist/compiled/")) {
      assert.equal(digest, reviewedSource.get(name), `Unreviewed vendored input: ${name}`);
      compiled.add(JSON.stringify([name, digest]));
      continue;
    }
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

function run() {
  const [artifact, installed, tag, ...extra] = process.argv.slice(2);
  assert.ok(artifact && installed && tag && !extra.length, "Usage: <run 46675798138 artifact> <official Next package> <tag packages/next>");
  const tooling = createRequire(join(resolve(installed), "package.json"));
  const { parse, version } = tooling("acorn");
  assert.equal(version, inventory.tooling.acorn);
  const read = { next: (path) => readFileSync(join(installed, path)), tag: (path) => readFileSync(join(tag, path)) };
  const bundles = {};
  for (const [profile, job] of Object.entries(replayJobs)) {
    const folder = join(artifact, "output", profile);
    const manifestBytes = readFileSync(join(folder, "emit-manifest.json"));
    assert.equal(hash(manifestBytes), manifests[profile]);
    const manifest = JSON.parse(manifestBytes);
    for (const entry of job.retain) {
      const bundle = `${entry}-${job.suffix}.runtime.prod.js`;
      assertPublished(bundle, readFileSync(join(artifact, "compare", bundle)), readFileSync(join(artifact, "compare", bundle + ".map")));
      const js = readFileSync(join(folder, "before-minify", bundle));
      const mapBytes = readFileSync(join(folder, "before-minify", bundle + ".map"));
      assert.equal(hash(js), manifest.beforeMinify.assets[bundle].jsSha256);
      assert.equal(hash(mapBytes), manifest.beforeMinify.assets[bundle].mapSha256);
      const emission = emittedModuleNames(js.toString("utf8"), parse);
      const { tagged, compiled, physicalSha256 } = mappedPayload(read, emission.payload);
      const map = JSON.parse(mapBytes);
      assert.equal(map.sources.length, map.sourcesContent.length);
      const payload = new Set();
      const runtime = new Map();
      for (const [index, ref] of map.sources.entries()) {
        const path = normalizeMapPath(ref);
        const digest = hash(map.sourcesContent[index]);
        if (path.startsWith(runtimePrefix)) {
          assert.equal(digest, reviewedSource.get(path), `Unreviewed generator template: ${path}`);
          runtime.set(path, digest);
        } else payload.add(JSON.stringify([path, digest]));
      }
      const mapped = new Set([...tagged, ...compiled]);
      assert.deepEqual(compareSourceSets(mapped, payload), { missing: [], extra: [] });
      assert.deepEqual([...runtime.keys()].sort(), [...reviewedSource.keys()].filter((path) => path.startsWith(runtimePrefix)).sort());
      const knownRequests = new Set(inventory.bundles[bundle].externalCalls.map(({ request }) => request));
      const externalGaps = reconcileExternalLabels(emission, knownRequests);
      bundles[bundle] = { factoryCount: emission.factoryCount, concatenatedCount: emission.concatenatedCount,
        physicalInputs: physicalSha256, nextSourceCount: tagged.size, vendoredSourceCount: compiled.size,
        runtimeTemplates: Object.fromEntries([...runtime].sort()), externalLabels: emission.external,
        externalFactoryRequests: emission.externalFactoryRequests, unresolvedExternalLabels: externalGaps };
    }
  }
  console.log(JSON.stringify({ scope: "pre-minification source and module cross-check", bundles }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) run();

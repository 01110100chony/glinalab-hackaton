import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire, isBuiltin } from "node:module";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { generatedRanges } from "./next-generated-ranges.mjs";
import { externalNoticeEvidence } from "./next-external-notices.mjs";
import reviewed from "./reviewed-components.json" with { type: "json" };

const pinned = {
  "app-page-turbo-experimental.runtime.prod.js": [
    "40b5be17576272d876fbaec6507dc9b9324e6358907fa5b3132434a0c4e04ed8",
    "f1fca5658f6aa390211297386d807d46268a691f7bd66eebba01c7020d6cefb5",
  ],
  "app-page-turbo.runtime.prod.js": [
    "211571517b965cdce52d54c546dd33c95d14737e8f855e17a4a2bb8f4061a795",
    "6688312763cd9a96bcde821d35fd9551c8125f182544a55b544ac94ebce8869f",
  ],
  "app-route-turbo.runtime.prod.js": [
    "4257dfbf9cc1ac8d7365fee2cb48af345173680d27cd3fff0df0986714bff836",
    "75fb37cf1d3722a8cc142d346e08e0f52195e6f3d02bc3d6607845b8a444c3bc",
  ],
  "pages-turbo.runtime.prod.js": [
    "c942ce0e1225d5173eb2c42dd9958727ae30c6a0e522b0ca939a2f9576c30f39",
    "5b2f8ef6ee8140fb49a8342142e5e3c611a3844edd32d4074cb2d3018ddcb579",
  ],
};
const adaptations = new Set([
  "src/lib/picocolors.ts",
  "src/client/lib/javascript-url.ts",
  "src/shared/lib/htmlescape.ts",
  "src/shared/lib/router/utils/format-url.ts",
]);
const mapPrefix = "webpack://next/";
const bundleDirectory = "dist/compiled/next-server";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fileSha256 = (path) => sha256(readFileSync(path));
const digestIfPresent = (path) => existsSync(path) ? fileSha256(path) : null;

const args = process.argv.slice(2);
const runtimeEvidence = args[0] === "--runtime-evidence";
const [installedArg, snapshotArg, tagArg, ...extra] = runtimeEvidence ? args.slice(1) : args;
assert.ok(installedArg && snapshotArg && !extra.length,
  "Uso: node inspect-next-server.mjs [--runtime-evidence] <node_modules/next instalado> <runtime extraído> [packages/next da tag]");
const installed = resolve(installedArg);
const snapshot = realpathSync(snapshotArg);
const tag = tagArg ? realpathSync(tagArg) : null;
const next = join(snapshot, "node_modules/next");
// Keep historical snapshots reproducible. The release checker pins only the candidate.
const historicalManifest = "ed29e68845a44d4cd30518dd0df0554fcf6f6ada99b81f4e8798d26dc6964f82";
for (const root of [installed, next]) {
  assert.ok([reviewed.nextManifestSha256, historicalManifest].includes(fileSha256(join(root, "package.json"))),
    "Next precisa ser o 16.4.6 auditado");
}

const tooling = createRequire(join(installed, "package.json"));
const { parse, version: acorn } = tooling("acorn");
const { decode } = tooling("@jridgewell/sourcemap-codec");
assert.equal(acorn, "8.19.0");
const codec = tooling("@jridgewell/sourcemap-codec/package.json").version;
assert.equal(codec, "1.6.0");

function externalCalls(code, lines, sourceNames, fromFile, tree) {
  const from = createRequire(fromFile);
  const calls = [];
  function visit(node) {
    if (!node?.type) return;
    const callee = node.callee;
    const identifier = callee?.type === "Identifier" ? callee.name : null;
    const member = callee?.type === "MemberExpression" && !callee.computed && callee.object.type === "Identifier"
      ? callee.object.name + "." + callee.property.name
      : null;
    const kind = node.type === "ImportExpression" ? "import"
      : node.type === "CallExpression" && ["require", "__non_webpack_require__", "module.require", "require.resolve"].includes(identifier ?? member)
        ? identifier ?? member : null;
    if (kind) {
      const arg = node.source ?? node.arguments[0];
      const request = arg?.type === "Literal" && typeof arg.value === "string" ? arg.value : null;
      const line = lines[node.loc.start.line - 1] ?? [];
      const origin = line.findLast(([col]) => col <= node.loc.start.column);
      let target = "missing";
      if (request === null) target = "nonliteral";
      else if (isBuiltin(request)) target = "node-builtin";
      else {
        try {
          const local = relative(snapshot, realpathSync(from.resolve(request)));
          target = isAbsolute(local) || local === ".." || local.startsWith(".." + sep)
            ? "outside-snapshot" : local.split(sep).join("/");
        } catch (error) {
          if (error.code !== "MODULE_NOT_FOUND") throw error;
        }
      }
      const call = { kind, request, target, source: origin?.length > 1 ? sourceNames[origin[1]] : null };
      if (request === null) call.expression = code.slice(node.start, node.end);
      calls.push(call);
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  }
  visit(tree);
  return calls.sort((a, b) => (a.request ?? a.expression).localeCompare(b.request ?? b.expression, "en"));
}

const sources = new Map();
const bundles = {};
for (const [name, [expectedCode, expectedMap]] of Object.entries(pinned)) {
  const file = join(installed, bundleDirectory, name);
  const physical = join(next, bundleDirectory, name);
  assert.equal(fileSha256(file), expectedCode, `Instalação divergente: ${name}`);
  assert.equal(fileSha256(physical), expectedCode, `Snapshot divergente: ${name}`);
  const mapFile = file + ".map";
  assert.equal(fileSha256(mapFile), expectedMap, `Mapa divergente: ${name}`);
  const map = JSON.parse(readFileSync(mapFile, "utf8"));
  const code = readFileSync(physical, "utf8");
  assert.equal(map.file, name);
  assert.ok(code.trimEnd().endsWith("//# sourceMappingURL=" + name + ".map"));
  assert.equal(map.sources.length, map.sourcesContent.length);
  const lines = decode(map.mappings);
  const mapped = new Set(lines.flatMap((line) => line.filter((segment) => segment.length > 1).map((segment) => segment[1])));
  const paths = map.sources.map((path) => {
    assert.ok(path.startsWith(mapPrefix));
    return path.slice(mapPrefix.length).replace(/^\.\//u, "");
  });

  const counts = { nextPaths: 0, adaptations: 0, compiled: 0, bundlerRuntime: 0, other: 0 };
  const nextPaths = [];
  const tagPaths = [];
  for (const [index, path] of paths.entries()) {
    if (!mapped.has(index)) continue;
    assert.equal(typeof map.sourcesContent[index], "string", path);
    const hash = sha256(map.sourcesContent[index]);
    if (tag && path.startsWith("src/")) {
      assert.equal(fileSha256(join(tag, path)), hash, `Fonte da tag divergente: ${path}`);
      tagPaths.push([path, hash]);
    }
    const kind = adaptations.has(path) ? "adaptations"
      : path.startsWith("src/") ? "nextPaths"
      : path.startsWith("dist/compiled/") ? "compiled"
      : path.startsWith("webpack/runtime/") ? "bundlerRuntime" : "other";
    counts[kind]++;
    if (kind === "nextPaths") {
      nextPaths.push([path, hash]);
      continue;
    }
    const key = path + "#" + hash;
    let source = sources.get(key);
    if (!source) {
      source = { path, kind, sha256: hash, in: [] };
      if (kind === "compiled") {
        assert.equal(fileSha256(join(installed, path)), hash, `Fonte compilada divergente: ${path}`);
        const parts = path.slice("dist/compiled/".length).split("/");
        const boundary = parts[0].startsWith("@") ? 2 : 1;
        const component = "dist/compiled/" + parts.slice(0, boundary).join("/");
        const record = reviewed.packages["node_modules/next/" + component];
        source.snapshotFileSha256 = digestIfPresent(join(next, path));
        source.installedNoticeSha256 = digestIfPresent(join(installed, component, "LICENSE"));
        source.snapshotNoticeSha256 = digestIfPresent(join(next, component, "LICENSE"));
        if (record?.files[path.slice(component.length + 1)] === hash) {
          source.priorEvidence = record.name + "@" + record.sourceVersion;
        }
      }
      sources.set(key, source);
    }
    source.in.push(name);
  }
  const tree = parse(code, { ecmaVersion: "latest", locations: true });
  const calls = externalCalls(code, lines, paths, physical, tree);
  bundles[name] = {
    sha256: expectedCode,
    sourceMapSha256: expectedMap,
    declaredSources: paths.length,
    mappedSources: mapped.size,
    counts,
    nextPathsDigest: sha256(JSON.stringify(nextPaths.sort(([a], [b]) => a.localeCompare(b, "en")))),
    ...(tag && { tagSources: {
      count: tagPaths.length,
      sha256: sha256(JSON.stringify(tagPaths.sort(([a], [b]) => a.localeCompare(b, "en")))),
      unmappedSegments: lines.reduce((sum, line) => sum + line.filter((segment) => segment.length === 1).length, 0),
      generatedRanges: generatedRanges(code, lines, readFileSync(join(tag, "src/server/lib/trace/constants.ts"), "utf8"),
        tree, new Set(calls.map(({ request }) => request).filter((request) => request !== null))),
    } }),
    externalCalls: calls,
  };
}
if (runtimeEvidence) {
  const resolvedFiles = {};
  const callsByBundle = {};
  for (const [name, { externalCalls: calls }] of Object.entries(bundles)) {
    const targets = new Map();
    for (const { kind, request, target } of calls) {
      if (target === "node-builtin") continue;
      if (!["missing", "nonliteral", "outside-snapshot"].includes(target)) {
        assert.match(target, /^node_modules\/(?:[\w.@-]+\/)*[\w.@-]+$/u);
        resolvedFiles[target] ??= fileSha256(join(snapshot, target));
      }
      targets.set(JSON.stringify([kind, request, target]), { kind, request, target });
    }
    callsByBundle[name] = [...targets.values()];
  }
  console.log(JSON.stringify({ callsByBundle, resolvedFiles, externalNotices: externalNoticeEvidence(snapshot, Object.keys(resolvedFiles)) }));
} else {
  console.log(JSON.stringify({ nextVersion: "16.4.6", tooling: { acorn, codec }, bundles,
    nonNextSources: [...sources.values()].sort((a, b) => a.path.localeCompare(b.path, "en") || a.sha256.localeCompare(b.sha256, "en")),
  }, null, 2));
}

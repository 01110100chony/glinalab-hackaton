import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { captureBeforeMinify } from "./next-server-preminify.mjs";
import { readChunkGraph } from "./next-server-chunk-graph.mjs";

export const upstreamCommit = "54b876b6b161b0ecda19562eb264bec637e60d6d";
const seedSha256 = "954cc114e2e4f57464f6d2f6640ec9b7a8e493ad4373c692b2d37d135da2806a";
const pins = {
  "pnpm-lock.yaml": "0088a7882b8dbf35ecc9b828ead837bba4ac1d1f23f31adfed119515840f4924",
  "patches/@rspack__core@1.6.7.patch": "4cf28ea116b0e27c7c80b09035905f9d16a7b18d1f2b7d312fc80d42cd57068d",
  "packages/next/next-runtime.webpack-config.js": "20f2ea5b4330415dddaf586d0cfcd2b6c5b1f8a28dbc8a7924cde4f03abbfd0c",
  "packages/next/taskfile.js": "07a09b731c54c8fb34bbf2fd8a6b461a84f1360043692d98bb4cdbf50daf86dd",
  "packages/next/taskfile-webpack.js": "de12bc445d5f80d8db9148862838c0bd63ddb249fe65a6dd1838bfb273c2a358",
  "packages/next/webpack-plugins/devtools-ignore-list-plugin.js": "ebf3ea581fc085feec6fde0004d1983fe3eca9e86c755da9afcdcffad09bc532",
};
const appEntries = ["app-page", "app-route"];
export const replayJobs = {
  stable: { job: "next_bundle_app_prod_turbo", options: { turbo: true, bundleType: "app" }, entries: appEntries, retain: appEntries, suffix: "turbo" },
  experimental: { job: "next_bundle_app_prod_turbo_experimental", options: { turbo: true, bundleType: "app", experimental: true },
    entries: appEntries, retain: ["app-page"], suffix: "turbo-experimental" },
  pages: { job: "next_bundle_pages_prod_turbo", options: { turbo: true, bundleType: "pages" },
    entries: ["pages", "pages-api"], retain: ["pages"], suffix: "turbo" },
};
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fileHash = (file) => digest(readFileSync(file));
const canonicalPath = (root, path) => relative(root, path).split(sep).join("/");

export function verifyUpstream(root) {
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
  assert.equal(git("rev-parse", "HEAD"), upstreamCommit);
  assert.equal(git("status", "--porcelain", "--untracked-files=no"), "", "Tracked upstream tree is dirty");
  for (const [name, expected] of Object.entries(pins)) assert.equal(fileHash(join(root, name)), expected, name);
}

export function makeConfig(configFactory, output, profile = replayJobs.stable) {
  const config = configFactory(profile.options);
  assert.deepEqual(Object.keys(config.entry).sort(), profile.entries);
  assert.equal(config.devtool, "source-map");
  assert.equal(config.mode, "production");
  assert.equal(config.optimization.minimize, true);
  return { ...config, output: { ...config.output, path: output } };
}

function modulePathFor(item, root) {
  const candidates = [item.nameForCondition, ...((item.identifier ?? "").split("!").at(-1).split("|"))];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const normalized = candidate.replaceAll("\\", "/");
    const local = canonicalPath(root, candidate);
    const runnerPath = normalized.match(/^\/(?:[\w.@+-]+\/)*packages\/next\/(dist\/.+)$/u)?.[1];
    const path = (isAbsolute(candidate) && local.startsWith("dist/")) ? local : runnerPath;
    if (path && /^dist\/(?:[\w.@+-]+\/)*[\w.@+-]+\.[cm]?js$/u.test(path)
      && !path.split("/").some((part) => part === "." || part === "..")) return path;
  }
  return null;
}

export function readModuleSources(stats, entrypoint, root, seed = root) {
  const assets = stats.entrypoints?.[entrypoint];
  assert.ok(assets?.chunks?.length, `Missing stats chunks for ${entrypoint}`);
  const chunks = new Map(stats.chunks.map((chunk) => [chunk.id, chunk]));
  const rows = new Map();
  const seen = new Set();
  function visit(item, selected) {
    const belongs = Array.isArray(item.chunks) && item.chunks.length
      ? item.chunks.some((id) => assets.chunks.includes(id)) : selected;
    if (belongs) {
      const modulePath = modulePathFor(item, root);
      if (modulePath && !seen.has(modulePath)) addSources(modulePath);
    }
    for (const child of [...(item.modules ?? []), ...(item.children ?? [])]) visit(child, belongs);
  }
  function addSources(modulePath) {
    seen.add(modulePath);
    const resource = join(seed, modulePath);
    const inputMap = resource + ".map";
    if (modulePath.startsWith("dist/compiled/") && existsSync(resource)) {
      const row = { module: modulePath, source: modulePath, sha256: fileHash(resource) };
      rows.set(JSON.stringify(row), row);
    }
    if (existsSync(resource) && existsSync(inputMap)) {
      const map = JSON.parse(readFileSync(inputMap, "utf8"));
      for (const [index, path] of map.sources.entries()) {
        const original = resolve(dirname(join(root, modulePath)), map.sourceRoot ?? "", path);
        const source = canonicalPath(root, original);
        const content = map.sourcesContent?.[index];
        if (!source.startsWith("src/") || typeof content !== "string" || !existsSync(original)) continue;
        const sha256 = digest(content);
        assert.equal(fileHash(original), sha256, `Map content differs from upstream source: ${source}`);
        const row = { module: modulePath, source, sha256 };
        rows.set(JSON.stringify(row), row);
      }
    }
  }
  for (const id of assets.chunks) {
    assert.ok(chunks.has(id), `Missing stats chunk ${id}`);
    const chunk = chunks.get(id);
    for (const item of chunk.modules ?? []) visit(item, true);
  }
  // The run's limited chunk presentation omitted dependent/concatenated groups. The
  // root table still carries explicit chunk IDs. Do not inherit membership there.
  for (const item of stats.modules ?? []) visit(item, false);
  return [...rows.keys()].sort().map((key) => rows.get(key));
}

function json(destination, filename, value) {
  writeFileSync(join(destination, filename), JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
}

function collectRecords(destination, stats, next, profile, seed = next) {
  const records = {};
  for (const name of profile.retain) {
    const bundle = `${name}-${profile.suffix}.runtime.prod.js`;
    const sources = readModuleSources(stats, name, next, seed);
    assert.ok(sources.some((row) => row.source === `src/server/route-modules/${name}/module.ts`), `Missing route module source: ${name}`);
    records[bundle] = { jsSha256: fileHash(join(destination, bundle)), mapSha256: fileHash(join(destination, bundle + ".map")), sources };
  }
  json(destination, "modules.json", records);
  return records;
}

export function writeEvidence(destination, stats, next, profile = replayJobs.stable, beforeMinify) {
  json(destination, "stats.json", stats);
  const records = collectRecords(destination, stats, next, profile);
  json(destination, "emit-manifest.json", { upstreamCommit, pins, seedSha256, node: process.versions.node, pnpm: "10.33.0", rspack: "1.6.7",
    job: profile.job, beforeMinify, statsSha256: fileHash(join(destination, "stats.json")),
    modulesSha256: fileHash(join(destination, "modules.json")), bundles: Object.fromEntries(Object.entries(records).map(([name, row]) =>
      [name, { jsSha256: row.jsSha256, mapSha256: row.mapSha256, moduleSources: row.sources.length }])) });
}

function recollect(artifact, next, seed, destination, expectedManifestSha256) {
  const manifest = readFileSync(join(artifact, "emit-manifest.json"));
  assert.equal(digest(manifest), expectedManifestSha256, "Unexpected emit manifest digest");
  const evidence = JSON.parse(manifest);
  assert.equal(evidence.upstreamCommit, upstreamCommit);
  assert.equal(evidence.seedSha256, seedSha256);
  const profile = Object.values(replayJobs).find(({ job }) => job === evidence.job);
  assert.ok(profile, evidence.job);
  const statsFile = join(artifact, "stats.json");
  assert.equal(fileHash(statsFile), evidence.statsSha256);
  const assets = Object.keys(evidence.bundles).sort();
  assert.deepEqual(assets, profile.retain.map((name) => `${name}-${profile.suffix}.runtime.prod.js`).sort());
  mkdirSync(destination);
  for (const name of assets) {
    const { jsSha256, mapSha256 } = evidence.bundles[name];
    for (const [file, sha] of [[name, jsSha256], [name + ".map", mapSha256]]) {
      assert.equal(fileHash(join(artifact, file)), sha, file);
      copyFileSync(join(artifact, file), join(destination, file));
    }
  }
  collectRecords(destination, JSON.parse(readFileSync(statsFile, "utf8")), resolve(next), profile, resolve(seed));
}

function capture(rspack, config) {
  const compiler = rspack(config);
  return new Promise((resolve, reject) => {
    compiler.run((error, stats) => compiler.close((closeError) => {
      if (error || closeError) reject(error ?? closeError);
      else resolve(stats);
    }));
  });
}

export function installedManifest(from, name) {
  let directory = dirname(from.resolve(name));
  for (;;) {
    const file = join(directory, "package.json");
    if (existsSync(file) && JSON.parse(readFileSync(file, "utf8")).name === name) return file;
    const parent = dirname(directory);
    assert.notEqual(parent, directory, `Missing package manifest: ${name}`);
    directory = parent;
  }
}

async function run() {
  const args = process.argv.slice(2);
  if (args[0] === "--recollect") {
    assert.equal(args.length, 6, "Usage: --recollect <artifact> <tag packages/next> <unpacked published Next> <new output directory> <emit manifest SHA-256>");
    return recollect(...args.slice(1));
  }
  const [source, output, seed, group = "stable", ...extra] = args;
  assert.ok(source && output && extra.length === 0, "Usage: <upstream checkout> <new output directory> <pinned seed tarball> [stable|experimental|pages]");
  assert.ok(Object.hasOwn(replayJobs, group), group);
  const profile = replayJobs[group];
  assert.equal(`${process.platform}/${process.arch}`, "linux/x64");
  assert.equal(process.versions.node, "24.14.1");
  const root = resolve(source === "--verify-upstream" ? output : source);
  verifyUpstream(root);
  if (source === "--verify-upstream") return;
  assert.equal(execFileSync("sha256sum", [resolve(seed)], { encoding: "utf8" }).split(/\s/u)[0], seedSha256);
  for (const flag of ["NEXT_DEBUG_INTERNALS", "NEXT_SERVER_NO_MANGLE", "ANALYZE", "ANALYZE_STATS"]) {
    assert.ok(!process.env[flag], `Unset ${flag}`);
  }
  const next = join(root, "packages/next");
  const fromNext = createRequire(join(next, "package.json"));
  const rspackPackage = installedManifest(fromNext, "@rspack/core");
  assert.equal(fromNext(rspackPackage).version, "1.6.7");
  assert.match(readFileSync(join(dirname(rspackPackage), "dist/Compilation.d.ts"), "utf8"), /getOrInsertComputed\(key: string, callback: \(key: string\) => EntryData\): EntryData;/u);
  const fromRspack = createRequire(rspackPackage);
  const bindingPackage = installedManifest(fromRspack, "@rspack/binding");
  assert.equal(fromRspack(bindingPackage).version, "1.6.7");
  const fromBinding = createRequire(bindingPackage);
  const native = "@rspack/binding-linux-x64-gnu";
  assert.ok(fromBinding.resolve(native).endsWith(".node"));
  assert.equal(fromBinding(installedManifest(fromBinding, native)).version, "1.6.7");
  assert.equal(fromNext("source-map-loader/package.json").version, "5.0.0");
  assert.equal(execFileSync("pnpm", ["--version"], { cwd: root, encoding: "utf8" }).trim(), "10.33.0");
  const destination = resolve(output);
  // Taskr runs in packages/next. Rspack uses that context for module identifiers and maps.
  process.chdir(next);
  const configFactory = fromNext("./next-runtime.webpack-config.js");
  const config = makeConfig(configFactory, destination, profile);
  for (const entry of Object.values(config.entry)) {
    assert.ok(existsSync(entry) && existsSync(entry + ".map"), `Missing intermediate input or map: ${canonicalPath(root, entry)}`);
  }
  mkdirSync(destination);
  const rspack = fromNext("@rspack/core");
  const names = profile.retain.map((name) => `${name}-${profile.suffix}.runtime.prod.js`);
  const observe = process.env.Q10_CAPTURE_CHUNK_GRAPH === "1" && ((compilation, name) => readChunkGraph(compilation, name, next, root));
  const witness = captureBeforeMinify(rspack, destination, names, observe);
  config.plugins = [...config.plugins, witness.plugin];
  const stats = await capture(rspack, config);
  if (stats.hasErrors()) throw new Error(stats.toString("errors-warnings"));
  const data = stats.toJson({ all: false, assets: true, entrypoints: true, chunks: true, ids: true, chunkModules: true,
    modules: true, nestedModules: true, reasons: true, modulesSpace: 100_000, chunkModulesSpace: 100_000, nestedModulesSpace: 100_000 });
  writeEvidence(destination, data, next, profile, witness.verify());
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await run();

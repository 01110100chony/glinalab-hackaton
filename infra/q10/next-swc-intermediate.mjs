import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { installedManifest, verifyUpstream } from "./replay-next-server.mjs";
import { assertPublished, hash } from "./next-server-preminify.mjs";

const bundle = "app-page-turbo.runtime.prod.js";
const manifestPin = "6006558ef1c61ad84fe422e833003ddeeb83658ad726a348dfb077325864d9c8";
export const dominant = [227, 6246, 7151, "0279e5d0a0dbe7b1956a8ad0dedf67d4c7231324313beec276b35355ba6405c6"];
const minifyOptions = { minify: true, compress: { defaults: true, conditionals: false }, mangle: true,
  sourceMap: true, inlineSourcesContent: true };

export function verifyRawOutput(input, baseline, result, name, decode) {
  const footer = `\n//# sourceMappingURL=${name}.map`;
  assert.ok(baseline.endsWith(footer), "Missing exact published source-map trailer");
  const expected = baseline.slice(0, -footer.length);
  if (result.code !== expected) {
    const a = Buffer.from(expected);
    const b = Buffer.from(result.code);
    let first = 0;
    while (first < Math.min(a.length, b.length) && a[first] === b[first]) first++;
    throw new Error(`Isolated SWC code differs at byte ${first} (expected ${a.length}, got ${b.length}; got SHA-256 ${hash(b)})`);
  }
  assert.deepEqual(result.diagnostics, []);
  const map = JSON.parse(result.map);
  assert.equal(map.version, 3);
  assert.equal(map.sources.length, 1);
  assert.deepEqual(map.sourcesContent, [input], "SWC must map to the exact pre-minification input");
  const generated = result.code.split("\n");
  const original = input.split("\n");
  const decoded = decode(map.mappings);
  let points = 0;
  for (const [line, segments] of decoded.entries()) {
    let previous = -1;
    for (const segment of segments) {
      const [column, source, originalLine, originalColumn] = segment;
      assert.ok(column > previous && column <= generated[line]?.length, "Invalid generated point");
      previous = column;
      if (segment.length === 1) continue;
      assert.ok((segment.length === 4 || segment.length === 5) && source === 0 && originalColumn >= 0
        && originalColumn <= original[originalLine]?.length, "Invalid pre-minification point");
      points++;
    }
  }
  assert.ok(points > 0, "SWC map has no mapped points");
  return { decoded, points };
}

const contentHash = (value) => typeof value === "string" ? hash(value) : null;
function previousPoint(line, column) {
  let first = 0;
  let last = line.length;
  while (first < last) {
    const next = Math.floor((first + last) / 2);
    if (line[next][0] <= column) first = next + 1;
    else last = next;
  }
  return line[first - 1];
}

export function compareMapAnchors(raw, before, published, decode) {
  const source = before.sourcesContent.map(contentHash);
  const target = published.sourcesContent.map(contentHash);
  const beforeLines = decode(before.mappings);
  let matched = 0;
  let missing = 0;
  let divergent = 0;
  let firstMismatch = null;
  for (const [line, segments] of decode(published.mappings).entries()) {
    const rawLine = raw[line] ?? [];
    for (const [column, file, originalLine, originalColumn] of segments) {
      if (file === undefined) continue;
      const point = previousPoint(rawLine, column);
      const from = point?.[0] === column && point.length > 1 && previousPoint(beforeLines[point[2]] ?? [], point[3]);
      const found = from && from.length > 1 && source[from[1]] && target[file];
      if (found && source[from[1]] === target[file] && from[2] === originalLine && from[3] === originalColumn) matched++;
      else {
        if (found) divergent++;
        else missing++;
        firstMismatch ??= [line + 1, column];
      }
    }
  }
  return { matched, missing, divergent, firstMismatch, exact: matched > 0 && missing === 0 && divergent === 0 };
}

export function intervalPoints(baseline, raw, interval) {
  const [line, start, end, sha256] = interval;
  const text = baseline.split("\n")[line - 1];
  assert.ok(text && start >= 0 && end > start && end <= text.length);
  assert.equal(hash(text.slice(start, end)), sha256, "Residual interval differs");
  return (raw[line - 1] ?? []).filter((point) => point.length > 1 && point[0] >= start && point[0] < end)
    .map(([column, , inputLine, inputColumn]) => ({ column, inputLine: inputLine + 1, inputColumn }));
}

function run() {
  const [root, artifact, toolingPackage, destination, ...extra] = process.argv.slice(2);
  assert.ok(root && artifact && toolingPackage && destination && !extra.length,
    "Usage: <installed upstream checkout> <run 46675798138 artifact> <pinned codec package.json> <new output directory>");
  assert.equal(`${process.platform}/${process.arch}`, "linux/x64");
  assert.equal(process.versions.node, "24.14.1");
  verifyUpstream(resolve(root));
  const fromNext = createRequire(join(resolve(root), "packages/next/package.json"));
  const core = installedManifest(fromNext, "@rspack/core");
  assert.equal(fromNext(core).version, "1.6.7");
  const fromCore = createRequire(core);
  const binding = installedManifest(fromCore, "@rspack/binding");
  assert.equal(fromCore(binding).version, "1.6.7");
  const fromBinding = createRequire(binding);
  const native = installedManifest(fromBinding, "@rspack/binding-linux-x64-gnu");
  assert.equal(fromBinding(native).version, "1.6.7");
  const { minifySync } = fromCore("@rspack/binding");
  assert.equal(typeof minifySync, "function");
  const codecRequire = createRequire(resolve(toolingPackage));
  assert.equal(codecRequire("@jridgewell/sourcemap-codec/package.json").version, "1.6.0");
  const { decode } = codecRequire("@jridgewell/sourcemap-codec");

  const profile = join(artifact, "output/stable");
  const manifest = readFileSync(join(profile, "emit-manifest.json"));
  assert.equal(hash(manifest), manifestPin, "Wrong run manifest");
  const pre = JSON.parse(manifest).beforeMinify.assets[bundle];
  const beforeJs = readFileSync(join(profile, "before-minify", bundle));
  const beforeMap = readFileSync(join(profile, "before-minify", bundle + ".map"));
  assert.equal(hash(beforeJs), pre.jsSha256, "Captured input differs");
  assert.equal(hash(beforeMap), pre.mapSha256, "Captured map differs");
  const finalJs = readFileSync(join(artifact, "compare", bundle));
  const finalMap = readFileSync(join(artifact, "compare", bundle + ".map"));
  assertPublished(bundle, finalJs, finalMap);
  const baseline = finalJs.toString("utf8");
  const input = beforeJs.toString("utf8");
  // The public binding calls the same compiler with an anonymous filename and
  // no comment-extraction callback. A changed output fails byte parity.
  const result = minifySync(input, JSON.stringify(minifyOptions));
  const { decoded, points } = verifyRawOutput(input, baseline, result, bundle, decode);
  const anchorParity = compareMapAnchors(decoded, JSON.parse(beforeMap), JSON.parse(finalMap), decode);
  const diagnostic = { runId: "46675798138", bundle, manifestSha256: manifestPin, input: pre,
    finalJsSha256: hash(finalJs), finalMapSha256: hash(finalMap), rawMapSha256: hash(result.map), points, anchorParity,
    interval: dominant, intervalPoints: intervalPoints(baseline, decoded, dominant), attributedColumns: 0 };
  mkdirSync(destination);
  writeFileSync(join(destination, "raw-swc-map.json"), result.map, { flag: "wx" });
  writeFileSync(join(destination, "swc-parity.json"), JSON.stringify(diagnostic, null, 2) + "\n", { flag: "wx" });
  if (!anchorParity.exact) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) run();

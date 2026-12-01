import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import test from "node:test";
import { makeConfig, readModuleSources, replayJobs, writeEvidence } from "./replay-next-server.mjs";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

test("reuses stable production App Page and App Route with a fresh output path", () => {
  const original = { entry: { "app-page": "page.js", "app-route": "route.js" }, devtool: "source-map",
    mode: "production", optimization: { minimize: true }, output: { path: "/upstream/compiled", filename: "[name].js" } };
  const configured = makeConfig((options) => {
    assert.deepEqual(options, { turbo: true, bundleType: "app" });
    return original;
  }, "/scratch/output");
  assert.deepEqual(configured, { ...original, output: { ...original.output, path: "/scratch/output" } });
  assert.equal(original.output.path, "/upstream/compiled");
  assert.throws(() => makeConfig(() => ({ ...original, entry: { ...original.entry, pages: "pages.js" } }), "/scratch/output"));
  for (const [profile, options, entries, retained] of [
    [replayJobs.experimental, { turbo: true, bundleType: "app", experimental: true }, ["app-page", "app-route"], ["app-page"]],
    [replayJobs.pages, { turbo: true, bundleType: "pages" }, ["pages", "pages-api"], ["pages"]],
  ]) {
    makeConfig((actual) => {
      assert.deepEqual(actual, options);
      return { ...original, entry: Object.fromEntries(entries.map((name) => [name, `${name}.js`])) };
    }, "/scratch/output", profile);
    assert.deepEqual(profile.retain, retained);
  }
});

test("reads only selected chunks and verifies nested modules against original source bytes", (context) => {
  const root = mkdtempSync(join(tmpdir(), "q10-emit-stats-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path, content) => {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    return file;
  };
  const route = write("dist/esm/server/module.js", "module source");
  const source = write("src/server/module.ts", "original source");
  const map = { sources: [relative(dirname(route), source)], sourcesContent: ["original source"] };
  write("dist/esm/server/module.js.map", JSON.stringify(map));
  const bundled = write("dist/compiled/dep/index.js", "dependency");
  const other = write("dist/compiled/other/index.js", "unrelated chunk");
  write("dist/compiled/from-root/index.js", "explicit root chunk");
  write("dist/compiled/nanoid/index.cjs", "bundled CommonJS");
  write("dist/compiled/from-child/index.js", "visible dependent child");
  const stats = { entrypoints: { "app-page": { chunks: [1] } }, chunks: [
    { id: 1, modules: [{ children: [{ nameForCondition: route }, { nameForCondition: bundled },
      { nameForCondition: "/home/runner/work/upstream/packages/next/dist/compiled/from-child/index.js" }] }, { filteredChildren: 3 }] },
    { id: 2, modules: [{ nameForCondition: other }] },
  ], modules: [{ children: [
    { identifier: "javascript/esm|/loader.js!/home/runner/work/upstream/packages/next/dist/compiled/from-root/index.js|layer", chunks: [1] },
    { nameForCondition: "/home/runner/work/upstream/packages/next/dist/compiled/nanoid/index.cjs", chunks: [1] },
    { nameForCondition: other, chunks: [2] }, { nameForCondition: other },
  ] }] };
  assert.deepEqual(readModuleSources(stats, "app-page", root), [
    { module: "dist/compiled/dep/index.js", source: "dist/compiled/dep/index.js", sha256: hash("dependency") },
    { module: "dist/compiled/from-child/index.js", source: "dist/compiled/from-child/index.js", sha256: hash("visible dependent child") },
    { module: "dist/compiled/from-root/index.js", source: "dist/compiled/from-root/index.js", sha256: hash("explicit root chunk") },
    { module: "dist/compiled/nanoid/index.cjs", source: "dist/compiled/nanoid/index.cjs", sha256: hash("bundled CommonJS") },
    { module: "dist/esm/server/module.js", source: "src/server/module.ts", sha256: hash("original source") },
  ]);
  assert.throws(() => readModuleSources(stats, "app-route", root), /Missing stats chunks/);
  write("src/server/module.ts", "different bytes");
  assert.throws(() => readModuleSources(stats, "app-page", root), /Map content differs from upstream source/);
});

test("writes comparator records and binds all emitted files to the manifest", (context) => {
  const root = mkdtempSync(join(tmpdir(), "q10-emit-output-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const destination = join(root, "output");
  mkdirSync(destination);
  const stats = { entrypoints: {}, chunks: [] };
  for (const [id, name] of ["app-page", "app-route"].entries()) {
    const source = join(root, `src/server/route-modules/${name}/module.ts`);
    const file = join(root, `dist/esm/server/route-modules/${name}/module.js`);
    mkdirSync(dirname(source), { recursive: true });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(source, name);
    writeFileSync(file, "module");
    const map = JSON.stringify({ sources: [relative(dirname(file), source)], sourcesContent: [name] });
    writeFileSync(file + ".map", map);
    const bundle = join(destination, `${name}-turbo.runtime.prod.js`);
    writeFileSync(bundle, name);
    writeFileSync(bundle + ".map", map);
    stats.entrypoints[name] = { chunks: [id] };
    stats.chunks.push({ id, modules: [{ nameForCondition: file }] });
  }
  writeEvidence(destination, stats, root);
  const read = (name) => readFileSync(join(destination, name));
  const manifest = JSON.parse(read("emit-manifest.json"));
  assert.equal(manifest.statsSha256, hash(read("stats.json")));
  assert.equal(manifest.modulesSha256, hash(read("modules.json")));
  const modules = JSON.parse(read("modules.json"));
  for (const [bundle, record] of Object.entries(modules)) {
    assert.deepEqual(manifest.bundles[bundle], { jsSha256: hash(read(bundle)), mapSha256: hash(read(bundle + ".map")), moduleSources: 1 });
    assert.equal(record.jsSha256, manifest.bundles[bundle].jsSha256);
    assert.equal(record.mapSha256, manifest.bundles[bundle].mapSha256);
  }
});

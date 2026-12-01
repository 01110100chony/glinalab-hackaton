import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import inventory from "./next-server-map-inventory.json" with { type: "json" };

export const hash = (value) => createHash("sha256").update(value).digest("hex");
const pluginName = "Q10RecordPreMinification";

export function assertPublished(name, js, map) {
  const pin = inventory.bundles[name];
  assert.ok(pin, name);
  assert.equal(hash(js), pin.sha256, `Instrumented JS differs: ${name}`);
  assert.equal(hash(map), pin.sourceMapSha256, `Instrumented source map differs: ${name}`);
}

export function captureBeforeMinify(rspack, output, names) {
  const directory = join(output, "before-minify");
  const stage = rspack.Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_SIZE - 1;
  assert.ok(Number.isInteger(stage));
  const assets = {};
  return {
    plugin: {
      apply(compiler) {
        compiler.hooks.thisCompilation.tap(pluginName, (compilation) => {
          compilation.hooks.processAssets.tap({ name: pluginName, stage }, () => {
            mkdirSync(directory);
            for (const name of names) {
              const asset = compilation.getAsset(name);
              assert.ok(asset && !asset.info.minimized, `Missing or already minimized: ${name}`);
              const { source, map } = asset.source.sourceAndMap();
              const bytes = Buffer.from(source);
              writeFileSync(join(directory, name), bytes, { flag: "wx" });
              const mapText = map ? JSON.stringify(map) : null;
              if (mapText) writeFileSync(join(directory, name + ".map"), mapText, { flag: "wx" });
              assets[name] = { jsSha256: hash(bytes), mapSha256: mapText ? hash(mapText) : null };
            }
          });
        });
      },
    },
    verify() {
      assert.deepEqual(Object.keys(assets), names, "Missing pre-minification capture");
      for (const name of names) assertPublished(name, readFileSync(join(output, name)), readFileSync(join(output, name + ".map")));
      return { stage, assets };
    },
  };
}

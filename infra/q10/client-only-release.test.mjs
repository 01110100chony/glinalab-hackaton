import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { consumerPath, embeddedDirectory, markerDirectory, markerFindings } from "./client-only-release.mjs";

const hash = (text) => createHash("sha256").update(text).digest("hex");

test("recognizes only the pinned replacement with both resolution conditions and notice", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "q10-marker-")));
  t.after(() => rm(root, { force: true, recursive: true }));
  const write = async (path, data) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), data);
    return hash(data);
  };
  const version = "1.0.0";
  const makeManifest = (conditions) => JSON.stringify({ name: "@lapllace/client-boundary", version, license: "MIT", exports: { ".": conditions } });
  const paths = { "react-server": "./error.js", default: "./index.js" };
  const source = { "package.json": makeManifest(paths), "index.js": "", "error.js": "throw new Error('test marker');", LICENSE: "fixture notice" };
  const marker = new Map();
  for (const [path, data] of Object.entries(source)) marker.set(path, await write(`${markerDirectory}/${path}`, data));
  const consumerSha256 = await write(consumerPath, "require('client-only');");
  const nextManifestSha256 = await write("node_modules/next/package.json", '{"name":"next"}');
  const profile = { version, license: "MIT", files: Object.fromEntries(marker),
    consumerSha256, nextManifestSha256 };
  const observed = { marker, embedded: new Map(), consumerSha256, nextManifestSha256,
    identity: { name: "@lapllace/client-boundary", version, declaredLicense: "MIT" } };
  const check = (variant) => markerFindings(root, profile, { ...observed, ...variant });
  assert.deepEqual(await check(), []);
  assert.deepEqual(await check({ identity: { ...observed.identity, version: "0.0.1" } }), ["identity"]);
  assert.deepEqual(await check({ consumerSha256: hash("other consumer") }), ["binding"]);
  assert.deepEqual(await check({ marker: new Map([...marker, ["LICENSE", hash("different notice")]]) }), ["content"]);
  assert.deepEqual(await check({ embedded: new Map([["index.js", hash("")]]) }), ["embedded"]);
  const embedded = new Map();
  for (const [path, data] of Object.entries(source)) embedded.set(path, await write(`${embeddedDirectory}/${path}`, data));
  assert.deepEqual(await check({ embedded }), []);
  // Even if the review pins the altered manifest bytes, it must provide the approved conditional resolution.
  const wrongManifest = makeManifest({ default: paths.default, "react-server": paths["react-server"] });
  const wrong = await write(`${markerDirectory}/package.json`, wrongManifest);
  embedded.set("package.json", await write(`${embeddedDirectory}/package.json`, wrongManifest));
  profile.files["package.json"] = wrong;
  assert.deepEqual(await check({ embedded, marker: new Map([...marker, ["package.json", wrong]]) }), ["react-server-resolution"]);
});

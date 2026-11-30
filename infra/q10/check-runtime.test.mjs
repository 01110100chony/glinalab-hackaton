import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { attributionFindings, auditRuntime } from "./check-runtime.mjs";
import reviewed from "./reviewed-components.json" with { type: "json" };

const source = "infra/q10/notices/demo@1.0.0/LICENSE";
const stagedNotices = "THIRD-PARTY-NOTICES/q10/notices";
const bundled = stagedNotices + "/demo@1.0.0/LICENSE";
const report = "THIRD-PARTY-NOTICES/SOURCES.md";
const manifest = "node_modules/demo/package.json";
const notice = "node_modules/demo/LICENSE";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

async function put(root, path, bytes) {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

async function fixture(t) {
  const parent = await mkdtemp(join(tmpdir(), "q10-runtime-"));
  const root = join(parent, "runtime");
  const refs = join(parent, "refs");
  t.after(() => rm(parent, { recursive: true, force: true }));
  const info = { name: "demo", version: "1.0.0", license: "MIT" };
  const licenseText = "synthetic text\n";
  const reportText = "synthetic evidence\n";
  const inventory = {
    platform: "linux",
    arch: "x64",
    buildId: "test",
    packages: [{ path: manifest, name: info.name, version: info.version, declaredLicense: "MIT", notices: ["LICENSE"] }],
    native: [],
    pendingReview: [],
    auditedNoticeFiles: [
      { path: bundled, sha256: sha256(licenseText) },
      { path: report, sha256: sha256(reportText) },
    ],
  };
  const save = () => put(root, "runtime-inventory.json", JSON.stringify(inventory));
  const writePackage = () => Promise.all([put(root, manifest, JSON.stringify(info)), put(refs, manifest, JSON.stringify(info))]);
  await Promise.all([
    put(root, "apps/web/server.js", "// executable entrypoint placeholder\n"),
    put(root, "apps/web/.next/BUILD_ID", "test\n"),
    put(refs, "infra/q10-notice-sources.md", reportText),
    put(refs, source, licenseText),
    put(refs, notice, licenseText),
    put(root, bundled, licenseText),
    put(root, report, reportText),
    put(root, notice, licenseText),
    writePackage(),
    save(),
  ]);
  return { root, refs, info, inventory, save, writePackage, check: () => auditRuntime(root, refs) };
}

const has = ({ findings }, code, path) => assert.ok(
  findings.some((finding) => finding.code === code && (!path || finding.path === path)),
  JSON.stringify(findings),
);

test("reconciles a staged tree and reports the same hashes on repeated reads", async (t) => {
  const { check } = await fixture(t);
  const result = await check();
  assert.deepEqual(result.findings, []);
  assert.equal(result.packageCount, 1);
  assert.equal(result.notices.length, 3);
  assert.equal(result.notices.find(({ path }) => path === notice).sha256, sha256("synthetic text\n"));
  assert.deepEqual(await check(), result);
});

test("blocks a missing bundled notice even if removed from the inventory", async (t) => {
  const { root, inventory, save, check } = await fixture(t);
  await rm(join(root, bundled));
  inventory.auditedNoticeFiles = inventory.auditedNoticeFiles.filter(({ path }) => path !== bundled);
  await save();
  has(await check(), "required-file-missing-or-empty", bundled);
});

test("blocks removing a package notice and updating the inventory", async (t) => {
  const { root, inventory, save, check } = await fixture(t);
  await rm(join(root, notice));
  inventory.packages[0].notices = [];
  inventory.pendingReview = [manifest];
  await save();
  const result = await check();
  has(result, "package-notice-missing", notice);
  has(result, "package-license-text-missing", manifest);
});

test("blocks notice tampering even when the bundle's index was updated", async (t) => {
  const { root, inventory, save, check } = await fixture(t);
  const changed = "changed bytes";
  await put(root, bundled, changed);
  await put(root, notice, changed);
  has(await check(), "notice-inventory-mismatch", bundled);
  inventory.auditedNoticeFiles.find(({ path }) => path === bundled).sha256 = sha256(changed);
  await save();
  const result = await check();
  has(result, "notice-digest-mismatch", bundled);
  has(result, "notice-digest-mismatch", notice);
});

test("blocks a physically included excluded package and untracked vendored code", async (t) => {
  const { root, check } = await fixture(t);
  const extra = "node_modules/@img/sharp-linux-x64/package.json";
  await put(root, extra, JSON.stringify({ name: "@img/sharp-linux-x64", license: "Apache-2.0", version: "1.0.0" }));
  await put(root, "node_modules/next/dist/compiled/untracked/index.js", "export {};\n");
  const result = await check();
  has(result, "excluded-component", extra);
  has(result, "package-inventory-mismatch", extra);
  has(result, "unknown-component", "node_modules/next/dist/compiled/untracked");
});

test("blocks a manifest without a license even when both inventories agree", async (t) => {
  const { info, inventory, writePackage, save, check } = await fixture(t);
  delete info.license;
  inventory.packages[0].declaredLicense = null;
  inventory.pendingReview = [manifest];
  await writePackage();
  await save();
  has(await check(), "license-awaiting-review", manifest);
});

test("preserves the empty client-only marker and blocks marker and font review", async (t) => {
  const { root, check } = await fixture(t);
  const marker = "node_modules/client-only/index.js";
  const font = "apps/web/.next/static/media/test.woff2";
  await put(root, marker, "");
  await put(root, "node_modules/client-only/package.json", '{"name":"client-only","version":"0.0.1","license":"MIT","main":"index.js"}');
  await put(root, "node_modules/styled-jsx/package.json", '{"name":"styled-jsx","version":"5.1.6","license":"MIT"}');
  await put(root, "node_modules/styled-jsx/dist/index/index.js", "require('client-only');\n");
  await put(root, font, Buffer.from("wOF2"));
  const result = await check();
  has(result, "client-only-awaiting-review");
  has(result, "font-awaiting-ofl-review", font);
  assert.ok(!result.findings.some(({ code }) => code.startsWith("client-only-marker-")));
  assert.equal((await readFile(join(root, marker))).length, 0);
  await rm(join(root, marker));
  has(await check(), "client-only-marker-missing");
});

test("binds each audited payload to its complete notice set", () => {
  assert.deepEqual(Object.values(reviewed.packages).map(({ name }) => name).sort(), [
    "@edge-runtime/cookies", "@edge-runtime/ponyfill", "@edge-runtime/primitives", "@next/env", "busboy", "bytes",
    "cookie", "nanoid", "p-queue", "path-to-regexp", "string-hash", "strip-ansi",
  ]);
  for (const [directory, record] of Object.entries(reviewed.packages)) {
    const { info, hashes, notices } = reviewedFixture(record);
    assert.deepEqual(attributionFindings(directory, info, record, hashes, notices, reviewed.nextManifestSha256), []);
  }
});

function reviewedFixture(record) {
  return {
    info: { name: record.name, version: record.manifestVersion, declaredLicense: record.declaredLicense },
    hashes: new Map(Object.entries(record.files)),
    notices: new Map(Object.entries(record.notices).map(([name, digest]) => [stagedNotices + "/" + name, digest])),
  };
}

test("blocks an altered payload, identity, parent Next manifest and vendored notice", () => {
  const directory = "node_modules/next/dist/compiled/busboy";
  const record = reviewed.packages[directory];
  const { info, hashes, notices } = reviewedFixture(record);
  const streamsearch = stagedNotices + "/busboy@1.6.0/streamsearch-1.1.0-LICENSE";
  const check = (nextSha = reviewed.nextManifestSha256) =>
    ({ findings: attributionFindings(directory, info, record, hashes, notices, nextSha) });

  notices.delete(streamsearch);
  has(check(), "reviewed-package-notice-mismatch", streamsearch);
  notices.set(streamsearch, sha256("different text"));
  has(check(), "reviewed-package-notice-mismatch", streamsearch);
  info.version = "1.6.0";
  has(check(), "reviewed-package-identity-mismatch", directory + "/package.json");
  has(check(sha256("different Next manifest")), "reviewed-package-next-mismatch", directory);
  hashes.delete("LICENSE");
  has(check(), "reviewed-package-file-mismatch", directory + "/LICENSE");
  hashes.set("index.js", sha256("different bundle"));
  has(check(), "reviewed-package-file-mismatch", directory + "/index.js");
  hashes.set("extra.js", sha256("unreviewed payload"));
  has(check(), "reviewed-package-file-unexpected", directory + "/extra.js");
});

test("blocks a reviewed name at a different physical path even with otherwise consistent metadata", async (t) => {
  const { root, refs, inventory, save, check } = await fixture(t);
  const directory = "node_modules/renamed-busboy";
  const path = directory + "/package.json";
  const info = { name: "busboy", version: "1.6.0", license: "MIT" };
  for (const tree of [root, refs]) {
    await put(tree, path, JSON.stringify(info));
    await put(tree, directory + "/LICENSE", "synthetic MIT text");
  }
  inventory.packages.push({ path, name: info.name, version: info.version, declaredLicense: info.license, notices: ["LICENSE"] });
  await save();
  const result = await check();
  has(result, "reviewed-package-path-mismatch", path);
  assert.deepEqual(result.reviewedAttributions, []);
});

test("rejects an adulterated manifestless image detector with an unsubstantiated notice set", async (t) => {
  const { root, check } = await fixture(t);
  const directory = "node_modules/next/dist/compiled/image-detector";
  const path = directory + "/detector.js";
  await put(root, path, "module.exports.detector = () => 'changed';");
  const result = await check();
  has(result, "reviewed-bundle-file-mismatch", path);
  has(result, "reviewed-bundle-next-mismatch", directory);
  has(result, "reviewed-bundle-notice-mismatch", stagedNotices + "/image-size@1.2.1/LICENSE");
  has(result, "unknown-component", directory);
  assert.deepEqual(result.reviewedAttributions, []);
});

test("requires the exact transitive notice for the whole p-queue copy", () => {
  const directory = "node_modules/next/dist/compiled/p-queue";
  const record = reviewed.packages[directory];
  const { info, hashes, notices } = reviewedFixture(record);
  const notice = stagedNotices + "/next-server@16.4.6/npm/p-finally@1.0.0/LICENSE";
  assert.ok(record.vendored.includes("p-finally@1.0.0"));
  assert.ok(notices.delete(notice));
  has({ findings: attributionFindings(directory, info, record, hashes, notices, reviewed.nextManifestSha256) },
    "reviewed-package-notice-mismatch", notice);
});

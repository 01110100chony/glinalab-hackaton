import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { auditRuntime } from "./check-runtime.mjs";

const source = "infra/q10/notices/demo@1.0.0/LICENSE";
const bundled = "THIRD-PARTY-NOTICES/q10/notices/demo@1.0.0/LICENSE";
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
  return { root, info, inventory, save, writePackage, check: () => auditRuntime(root, refs) };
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

import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { consumerPath, embeddedDirectory, markerDirectory, markerFindings } from "./client-only-release.mjs";
import clientOnly from "./client-only-release.json" with { type: "json" };
import reviewed from "./reviewed-components.json" with { type: "json" };
import nextServerReview from "./next-server-review.json" with { type: "json" };

const repo = fileURLToPath(new URL("../../", import.meta.url));
const publishedNotices = "THIRD-PARTY-NOTICES";
const manifestName = "runtime-inventory.json";
const packageManifest = "/package.json";
const noticeName = /^(?:licen[cs]e|notice|copying|copyright)(?:[._-]|$)/iu;
const nativeName = /\.(?:node|dll|so(?:\.\d+)*|dylib|wasm)$/iu;
const excluded = /(?:^|\/)node_modules\/(?:sharp|@img\/sharp[^/]*)(?:\/|$)|libvips|@vercel\/og/iu;
// Exact declarations observed in the audited tree. Anything new needs review.
const declarations = new Set(["Apache-2.0", "BlueOak-1.0.0", "BSD-3-Clause", "CC0-1.0", "ISC", "MIT"]);
const stagedReport = publishedNotices + "/SOURCES.md";
const stagedNotices = publishedNotices + "/q10/notices";
const reviewedNames = new Set(Object.values(reviewed.packages).map(({ name }) => name));

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const portable = (path) => path.split(sep).join("/");
const inside = (root, path) => {
  const name = relative(root, path);
  return !isAbsolute(name) && name !== ".." && !name.startsWith(".." + sep);
};
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));

async function collect(root, dir = root) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await collect(root, path));
    else result.push([portable(relative(root, path)), entry]);
  }
  return result;
}

function describePackage({ name, version, license }) {
  return { name: name ?? null, version: version ?? null, declaredLicense: license ?? null };
}

function componentRoot(path) {
  const segments = path.split("/");
  const modules = segments.lastIndexOf("node_modules");
  if (modules < 0) return null;
  const root = modules + 1;
  const vendored = segments.slice(root, root + 3).join("/") === "next/dist/compiled";
  const start = vendored ? root + 3 : root;
  const end = start + (segments[start]?.startsWith("@") ? 2 : 1);
  return segments.slice(0, end).join("/");
}

export function attributionFindings(directory, info, record, hashes, notices, nextManifestSha256) {
  const issues = reviewedContentFindings("reviewed-package", directory, record, hashes, notices, nextManifestSha256);
  if (info.name !== record.name || info.version !== record.manifestVersion || info.declaredLicense !== record.declaredLicense) {
    issues.push({ code: "reviewed-package-identity-mismatch", path: directory + packageManifest });
  }
  return issues;
}

function reviewedContentFindings(code, directory, record, hashes, notices, nextManifestSha256) {
  const issues = [];
  if (nextManifestSha256 !== reviewed.nextManifestSha256) {
    issues.push({ code: code + "-next-mismatch", path: directory });
  }
  for (const [path, digest] of Object.entries(record.files)) {
    if (hashes.get(path) !== digest) issues.push({ code: code + "-file-mismatch", path: directory + "/" + path });
  }
  for (const path of hashes.keys()) {
    if (!Object.hasOwn(record.files, path)) issues.push({ code: code + "-file-unexpected", path: directory + "/" + path });
  }
  for (const [path, digest] of Object.entries(record.notices)) {
    const staged = stagedNotices + "/" + path;
    if (notices.get(staged) !== digest) issues.push({ code: code + "-notice-mismatch", path: staged });
  }
  return issues;
}

export async function auditRuntime(directory, references = repo) {
  const root = await realpath(directory);
  const referenceRoot = await realpath(references);
  if (inside(root, referenceRoot)) throw new Error("Use referências fora do runtime.");
  const findings = [];
  const block = (code, path) => findings.push({ code, path });

  const files = new Map();
  const fingerprint = createHash("sha256");
  const native = [];
  const fonts = [];
  const links = [];
  const bundled = new Map();
  const entries = await collect(root);
  entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);

  for (const [path, entry] of entries) {
    const file = join(root, path);
    if (excluded.test(path)) block("excluded-component", path);
    if (nativeName.test(path)) native.push(path);
    if (entry.isSymbolicLink()) {
      const target = await realpath(file).catch(() => null);
      if (!target || target === root || !inside(root, target)) block("invalid-link", path);
      else {
        links.push(path);
        fingerprint.update(JSON.stringify([path, "link", portable(relative(root, target))]) + "\n");
      }
      if (path.startsWith(publishedNotices + "/")) block("notice-not-regular", path);
      continue;
    }
    if (!entry.isFile()) {
      block("unknown-file-type", path);
      continue;
    }
    const bytes = await readFile(file);
    const digest = sha256(bytes);
    files.set(path, { sha256: digest, size: bytes.length });
    fingerprint.update(JSON.stringify([path, "file", digest]) + "\n");

    const magic = bytes.subarray(0, 4).toString("hex");
    if (nativeName.test(path) || ["0061736d", "7f454c46", "feedface", "feedfacf", "cefaedfe", "cffaedfe"].includes(magic)
      || (bytes.length >= 64 && bytes[0] === 0x4d && bytes[1] === 0x5a
        && bytes.subarray(bytes.readUInt32LE(60), bytes.readUInt32LE(60) + 4).toString("hex") === "50450000")) {
      block("native-component-awaiting-review", path);
    }
    if (/\.(?:woff2?|ttf|otf|eot|ttc)$/iu.test(path) || ["774f4646", "774f4632", "4f54544f", "00010000", "74746366"].includes(magic)) {
      fonts.push(path);
      block("font-awaiting-ofl-review", path);
    }
    if (path.startsWith(publishedNotices + "/")) bundled.set(path, digest);
  }

  const need = (path) => {
    if (!files.get(path)?.size) block("required-file-missing-or-empty", path);
    return files.get(path)?.size;
  };
  need("apps/web/server.js");
  const inventory = need(manifestName) ? await readJson(join(root, manifestName)) : {};
  const buildPath = "apps/web/.next/BUILD_ID";
  const buildId = need(buildPath) ? (await readFile(join(root, buildPath), "utf8")).trim() : null;
  if (!buildId || buildId !== inventory.buildId || !inventory.platform || !inventory.arch) {
    block("build-metadata-mismatch", manifestName);
  }

  const packagePaths = [...files.keys()].filter((path) => componentRoot(path) && path.endsWith(packageManifest));
  const physicalPackages = new Set(packagePaths.map((path) => dirname(path)));
  const movingParts = [...files.keys(), ...links].sort();
  const unknown = new Set();
  for (const path of movingParts) {
    const boundary = componentRoot(path);
    if (!boundary) continue;
    let parent = dirname(path);
    while (parent.length >= boundary.length && !physicalPackages.has(parent)) parent = dirname(parent);
    if (!physicalPackages.has(parent) || parent.length < boundary.length) unknown.add(boundary);
  }
  const packageNotices = new Map();
  for (const [path, { sha256 }] of files) {
    if (componentRoot(path) && (noticeName.test(path.split("/").at(-1)) || /\.legal\.[^/]+$/iu.test(path))) {
      packageNotices.set(path, sha256);
    }
  }

  const packages = new Map();
  const unconfirmed = new Set();
  const pending = [];
  for (const path of packagePaths) {
    const dir = dirname(path);
    const manifest = await readJson(join(root, path));
    const info = describePackage(manifest);
    const notices = [...packageNotices.keys()]
      .filter((notice) => dirname(notice) === dir && noticeName.test(notice.split("/").at(-1)))
      .map((notice) => notice.split("/").at(-1)).sort();
    packages.set(path, { path, ...info, notices });

    const source = await readJson(join(referenceRoot, path)).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!info.name || !source || !isDeepStrictEqual(describePackage(source), info)) {
      block("unknown-package-identity", path);
      unconfirmed.add(path);
    }
    if (info.name && excluded.test("node_modules/" + info.name) && !excluded.test(path)) {
      block("excluded-component", path);
    }
    if (!info.declaredLicense || !notices.length) pending.push(path);
    if (source) {
      for (const entry of await readdir(join(referenceRoot, dir), { withFileTypes: true })) {
        if (entry.isFile() && noticeName.test(entry.name) && !notices.includes(entry.name)) {
          block("package-notice-missing", dir + "/" + entry.name);
        }
      }
    }
    if (info.name === "styled-jsx") {
      const consumer = join(root, dir, "dist/index/index.js");
      try {
        const marker = await realpath(createRequire(consumer).resolve("client-only"));
        const markerPath = portable(relative(root, marker));
        const entry = files.get(markerPath);
        const pinnedClient = markerPath === `${markerDirectory}/index.js` && clientOnly?.files?.["index.js"] === entry?.sha256;
        if (!inside(root, marker) || !entry || (entry.size !== 0 && !pinnedClient)) {
          block("client-only-marker-invalid", path);
        }
      } catch {
        block("client-only-marker-missing", path);
      }
    }
  }

  function matchIndex(code, rows, actual, rowValue) {
    const matches = new Set();
    if (!Array.isArray(rows)) {
      block(code, manifestName);
      return matches;
    }
    const seen = new Set();
    for (const row of rows) {
      const path = row?.path;
      if (typeof path !== "string") block(code, manifestName);
      else if (seen.has(path) || !actual.has(path) || !isDeepStrictEqual(rowValue(row), actual.get(path))) {
        block(code, path);
        matches.delete(path);
      } else matches.add(path);
      seen.add(path);
    }
    for (const path of actual.keys()) {
      if (!seen.has(path)) block(code, path);
    }
    return matches;
  }

  const indexedPackages = matchIndex("package-inventory-mismatch", inventory.packages, packages, (row) => row);
  const indexedNotices = matchIndex("notice-inventory-mismatch", inventory.auditedNoticeFiles, bundled, (row) => row.sha256);
  if (!Array.isArray(inventory.pendingReview) || !isDeepStrictEqual([...inventory.pendingReview].sort(), pending.sort())) {
    block("pending-inventory-mismatch", manifestName);
  }
  if (!Array.isArray(inventory.native) || !isDeepStrictEqual([...inventory.native].sort(), native)) {
    block("native-inventory-mismatch", manifestName);
  }

  const noticeRefs = new Map([[stagedReport, "infra/q10-notice-sources.md"]]);
  const noticeDir = join(referenceRoot, "infra/q10/notices");
  for (const [path, entry] of await collect(noticeDir)) {
    if (!entry.isFile()) throw new Error("Referência de aviso precisa ser arquivo regular: " + path);
    noticeRefs.set(stagedNotices + "/" + path, "infra/q10/notices/" + path);
  }
  for (const path of bundled.keys()) {
    if (!noticeRefs.has(path)) block("bundled-notice-unreferenced", path);
  }
  const verifiedNotices = new Map();
  const invalidNotices = new Set();
  for (const [path, source] of [...noticeRefs, ...[...packageNotices].map(([path]) => [path, path])]) {
    if (!need(path)) continue;
    const reference = join(referenceRoot, source);
    const metadata = await lstat(reference).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    const digest = files.get(path).sha256;
    if (!metadata?.isFile()) {
      block("notice-reference-missing", path);
      invalidNotices.add(path);
    } else if (sha256(await readFile(reference)) !== digest) {
      block("notice-digest-mismatch", path);
      invalidNotices.add(path);
    } else if (indexedNotices.has(path)) verifiedNotices.set(path, digest);
  }

  const reviewedAttributions = [];
  const nextManifestSha256 = files.get("node_modules/next/package.json")?.sha256;
  const componentHashes = (directory) => {
    const prefix = directory + "/";
    return new Map(entries.filter(([name]) => name.startsWith(prefix))
      .map(([name]) => [name.slice(prefix.length), files.get(name)?.sha256]));
  };
  const markerManifest = markerDirectory + packageManifest;
  const marker = packages.get(markerManifest);
  const embeddedHashes = componentHashes(embeddedDirectory);
  const markerNotice = clientOnly && `${stagedNotices}/client-boundary@${clientOnly.version}/LICENSE`;
  const approvedMarker = clientOnly && marker && indexedPackages.has(markerManifest) && !unconfirmed.has(markerManifest)
    && verifiedNotices.has(markerNotice) && verifiedNotices.get(markerNotice) === clientOnly.files?.LICENSE
    && !invalidNotices.has(markerDirectory + "/LICENSE") && !invalidNotices.has(embeddedDirectory + "/LICENSE");
  let markerReviewed = false;
  if (approvedMarker) {
    const issues = await markerFindings(root, clientOnly, {
      marker: componentHashes(markerDirectory), embedded: embeddedHashes,
      consumerSha256: files.get(consumerPath)?.sha256, nextManifestSha256, identity: marker,
    });
    for (const issue of issues) block("client-only-" + issue, markerManifest);
    if (!issues.length) {
      markerReviewed = true;
      if (embeddedHashes.size) unknown.delete(embeddedDirectory);
      reviewedAttributions.push({ path: markerManifest, name: marker.name, version: marker.version,
        license: marker.declaredLicense, vendored: [], notices: [markerNotice, markerDirectory + "/LICENSE",
          ...(embeddedHashes.size ? [embeddedDirectory + "/LICENSE"] : [])] });
    }
  }
  for (const [directory, record] of Object.entries({ ...reviewed.bundles, ...nextServerReview.bundles })) {
    const hashes = componentHashes(directory);
    if (!hashes.size) continue;
    const issues = reviewedContentFindings("reviewed-bundle", directory, record, hashes, verifiedNotices, nextManifestSha256);
    findings.push(...issues);
    if (issues.length) continue;
    unknown.delete(directory);
    reviewedAttributions.push({
      path: directory,
      name: record.name,
      version: record.sourceVersion,
      license: record.license,
      vendored: record.vendored,
      notices: Object.keys(record.notices).map((name) => stagedNotices + "/" + name),
    });
  }
  for (const path of unknown) block("unknown-component", path);

  for (const [path, info] of packages) {
    const directory = dirname(path);
    const knownMarkerPath = path === markerManifest || path === embeddedDirectory + packageManifest;
    if ((info.name === "client-only" || info.name === "@lapllace/client-boundary" || /(?:^|\/)client-only\/package\.json$/u.test(path)) &&
        !(markerReviewed && knownMarkerPath)) block("client-only-awaiting-review", path);
    const record = reviewed.packages[directory];
    if (record) {
      const prefix = directory + "/";
      const issues = attributionFindings(directory, info, record, componentHashes(directory), verifiedNotices, nextManifestSha256);
      findings.push(...issues);
      const localNoticesMatch = info.notices.every((notice) => !invalidNotices.has(prefix + notice));
      if (!issues.length && localNoticesMatch && !unconfirmed.has(path) && indexedPackages.has(path)) {
        reviewedAttributions.push({
          path,
          name: info.name,
          version: record.sourceVersion,
          license: record.license,
          vendored: record.vendored,
          notices: Object.keys(record.notices).map((name) => stagedNotices + "/" + name),
        });
        continue;
      }
    } else if (reviewedNames.has(info.name)) block("reviewed-package-path-mismatch", path);

    if (!declarations.has(info.declaredLicense)) block("license-awaiting-review", path);
    if (!info.notices.some((notice) => /^(?:licen[cs]e|copying)(?:[._-]|$)/iu.test(notice))) {
      block("package-license-text-missing", path);
    }
  }

  return {
    platform: inventory.platform,
    arch: inventory.arch,
    buildId,
    inventorySha256: files.get(manifestName)?.sha256,
    contentSha256: fingerprint.digest("hex"),
    packageCount: packages.size,
    native,
    fonts,
    notices: [...bundled, ...packageNotices].map(([path, sha256]) => ({ path, sha256 })),
    reviewedAttributions,
    findings,
  };
}

async function main() {
  const [directory, references, ...extra] = process.argv.slice(2);
  if (!directory || extra.length) {
    throw new Error("Uso: node infra/q10/check-runtime.mjs <runtime-extraído> [checkout-do-build]");
  }
  const report = await auditRuntime(resolve(directory), references);
  console.log(JSON.stringify(report, null, 2));
  if (report.findings.length) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const digest = /^[0-9a-f]{64}$/u;
const empty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
export const markerDirectory = "node_modules/client-only";
export const embeddedDirectory = "node_modules/next/dist/compiled/client-only";
export const consumerPath = "node_modules/styled-jsx/dist/index/index.js";

function exactHashes(actual, expected, paths) {
  return expected && Object.keys(expected).length === paths.length && actual.size === paths.length
    && paths.every((path) => typeof expected[path] === "string" && digest.test(expected[path]) && expected[path] === actual.get(path));
}

export async function markerFindings(root, profile, observed) {
  const { marker, embedded, consumerSha256, nextManifestSha256, identity } = observed;
  const failures = [];
  if (identity.name !== "@lapllace/client-boundary" || identity.version !== profile.version || profile.license !== "MIT"
    || identity.declaredLicense !== profile.license || !/^[1-9][0-9]*\.[0-9]+\.[0-9]+$/u.test(profile.version)) failures.push("identity");
  if (typeof profile.nextManifestSha256 !== "string" || !digest.test(profile.nextManifestSha256)
    || profile.nextManifestSha256 !== nextManifestSha256 || typeof profile.consumerSha256 !== "string"
    || !digest.test(profile.consumerSha256) || profile.consumerSha256 !== consumerSha256) failures.push("binding");
  if (!exactHashes(marker, profile.files, ["package.json", "index.js", "error.js", "LICENSE"])
    || marker.get("error.js") === empty || marker.get("LICENSE") === empty) failures.push("content");
  if (embedded.size > 0 && !exactHashes(embedded, profile.files, ["package.json", "index.js", "error.js", "LICENSE"])) failures.push("embedded");
  if (failures.length) return failures;

  const consumer = join(root, consumerPath);
  try {
    const resolved = await realpath(createRequire(consumer).resolve("client-only"));
    if (resolved !== join(root, markerDirectory, "index.js")) failures.push("default-resolution");
  } catch {
    failures.push("default-resolution");
  }
  try {
    // Resolve only. Do not execute bundled third-party or marker code during the audit.
    const { stdout } = await exec(process.execPath, ["--conditions=react-server", "-e",
      'const { createRequire } = require("node:module"); process.stdout.write(createRequire(process.argv[1]).resolve("client-only"));', consumer], {
      env: { ...process.env, NODE_OPTIONS: "", NODE_PATH: "" }, timeout: 5000,
    });
    if (await realpath(stdout) !== join(root, markerDirectory, "error.js")) failures.push("react-server-resolution");
  } catch {
    failures.push("react-server-resolution");
  }
  if (embedded.size > 0) {
    try {
      const fromNext = createRequire(join(root, "node_modules/next/package.json"));
      for (const file of ["index", "error"]) {
        const resolved = await realpath(fromNext.resolve(`next/dist/compiled/client-only/${file}`));
        if (resolved !== join(root, embeddedDirectory, `${file}.js`)) throw new Error("Unexpected compiled alias");
      }
    } catch {
      failures.push("compiled-resolution");
    }
  }
  return failures;
}

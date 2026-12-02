import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { hash } from "./next-server-preminify.mjs";
import nextServerReview from "./next-server-review.json" with { type: "json" };

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  return value;
}

export const resolutionEvidenceHash = (evidence) => hash(JSON.stringify(canonical(evidence)));
const bundlePath = "node_modules/next/dist/compiled/next-server";
const noticesPath = "THIRD-PARTY-NOTICES/q10/notices";

export function nextServerConditionFindings(report, candidate, tarSha256, review = nextServerReview) {
  const attribution = report.attributionEvidence;
  const external = report.nextServerExternals;
  const expected = review.tarConditions;
  const bundle = review.bundles[bundlePath];
  const digests = attribution?.sha256 ?? {};
  const matchedFiles = Object.entries(bundle.files).every(([name, sha]) => digests[bundlePath + "/" + name] === sha);
  const matchedNotices = Object.entries(bundle.notices)
    .every(([name, sha]) => digests[noticesPath + "/" + name] === sha);
  const issues = [];
  if (report.candidateSha !== candidate || report.runtimeTarSha256 !== tarSha256) issues.push("candidate-tar-binding");
  if (attribution?.byteMatches?.nextServerBundles !== true || attribution?.byteMatches?.nextServerNotices !== true
    || !matchedFiles || !matchedNotices || digests["node_modules/next/package.json"] !== review.requiredNextManifestSha256) {
    issues.push("bundle-bytes-notices-or-next-manifest");
  }
  if (attribution?.configuration?.customCacheHandlers !== expected.configuration.customCacheHandlers
    || attribution?.configuration?.optimizeCss !== expected.configuration.optimizeCss) issues.push("dynamic-import-configuration");
  if (external?.status !== "passed" || !external.evidence
    || resolutionEvidenceHash(external.evidence) !== expected.literalResolutionEvidenceSha256) issues.push("literal-externals-or-owners");
  return issues;
}

async function run() {
  const [candidate, tar, report, ...extra] = process.argv.slice(2);
  assert.ok(/^[\da-f]{40}$/u.test(candidate) && tar && report && !extra.length, "Usage: <candidate SHA> <runtime.tar> <release-report.json>");
  const sha = createHash("sha256");
  for await (const chunk of createReadStream(tar)) sha.update(chunk);
  const tarSha256 = sha.digest("hex");
  const findings = nextServerConditionFindings(JSON.parse(readFileSync(report)), candidate, tarSha256);
  console.log(JSON.stringify({ candidateSha: candidate, tarSha256, findings }, null, 2));
  if (findings.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await run();

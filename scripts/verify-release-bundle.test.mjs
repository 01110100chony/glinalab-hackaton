import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyReleaseBundle } from "./verify-release-bundle.mjs";

test("only promotes the verified Linux bytes for the exact candidate SHA", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "lapllace-q10-verify-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const runtime = join(directory, "runtime.tar");
  const reportPath = join(directory, "release-report.json");
  const original = Buffer.from("fixture runtime artifact");
  const candidate = "a".repeat(40);
  const runtimeTarSha256 = createHash("sha256").update(original).digest("hex");
  const inventorySha256 = "b".repeat(64);
  const report = {
    candidateSha: candidate, target: "linux/x64", eligible: true, runtimeTarSha256,
    phases: { source: "passed", lockfile: "passed", materialize: "passed", install: "passed", build: "passed",
      stage: "passed", archive: "passed", physical: "passed", smoke: "passed", memory: "passed" },
    physical: { findings: {}, fonts: 0, inventorySha256, contentSha256: "c".repeat(64) },
    memory: { limitBytes: 536870912, peakBytes: 92274688, oomKills: 0 },
  };
  await writeFile(runtime, original);
  await writeFile(reportPath, JSON.stringify(report));
  assert.deepEqual(await verifyReleaseBundle(candidate, reportPath, runtime), { candidate, runtimeTarSha256, inventorySha256 });
  await assert.rejects(verifyReleaseBundle("d".repeat(40), reportPath, runtime), /não aprova/);
  await writeFile(runtime, "different bytes");
  await assert.rejects(verifyReleaseBundle(candidate, reportPath, runtime), /SHA-256 do tar/);

  await writeFile(runtime, original);
  await writeFile(reportPath, JSON.stringify({ ...report, phases: { ...report.phases, physical: "failed" } }));
  await assert.rejects(verifyReleaseBundle(candidate, reportPath, runtime), /não aprova/);
  await writeFile(reportPath, JSON.stringify({ ...report, physical: { ...report.physical, findings: { attribution: 1 } } }));
  await assert.rejects(verifyReleaseBundle(candidate, reportPath, runtime), /evidência física/);
});

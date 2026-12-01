import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";

const phases = ["source", "lockfile", "materialize", "install", "build", "stage", "archive", "physical", "smoke", "memory"];
const sha256 = /^[0-9a-f]{64}$/u;
const memoryLimit = 512 * 1024 * 1024;

export async function verifyReleaseBundle(candidate, reportPath, runtimePath) {
  const report = JSON.parse(await readFile(reportPath, "utf8"));
  if (!/^[0-9a-f]{40}$/u.test(candidate) || report.candidateSha !== candidate || report.target !== "linux/x64" ||
      report.eligible !== true || !phases.every((phase) => report.phases?.[phase] === "passed")) {
    throw new Error("O relatório Q10 não aprova este candidato Linux x64.");
  }
  const { physical, memory, runtimeTarSha256 } = report;
  if (!physical?.findings || Object.keys(physical.findings).length !== 0 || physical.fonts !== 0 ||
      !sha256.test(physical.inventorySha256) || !sha256.test(physical.contentSha256) ||
      memory?.limitBytes !== memoryLimit || !Number.isSafeInteger(memory.peakBytes) ||
      memory.peakBytes <= 0 || memory.peakBytes > memoryLimit || memory.oomKills !== 0 ||
      !sha256.test(runtimeTarSha256)) {
    throw new Error("O relatório Q10 não contém evidência física e de memória suficiente.");
  }

  const hash = createHash("sha256");
  for await (const chunk of createReadStream(runtimePath)) hash.update(chunk);
  if (hash.digest("hex") !== runtimeTarSha256) throw new Error("O SHA-256 do tar difere do relatório Q10.");
  return { candidate, runtimeTarSha256, inventorySha256: physical.inventorySha256 };
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 5) {
      throw new Error("Uso: node scripts/verify-release-bundle.mjs <SHA completo> <release-report.json> <runtime.tar>");
    }
    console.log(JSON.stringify(await verifyReleaseBundle(...process.argv.slice(2))));
  } catch (error) {
    console.error(error.code ? "Arquivo do candidato Q10 indisponível." : error.message);
    process.exitCode = 1;
  }
}

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { isDemoAction, isDemoSessionRequest, isPolicyConfig } from "@lapllace/contracts-api/validation";

const root = new URL("../", import.meta.url);
const original = new URL("LapLlace_Execucao_v2/execucao/", root);
const samples = ["policy-v1.json", "policy-v2.json", "economic_scenarios.json", "policy_comparison_cases.json"];
for (const sample of samples) {
  const [copy, source] = await Promise.all([
    readFile(new URL("fixtures/" + sample, root)),
    readFile(new URL("fixtures/" + sample, original)),
  ]);
  const fixture = JSON.parse(copy);
  assert.deepEqual(fixture, JSON.parse(source), "Fixture v1 differs from source: " + sample);
  if (sample.startsWith("policy-v")) assert.ok(isPolicyConfig(fixture), sample);
}
const [policy, sourcePolicy] = await Promise.all([
  readFile(new URL("packages/contracts-api/schemas/policy.schema.json", root)),
  readFile(new URL("schemas/policy.schema.json", original)),
]);
assert.deepEqual(JSON.parse(policy), JSON.parse(sourcePolicy), "Policy schema v1 differs from source");

const transfer = JSON.parse(await readFile(new URL("fixtures/demo-transfer.json", root), "utf8"));
assert.ok(isDemoSessionRequest(transfer.session));
assert.equal(transfer.actions.length, 2);
assert.ok(transfer.actions.every(isDemoAction));
console.log("OK requisições sintéticas: sessão e dois destinatários da transferência.");

const result = spawnSync(process.env.PYTHON ?? "python", [fileURLToPath(new URL("scripts/check_spec.py", original))], {
  stdio: "inherit",
  env: { ...process.env, PYTHONUTF8: "1" },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

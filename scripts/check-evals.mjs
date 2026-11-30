import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isDecisionRequest } from "@lapllace/contracts-api/validation";

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--split" || args[1] !== "dev")) {
  throw new Error("Este comando valida apenas o split dev. Holdout depende de AI12, revisão e freeze.");
}
const source = new URL("../LapLlace_Execucao_v2/execucao/evals/dev.jsonl", import.meta.url);
const rows = (await readFile(source, "utf8")).trim().split(/\r?\n/u).map((line) => JSON.parse(line));
assert.equal(rows.length, 36, "expected 36 dev cases");
assert.equal(new Set(rows.map(({ id }) => id)).size, 36, "duplicate dev ID");
assert.equal(new Set(rows.map(({ family }) => family)).size, 36, "duplicate dev family");

const categories = new Map();
for (const row of rows) {
  assert.equal(row.split, "dev");
  assert.equal(row.execution_status, "not_run");
  assert.equal(row.provisional_label.status, "needs_review");
  assert.equal(row.provisional_label.human_review_required, true);
  assert.equal(row.provisional_label.authoritative, false);
  assert.ok(isDecisionRequest({
    schema_version: "lapllace-advisory-v1",
    request_id: row.id,
    candidate_policy_hash: "",
    question_set_version: "",
    input: row.input,
  }), "invalid semantic input");
  categories.set(row.category, (categories.get(row.category) ?? 0) + 1);
}
assert.deepEqual([...categories.values()], [6, 6, 6, 6, 6, 6]);
console.log("Estrutura dev: 36 casos. Modo estrutural; nenhuma inferência ou leitura de holdout.");

import assert from "node:assert/strict";
import { test } from "node:test";
import { isDecisionRequest, isDecisionResult } from "@lapllace/contracts-api/validation";

test("provider wire schema excludes control and eval labels", () => {
  const request = {
    schema_version: "lapllace-advisory-v1",
    request_id: "synthetic",
    input: { clause_text: "Exemplo", candidate_behavior: "Exemplo", candidate_parameters: {}, context: "Fixture" },
    candidate_policy_hash: "synthetic",
    question_set_version: "1",
  };
  assert.ok(isDecisionRequest(request));
  assert.ok(!isDecisionRequest({ ...request, expected_route: "clarify" }));
  assert.ok(!isDecisionRequest({ ...request, input: { ...request.input, rationale: "fixture" } }));
});

test("requires human review and rejects extra abilities and invalid probabilities", () => {
  const result = {
    status: "disabled", route: null, human_review_required: true, probabilities: {}, provider_confidence: null,
    provenance: {
      provider: "fixture", requested_model: "fixture", returned_model: null, model_version: null,
      deployment: null, question_set_version: "1", input_hash: "fixture", prompt_hash: "fixture",
      source_mode: "replay", latency_ms: 0, observed_usage: {},
    },
  };
  assert.ok(isDecisionResult(result));
  assert.ok(!isDecisionResult({ ...result, activatePolicy: true }));
  assert.ok(!isDecisionResult({ ...result, human_review_required: false }));
  assert.ok(!isDecisionResult({ ...result, probabilities: { no_flag: 1.2 } }));
});

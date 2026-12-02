import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { REVIEW_ROUTES } from "@lapllace/contracts-api";
import { createLocalPolicyIntentAnalyzer, createPolicyIntentAnalyzer, openPolicyIntent, reviewedPolicyImpactInput, reviewPolicyIntent } from "../../packages/decision/policy-review.ts";
import { createDecisionProvider, createPolicyChangeProvider } from "../../packages/decision/providers.ts";

const baseline = { formatVersion: "1", eur: { capBps: "2500", lockDurationSeconds: "0" },
  usd: { capBps: "2500", lockDurationSeconds: "0" }, pairsMask: "1632" };
const text = "No cenário fictício, reduza o teto de EURf para 12,5%, fixe a carência de USDf em 2 dias e bloqueie 1 → 2.";
const signal = new AbortController().signal;
const witnesses = [{ offerId: "1", proposalId: "3" }];
const operation = { asset: null, value: null, unit: null, from: null, to: null, allowed: null };
const cap = { ...operation, kind: "concentration", asset: "EURf", value: "12,5", unit: "percent" };
const lock = { ...operation, kind: "lockup", asset: "USDf", value: "2", unit: "days" };
const direction = { ...operation, kind: "jurisdiction", from: "1", to: "2", allowed: false };
const changes = [cap, lock, direction];
const jet = { type: "choice", choice: "no_flag", confidence: 0.78,
  probabilities: Object.fromEntries(REVIEW_ROUTES.map((route) => [route, route === "no_flag" ? 0.8 : 0.05])) };
const generated = (operations: unknown) => ({ choices: [{ finish_reason: "stop", message: {
  content: JSON.stringify({ changes: operations }),
} }], usage: { total_tokens: 24 } });

test("typed Portuguese intent normalizes multiple fields and directs only one assessor", async () => {
  let generatorCalls = 0;
  let assessorCalls = 0;
  const analyze = createLocalPolicyIntentAnalyzer({ model: "mock-azure", respond(body) {
    generatorCalls++;
    const request = body as { messages: { content: string }[]; response_format: { json_schema: { strict: boolean } } };
    assert.equal(request.response_format.json_schema.strict, true);
    assert.equal(JSON.parse(request.messages[1].content).clause_text, text);
    return generated(changes);
  } }, { provider: "typesafe-jev", model: "mock-jev", respond(body) {
    assessorCalls++;
    const request = body as { state: { clause_text: string; candidate_parameters: { proposed: unknown } } };
    assert.equal(request.state.clause_text, text);
    assert.deepEqual(request.state.candidate_parameters.proposed, { ...baseline, eur: { ...baseline.eur, capBps: "1250" },
      usd: { ...baseline.usd, lockDurationSeconds: "172800" }, pairsMask: "1568" });
    return { answers: { review_route: jet } };
  } });
  const analysis = await analyze(text, baseline, signal);
  assert.equal(analysis.version, "1");
  assert.match(analysis.analysisId, /^[0-9a-f-]{36}$/);
  assert.equal(analysis.stage, "analysis");
  assert.equal(analysis.humanReviewRequired, true);
  assert.deepEqual(analysis.alerts, []);
  assert.equal(analysis.assessment?.provenance.provider, "typesafe-jev");
  assert.equal(analysis.assessment?.route, "no_flag");
  assert.equal(analysis.generation?.provenance.source_mode, "replay");
  assert.equal(analysis.generation?.provenance.observed_usage.total_tokens, 24);
  assert.equal(generatorCalls, 1);
  assert.equal(assessorCalls, 1);
  assert.ok(analysis.candidate);
  assert.equal(analysis.generatedFingerprint, analysis.candidate.fingerprint);
  assert.equal(analysis.assessedFingerprint, analysis.candidate.fingerprint);
  assert.deepEqual(analysis.candidate.diff, [{ field: "eur.capBps", before: "2500", after: "1250" },
    { field: "usd.lockDurationSeconds", before: "0", after: "172800" }, { field: "pairsMask", before: "1632", after: "1568" }]);
  assert.deepEqual(analysis.candidate.directions, [{ from: "1", to: "2", before: true, after: false }]);
  assert.doesNotMatch(JSON.stringify(analysis), /cenário fictício|fixture-only|tool_calls/);
  assert.throws(() => reviewedPolicyImpactInput(analysis as never, "compare", witnesses));

  const edited = { ...analysis.candidate.config, eur: { ...analysis.candidate.config.eur, capBps: "1300" } };
  const review = reviewPolicyIntent(analysis, edited);
  assert.equal(review.analysisId, analysis.analysisId);
  assert.equal(review.revision, 1);
  assert.equal(review.candidate.source, "manual");
  assert.equal(review.candidate.diff[0]?.after, "1300");
  assert.deepEqual(review.alerts, [{ code: "GENERATION_NOT_FOR_EDIT" }, { code: "ASSESSMENT_NOT_FOR_EDIT" }]);
  assert.equal(review.assessedFingerprint, analysis.candidate.fingerprint);
  assert.deepEqual(reviewPolicyIntent(review, analysis.candidate.config).alerts, []);
  assert.deepEqual(reviewedPolicyImpactInput(review, "compare", witnesses), { candidateConfig: edited, cases: witnesses });
  assert.equal(assessorCalls, 1);
});

test("missing fields, units, direction and incompatible operations prevent partial candidates", async () => {
  const cases = [
    [{ ...lock, unit: null }, "MISSING_UNIT"],
    [{ kind: "lockup" }, "MISSING_FIELD"],
    [{ ...direction, to: null }, "MISSING_FIELD"],
    [{ ...direction, from: "0" }, "INVALID_DIRECTION"],
    [{ ...cap, unit: "hours" }, "INVALID_UNIT_OR_VALUE"],
    [{ ...lock, value: "18446744073709551615" }, "INVALID_UNIT_OR_VALUE"],
    [{ ...cap, value: "10" }, "CONFLICTING_CHANGE"],
    [{ ...operation, kind: "unsupported" }, "INCOMPATIBLE_OPERATION"],
  ] as const;
  for (const [invalid, code] of cases) {
    const analyze = createLocalPolicyIntentAnalyzer({ model: "mock", respond: () => generated([cap, invalid]) },
      { model: "mock", provider: "typesafe-jev", respond: () => assert.fail("unexpected assessment") });
    const analysis = await analyze(text, baseline, signal);
    assert.equal(analysis.candidate, null);
    assert.deepEqual(analysis.alerts, [{ code, operation: 2 }]);
    assert.equal(analysis.assessment, null);
  }
});

test("blocked providers leave manual v1 review available and Luna can supply the sole semantic signal", async () => {
  const blocked = createLocalPolicyIntentAnalyzer({ model: "blocked" }, { model: "luna", provider: "azure-openai-luna" });
  const result = await blocked(text, baseline, signal);
  assert.equal(result.candidate, null);
  assert.deepEqual(result.alerts, [{ code: "GENERATION_UNAVAILABLE" }]);
  const edited = { ...baseline, eur: { ...baseline.eur, capBps: "1300" } };
  assert.throws(() => reviewPolicyIntent(result, { ...edited, pairsMask: "1" }));
  assert.equal(reviewPolicyIntent(result, edited).analysisId, result.analysisId);
  const manual = reviewPolicyIntent(openPolicyIntent(baseline), edited);
  assert.equal(manual.generation, null);
  assert.equal(manual.assessment, null);
  assert.deepEqual(reviewedPolicyImpactInput(manual, "compare", witnesses), { candidateConfig: edited, cases: witnesses });

  const generator = { model: "mock", respond: () => generated(changes) };
  const noAssessor = createLocalPolicyIntentAnalyzer(generator, { model: "blocked", provider: "azure-openai-luna" });
  const unassessed = await noAssessor(text, baseline, signal);
  assert.ok(unassessed.candidate);
  assert.equal(unassessed.assessment?.status, "disabled");
  assert.deepEqual(unassessed.alerts, [{ code: "ASSESSMENT_UNAVAILABLE" }]);
  assert.equal(unassessed.humanReviewRequired, true);

  const lunar = createLocalPolicyIntentAnalyzer(generator, { model: "luna", provider: "azure-openai-luna", respond(body) {
    assert.ok("questions" in (body as object));
    return { answers: [{ type: "choice", name: "review_route", choice: "clarify", confidence: 0.7,
      probabilities: REVIEW_ROUTES.map((value) => ({ value, probability: value === "clarify" ? 0.8 : 0.05 })) }] };
  } });
  const ambiguous = await lunar(text, baseline, signal);
  assert.equal(ambiguous.assessment?.provenance.provider, "azure-openai-luna");
  assert.equal(ambiguous.assessment?.route, "clarify");
  assert.deepEqual(ambiguous.alerts, [{ code: "SEMANTIC_FLAG" }]);
});

test("operator ports preserve measured adapter provenance and bind it to the reviewed candidate", async () => {
  let generations = 0;
  let assessments = 0;
  const generator = createPolicyChangeProvider({ model: "gpt-6-luna", resourceOrigin: "https://fixture.openai.azure.com", access: {
    mode: "live", key: "fixture-only", transport: async (url) => {
      generations++;
      assert.equal(url.pathname, "/openai/v1/chat/completions");
      await delay(12);
      return Response.json({ ...generated(changes), model: "gpt-6-luna" });
    },
  } });
  const assessor = createDecisionProvider("azure-microsoft-decision", { model: "Decision-1.1", resourceOrigin: "https://fixture.services.ai.azure.com", access: {
    mode: "live", key: "fixture-only", transport: async (url) => {
      assessments++;
      assert.equal(url.pathname, "/providers/microsoft/v1/systemone");
      await delay(12);
      return Response.json({ model: "Decision-1.1", answers: { review_route: jet } });
    },
  } });
  const analyze = createPolicyIntentAnalyzer({ generator, assessor });
  const analysis = await analyze(text, baseline, signal);
  assert.ok(analysis.candidate);
  assert.ok(analysis.generation);
  assert.ok(analysis.assessment);
  assert.equal(generations, 1);
  assert.equal(assessments, 1);
  assert.equal(analysis.generation.provenance.source_mode, "live");
  assert.equal(analysis.assessment.provenance.source_mode, "live");
  assert.ok(analysis.generation.provenance.latency_ms > 0);
  assert.ok(analysis.assessment.provenance.latency_ms > 0);
  assert.equal(analysis.generation.provenance.returned_model, "gpt-6-luna");
  assert.equal(analysis.assessment.provenance.returned_model, "Decision-1.1");
  const review = reviewPolicyIntent(analysis, analysis.candidate.config);
  assert.equal(review.candidate.source, "suggested");
  assert.equal(review.generatedFingerprint, review.candidate.fingerprint);
  assert.equal(review.assessedFingerprint, review.candidate.fingerprint);
  assert.deepEqual(review.generation, analysis.generation);
  assert.deepEqual(review.assessment, analysis.assessment);
  assert.equal(assessments, 1);
  assert.deepEqual(reviewedPolicyImpactInput(review, "compare", witnesses), { candidateConfig: analysis.candidate.config, cases: witnesses });
});

test("an injected provider exception leaves a manual revision without raw diagnostics", async () => {
  const analyze = createPolicyIntentAnalyzer({ generator: { async extract() { throw new Error("raw transcript"); } },
    assessor: { async assess() { return assert.fail("assessment must not run"); } } });
  const analysis = await analyze(text, baseline, signal);
  assert.equal(analysis.generation, null);
  assert.equal(analysis.candidate, null);
  assert.deepEqual(analysis.alerts, [{ code: "GENERATION_UNAVAILABLE" }]);
  assert.doesNotMatch(JSON.stringify(analysis), /raw transcript|cenário fictício/);
  assert.deepEqual(reviewedPolicyImpactInput(reviewPolicyIntent(analysis, baseline), "compare", witnesses),
    { candidateConfig: baseline, cases: witnesses });
});

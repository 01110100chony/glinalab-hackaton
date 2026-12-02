import assert from "node:assert/strict";
import { test } from "node:test";
import { REVIEW_ROUTES } from "@lapllace/contracts-api";
import type { DecisionRequest, ReviewRoute } from "@lapllace/contracts-api";
import { isDecisionResult } from "@lapllace/contracts-api/validation";
import { createPolicyIntentReplay, policyImpactInput } from "../../packages/decision/policy-intent.ts";
import { createDecisionProvider } from "../../packages/decision/providers.ts";
import { createMarketHttp } from "../../packages/server/src/market/market-http.ts";

const origin = "https://fixture.openai.azure.com";
const base = { formatVersion: "1", eur: { capBps: "2500", lockDurationSeconds: "0" },
  usd: { capBps: "2500", lockDurationSeconds: "0" }, pairsMask: "1632" };
const candidate = { ...base, eur: { ...base.eur, capBps: "1000" } };
const signal = new AbortController().signal;
const key = "fixture-key";
const choice = (route: ReviewRoute) => ({ type: "choice", choice: route, confidence: 0.72,
  probabilities: Object.fromEntries(REVIEW_ROUTES.map((value) => [value, value === route ? 0.8 : 0.05])) });
const lunaChoice = (route: ReviewRoute) => ({ ...choice(route), name: "review_route",
  probabilities: Object.entries(choice(route).probabilities).map(([value, probability]) => ({ value, probability })) });

function mocks(generated: unknown = candidate, route: ReviewRoute = "no_flag") {
  const seen: string[] = [];
  const replay = createPolicyIntentReplay({
    generator: { model: "azure-generator", resourceOrigin: origin, access: { key, transport: async (url, init) => {
      seen.push(url.pathname);
      const body = JSON.parse(String(init.body));
      assert.equal(body.response_format.json_schema.name, "policy_config_v1");
      assert.equal(body.response_format.json_schema.strict, true);
      assert.deepEqual(JSON.parse(body.messages[1].content).candidate_parameters, base);
      assert.equal(body.tools, undefined);
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(generated) } }],
        usage: { output_tokens: 7, raw: key } });
    } } },
    jev: { model: "jev-fixture", access: { key, transport: async (url, init) => {
      seen.push(url.pathname);
      assert.deepEqual(JSON.parse(String(init.body)).state.candidate_parameters, generated);
      return Response.json({ answers: { review_route: choice(route) } });
    } } },
    luna: { model: "luna-fixture", resourceOrigin: origin, access: { key, transport: async (url, init) => {
      seen.push(url.pathname);
      assert.deepEqual(JSON.parse(JSON.parse(String(init.body)).input).candidate_parameters, generated);
      return Response.json({ answers: [lunaChoice("no_flag")] });
    } } },
  });
  return { replay, seen };
}

test("synthetic replay drafts a constrained diff and hands only the reviewed config and human witnesses to P11", async () => {
  const { replay, seen } = mocks();
  const result = await replay("eur-cap-10", base, signal);
  assert.equal(result.status, "needs_review");
  assert.equal(result.human_review_required, true);
  assert.ok(result.draft);
  assert.deepEqual(result.draft.diff, [{ field: "eur.capBps", before: "2500", after: "1000" }]);
  assert.deepEqual(result.draft.assessments.map((decision) => [decision.provenance.provider, decision.route]),
    [["typesafe-jev", "no_flag"], ["azure-openai-luna", "no_flag"]]);
  assert.equal(result.generation.source_mode, "replay");
  assert.deepEqual(result.generation.observed_usage, { output_tokens: 7 });
  const cases = [{ offerId: "1", proposalId: "2" }];
  assert.deepEqual(seen, ["/openai/v1/chat/completions", "/v1/systemone", "/openai/v1/decisions"]);
  assert.deepEqual(policyImpactInput(result.draft.candidateConfig, cases), { candidateConfig: candidate, cases });
  assert.throws(() => policyImpactInput(candidate, [{ offerId: "1", proposalId: "01" }]));
  const unexpectedWitness = { ...cases[0], target: "extra" };
  assert.throws(() => policyImpactInput(candidate, [unexpectedWitness]));
  assert.doesNotMatch(JSON.stringify(result), /fixture-key|clause_text|messages|activate/);
});

test("explicit review hands the draft to the existing P11 handler under its current lease", async () => {
  const { replay } = mocks();
  const generated = await replay("eur-cap-10", base, signal);
  assert.ok(generated.draft);
  const cases = [{ offerId: "3", proposalId: "4" }];
  const payload = policyImpactInput(generated.draft.candidateConfig, cases);
  const token = "a".repeat(43);
  type Runtime = NonNullable<Parameters<typeof createMarketHttp>[0]>["runtime"];
  let observations = 0;
  const hash = `0x${"1".repeat(64)}` as const;
  const runtime: Pick<Runtime, "authorize" | "policyImpact"> = {
    authorize: (capability) => capability === token ? "seller" : null,
    async policyImpact(capability, config, witnesses) {
      observations++;
      assert.equal(capability, token);
      assert.deepEqual(config, candidate);
      assert.deepEqual(witnesses, cases);
      return { ok: true, origin: "eth_call", chainId: "31337", candidateHash: hash,
        snapshot: { blockNumber: "1", blockHash: hash, blockTimestamp: "100", manifestHash: hash },
        policyRef: { configHash: hash, activationEpoch: "1" }, cases: [], affectedOfferIds: [], reconsentOfferIds: [] };
    },
  };
  const http = createMarketHttp({ runtime: runtime as Runtime, cursorKey: Buffer.alloc(32) });
  const review = (cookie?: string) => http.policyImpact(new Request("https://fixture.invalid/api/policy-impact", {
    method: "POST", body: JSON.stringify(payload), headers: cookie ? { cookie } : undefined,
  }));
  assert.equal((await review()).status, 401);
  assert.equal(observations, 0);
  const result = await review("lapllace_market=" + token);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.equal(result.headers.get("set-cookie"), null);
  assert.equal((await result.json()).humanReviewRequired, true);
  assert.equal(observations, 1);
});

test("ambiguous units and semantic flags require clarification while invalid proposals stop before assessment", async () => {
  const ambiguity = mocks({ ...base, eur: { ...base.eur, lockDurationSeconds: "30" } }, "clarify");
  const draft = await ambiguity.replay("eur-lock-ambiguous", base, signal);
  assert.equal(draft.status, "needs_clarification");
  assert.equal(draft.draft?.assessments[0]?.route, "clarify");
  assert.equal((await mocks(candidate, "review_policy").replay("eur-cap-10", base, signal)).status, "needs_clarification");
  for (const config of [{ ...candidate, activate: true }, { ...candidate, pairsMask: "1" },
    { ...candidate, usd: { ...base.usd, capBps: "999" } }, { ...candidate, eur: { ...candidate.eur, capBps: "10" } }]) {
    const { replay, seen } = mocks(config);
    const invalid = await replay("eur-cap-10", base, signal);
    assert.equal(invalid.status, "invalid_response");
    assert.equal(invalid.draft, null);
    assert.equal(seen.length, 1);
  }
  const { replay, seen } = mocks();
  await assert.rejects(replay("eur-cap-10", { ...base, formatVersion: "2" }, signal));
  assert.deepEqual(seen, []);
  const disabled = createPolicyIntentReplay({ generator: { model: "fixture" }, jev: { model: "fixture" } });
  assert.equal((await disabled("eur-cap-10", base, signal)).status, "disabled");
});

test("Luna uses the documented REST Decisions wire and maps refusals and malformed distributions", async () => {
  let answer: unknown = lunaChoice("clarify");
  const request: DecisionRequest = { schema_version: "lapllace-advisory-v1", request_id: "luna-mock",
    candidate_policy_hash: "synthetic", question_set_version: "1", input: {
      clause_text: "Carência fictícia sem unidade", candidate_behavior: "30 segundos", candidate_parameters: {}, context: "fixture",
    } };
  const adapter = createDecisionProvider("azure-openai-luna", { model: "luna-deployment", resourceOrigin: origin, access: {
    mode: "replay", key, transport: async (url, init) => {
      assert.equal(url.href, origin + "/openai/v1/decisions");
      assert.equal(new Headers(init.headers).get("api-key"), key);
      const body = JSON.parse(String(init.body));
      assert.deepEqual(Object.keys(body).sort(), ["input", "model", "questions"]);
      assert.deepEqual(JSON.parse(body.input), request.input);
      assert.deepEqual(body.questions[0].choices.map((item: { value: string }) => item.value).sort(), [...REVIEW_ROUTES].sort());
      return Response.json({ model: "gpt-6-luna", answers: [answer] });
    },
  } });
  const assessed = await adapter.assess(request, signal);
  assert.ok(isDecisionResult(assessed));
  assert.equal(assessed.route, "clarify");
  assert.equal(assessed.probabilities.clarify, 0.8);
  answer = { type: "refusal", name: "review_route", reason: "fixture" };
  assert.equal((await adapter.assess(request, signal)).status, "refused");
  answer = { ...lunaChoice("clarify"), name: "other" };
  assert.equal((await adapter.assess(request, signal)).status, "invalid_response");
  answer = { ...lunaChoice("clarify"), probabilities: Array(5).fill({ value: "clarify", probability: 0.2 }) };
  assert.equal((await adapter.assess(request, signal)).status, "invalid_response");
});

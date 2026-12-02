import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isDecisionResult } from "@lapllace/contracts-api/validation";
import type { DecisionRequest } from "@lapllace/contracts-api";
import { createCaseSuggestionProvider, createDecisionProvider, createFoundryPolicyChangeProvider } from "../../packages/decision/providers.ts";

const dev = readFileSync(new URL("../../LapLlace_Execucao_v2/execucao/evals/dev.jsonl", import.meta.url), "utf8")
  .trim().split(/\r?\n/).map((line) => JSON.parse(line) as { input: DecisionRequest["input"] });
const route = { type: "choice", choice: "clarify", confidence: 0.8,
  probabilities: { no_flag: 0.05, clarify: 0.8, review_policy: 0.05, adversarial: 0.05, out_of_scope: 0.05 } };
const request = {
  schema_version: "lapllace-advisory-v1", request_id: "local-dev-1", input: dev[0].input,
  candidate_policy_hash: "local-fixture", question_set_version: "1",
} as const;
const signal = new AbortController().signal;
const key = "stub-key";
const agentEndpoint = "https://fixture.services.ai.azure.com/api/projects/test/agents/test-agent/endpoint/protocols/openai/responses";

test("Foundry uses the agent Responses endpoint and an Entra token for a structured draft", async () => {
  const changes = { changes: [{ kind: "concentration", asset: "EURf", value: "10", unit: "percent",
    from: null, to: null, allowed: null }] };
  const generator = createFoundryPolicyChangeProvider({
    model: "gpt-6-luna", agentEndpoint, access: { mode: "replay", token: "fixture-token", transport: async (url, init) => {
      assert.equal(url.href, agentEndpoint + "?api-version=v1");
      const headers = new Headers(init.headers);
      assert.equal(headers.get("authorization"), "Bearer fixture-token");
      assert.equal(headers.has("api-key"), false);
      assert.equal(init.redirect, "error");
      const body = JSON.parse(String(init.body));
      assert.equal(body.store, false);
      assert.equal(body.tool_choice, "none");
      assert.equal(body.max_output_tokens, 512);
      assert.equal(body.text, undefined);
      assert.equal(body.model, undefined);
      assert.equal(body.instructions, undefined);
      assert.equal(body.input[0].role, "user");
      const input = JSON.parse(body.input[0].content);
      assert.match(input.task, /mudanças explícitas/);
      assert.deepEqual(input.response_schema.required, ["changes"]);
      assert.equal(input.response_schema.additionalProperties, false);
      assert.deepEqual(input.data, request.input);
      return Response.json({
        status: "completed", model: "gpt-6-luna", usage: { input_tokens: 32 },
        output: [{ type: "reasoning", summary: [] }, { type: "message", role: "assistant",
          content: [{ type: "output_text", text: JSON.stringify(changes) }] }],
      });
    } },
  });
  const result = await generator.extract(request, signal);
  assert.equal(result.status, "needs_review");
  assert.deepEqual(result.value, changes);
  assert.equal(result.provenance.provider, "azure-foundry-agent-policy-draft");
  assert.equal(result.provenance.returned_model, "gpt-6-luna");
  assert.equal(result.provenance.observed_usage.input_tokens, 32);
});

test("Foundry rejects tool output and unapproved endpoint shapes and keeps the manual fallback", async () => {
  const access = { mode: "replay" as const, token: "fixture-token", transport: async () =>
    Response.json({ status: "completed", output: [{ type: "function_call" }] }) };
  const agent = createFoundryPolicyChangeProvider({ model: "gpt-6-luna", agentEndpoint, access });
  const result = await agent.extract(request, signal);
  assert.equal(result.status, "invalid_response");
  assert.equal(result.value, null);
  const offline = createFoundryPolicyChangeProvider({ model: "gpt-6-luna", agentEndpoint });
  assert.equal((await offline.extract(request, signal)).status, "disabled");
  assert.throws(() => createFoundryPolicyChangeProvider({
    model: "gpt-6-luna", agentEndpoint: agentEndpoint + "?api-version=v1&redirect=test", access,
  }), /Invalid Foundry agent endpoint/);
});

test("adapters classify only dev input through the configured provider wire", async () => {
  for (const [provider, url, authorization] of [
    ["typesafe-jev", "https://api.typesafe.ai/v1/systemone", "authorization"],
    ["jev-ai-gateway", "https://jev-ai.org/api/v1/systemone/", "authorization"],
    ["azure-microsoft-decision", "https://fixture.services.ai.azure.com/providers/microsoft/v1/systemone", "api-key"],
  ] as const) {
    let calls = 0;
    const adapter = createDecisionProvider(provider, {
      model: "test-deployment", resourceOrigin: "https://fixture.services.ai.azure.com",
      access: { mode: "replay", key, transport: async (endpoint, init) => {
        const sent = JSON.parse(String(init.body));
        assert.deepEqual(sent.state, dev[calls++].input);
        assert.deepEqual(Object.keys(sent).sort(), ["model", "questions", "state"]);
        assert.equal(sent.questions.review_route.type, "choice");
        assert.equal(endpoint.href, url);
        assert.equal(init.redirect, "error");
        assert.equal(new Headers(init.headers).get(authorization), authorization === "api-key" ? key : "Bearer " + key);
        return Response.json({ answers: { review_route: route }, model: "fixture-returned", usage: { total_tokens: 12, credential: key } });
      } },
    });
    for (const { input } of dev) {
      const result = await adapter.assess({ ...request, input }, signal);
      assert.ok(isDecisionResult(result));
      assert.equal(result.route, "clarify");
      assert.equal(result.status, "assessed");
      assert.equal(result.human_review_required, true);
      assert.equal(result.provenance.source_mode, "replay");
      assert.equal(result.provenance.model_version, null);
      assert.deepEqual(result.provenance.observed_usage, { total_tokens: 12 });
    }
    assert.equal(calls, 36);
  }
});

test("decision default is disabled and transport failures, refusals and invalid output fail closed", async () => {
  assert.equal((await createDecisionProvider("typesafe-jev", { model: "fixture" }).assess(request, signal)).status, "disabled");
  for (const [response, status] of [
    [() => new Response(null, { status: 409 }), "unavailable"],
    [() => Response.json({ answers: { review_route: { refusal: "Model declined" } } }), "refused"],
    [() => Response.json({ answers: { review_route: { ...route, probabilities: { ...route.probabilities, no_flag: 1.2 } } } }), "invalid_response"],
    [() => new Response("x".repeat(65600)), "invalid_response"],
  ] as const) {
    let calls = 0;
    const adapter = createDecisionProvider("jev-ai-gateway", { model: "fixture", access: {
      mode: "replay", key, transport: async () => { calls++; return response(); },
    } });
    const result = await adapter.assess(request, signal);
    assert.equal(result.status, status);
    assert.equal(result.route, null);
    assert.equal((await adapter.assess(request, AbortSignal.abort())).status, "unavailable");
    assert.equal((await adapter.assess({ ...request, ...{ expected_route: "clarify" } }, signal)).status, "invalid_response");
    assert.equal(calls, 1);
  }
  assert.throws(() => createDecisionProvider("azure-microsoft-decision", {
    model: "fixture", resourceOrigin: "https://fixture.services.ai.azure.com.attacker.invalid",
    access: { mode: "replay", key, transport: async () => { throw new Error("Unreachable"); } },
  }), /Invalid advisory resource origin/);
});

test("Azure case suggestions use a separate strict schema and require human review", async () => {
  const suggestion = { rule_id: "LOCKUP", description: "Caso fictício", review_question: "Qual é o marco?" };
  let returned: unknown = { content: JSON.stringify(suggestion) };
  const adapter = createCaseSuggestionProvider({
    model: "fixture", resourceOrigin: "https://fixture.openai.azure.com",
    access: { mode: "replay", key, transport: async (endpoint, init) => {
      assert.equal(endpoint.pathname, "/openai/v1/chat/completions");
      const body = JSON.parse(String(init.body));
      assert.equal(body.response_format.json_schema.strict, true);
      assert.deepEqual(JSON.parse(body.messages[1].content), request.input);
      assert.equal(body.tools, undefined);
      return Response.json({ choices: [{ finish_reason: "stop", message: returned }] });
    } },
  });
  const result = await adapter.suggest(request, signal);
  assert.equal(result.status, "needs_review");
  assert.deepEqual(result.suggestion, suggestion);
  assert.equal(result.human_review_required, true);
  returned = { content: JSON.stringify({ ...suggestion, activate: true }) };
  assert.equal((await adapter.suggest(request, signal)).status, "invalid_response");
  returned = { refusal: "Declined" };
  assert.equal((await adapter.suggest(request, signal)).status, "refused");
});

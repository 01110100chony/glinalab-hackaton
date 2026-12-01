import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runSpike } from "../../packages/decision/run-spike.ts";

const config = {
  LAPLACE_SPIKE_JEV_PROVIDER: "jev-ai-gateway",
  LAPLACE_SPIKE_JEV_MODEL: "jev-fixture",
  LAPLACE_SPIKE_AZURE_DEPLOYMENT: "azure-fixture",
  LAPLACE_SPIKE_AZURE_ORIGIN: "https://fixture.services.ai.azure.com",
};
const neverSend = async () => assert.fail("Unexpected provider request");

async function approved(env = config) {
  const draft = await runSpike([], env, { transport: neverSend });
  assert.equal(draft.status, "validated");
  return { ...env, LAPLACE_SPIKE_APPROVAL_REF: "AI10-fixture-approval", LAPLACE_SPIKE_APPROVAL_PLAN_SHA256: draft.planSha256,
    LAPLACE_SPIKE_APPROVAL_UNTIL_UTC: new Date(Date.now() + 60_000).toISOString(),
    LAPLACE_SPIKE_APPROVED_MAX_REQUESTS: String(draft.plannedCalls),
    LAPLACE_SPIKE_JEV_KEY: "fixture-private-jev", LAPLACE_SPIKE_AZURE_KEY: "fixture-private-azure" };
}

test("spike defaults to validation without touching credentials or transport", async () => {
  const empty = await runSpike([], {}, { transport: neverSend });
  assert.equal(empty.status, "validated");
  assert.equal(empty.plannedCalls, 0);
  const env = new Proxy(config, { get(target, key, receiver) {
    assert.ok(!String(key).endsWith("_KEY"));
    return Reflect.get(target, key, receiver);
  } });
  const plan = await runSpike([], env, { transport: neverSend });
  assert.equal(plan.status, "validated");
  assert.deepEqual(plan.providers, ["jev-ai-gateway", "azure-microsoft-decision"]);
  assert.equal(plan.devId, "DEV-001");
  assert.match(plan.planSha256, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(plan).includes(config.LAPLACE_SPIKE_AZURE_ORIGIN));
  assert.deepEqual(await runSpike(["--live"], env, { transport: neverSend }), { status: "blocked", reason: "approval_required" });
});

test("spike rejects invalid targets, input selection, expired or altered approval, and missing credentials", async () => {
  const env = await approved();
  const cases = [
    [[], { ...config, LAPLACE_SPIKE_JEV_PROVIDER: "both" }, "invalid_target_config"],
    [[], { ...config, LAPLACE_SPIKE_AZURE_ORIGIN: "https://fixture.services.ai.azure.com.invalid" }, "invalid_target_config"],
    [["--live", "--input"], env, "invalid_arguments"],
    [["--live"], {}, "no_targets"],
    [["--live"], { ...env, LAPLACE_SPIKE_APPROVED_MAX_REQUESTS: "1" }, "approval_required"],
    [["--live"], { ...env, LAPLACE_SPIKE_APPROVAL_UNTIL_UTC: "2000-01-01T00:00:00.000Z" }, "approval_required"],
    [["--live"], { ...env, LAPLACE_SPIKE_AZURE_DEPLOYMENT: "different" }, "approval_required"],
    [["--live"], { ...env, LAPLACE_SPIKE_AZURE_KEY: "" }, "credentials_unavailable"],
    [["--live"], { ...env, LAPLACE_SPIKE_AZURE_KEY: env.LAPLACE_SPIKE_JEV_KEY }, "shared_credentials"],
  ] as const;
  for (const [args, candidate, reason] of cases) {
    assert.deepEqual(await runSpike(args, candidate, { transport: neverSend }), { status: "blocked", reason });
  }
});

test("approved spike makes one request per configured provider and sanitizes responses", async () => {
  const env = await approved();
  const firstRow = readFileSync(new URL("../../LapLlace_Execucao_v2/execucao/evals/dev.jsonl", import.meta.url), "utf8").split(/\r?\n/u)[0];
  const { input } = JSON.parse(firstRow);
  const endpoints: string[] = [];
  const reply = await runSpike(["--live"], env, { transport: async (endpoint, init) => {
    assert.ok(endpoint instanceof URL);
    endpoints.push(endpoint.href);
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "error");
    assert.deepEqual(JSON.parse(String(init?.body)).state, input);
    assert.deepEqual(Object.keys(JSON.parse(String(init?.body))).sort(), ["model", "questions", "state"]);
    const headers = new Headers(init?.headers);
    if (endpoint.hostname === "jev-ai.org") {
      assert.equal(headers.get("Authorization"), "Bearer " + env.LAPLACE_SPIKE_JEV_KEY);
      assert.equal(headers.has("api-key"), false);
      return Response.json({ model: "private-provider-response", usage: { total_tokens: 12, key: "private-provider-response" },
        answers: { review_route: { type: "choice", choice: "no_flag", probabilities: {
          no_flag: 1, clarify: 0, review_policy: 0, out_of_scope: 0, adversarial: 0,
        } } } });
    }
    assert.equal(headers.get("api-key"), env.LAPLACE_SPIKE_AZURE_KEY);
    assert.equal(headers.has("Authorization"), false);
    return new Response("private-provider-response", { status: 429 });
  } });
  assert.deepEqual(endpoints.sort(), ["https://fixture.services.ai.azure.com/providers/microsoft/v1/systemone", "https://jev-ai.org/api/v1/systemone/"]);
  assert.equal(reply.status, "completed");
  assert.deepEqual(reply.results.map(({ provider, status, observedUsage }) => ({ provider, status, observedUsage })), [
    { provider: "jev-ai-gateway", status: "assessed", observedUsage: { total_tokens: 12 } },
    { provider: "azure-microsoft-decision", status: "unavailable", observedUsage: {} },
  ]);
  const summary = JSON.stringify(reply);
  for (const value of [env.LAPLACE_SPIKE_JEV_KEY, env.LAPLACE_SPIKE_AZURE_KEY, env.LAPLACE_SPIKE_APPROVAL_REF,
    "private-provider-response", "fixture.services.ai.azure.com", input.clause_text, "probabilities"]) assert.ok(!summary.includes(value));
});

test("spike resolves a stalled request on cancellation without retry", async () => {
  const env = await approved();
  const controller = new AbortController();
  const calls: AbortSignal[] = [];
  const reply = await runSpike(["--live"], env, { signal: controller.signal, transport: async (_url, init) => {
    assert.ok(init?.signal);
    calls.push(init.signal);
    queueMicrotask(() => controller.abort());
    return new Promise<Response>(() => {});
  } });
  assert.equal(reply.status, "completed");
  assert.deepEqual(reply.results.map(({ status }) => status), ["unavailable", "unavailable"]);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((signal) => signal.aborted));
});

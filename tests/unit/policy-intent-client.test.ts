import assert from "node:assert/strict";
import test from "node:test";
import type { PolicyConfigJson } from "@lapllace/contracts-api";
import { ASSEMBLY_PRESETS } from "../../apps/web/src/components/assembly/assemblyPresets.ts";
import {
  describePolicyAlert,
  postPolicyIntentAnalyze,
  postPolicyIntentCompare,
  postPolicyIntentHistory,
  postPolicyIntentReview,
  samePolicyConfig,
} from "../../apps/web/src/components/policy/policyIntentClient.ts";

const BASE_POLICY: PolicyConfigJson = {
  formatVersion: "1",
  eur: { capBps: "2500", lockDurationSeconds: "604800" },
  usd: { capBps: "2500", lockDurationSeconds: "604800" },
  pairsMask: "1632",
};

const CANDIDATE_10: PolicyConfigJson = {
  formatVersion: "1",
  eur: { capBps: "1000", lockDurationSeconds: "604800" },
  usd: { capBps: "2500", lockDurationSeconds: "604800" },
  pairsMask: "1632",
};


test("ASSEMBLY_PRESETS define todas as 9 seções dentro do teto de 1800ms e 2-3 cursores desktop", () => {
  const expected = ["intro", "home", "transfer", "market", "activity", "policies", "reserve", "economics", "evidence"] as const;
  for (const section of expected) {
    const preset = ASSEMBLY_PRESETS[section];
    assert.ok(preset, `preset ausente para ${section}`);
    assert.equal(preset.section, section);
    assert.ok(preset.desktopAgents >= 2 && preset.desktopAgents <= 3, `${section} desktopAgents`);
    assert.ok(preset.mobileAgents >= 1 && preset.mobileAgents <= preset.desktopAgents, `${section} mobileAgents`);
    assert.ok(preset.maxAutoMs <= 1800, `${section} maxAutoMs <= 1800`);
    assert.ok(preset.targetDurationMs >= 900 && preset.targetDurationMs <= 1500, `${section} targetDurationMs`);
    assert.ok(preset.agents.length >= preset.desktopAgents);
  }
});

test("policyIntentClient executa analyze, review, compare e history sem vazar credencial", async () => {
  const seen: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, undefined);
    assert.equal(init?.credentials, "same-origin");
    seen.push(headers["X-Lapllace-Intent"]);
    const body = JSON.parse(String(init?.body)) as { action: string };
    const reference = {
      origin: "eth_call",
      chainId: "31337",
      snapshot: {
        blockNumber: "50",
        blockHash: `0x${"aa".repeat(32)}`,
        blockTimestamp: "1796016000",
        manifestHash: `0x${"bb".repeat(32)}`,
      },
      policyRef: { configHash: `0x${"cc".repeat(32)}`, activationEpoch: "1" },
    };

    if (body.action === "analyze") {
      return Response.json({
        schemaVersion: "1",
        reference,
        intent: {
          version: "1",
          analysisId: "11111111-1111-4111-8111-111111111111",
          revision: 0,
          baseline: BASE_POLICY,
          humanReviewRequired: true,
          stage: "analysis",
          generation: { status: "needs_review", provenance: { provider: "azure-openai-policy-draft", requested_model: "gpt-6-luna", returned_model: null, source_mode: "replay" } },
          assessment: { status: "assessed", route: "no_flag", provenance: { provider: "azure-microsoft-decision", requested_model: "Decision-1.1", returned_model: null, source_mode: "replay" } },
          candidate: { config: CANDIDATE_10, source: "suggested", fingerprint: "fp-1", diff: [], directions: [] },
          alerts: [],
        },
      });
    }
    if (body.action === "review") {
      return Response.json({
        schemaVersion: "1",
        reference,
        intent: {
          version: "1",
          analysisId: "11111111-1111-4111-8111-111111111111",
          revision: 1,
          baseline: BASE_POLICY,
          humanReviewRequired: true,
          stage: "reviewed",
          candidate: { config: CANDIDATE_10, source: "suggested", fingerprint: "fp-1", diff: [], directions: [] },
          alerts: [],
        },
      });
    }
    if (body.action === "compare") {
      return Response.json({
        ...reference,
        schemaVersion: "1",
        candidateHash: `0x${"dd".repeat(32)}`,
        humanReviewRequired: true,
        cases: [],
        affectedOfferIds: ["2"],
        reconsentOfferIds: ["1", "2"],
      });
    }
    return Response.json({ schemaVersion: "1", studies: [] });
  };

  const analyzed = await postPolicyIntentAnalyze("Reduzir EURf para 10%", fetcher);
  assert.equal(analyzed.ok, true);
  if (analyzed.ok) {
    assert.equal(analyzed.intent.stage, "analysis");
    assert.equal(samePolicyConfig(analyzed.intent.candidate!.config, CANDIDATE_10), true);
    assert.equal(samePolicyConfig(BASE_POLICY, CANDIDATE_10), false);
  }

  const reviewed = await postPolicyIntentReview(
    CANDIDATE_10,
    { analysisId: "11111111-1111-4111-8111-111111111111", revision: 0 },
    fetcher,
  );
  assert.equal(reviewed.ok, true);
  if (reviewed.ok) assert.equal(reviewed.intent.revision, 1);

  const compared = await postPolicyIntentCompare(
    "11111111-1111-4111-8111-111111111111",
    1,
    [{ offerId: "1", proposalId: "1" }],
    fetcher,
  );
  assert.equal(compared.ok, true);
  if (compared.ok) assert.deepEqual(compared.result.affectedOfferIds, ["2"]);

  const history = await postPolicyIntentHistory(fetcher);
  assert.equal(history.ok, true);
  assert.deepEqual(seen, Array(4).fill("policy-advisory"));
});

test("policyIntentClient mapeia 401, 409, 429 (budget vs busy), 503 e traduz alertas", async () => {
  const cases: ReadonlyArray<{ status: number; body: unknown; kind: string; retryable: boolean }> = [
    { status: 401, body: { code: "NOT_AUTHORIZED" }, kind: "unauthorized", retryable: false },
    { status: 403, body: { code: "NOT_AUTHORIZED" }, kind: "forbidden", retryable: false },
    { status: 404, body: { code: "NOT_AUTHORIZED" }, kind: "not-found", retryable: false },
    { status: 409, body: { code: "POLICY_CHANGED" }, kind: "policy-changed", retryable: false },
    { status: 409, body: { code: "REVIEW_MISMATCH" }, kind: "review-mismatch", retryable: false },
    { status: 429, body: { code: "NOT_AUTHORIZED", details: { reason: "ADVISORY_BUDGET_EXHAUSTED" } }, kind: "budget-exhausted", retryable: false },
    { status: 429, body: { code: "NOT_AUTHORIZED", details: { reason: "ADVISORY_BUSY" } }, kind: "busy", retryable: true },
    { status: 503, body: { code: "SNAPSHOT_UNAVAILABLE" }, kind: "unavailable", retryable: true },
  ];

  for (const item of cases) {
    const out = await postPolicyIntentAnalyze("Teste", async () =>
      Response.json(item.body, { status: item.status }),
    );
    assert.equal(out.ok, false);
    if (!out.ok) {
      assert.equal(out.kind, item.kind);
      assert.equal(out.retryable, item.retryable);
    }
  }

  assert.match(describePolicyAlert({ code: "SEMANTIC_FLAG" }), /divergência/i);
  assert.match(describePolicyAlert({ code: "MISSING_UNIT", operation: 2 }), /^Item 2:/);
});

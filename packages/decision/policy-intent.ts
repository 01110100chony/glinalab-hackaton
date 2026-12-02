import { createHash, randomUUID } from "node:crypto";
import type { DecisionRequest, DecisionResult, PolicyConfigJson } from "@lapllace/contracts-api";
import { isDecisionResult, isPolicyConfig } from "@lapllace/contracts-api/validation";
import { createDecisionProvider, createPolicyDraftProvider } from "./providers.ts";

const fixtures = {
  "eur-cap-10": { text: "No cenário fictício, mude somente o teto de concentração de EURf para 10%.", field: "eur.capBps", expected: "1000" },
  "eur-lock-ambiguous": { text: "No cenário fictício, altere a carência de EURf para 30, sem especificar a unidade.", field: "eur.lockDurationSeconds", expected: null },
} as const;
type Generator = Parameters<typeof createPolicyDraftProvider>[0];
type ReplayConfig = Omit<Generator, "access"> & { access?: Omit<NonNullable<Generator["access"]>, "mode"> };
type Witness = Readonly<{ offerId: string; proposalId: string }>;
const uint256Id = (value: unknown) => typeof value === "string" && /^[1-9][0-9]{0,77}$/.test(value) && BigInt(value) < 1n << 256n;

export function normalizePolicyConfig(policy: PolicyConfigJson): PolicyConfigJson {
  return { formatVersion: policy.formatVersion,
    eur: { capBps: policy.eur.capBps, lockDurationSeconds: policy.eur.lockDurationSeconds },
    usd: { capBps: policy.usd.capBps, lockDurationSeconds: policy.usd.lockDurationSeconds }, pairsMask: policy.pairsMask };
}

export function policyFields(policy: PolicyConfigJson) {
  return { "eur.capBps": policy.eur.capBps, "eur.lockDurationSeconds": policy.eur.lockDurationSeconds,
    "usd.capBps": policy.usd.capBps, "usd.lockDurationSeconds": policy.usd.lockDurationSeconds, pairsMask: policy.pairsMask };
}

export const policyFingerprint = (policy: PolicyConfigJson) => createHash("sha256").update(JSON.stringify(policy)).digest("hex");
const replay = (config: ReplayConfig): Generator => ({ ...config, access: config.access && {
  key: config.access.key, transport: config.access.transport, mode: "replay",
} });

/** Local synthetic replay, with explicit mock transports. Never wired to a public route. */
export function createPolicyIntentReplay(config: {
  generator: ReplayConfig; jev: ReplayConfig & { provider?: "typesafe-jev" | "jev-ai-gateway" }; luna?: ReplayConfig;
}) {
  const generator = createPolicyDraftProvider(replay(config.generator));
  const jev = createDecisionProvider(config.jev.provider ?? "typesafe-jev", replay(config.jev));
  const luna = config.luna && createDecisionProvider("azure-openai-luna", replay(config.luna));

  return async (fixtureId: keyof typeof fixtures, baseline: unknown, signal: AbortSignal) => {
    if (!Object.hasOwn(fixtures, fixtureId) || !isPolicyConfig(baseline)) throw new Error("Invalid synthetic policy replay input");
    const { text, field, expected } = fixtures[fixtureId];
    const base = normalizePolicyConfig(baseline);
    const request: DecisionRequest = {
      schema_version: "lapllace-advisory-v1", request_id: randomUUID(), candidate_policy_hash: policyFingerprint(base), question_set_version: "1",
      input: { clause_text: text, candidate_behavior: "Preservar os parâmetros fora do campo " + field,
        candidate_parameters: { ...base }, context: "Reprodução sintética local de Policy Studio" },
    };
    const generated = await generator.generate(request, signal);
    const metadata = { fixtureId, requestId: request.request_id, human_review_required: true as const, generation: generated.provenance };
    if (generated.status !== "needs_review" || !generated.value) return { ...metadata, status: generated.status, draft: null };

    const candidateConfig = normalizePolicyConfig(generated.value);
    const before = policyFields(base);
    const after = policyFields(candidateConfig);
    const changes = (Object.keys(before) as (keyof typeof before)[]).filter((key) => before[key] !== after[key]);
    if (changes.some((key) => key !== field) || expected !== null && after[field] !== expected) {
      return { ...metadata, status: "invalid_response" as const, draft: null };
    }
    const review: DecisionRequest = { ...request, candidate_policy_hash: policyFingerprint(candidateConfig), input: {
      ...request.input, candidate_parameters: { ...candidateConfig },
    } };
    const assessments = await Promise.all([jev.assess(review, signal), ...(luna ? [luna.assess(review, signal)] : [])]);
    const clear = (result: DecisionResult) => isDecisionResult(result) && result.status === "assessed" && result.route === "no_flag";
    return {
      ...metadata,
      status: expected !== null && assessments.every(clear) ? "needs_review" as const : "needs_clarification" as const,
      draft: { candidateConfig, diff: changes.map((key) => ({ field: key, before: before[key], after: after[key] })), assessments },
    };
  };
}

/** Call only on explicit reviewer action. The existing P11 handler owns the market lease and the snapshot. */
export function policyImpactInput(candidateConfig: unknown, cases: readonly Witness[]) {
  if (!isPolicyConfig(candidateConfig) || !Array.isArray(cases) || cases.length < 1 || cases.length > 12 ||
      !cases.every((item) => item && Object.keys(item).length === 2 && uint256Id(item.offerId) && uint256Id(item.proposalId))) {
    throw new Error("Invalid P11 witnesses or policy");
  }
  return { candidateConfig: normalizePolicyConfig(candidateConfig), cases: cases.map(({ offerId, proposalId }) => ({ offerId, proposalId })) };
}

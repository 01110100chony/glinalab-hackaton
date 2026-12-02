import { randomUUID } from "node:crypto";
import type { DecisionProvider, DecisionRequest, DecisionResult, PolicyConfigJson } from "@lapllace/contracts-api";
import { isDecisionResult, isPolicyConfig } from "@lapllace/contracts-api/validation";
import { normalizePolicyConfig, policyFields, policyFingerprint, policyImpactInput } from "./policy-intent.ts";
import { createDecisionProvider, createPolicyChangeProvider } from "./providers.ts";

type MockProvider = Readonly<{ model: string; respond?: (body: unknown) => unknown | Promise<unknown> }>;
type Assessor = "typesafe-jev" | "jev-ai-gateway" | "azure-openai-luna" | "azure-microsoft-decision";
type Generation = Pick<DecisionResult, "status" | "provenance">;
export type PolicyIntentPorts = Readonly<{
  generator: { extract(request: DecisionRequest, signal: AbortSignal): Promise<Generation & { value: unknown }> };
  assessor: DecisionProvider;
}>;
type Alert = Readonly<{ code: "GENERATION_UNAVAILABLE" | "INVALID_PROPOSAL" | "MISSING_FIELD" | "MISSING_UNIT" |
  "INVALID_UNIT_OR_VALUE" | "INVALID_DIRECTION" | "CONFLICTING_CHANGE" | "INCOMPATIBLE_OPERATION" | "XML_PARAMETER_MISMATCH" |
  "ASSESSMENT_UNAVAILABLE" | "SEMANTIC_FLAG" | "GENERATION_NOT_FOR_EDIT" | "ASSESSMENT_NOT_FOR_EDIT" | "NO_CHANGES"; operation?: number }>;
type Manual = ReturnType<typeof openPolicyIntent>;
type Intent = Omit<Manual, "stage">;
type Candidate = ReturnType<typeof describeCandidate>;
type Evidence = Readonly<{ generation: Generation | null; assessment: DecisionResult | null;
  generatedFingerprint: string | null; assessedFingerprint: string | null }>;
type Analysis = Intent & Evidence & Readonly<{ stage: "analysis"; alerts: readonly Alert[]; candidate: Candidate | null }>;
type Review = Intent & Evidence & Readonly<{ stage: "reviewed"; alerts: readonly Alert[]; candidate: Candidate }>;

const jurisdictions = ["1", "2", "3"] as const;
const jurisdiction = (value: unknown): value is (typeof jurisdictions)[number] => jurisdictions.some((id) => id === value);
const directionBit = (from: string, to: string) => 1n << BigInt(Number(from) * 4 + Number(to));
const durations = { seconds: 1n, minutes: 60n, hours: 3600n, days: 86400n };
const decimal = (value: unknown): value is string => typeof value === "string" && /^(0|[1-9][0-9]{0,19})$/.test(value);
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const fields = ["kind", "asset", "value", "unit", "from", "to", "allowed"];

async function observe<T>(run: () => Promise<T>) {
  try { return await run(); } catch { return null; }
}

function convertConcentration(value: unknown, unit: unknown) {
  if (unit === "bps" && decimal(value)) return BigInt(value);
  if (unit !== "percent" || typeof value !== "string") return null;
  const match = /^(0|[1-9][0-9]{0,2})(?:[,.]([0-9]{1,2}))?$/.exec(value);
  return match ? BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0")) : null;
}

function convertLockup(value: unknown, unit: unknown) {
  return decimal(value) && typeof unit === "string" && Object.hasOwn(durations, unit) ?
    BigInt(value) * durations[unit as keyof typeof durations] : null;
}

function applyProposal(baseline: PolicyConfigJson, proposal: Record<string, unknown>) {
  if (Object.keys(proposal).length !== 1 || !Array.isArray(proposal.changes) || proposal.changes.length > 16) {
    return { alerts: [{ code: "INVALID_PROPOSAL" }] satisfies Alert[], config: null };
  }
  const alerts: Alert[] = [];
  const config = normalizePolicyConfig(baseline);
  const applied = new Map<string, string | boolean>();
  function assign(key: string, value: string | boolean, operation: number, change: () => void) {
    if (!applied.has(key)) {
      applied.set(key, value);
      change();
    } else if (applied.get(key) !== value) alerts.push({ code: "CONFLICTING_CHANGE", operation });
  }
  for (const [index, item] of proposal.changes.entries()) {
    const operation = index + 1;
    if (!record(item) || Object.keys(item).some((key) => !fields.includes(key))) {
      alerts.push({ code: "INVALID_PROPOSAL", operation });
      continue;
    }
    if (!fields.every((key) => Object.hasOwn(item, key))) {
      alerts.push({ code: "MISSING_FIELD", operation });
      continue;
    }
    const { kind, asset, value, unit, from, to, allowed } = item;
    if (kind === "jurisdiction") {
      if (from == null || to == null || allowed == null) alerts.push({ code: "MISSING_FIELD", operation });
      else if (!jurisdiction(from) || !jurisdiction(to)) {
        alerts.push({ code: "INVALID_DIRECTION", operation });
      } else if (asset !== null || value !== null || unit !== null || typeof allowed !== "boolean") {
        alerts.push({ code: "INVALID_PROPOSAL", operation });
      } else {
        assign(`${from}->${to}`, allowed, operation, () => {
          const bit = directionBit(from, to);
          const mask = BigInt(config.pairsMask);
          config.pairsMask = String(allowed ? mask | bit : mask & ~bit);
        });
      }
      continue;
    }
    if (kind !== "concentration" && kind !== "lockup") {
      alerts.push({ code: kind === "unsupported" ? "INCOMPATIBLE_OPERATION" : "INVALID_PROPOSAL", operation });
      continue;
    }
    if (asset == null || value == null) alerts.push({ code: "MISSING_FIELD", operation });
    else if (unit == null) alerts.push({ code: "MISSING_UNIT", operation });
    else if ((asset !== "EURf" && asset !== "USDf") || from !== null || to !== null || allowed !== null) {
      alerts.push({ code: "INVALID_PROPOSAL", operation });
    } else {
      const bound = kind === "concentration" ? convertConcentration(value, unit) : convertLockup(value, unit);
      const field = kind === "concentration" ? "capBps" : "lockDurationSeconds";
      const key = asset === "EURf" ? "eur" : "usd";
      if (bound === null || (field === "capBps" ? bound < 1n || bound > 10_000n : bound >= 1n << 64n)) {
        alerts.push({ code: "INVALID_UNIT_OR_VALUE", operation });
      } else assign(`${key}.${field}`, String(bound), operation, () => { config[key][field] = String(bound); });
    }
  }
  if (alerts.length) return { alerts, config: null };
  return isPolicyConfig(config) ? { alerts, config } : { alerts: [{ code: "INVALID_PROPOSAL" }] satisfies Alert[], config: null };
}

function describeCandidate(base: PolicyConfigJson, value: PolicyConfigJson, source: "suggested" | "manual") {
  const config = normalizePolicyConfig(value);
  const before = policyFields(base);
  const after = policyFields(config);
  const diff = (Object.keys(before) as (keyof typeof before)[]).filter((field) => before[field] !== after[field])
    .map((field) => ({ field, before: before[field], after: after[field] }));
  const directions = jurisdictions.flatMap((from) => jurisdictions.flatMap((to) => {
    const bit = directionBit(from, to);
    const oldValue = (BigInt(base.pairsMask) & bit) !== 0n;
    const newValue = (BigInt(config.pairsMask) & bit) !== 0n;
    return oldValue === newValue ? [] : [{ from, to, before: oldValue, after: newValue }];
  }));
  return { config, source, fingerprint: policyFingerprint(config), diff, directions };
}

export function openPolicyIntent(baseline: unknown) {
  if (!isPolicyConfig(baseline)) throw new Error("Invalid Policy Studio baseline");
  return { version: "1" as const, analysisId: randomUUID(), revision: 0, baseline: normalizePolicyConfig(baseline),
    humanReviewRequired: true as const, stage: "manual" as const };
}

/** Transport only dispatches to an in-process fixture callback. No endpoint, key or fetch is supplied by the caller. */
function mockConfig(mock: MockProvider) {
  const { respond } = mock;
  return { model: mock.model, resourceOrigin: "https://policy-replay.openai.azure.com",
    access: respond ? { mode: "replay" as const, key: "fixture-only", transport: async (_url: URL, init: RequestInit) =>
      Response.json(await respond(JSON.parse(String(init.body)))) } : undefined };
}

export function createLocalPolicyIntentAnalyzer(generator: MockProvider, assessor: MockProvider & { provider: Assessor }) {
  const assessorConfig = mockConfig(assessor);
  return createPolicyIntentAnalyzer({
    generator: createPolicyChangeProvider(mockConfig(generator)),
    assessor: createDecisionProvider(assessor.provider, assessor.provider === "azure-microsoft-decision" ?
      { ...assessorConfig, resourceOrigin: "https://policy-replay.services.ai.azure.com" } : assessorConfig),
  });
}

/** Compose in an authorized operator process. This core never loads credentials or creates a transport. */
export function createPolicyIntentAnalyzer({ generator, assessor }: PolicyIntentPorts) {
  return async (input: string, baseline: unknown, signal: AbortSignal): Promise<Analysis> => {
    const text = input.trim();
    if (!text || text.length > 2_000) throw new Error("Invalid synthetic policy intent");
    const intent = openPolicyIntent(baseline);
    const request: DecisionRequest = {
      schema_version: "lapllace-advisory-v1", request_id: intent.analysisId,
      candidate_policy_hash: policyFingerprint(intent.baseline), question_set_version: "1",
      input: { clause_text: text, candidate_behavior: "Extrair parâmetros para revisão humana",
        candidate_parameters: { ...intent.baseline }, context: "Intenção sintética de Policy Studio" },
    };
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(8_000)]);
    const generated = await observe(() => generator.extract(request, deadline));
    const generation = generated && { status: generated.status, provenance: generated.provenance };
    const result = { ...intent, stage: "analysis" as const, generation, assessment: null,
      generatedFingerprint: null, assessedFingerprint: null, candidate: null };
    if (generated?.status !== "needs_review") {
      return { ...result, alerts: [{ code: generated?.status === "invalid_response" ? "INVALID_PROPOSAL" : "GENERATION_UNAVAILABLE" }] };
    }
    if (!record(generated.value)) return { ...result, alerts: [{ code: "INVALID_PROPOSAL" }] };
    const { config, alerts } = applyProposal(intent.baseline, generated.value);
    if (!config) return { ...result, alerts };
    const candidate = describeCandidate(intent.baseline, config, "suggested");
    const decision = await observe(() => assessor.assess({ ...request, candidate_policy_hash: candidate.fingerprint, input: {
      ...request.input, candidate_behavior: "Verifique se o rascunho representa as mudanças expressas na intenção, inclusive unidades, direções e operações incompatíveis",
      candidate_parameters: { baseline: intent.baseline, proposed: candidate.config, diff: candidate.diff, directions: candidate.directions },
    } }, deadline));
    const assessment = isDecisionResult(decision) ? decision : null;
    if (assessment?.status !== "assessed" || assessment.route === null) alerts.push({ code: "ASSESSMENT_UNAVAILABLE" });
    else if (assessment.route !== "no_flag") alerts.push({ code: "SEMANTIC_FLAG" });
    if (!candidate.diff.length) alerts.push({ code: "NO_CHANGES" });
    return { ...result, alerts, candidate, assessment, generatedFingerprint: candidate.fingerprint,
      assessedFingerprint: assessment?.status === "assessed" && assessment.route !== null ? candidate.fingerprint : null };
  };
}

/** Validate the user's final edit against PolicyConfig v1, with or without an AI draft. */
export function reviewPolicyIntent(intent: Manual | Analysis | Review, edited: unknown): Review {
  if (!isPolicyConfig(edited) || !isPolicyConfig(intent.baseline)) throw new Error("Invalid reviewed policy config");
  const generatedFingerprint = "generatedFingerprint" in intent ? intent.generatedFingerprint : null;
  const description = describeCandidate(intent.baseline, edited, "manual");
  const candidate = { ...description, source: description.fingerprint === generatedFingerprint ? "suggested" as const : description.source };
  const alerts = "alerts" in intent ? intent.alerts.filter(({ code }) =>
    code !== "NO_CHANGES" && code !== "GENERATION_NOT_FOR_EDIT" && code !== "ASSESSMENT_NOT_FOR_EDIT") : [];
  const assessment = "assessment" in intent ? intent.assessment : null;
  const assessedFingerprint = "assessedFingerprint" in intent ? intent.assessedFingerprint : null;
  if (generatedFingerprint && generatedFingerprint !== candidate.fingerprint) alerts.push({ code: "GENERATION_NOT_FOR_EDIT" });
  if (assessedFingerprint && assessedFingerprint !== candidate.fingerprint) alerts.push({ code: "ASSESSMENT_NOT_FOR_EDIT" });
  if (!candidate.diff.length) alerts.push({ code: "NO_CHANGES" });
  return { ...intent, stage: "reviewed", revision: intent.revision + 1, candidate, alerts, assessment, generatedFingerprint, assessedFingerprint,
    generation: "generation" in intent ? intent.generation : null };
}

export function reviewedPolicyImpactInput(review: Review, action: "compare", cases: Parameters<typeof policyImpactInput>[1]) {
  if (review.stage !== "reviewed" || action !== "compare") throw new Error("Explicit Policy Studio comparison required");
  return policyImpactInput(review.candidate.config, cases);
}

import { policyDeltas, type AuditModel, type ConsultantRecord, type ImportContext } from "@lapllace/contracts-api/consultant-record";
import { sha256Text } from "@lapllace/contracts-api/consultant-xml";
import type { PolicyConfigJson } from "@lapllace/contracts-api";
import { projectSource } from "../../../../../packages/decision/project-knowledge.ts";
import type { ChatTurn, ProjectAnswer } from "../../../../../packages/decision/project-assistant-contract.ts";
import type { PolicyImpactResult } from "./policyImpactClient";
import type { PolicyIntentProvenance, PolicyIntentStudyEntry } from "./policyIntentClient";

export type AuditEvent = Omit<ConsultantRecord, "schemaVersion" | "recordId" | "timestampUtc" | "app" | "execution">;

const secretPattern = /-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----|(?:bearer|api[-_ ]?key|token|senha|password|cookie|secret)\s*[:= ]\s*\S+|\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b[A-Za-z0-9_-]{43}\b|\b(?:0x)?[a-f0-9]{64}\b/gi;

function safeText(text: string) {
  const cleaned = text.replace(secretPattern, "[redacted]")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|\p{Cs}/gu, "\uFFFD");
  return { cleaned, redacted: cleaned !== text };
}

export async function answerEvent(language: AuditEvent["language"], input: string, typed: ProjectAnswer | string,
  status: AuditEvent["status"], history: readonly ChatTurn[] = []): Promise<AuditEvent> {
  const answer = typeof typed === "string" ? undefined : typed;
  const { cleaned, redacted } = safeText(typeof typed === "string" ? typed : typed.text);
  const sources = (answer?.contextSources ?? answer?.sources ?? []).flatMap((id) => projectSource(id, language) ?? []);
  return {
    language, eventType: "answer", status, origin: "conversation", actor: "application", revision: "0",
    mode: answer?.mode === "knowledge" ? "fallback" : answer?.mode ?? "unknown",
    request: { sha256: await sha256Text(JSON.stringify([input, history])) },
    response: cleaned,
    ...(answer?.reference && { reference: answer.reference }),
    sources: await Promise.all(sources.map(async ({ id, source, excerpt }) => ({
      id, path: source.path, url: source.url, sha: source.commit, excerptSha256: await sha256Text(excerpt),
      cited: answer?.sources.includes(id) ? "true" as const : "false" as const,
    }))),
    models: answer?.mode === "live" ? [{
      role: "generation", provider: "azure-openai", requested: answer.requestedModel ?? "unknown",
      returned: answer.returnedModel ?? "unknown", mode: "live", status: "delivered", template: "project-chat-v1",
    }] : [],
    validations: answer ? [{ check: "source-ids", outcome: "passed" }] : [],
    notes: ["request-and-history-digest-only", ...(redacted ? ["sensitive-patterns-redacted"] : []),
      ...(answer?.note ? [answer.note] : [])],
  };
}

function projectModel(role: AuditModel["role"], status: string, value?: PolicyIntentProvenance, fingerprint?: string | null): AuditModel {
  return {
    role, status, provider: value?.provider ?? "unknown",
    requested: value?.requested_model ?? "unknown", returned: value?.returned_model ?? "unknown",
    mode: value?.source_mode === "live" || value?.source_mode === "replay" ? value.source_mode : "unknown",
    template: role === "generation" ? "policy-extraction-v1" : "policy-assessment-v1",
    ...(fingerprint && { fingerprint }),
  };
}

type PolicyEventOptions = {
  language: AuditEvent["language"];
  eventType: "proposal" | "review" | "comparison";
  origin: AuditEvent["origin"];
  entry?: PolicyIntentStudyEntry | null;
  text?: string;
  imported?: ImportContext;
  impact?: PolicyImpactResult;
  manualConfig?: { baseline: PolicyConfigJson; config: PolicyConfigJson };
  status: AuditEvent["status"];
  edited?: boolean;
  note?: string;
};
const asBool = (value: boolean) => value ? "true" as const : "false" as const;

export async function policyEvent(options: PolicyEventOptions): Promise<AuditEvent> {
  const { language, eventType, origin, entry, text, imported, impact, manualConfig, status, edited, note } = options;
  const intent = entry?.intent;
  const revision = String(intent?.revision ?? 0);
  const analysisId = intent?.analysisId;
  const models: AuditModel[] = [];
  if (intent?.generation) models.push(projectModel("generation", intent.generation.status, intent.generation.provenance, intent.generatedFingerprint));
  if (intent?.assessment) {
    models.push(projectModel("assessment", intent.assessment.route ?? intent.assessment.status, intent.assessment.provenance, intent.assessedFingerprint));
  }
  const draft = intent?.candidate;
  const config = draft && intent ? { baseline: intent.baseline, config: draft.config } : manualConfig;
  const candidate = config ? {
    id: draft?.fingerprint ?? await sha256Text(JSON.stringify(config.config)),
    ...config, changes: policyDeltas(config.baseline, config.config),
  } : undefined;
  const reference = entry?.reference;
  const valid = Boolean(candidate);
  return {
    language, eventType, origin, status,
    actor: eventType === "review" ? "anonymous-session" : "application",
    mode: impact ? (impact.sourceKind === "eth_call" ? "read" : "local") :
      intent?.generation?.provenance?.source_mode === "live" ? "live" :
      intent?.generation?.provenance?.source_mode === "replay" ? "replay" : "unknown",
    revision, ...(analysisId && { analysisId }), ...(reference && { reference }),
    ...(imported && { import: imported }), ...(text && { request: { sha256: await sha256Text(text) } }),
    ...(candidate && {
      candidate,
      review: {
        state: intent?.stage === "reviewed" ? "explicit" : "required",
        candidateId: candidate.id, revision,
        reason: intent?.stage === "reviewed" ? edited ? "edited" : "accepted" : "draft",
      },
    }),
    ...(impact && { comparison: {
      method: impact.sourceKind,
      affectedOfferIds: impact.affectedOfferIds, reconsentOfferIds: impact.reconsentOfferIds,
      cases: impact.cases.map(({ offerId, proposalId, steps, active, candidate }) => ({
        offerId, proposalId, legs: steps.map(({ asset, from, to, amountAtoms }) =>
          ({ asset: String(asset), from, to, atoms: amountAtoms })),
        activeAllowed: asBool(active.material.allowed), candidateAllowed: asBool(candidate.material.allowed),
        candidateFailure: candidate.material.code ?? "none", failureMask: candidate.material.failureMask,
        reconsent: asBool(candidate.administrative.requiresReconsent),
      })),
      ...(impact.sourceKind === "eth_call" && { reference: {
        ...reference, origin: "eth_call", chainId: impact.chainId, snapshot: impact.snapshot, policyRef: impact.policyRef,
      } }),
    } }),
    sources: [], models,
    validations: [{ check: "policy-v1", outcome: valid ? "passed" : status === "clarification" ? "failed" : "not-run" }],
    notes: [
      ...(text ? ["intent-digest-only"] : []),
      ...(intent?.alerts.map(({ code, operation }) => code + (operation === undefined ? "" : " #" + operation)) ?? []),
      ...(impact?.sourceKind === "local-reference" ? ["local-reference-v1", "200000000 EURf atoms supply; buyer 10000000 atoms; age 604800 seconds; A/B routes"] : []),
      ...(note ? [note] : []),
    ],
  };
}

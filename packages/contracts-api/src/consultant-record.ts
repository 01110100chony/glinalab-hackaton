import type { PolicyConfigJson } from "./index.ts";

export const CONSULTANT_NAMESPACE = "urn:lapllace:consultant:1";
export const XML_MAX_BYTES = 256 * 1024;
export const INTENT_MAX_BYTES = 2_000;

export type AuditLanguage = "pt-BR" | "en";
export type AuditStatus = "completed" | "clarification" | "unavailable" | "failed" | "cancelled";
export type AuditField = "eur.capBps" | "usd.capBps" | "eur.lockDurationSeconds" | "usd.lockDurationSeconds"
  | `jurisdiction.${"A" | "B" | "C"}.${"A" | "B" | "C"}`;

export interface PolicyParameter {
  field: AuditField;
  unit: "bps" | "seconds" | "boolean";
  value: string;
}

export interface PolicyDelta extends PolicyParameter {
  before: string;
}

export interface AuditReference {
  origin: "eth_call";
  chainId: string;
  snapshot: { blockNumber: string; blockHash: string; blockTimestamp: string; manifestHash: string };
  policyRef: { configHash: string; activationEpoch: string };
  market?: string;
  policyRegistry?: string;
}

export interface PolicyRequest {
  schemaVersion: "1";
  language: AuditLanguage;
  objective: string;
  context?: string;
  parameters?: PolicyParameter[];
  reference?: AuditReference;
  references?: { id: string; locator: string }[];
}

export interface AuditLink { recordId: string; digest: string }

export interface ImportContext {
  kind: "request" | "record";
  fileSha256: string;
  semanticSha256?: string;
  recordId?: string;
  referenceStatus: "same" | "changed" | "unspecified";
  declaredReference?: AuditReference;
  declaredReferences?: { id: string; locatorSha256: string; status: "unverified" }[];
  inputs: { path: string; interpretation: string; parameter?: PolicyParameter }[];
}

export interface AuditModel {
  role: "generation" | "assessment";
  provider: string;
  requested: string;
  returned: string;
  mode: "live" | "replay" | "fallback" | "unknown";
  status: string;
  template: string;
  fingerprint?: string;
}

export interface ConsultantRecord {
  schemaVersion: "1";
  recordId: string;
  timestampUtc: string;
  language: AuditLanguage;
  app: { version: string; sha: string };
  eventType: "answer" | "proposal" | "review" | "comparison" | "execution";
  status: AuditStatus;
  mode: "live" | "replay" | "fallback" | "read" | "local" | "unknown";
  origin: "conversation" | "editor" | "xml";
  actor: "application" | "anonymous-session";
  revision: string;
  analysisId?: string;
  parent?: AuditLink;
  import?: ImportContext;
  request?: { sha256: string };
  response?: string;
  candidate?: { id: string; baseline: PolicyConfigJson; config: PolicyConfigJson; changes: PolicyDelta[] };
  reference?: AuditReference;
  review?: { state: "required" | "explicit"; revision: string; candidateId: string; reason: "edited" | "accepted" | "draft" };
  comparison?: {
    method: "local-reference" | "eth_call";
    affectedOfferIds: string[];
    reconsentOfferIds: string[];
    cases: {
      offerId: string;
      proposalId: string;
      legs: { asset: string; from: string; to: string; atoms: string }[];
      activeAllowed: "true" | "false";
      candidateAllowed: "true" | "false";
      candidateFailure: string;
      failureMask: string;
      reconsent: "true" | "false";
    }[];
    reference?: AuditReference;
  };
  sources: { id: string; path: string; url: string; sha: string; excerptSha256: string; cited: "true" | "false" }[];
  models: AuditModel[];
  validations: { check: string; outcome: "passed" | "failed" | "not-run" }[];
  notes: string[];
  execution: { state: "not-executed" } | { state: "confirmed" | "reverted"; txHash: string; blockNumber: string; blockHash: string };
}

export interface SealedRecord {
  payload: ConsultantRecord;
  digest: string;
}

/** Each listed value is a traceable contract change, with no percentage or time conversion left to the UI. */
export function policyDeltas(before: PolicyConfigJson, after: PolicyConfigJson): PolicyDelta[] {
  const result: PolicyDelta[] = [];
  for (const asset of ["eur", "usd"] as const) {
    for (const [key, unit] of [["capBps", "bps"], ["lockDurationSeconds", "seconds"]] as const) {
      if (before[asset][key] !== after[asset][key]) {
        result.push({ field: (asset + "." + key) as AuditField, unit, before: before[asset][key], value: after[asset][key] });
      }
    }
  }
  for (const [i, from] of ["A", "B", "C"].entries()) {
    for (const [j, to] of ["A", "B", "C"].entries()) {
      const bit = 1n << BigInt(4 * (i + 1) + j + 1);
      const old = (BigInt(before.pairsMask) & bit) !== 0n;
      const next = (BigInt(after.pairsMask) & bit) !== 0n;
      if (old !== next) {
        result.push({ field: ("jurisdiction." + from + "." + to) as AuditField, unit: "boolean", before: String(old), value: String(next) });
      }
    }
  }
  return result;
}

import type { ImportContext } from "@lapllace/contracts-api/consultant-record";
import { isImportContext } from "@lapllace/contracts-api/consultant-xml";
import type { DecisionResult, PolicyConfigJson, PolicyRefJson, SnapshotRefJson, UIntDec } from "@lapllace/contracts-api";
import { isValidHexHash } from "../integration/publicTransferClient.ts";
import { parsePolicyImpactResponse, type PolicyImpactResult } from "./policyImpactClient.ts";

export type PolicyIntentAlertCode =
  | "GENERATION_UNAVAILABLE"
  | "INVALID_PROPOSAL"
  | "MISSING_FIELD"
  | "MISSING_UNIT"
  | "INVALID_UNIT_OR_VALUE"
  | "INVALID_DIRECTION"
  | "CONFLICTING_CHANGE"
  | "INCOMPATIBLE_OPERATION"
  | "XML_PARAMETER_MISMATCH"
  | "ASSESSMENT_UNAVAILABLE"
  | "SEMANTIC_FLAG"
  | "GENERATION_NOT_FOR_EDIT"
  | "ASSESSMENT_NOT_FOR_EDIT"
  | "NO_CHANGES";

export interface PolicyIntentAlert {
  code: PolicyIntentAlertCode;
  operation?: number;
}

export type PolicyIntentProvenance = DecisionResult["provenance"];

export interface PolicyIntentGeneration {
  status: string;
  provenance?: PolicyIntentProvenance;
}

export interface PolicyIntentCandidate {
  config: PolicyConfigJson;
  source: "suggested" | "manual";
  fingerprint: string;
  diff: ReadonlyArray<{ field: string; before: string; after: string }>;
  directions: ReadonlyArray<{ from: string; to: string; before: boolean; after: boolean }>;
}

export interface PolicyIntentStudy {
  version: "1";
  analysisId: string;
  revision: number;
  baseline: PolicyConfigJson;
  humanReviewRequired: true;
  stage: "manual" | "analysis" | "reviewed";
  generation?: PolicyIntentGeneration | null;
  assessment?: Pick<DecisionResult, "status" | "route" | "provenance"> | null;
  generatedFingerprint?: string | null;
  assessedFingerprint?: string | null;
  candidate: PolicyIntentCandidate | null;
  alerts: ReadonlyArray<PolicyIntentAlert>;
}

export interface PolicyIntentReference {
  origin: "eth_call";
  market?: string;
  policyRegistry?: string;
  chainId: UIntDec;
  snapshot: SnapshotRefJson;
  policyRef: PolicyRefJson;
}

export interface PolicyIntentStudyEntry {
  reference: PolicyIntentReference;
  intent: PolicyIntentStudy;
}

export type PolicyIntentErrorKind =
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "policy-changed"
  | "review-mismatch"
  | "budget-exhausted"
  | "busy"
  | "unavailable"
  | "invalid-input";

export interface PolicyIntentError {
  ok: false;
  status: number;
  kind: PolicyIntentErrorKind;
  code: string;
  message: string;
  retryable: boolean;
  detailsReason?: string;
}

export type PolicyIntentStudyOutcome =
  | ({ ok: true } & PolicyIntentStudyEntry & { imported?: ImportContext })
  | PolicyIntentError;

export type PolicyIntentHistoryOutcome =
  | { ok: true; studies: ReadonlyArray<PolicyIntentStudyEntry> }
  | PolicyIntentError;

export type PolicyIntentCompareOutcome =
  | { ok: true; result: PolicyImpactResult }
  | PolicyIntentError;

export const POLICY_INTENT_ALERT_LABELS: Record<PolicyIntentAlertCode, string> = {
  GENERATION_UNAVAILABLE: "O serviço de extração assistida não respondeu. Edite manualmente abaixo.",
  INVALID_PROPOSAL: "A sugestão retornada não passou na validação estrutural v1.",
  MISSING_FIELD: "A intenção deixou algum campo obrigatório em aberto.",
  MISSING_UNIT: "Faltou especificar a unidade (% ou bps, dias ou segundos).",
  INVALID_UNIT_OR_VALUE: "Valor ou unidade fora dos limites aceitos pela política v1.",
  INVALID_DIRECTION: "Direção de jurisdição inválida (use 1/A, 2/B ou 3/C).",
  CONFLICTING_CHANGE: "A intenção contém alterações conflitantes para o mesmo parâmetro.",
  INCOMPATIBLE_OPERATION: "A intenção pediu uma operação incompatível com o escopo de política v1.",
  XML_PARAMETER_MISMATCH: "A interpretação divergiu dos parâmetros declarados no XML.",
  ASSESSMENT_UNAVAILABLE: "A verificação semântica não respondeu; revise cada parâmetro manualmente.",
  SEMANTIC_FLAG: "A verificação semântica sinalizou divergência entre o texto e a candidata.",
  GENERATION_NOT_FOR_EDIT: "A candidata atual foi editada manualmente após a extração inicial.",
  ASSESSMENT_NOT_FOR_EDIT: "A avaliação semântica anterior não cobre as edições manuais atuais.",
  NO_CHANGES: "Nenhuma diferença efetiva em relação à política vigente.",
};

export function describePolicyAlert(alert: PolicyIntentAlert): string {
  const base = POLICY_INTENT_ALERT_LABELS[alert.code] ?? `Alerta de revisão (${alert.code}).`;
  return alert.operation ? `Item ${alert.operation}: ${base}` : base;
}

export function samePolicyConfig(a: PolicyConfigJson, b: PolicyConfigJson): boolean {
  return (
    a.formatVersion === b.formatVersion &&
    a.eur.capBps === b.eur.capBps &&
    a.eur.lockDurationSeconds === b.eur.lockDurationSeconds &&
    a.usd.capBps === b.usd.capBps &&
    a.usd.lockDurationSeconds === b.usd.lockDurationSeconds &&
    a.pairsMask === b.pairsMask
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const decimal = (value: unknown, digits: number) =>
  typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value) && value.length <= digits;

function validConfig(value: unknown): value is PolicyConfigJson {
  if (!isRecord(value) || value.formatVersion !== "1" || !decimal(value.pairsMask, 5) ||
      BigInt(String(value.pairsMask)) > 0xffffn || (BigInt(String(value.pairsMask)) & 0x111fn) !== 0n) return false;
  return [value.eur, value.usd].every((asset) => isRecord(asset) &&
    decimal(asset.capBps, 5) && Number(asset.capBps) >= 1 && Number(asset.capBps) <= 10_000 &&
    decimal(asset.lockDurationSeconds, 20) && BigInt(String(asset.lockDurationSeconds)) < 1n << 64n);
}

function validReference(reference: unknown): reference is PolicyIntentReference {
  if (!isRecord(reference)) return false;
  const { snapshot, policyRef } = reference;
  return reference.origin === "eth_call" && decimal(reference.chainId, 20) &&
    isRecord(snapshot) && decimal(snapshot.blockNumber, 20) && decimal(snapshot.blockTimestamp, 20) &&
    isValidHexHash(snapshot.blockHash) && isValidHexHash(snapshot.manifestHash) &&
    isRecord(policyRef) && isValidHexHash(policyRef.configHash) && decimal(policyRef.activationEpoch, 20);
}

function readStudy(body: unknown): PolicyIntentStudyEntry | null {
  if (!isRecord(body) || !validReference(body.reference) || !isRecord(body.intent)) return null;
  const { reference, intent } = body;
  if (intent.version !== "1" || typeof intent.analysisId !== "string" || !/^[0-9a-f-]{36}$/i.test(intent.analysisId) ||
      typeof intent.revision !== "number" || !Number.isSafeInteger(intent.revision) || intent.revision < 0 ||
      intent.humanReviewRequired !== true || !["analysis", "reviewed", "manual"].includes(String(intent.stage)) ||
      !validConfig(intent.baseline) || !Array.isArray(intent.alerts) || !intent.alerts.every((alert) =>
        isRecord(alert) && typeof alert.code === "string")) return null;
  if (intent.candidate !== null) {
    const candidate = intent.candidate;
    if (!isRecord(candidate) || !validConfig(candidate.config) || typeof candidate.fingerprint !== "string" ||
        (candidate.source !== "suggested" && candidate.source !== "manual") ||
        !Array.isArray(candidate.diff) || !Array.isArray(candidate.directions)) return null;
  }
  return { reference, intent: intent as unknown as PolicyIntentStudy };
}

function mapHttpError(status: number, body: unknown): PolicyIntentError {
  const code = isRecord(body) && typeof body.code === "string" ? body.code : "SNAPSHOT_UNAVAILABLE";
  const details = isRecord(body) && isRecord(body.details) ? body.details : {};
  const reason = typeof details.reason === "string" ? details.reason : "";
  const serverMessage = isRecord(body) && typeof body.message === "string" ? body.message : "";

  if (status === 401) {
    return {
      ok: false,
      status,
      kind: "unauthorized",
      code,
      message:
        serverMessage ||
        "Credencial do avaliador ou sessão de mercado inválida. Você pode continuar no modo Manual.",
      retryable: false,
    };
  }
  if (status === 403) {
    return {
      ok: false,
      status,
      kind: "forbidden",
      code,
      message: serverMessage || "Origem não autorizada para assistência neste ambiente.",
      retryable: false,
    };
  }
  if (status === 404) {
    return {
      ok: false,
      status,
      kind: "not-found",
      code,
      message: serverMessage || "Análise não encontrada no escopo da sessão atual.",
      retryable: false,
    };
  }
  if (status === 409) {
    if (code === "POLICY_CHANGED") {
      return {
        ok: false,
        status,
        kind: "policy-changed",
        code,
        message: serverMessage || "A política vigente mudou. Inicie uma nova análise.",
        retryable: false,
      };
    }
    return {
      ok: false,
      status,
      kind: "review-mismatch",
      code,
      message: serverMessage || "Revisão desatualizada. Confirme a revisão vigente antes de comparar.",
      retryable: false,
    };
  }
  if (status === 429) {
    if (reason === "ADVISORY_BUSY") {
      return {
        ok: false,
        status,
        kind: "busy",
        code,
        message: serverMessage || "Já há uma análise em andamento. Aguarde alguns segundos e tente novamente.",
        retryable: true,
      };
    }
    return {
      ok: false,
      status,
      kind: "budget-exhausted",
      code,
      message: serverMessage || "Cota ou orçamento da assistência esgotado nesta janela. Use o modo Manual.",
      retryable: false,
    };
  }
  if (status === 400) {
    return {
      ok: false,
      status,
      kind: "invalid-input",
      code,
      detailsReason: reason,
      message: serverMessage || "Entrada inválida para o Policy Studio.",
      retryable: false,
    };
  }
  return {
    ok: false,
    status,
    kind: "unavailable",
    code,
    message:
      serverMessage ||
      "Assistência de políticas indisponível neste ambiente. O modo Manual continua operável.",
    retryable: status === 503,
  };
}

async function sendPolicyIntent(
  payload: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<{ ok: true; body: unknown } | PolicyIntentError> {
  try {
    const response = await fetcher("/api/policy-intent", {
      method: "POST",
      credentials: "same-origin",
      redirect: "error",
      signal,
      headers: {
        "Content-Type": "application/json",
        "X-Lapllace-Intent": "policy-advisory",
        ...(payload.action === "interpret" && { "X-Lapllace-Xml": "1" }),
      },
      body: JSON.stringify(payload),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      return mapHttpError(response.status, body);
    }
    return { ok: true, body };
  } catch {
    if (signal?.aborted) throw signal.reason;
    return {
      ok: false,
      status: 0,
      kind: "unavailable",
      code: "SNAPSHOT_UNAVAILABLE",
      message: "Não foi possível conectar ao serviço de análise. Continue no modo Manual.",
      retryable: true,
    };
  }
}

export async function postPolicyIntentAnalyze(
  text: string,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<PolicyIntentStudyOutcome> {
  const res = await sendPolicyIntent({ action: "analyze", text }, fetcher, signal);
  if (!res.ok) return res;
  const entry = isRecord(res.body) && res.body.schemaVersion === "1" && readStudy(res.body);
  return entry ? { ok: true, ...entry } : mapHttpError(502, null);
}

export async function postPolicyXmlInterpret(xml: string, signal: AbortSignal): Promise<PolicyIntentStudyOutcome> {
  const res = await sendPolicyIntent({ action: "interpret", xml }, fetch, signal);
  if (!res.ok) return res;
  const entry = readStudy(res.body);
  if (!entry || !isRecord(res.body) || !isImportContext(res.body.imported)) return mapHttpError(502, null);
  return { ok: true, ...entry, imported: res.body.imported };
}

export async function postPolicyIntentReview(
  candidateConfig: PolicyConfigJson,
  existing?: { analysisId: string; revision: number },
  fetcher: typeof fetch = fetch,
): Promise<PolicyIntentStudyOutcome> {
  const payload: Record<string, unknown> = existing
    ? {
        action: "review",
        candidateConfig,
        analysisId: existing.analysisId,
        revision: existing.revision,
      }
    : { action: "review", candidateConfig };

  const res = await sendPolicyIntent(payload, fetcher);
  if (!res.ok) return res;
  const entry = isRecord(res.body) && res.body.schemaVersion === "1" && readStudy(res.body);
  return entry ? { ok: true, ...entry } : mapHttpError(502, null);
}

export async function postPolicyIntentCompare(
  analysisId: string,
  revision: number,
  cases: ReadonlyArray<{ offerId: UIntDec; proposalId: UIntDec }>,
  fetcher: typeof fetch = fetch,
): Promise<PolicyIntentCompareOutcome> {
  const res = await sendPolicyIntent(
    { action: "compare", analysisId, revision, cases },
    fetcher,
  );
  if (!res.ok) return res;
  const result = parsePolicyImpactResponse(res.body);
  return result ? { ok: true, result } : mapHttpError(502, null);
}

export async function postPolicyIntentHistory(
  fetcher: typeof fetch = fetch,
): Promise<PolicyIntentHistoryOutcome> {
  const res = await sendPolicyIntent({ action: "history" }, fetcher);
  if (!res.ok) return res;
  if (!isRecord(res.body) || !Array.isArray(res.body.studies)) {
    return mapHttpError(502, null);
  }
  const studies = res.body.studies.map(readStudy);
  return studies.every((entry) => entry !== null) ? { ok: true, studies } : mapHttpError(502, null);
}

export async function postPolicyReference(signal: AbortSignal) {
  const res = await sendPolicyIntent({ action: "reference" }, fetch, signal);
  if (!res.ok || !isRecord(res.body) || res.body.schemaVersion !== "1" ||
      !validReference(res.body.reference) || !validConfig(res.body.baseline)) return null;
  return { reference: res.body.reference, baseline: res.body.baseline };
}

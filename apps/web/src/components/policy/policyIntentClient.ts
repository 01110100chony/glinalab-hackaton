import type { PolicyConfigJson, PolicyRefJson, SnapshotRefJson, UIntDec } from "@lapllace/contracts-api";
import type { PolicyImpactCaseResult, PolicyImpactResult } from "./policyImpactClient.ts";

export type PolicyIntentAlertCode =
  | "GENERATION_UNAVAILABLE"
  | "INVALID_PROPOSAL"
  | "MISSING_FIELD"
  | "MISSING_UNIT"
  | "INVALID_UNIT_OR_VALUE"
  | "INVALID_DIRECTION"
  | "CONFLICTING_CHANGE"
  | "INCOMPATIBLE_OPERATION"
  | "ASSESSMENT_UNAVAILABLE"
  | "SEMANTIC_FLAG"
  | "GENERATION_NOT_FOR_EDIT"
  | "ASSESSMENT_NOT_FOR_EDIT"
  | "NO_CHANGES";

export interface PolicyIntentAlert {
  code: PolicyIntentAlertCode;
  operation?: number;
}

export interface PolicyIntentProvenance {
  provider: string;
  model: string;
  mode?: string;
}

export interface PolicyIntentGeneration {
  status: string;
  provenance?: PolicyIntentProvenance;
}

export interface PolicyIntentAssessment {
  status: string;
  route: string | null;
  confidence?: number;
  provenance?: PolicyIntentProvenance;
  rationale?: string;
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
  assessment?: PolicyIntentAssessment | null;
  generatedFingerprint?: string | null;
  assessedFingerprint?: string | null;
  candidate: PolicyIntentCandidate | null;
  alerts: ReadonlyArray<PolicyIntentAlert>;
}

export interface PolicyIntentReference {
  origin: string;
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
}

export type PolicyIntentStudyOutcome =
  | { ok: true; reference: PolicyIntentReference; intent: PolicyIntentStudy }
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
  evaluatorToken: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; body: unknown } | PolicyIntentError> {
  const trimmedToken = evaluatorToken.trim();
  if (!trimmedToken) {
    return {
      ok: false,
      status: 401,
      kind: "unauthorized",
      code: "NOT_AUTHORIZED",
      message: "Informe a credencial do avaliador para usar o modo Inteligente (ou continue no modo Manual).",
      retryable: false,
    };
  }

  try {
    const response = await fetcher("/api/policy-intent", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${trimmedToken}`,
      },
      body: JSON.stringify(payload),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      return mapHttpError(response.status, body);
    }
    return { ok: true, body };
  } catch {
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
  evaluatorToken: string,
  fetcher: typeof fetch = fetch,
): Promise<PolicyIntentStudyOutcome> {
  const res = await sendPolicyIntent({ action: "analyze", text }, evaluatorToken, fetcher);
  if (!res.ok) return res;
  if (!isRecord(res.body) || !isRecord(res.body.reference) || !isRecord(res.body.intent)) {
    return mapHttpError(502, null);
  }
  return {
    ok: true,
    reference: res.body.reference as unknown as PolicyIntentReference,
    intent: res.body.intent as unknown as PolicyIntentStudy,
  };
}

export async function postPolicyIntentReview(
  candidateConfig: PolicyConfigJson,
  evaluatorToken: string,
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

  const res = await sendPolicyIntent(payload, evaluatorToken, fetcher);
  if (!res.ok) return res;
  if (!isRecord(res.body) || !isRecord(res.body.reference) || !isRecord(res.body.intent)) {
    return mapHttpError(502, null);
  }
  return {
    ok: true,
    reference: res.body.reference as unknown as PolicyIntentReference,
    intent: res.body.intent as unknown as PolicyIntentStudy,
  };
}

export async function postPolicyIntentCompare(
  analysisId: string,
  revision: number,
  cases: ReadonlyArray<{ offerId: UIntDec; proposalId: UIntDec }>,
  evaluatorToken: string,
  fetcher: typeof fetch = fetch,
): Promise<PolicyIntentCompareOutcome> {
  const res = await sendPolicyIntent(
    { action: "compare", analysisId, revision, cases },
    evaluatorToken,
    fetcher,
  );
  if (!res.ok) return res;
  if (
    !isRecord(res.body) ||
    !Array.isArray(res.body.cases) ||
    !isRecord(res.body.snapshot) ||
    !isRecord(res.body.policyRef)
  ) {
    return mapHttpError(502, null);
  }

  return {
    ok: true,
    result: {
      sourceKind: "eth_call",
      originLabel: "Comparação revisada via Policy Studio (eth_call)",
      requestId: typeof res.body.requestId === "string" ? res.body.requestId : `intent-${analysisId}`,
      chainId: String(res.body.chainId ?? "31337"),
      snapshot: res.body.snapshot as unknown as SnapshotRefJson,
      policyRef: res.body.policyRef as unknown as PolicyRefJson,
      candidateHash: typeof res.body.candidateHash === "string" ? res.body.candidateHash : "",
      cases: res.body.cases as PolicyImpactCaseResult[],
      affectedOfferIds: Array.isArray(res.body.affectedOfferIds)
        ? res.body.affectedOfferIds.map(String)
        : [],
      reconsentOfferIds: Array.isArray(res.body.reconsentOfferIds)
        ? res.body.reconsentOfferIds.map(String)
        : [],
      humanReviewRequired: true,
      postActivationNote:
        "Propostas elegíveis na nova política continuam exigindo novo consentimento após ativação revisada.",
    },
  };
}

export async function postPolicyIntentHistory(
  evaluatorToken: string,
  fetcher: typeof fetch = fetch,
): Promise<PolicyIntentHistoryOutcome> {
  const res = await sendPolicyIntent({ action: "history" }, evaluatorToken, fetcher);
  if (!res.ok) return res;
  if (!isRecord(res.body) || !Array.isArray(res.body.studies)) {
    return mapHttpError(502, null);
  }
  return {
    ok: true,
    studies: res.body.studies as PolicyIntentStudyEntry[],
  };
}

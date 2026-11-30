export const REVIEW_ROUTES = ["no_flag","clarify","review_policy","out_of_scope","adversarial"] as const;
export const ADVISORY_STATUSES = ["assessed","needs_review","refused","unavailable","disabled","invalid_response"] as const;
export type ReviewRoute = (typeof REVIEW_ROUTES)[number];
export type AdvisoryStatus = (typeof ADVISORY_STATUSES)[number];
export type SourceMode = "live" | "replay";

export interface SemanticEvidence {
  clause_text: string;
  candidate_behavior: string;
  candidate_parameters: Readonly<Record<string, unknown>>;
  context: string;
}

export interface DecisionRequest {
  schema_version: "lapllace-advisory-v1";
  request_id: string;
  input: SemanticEvidence;
  candidate_policy_hash: string;
  question_set_version: string;
}

export interface DecisionResult {
  status: AdvisoryStatus;
  route: ReviewRoute | null;
  human_review_required: true;
  probabilities: Partial<Record<ReviewRoute, number>>;
  provider_confidence: number | null;
  provenance: {
    provider: string;
    requested_model: string;
    returned_model: string | null;
    model_version: string | null;
    deployment: string | null;
    question_set_version: string;
    input_hash: string;
    prompt_hash: string;
    source_mode: SourceMode;
    latency_ms: number;
    observed_usage: Record<string, string | number | null>;
  };
}

export interface DecisionProvider {
  assess(request: DecisionRequest, signal: AbortSignal): Promise<DecisionResult>;
}

export interface CaseSuggestion {
  rule_id: "APPROVAL" | "LOCKUP" | "CONCENTRATION" | "JURISDICTION";
  description: string;
  review_question: string;
}

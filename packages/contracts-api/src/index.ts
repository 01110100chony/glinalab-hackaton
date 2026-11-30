export const SCHEMA_VERSION = "1";
export const TOKEN_DECIMALS = "6";
export const ASSETS = ["EURf", "USDf"] as const;
export const BPS_SCALE = 10_000n;
export const ATOM_SCALE = 1_000_000n;
export const SEPOLIA_CHAIN_ID = "11155111";
export const POLICY_DOMAIN_LABEL = "LapLlace.PolicyConfig.v1";
export const JURISDICTIONS = { unknown: 0, A: 1, B: 2, C: 3 } as const;

export type UIntDec = string;
export type Hash32 = `0x${string}`;
export type Address = `0x${string}`;
export type Asset = (typeof ASSETS)[number];

export interface AssetPolicyJson {
  capBps: UIntDec;
  lockDurationSeconds: UIntDec;
}

export interface PolicyConfigJson {
  formatVersion: "1";
  eur: AssetPolicyJson;
  usd: AssetPolicyJson;
  pairsMask: UIntDec;
}

export interface PolicyRefJson {
  configHash: Hash32;
  activationEpoch: UIntDec;
}

export interface SnapshotRefJson {
  blockNumber: UIntDec;
  blockHash: Hash32;
  blockTimestamp: UIntDec;
  manifestHash: Hash32;
}

export const DEMO_SCENARIOS = ["transfer"] as const;
export const RECIPIENT_ROLES = ["approved","not-approved","blocked-jurisdiction","concentration-target"] as const;
export const ACTIONS = ["TRANSFER","APPROVE_SPEND","CREATE_OFFER","CREATE_PROPOSAL","WITHDRAW_PROPOSAL","REJECT_PROPOSAL","CANCEL_OFFER","ACCEPT_PROPOSAL"] as const;
export type DemoScenario = (typeof DEMO_SCENARIOS)[number];
export type RecipientRole = (typeof RECIPIENT_ROLES)[number];

type ProposalIds = { offerId: UIntDec; proposalId: UIntDec };
type ActionArgs = {
  TRANSFER: { asset: Asset; recipientRole: RecipientRole; amountAtoms: UIntDec };
  APPROVE_SPEND: { asset: Asset; amountAtoms: UIntDec };
  CREATE_OFFER: { baseAmountAtoms: UIntDec; expiresAt: UIntDec; expectedPolicy: PolicyRefJson };
  CREATE_PROPOSAL: { offerId: UIntDec; bidRateMicros: UIntDec; requestedExpiresAt: UIntDec; expectedPolicy: PolicyRefJson };
  WITHDRAW_PROPOSAL: ProposalIds;
  REJECT_PROPOSAL: ProposalIds;
  CANCEL_OFFER: { offerId: UIntDec };
  ACCEPT_PROPOSAL: ProposalIds & { expectedPolicy: PolicyRefJson; expectedTermsHash: Hash32 };
};

export type DemoAction = {
  [Action in keyof ActionArgs]: { action: Action; args: ActionArgs[Action] };
}[keyof ActionArgs];

export interface DemoSessionRequest {
  scenario: DemoScenario;
}

export const ERROR_CODES = ["INVALID_INPUT","NOT_AUTHORIZED","PARTY_NOT_APPROVED","APPROVAL_EXPIRED","LOCKUP_ACTIVE","CONCENTRATION_LIMIT","JURISDICTION_BLOCKED","BALANCE_TOO_LOW","ALLOWANCE_TOO_LOW","POLICY_CHANGED","ELIGIBILITY_CHANGED","ECONOMIC_WINDOW_CHANGED","OFFER_TERMINAL","PROPOSAL_TERMINAL","SELF_REVIEW_FORBIDDEN","REVIEW_MISMATCH","IDEMPOTENCY_CONFLICT","SNAPSHOT_UNAVAILABLE","RPC_UNAVAILABLE","TX_STATUS_UNKNOWN"] as const;

export interface ApiError {
  code: (typeof ERROR_CODES)[number];
  message: string;
  action: string;
  details: Record<string, string | boolean | null>;
  requestId: string;
  retryable: boolean;
}

export const RULE_FAILURE = {
  origin_not_approved: 1 << 0,
  recipient_not_approved: 1 << 1,
  approval_expired: 1 << 2,
  wallet_suspended_or_unlinked: 1 << 3,
  jurisdiction: 1 << 4,
  lockup: 1 << 5,
  concentration: 1 << 6,
} as const;

export const TRANSACTION_STATES = ["CREATED","SIGNED","BROADCAST","MINED_SUCCESS","MINED_REVERT","UNKNOWN"] as const;
export type TransactionState = (typeof TRANSACTION_STATES)[number];
export type OfferState = "OPEN" | "SETTLED" | "CANCELLED" | "EXPIRED";
export type ProposalState =
  | "LIVE" | "WITHDRAWN" | "REJECTED" | "SETTLED"
  | "EXPIRED" | "STALE_POLICY" | "INVALIDATED_BY_OFFER_STATE";

export type EvidenceOrigin = "fixture" | "replay" | "eth_call" | "broadcast" | "receipt";

export interface PriceBreakdown {
  grossQuoteAtoms: UIntDec;
  spreadAtoms: UIntDec;
  penaltyAtoms: UIntDec;
  sellerNetAtoms: UIntDec;
  treasuryAtoms: UIntDec;
  buyerTotalAtoms: UIntDec;
}

export * from "./decision.ts";

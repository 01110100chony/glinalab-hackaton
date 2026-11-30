import type {
  ApiError,
  Asset,
  DemoAction,
  EvidenceOrigin,
  PolicyConfigJson,
  RecipientRole,
  TransactionState,
  UIntDec,
} from "@lapllace/contracts-api";
import type { ErrorCode } from "./errorCatalog";

export type DataSourceMode = "development-fixture" | "live-api";

export type FixtureCondition =
  | "normal"
  | "lockup-active"
  | "eligibility-revoked"
  | "policy-changed"
  | "rpc-unavailable"
  | "tx-timeout-unknown"
  | "tx-reverted";

export type RuleId = "eligibility" | "jurisdiction" | "lockup" | "concentration";

export interface RuleEvaluationItem {
  id: RuleId;
  name: string;
  passed: boolean;
  summary: string;
  detail: string;
  limitText: string;
  conditionText: string;
}

export interface ConcentrationProjection {
  recipientGroupId: string;
  recipientWalletsCount: number;
  walletBreakdownAtoms: UIntDec[];
  beforeAtoms: UIntDec;
  transferAtoms: UIntDec;
  afterAtoms: UIntDec;
  fixedSupplyAtoms: UIntDec;
  capBps: UIntDec;
  capAtoms: UIntDec;
  maxAdditionalAtoms: UIntDec;
  beforePercentBps: UIntDec;
  afterPercentBps: UIntDec;
  exceedsCap: boolean;
}

export interface RecipientOption {
  role: RecipientRole;
  displayName: string;
  participantCode: string;
  groupId: string;
  jurisdictionCode: number;
  jurisdictionLabel: string;
  approved: boolean;
  walletsCount: number;
  walletBreakdownEurAtoms: UIntDec[];
  eurGroupBalanceAtoms: UIntDec;
  usdGroupBalanceAtoms: UIntDec;
  scenarioNote: string;
}

export interface SessionParticipant {
  displayName: string;
  participantCode: string;
  groupId: string;
  walletHint: string;
  jurisdictionCode: number;
  jurisdictionLabel: string;
  approved: boolean;
  validUntilEpoch: UIntDec;
  groupEpoch: UIntDec;
  walletEpoch: UIntDec;
  eurBalanceAtoms: UIntDec;
  usdBalanceAtoms: UIntDec;
  eurAllowanceInfo: string;
  usdAllowanceInfo: string;
  lockupBaseAtEpoch: UIntDec;
  lockupEndsAtEpoch: UIntDec;
}

export interface PolicySummary {
  label: string;
  config: PolicyConfigJson;
  activationEpoch: UIntDec;
  configHash: string | null;
  economicCycleDays: string;
}

export interface TransferSessionState {
  sessionId: string;
  mode: DataSourceMode;
  origin: EvidenceOrigin;
  networkLabel: string;
  chainId: string;
  fictionalNotice: string;
  expiresAtEpoch: UIntDec;
  participant: SessionParticipant;
  fixedSupply: Record<Asset, UIntDec>;
  policy: PolicySummary;
  recipients: RecipientOption[];
}

export interface TransferPreflightInput {
  asset: Asset;
  recipientRole: RecipientRole;
  amountAtoms: UIntDec;
  condition: FixtureCondition;
}

export interface CorrectiveSuggestion {
  label: string;
  patch: Partial<Pick<TransferPreflightInput, "asset" | "recipientRole" | "amountAtoms" | "condition">>;
}

export interface PreflightResponse {
  requestId: string;
  evaluatedAtEpoch: UIntDec;
  mode: DataSourceMode;
  origin: EvidenceOrigin;
  allowed: boolean;
  failureMask: number;
  primaryError: ApiError | null;
  availableAtEpoch: UIntDec | null;
  maxIncomingAtoms: UIntDec;
  policyLabel: string;
  activationEpoch: UIntDec;
  configHash: string | null;
  rules: RuleEvaluationItem[];
  concentration: ConcentrationProjection;
  correctiveSuggestion: CorrectiveSuggestion | null;
  actionPayload: Extract<DemoAction, { action: "TRANSFER" }>;
}

export interface ExecutionResponse {
  requestId: string;
  idempotencyKey: string;
  executedAtEpoch: UIntDec;
  mode: DataSourceMode;
  origin: EvidenceOrigin;
  txState: TransactionState;
  txHash: string | null;
  blockNumber: string | null;
  explorerUrl: string | null;
  error: ApiError | null;
  explanationSource: string;
  balancesUpdated: boolean;
  updatedSession: TransferSessionState;
}

export interface ActivityRecord {
  id: string;
  timestampEpoch: UIntDec;
  kind: "PREFLIGHT" | "EXECUTION";
  asset: Asset;
  amountAtoms: UIntDec;
  recipientRole: RecipientRole;
  recipientDisplay: string;
  outcomeLabel: string;
  tone: "ok" | "warn" | "danger" | "info";
  txState: TransactionState | "QUERY_ONLY";
  origin: EvidenceOrigin;
  mode: DataSourceMode;
  errorCode: ErrorCode | null;
  summary: string;
  txHash: string | null;
  explorerUrl: string | null;
  preflightSnapshot: PreflightResponse;
  executionSnapshot: ExecutionResponse | null;
}

export interface TransferGateway {
  readonly mode: DataSourceMode;
  createSession(): Promise<TransferSessionState>;
  preflightTransfer(session: TransferSessionState, input: TransferPreflightInput): Promise<PreflightResponse>;
  executeTransfer(
    session: TransferSessionState,
    input: TransferPreflightInput,
    preflight: PreflightResponse,
    idempotencyKey: string,
  ): Promise<ExecutionResponse>;
  reconcileTransfer(
    session: TransferSessionState,
    previousExecution: ExecutionResponse,
    input: TransferPreflightInput,
  ): Promise<ExecutionResponse>;
}

/**
 * Placeholder adapter skeleton for I10 live API wiring (B10/B11).
 * Not active in U10 where S01 fixtures govern the workbench.
 */
export function createHttpTransferGateway(baseUrl = ""): TransferGateway {
  const unavailable = (endpoint: string): never => {
    throw new Error(
      `Integração HTTP (${baseUrl}${endpoint}) pertence ao marco I10 após S02/B10/B11. Utilize o modo fixture em U10.`,
    );
  };
  return {
    mode: "live-api",
    async createSession() {
      return unavailable("/api/demo-sessions");
    },
    async preflightTransfer() {
      return unavailable("/api/preflight");
    },
    async executeTransfer() {
      return unavailable("/api/demo-actions");
    },
    async reconcileTransfer() {
      return unavailable("/api/transactions/:hash");
    },
  };
}

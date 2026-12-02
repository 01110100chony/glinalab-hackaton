import {
  RULE_FAILURE,
  type ApiError,
  type DemoAction,
  type EvidenceOrigin,
  type Hash32,
  type PolicyRefJson,
  type PriceBreakdown,
  type SnapshotRefJson,
  type TransactionState,
  type UIntDec,
} from "./index.ts";

type ReadEvidence = {
  origin: Extract<EvidenceOrigin, "fixture" | "replay" | "eth_call">;
  requestId?: string;
  chainId: UIntDec;
  snapshot: SnapshotRefJson;
  policyRef: PolicyRefJson;
};

type Participant = { groupId: string; balanceAtoms: UIntDec; groupBalanceAtoms: UIntDec };

export type TransferEvidenceInput = ReadEvidence & Extract<DemoAction, { action: "TRANSFER" }>["args"] & {
  requestId: string;
  materialResult: {
    allowed: boolean;
    failureMask: UIntDec;
    primaryReason: string | null;
    availableAt: UIntDec;
    maxIncomingAtoms: UIntDec;
  };
  administrativeResult: { allowed: boolean; code: string | null };
  sender?: Participant;
  recipient?: Participant;
  supplyAtoms?: UIntDec;
};

const transferRules = [
  ["approval", RULE_FAILURE.origin_not_approved | RULE_FAILURE.recipient_not_approved |
    RULE_FAILURE.approval_expired | RULE_FAILURE.wallet_suspended_or_unlinked],
  ["lockup", RULE_FAILURE.lockup],
  ["concentration", RULE_FAILURE.concentration],
  ["jurisdiction", RULE_FAILURE.jurisdiction],
] as const;
const knownMask = transferRules.reduce((mask, [, bits]) => mask | bits, 0);

function sourceOf({ origin, requestId, chainId, snapshot, policyRef }: ReadEvidence) {
  const { blockNumber, blockHash, blockTimestamp, manifestHash } = snapshot;
  const { configHash, activationEpoch } = policyRef;
  return {
    origin, requestId: requestId ?? null, chainId,
    snapshot: { blockNumber, blockHash, blockTimestamp, manifestHash },
    policyRef: { configHash, activationEpoch },
  };
}

function participantOf(participant?: Participant) {
  if (!participant) return null;
  const { groupId, balanceAtoms, groupBalanceAtoms } = participant;
  return { groupId, balanceAtoms, groupBalanceAtoms };
}

export function projectTransferEvidence(input: TransferEvidenceInput) {
  const { allowed, failureMask, primaryReason, availableAt, maxIncomingAtoms } = input.materialResult;
  const mask = /^(0|[1-9][0-9]{0,2})$/.test(failureMask) ? Number(failureMask) : -1;
  const coherent = mask >= 0 && (mask & ~knownMask) === 0 && allowed === (mask === 0);
  return {
    version: "1" as const,
    action: "TRANSFER" as const,
    source: sourceOf(input),
    asset: input.asset,
    recipientRole: input.recipientRole,
    amountAtoms: input.amountAtoms,
    sender: participantOf(input.sender),
    recipient: participantOf(input.recipient),
    supplyAtoms: input.supplyAtoms ?? null,
    evaluator: {
      kind: "aggregate" as const,
      functionName: "previewTransfer" as const,
      result: coherent ? { allowed, failureMask, primaryReason, availableAt, maxIncomingAtoms } : null,
      rules: transferRules.map(([rule, bits]) => ({
        rule,
        status: !coherent ? "UNOBSERVED" as const : (mask & bits) !== 0 ? "VIOLATED" as const : "SATISFIED" as const,
      })),
    },
    simulation: {
      functionName: "transfer" as const,
      allowed: input.administrativeResult.allowed,
      code: input.administrativeResult.code,
    },
  };
}

export type ScopedAttempt = { requestId: string; status: TransactionState; txHash?: Hash32 };
export type ScopedReceiptLookup = ScopedAttempt & {
  txHash: Hash32;
  receipt: {
    origin: "receipt";
    status: "success" | "reverted";
    blockNumber: UIntDec;
    blockHash: Hash32;
  } | null;
};

const sameHash = (left?: Hash32, right?: Hash32) =>
  left !== undefined && right !== undefined && left.toLowerCase() === right.toLowerCase();

const statusProgress: Record<TransactionState, number> = {
  CREATED: 0, SIGNED: 1, BROADCAST: 2, UNKNOWN: 3, MINED_SUCCESS: 4, MINED_REVERT: 4,
};
const receiptStatus = {
  MINED_SUCCESS: "success",
  MINED_REVERT: "reverted",
} as const;

export function projectTransactionEvidence(
  attempt: ScopedAttempt,
  lookup?: ScopedReceiptLookup,
  mode: "observed" | "fixture" | "replay" = "observed",
) {
  const lookupStatus = lookup?.status;
  const expected = lookupStatus === "MINED_SUCCESS" || lookupStatus === "MINED_REVERT" ? receiptStatus[lookupStatus] : null;
  const consistentReceipt = expected === null ? lookup?.receipt === null :
    lookup?.receipt?.origin === "receipt" && lookup.receipt.status === expected;
  const current = statusProgress[attempt.status];
  const matches = lookup && lookupStatus && lookup.requestId === attempt.requestId &&
    sameHash(lookup.txHash, attempt.txHash) && consistentReceipt &&
    (lookupStatus === attempt.status || statusProgress[lookupStatus] > current);
  const receipt = matches ? lookup.receipt : null;
  return {
    version: "1" as const,
    mode,
    requestId: attempt.requestId,
    status: matches ? lookup.status : attempt.status,
    txHash: attempt.txHash ?? null,
    receipt: receipt ? {
      origin: receipt.origin,
      status: receipt.status,
      blockNumber: receipt.blockNumber,
      blockHash: receipt.blockHash,
    } : null,
  };
}

export type SettlementEvidenceInput = ReadEvidence & {
  offerId: UIntDec;
  proposalId: UIntDec;
  termsHash: Hash32;
  baseAmountAtoms: UIntDec;
  price: Omit<PriceBreakdown, "treasuryAtoms" | "buyerTotalAtoms"> & { totalBuyerAtoms: UIntDec };
  preflight: (ReadEvidence & {
    requestId: string;
    offerId: UIntDec;
    proposalId: UIntDec;
    termsHash: Hash32;
    allowed: boolean;
    code: ApiError["code"] | null;
  }) | null;
};

export type MarketHistoryItem = {
  event: string;
  txHash: Hash32;
  blockNumber: UIntDec;
  blockHash: Hash32;
  logIndex: UIntDec;
  details: Record<string, unknown>;
};

export function projectSettlementEvidence(
  input: SettlementEvidenceInput,
  execution?: ReturnType<typeof projectTransactionEvidence>,
  history: readonly MarketHistoryItem[] = [],
) {
  const { offerId, proposalId, termsHash, baseAmountAtoms, price, preflight } = input;
  const { grossQuoteAtoms, spreadAtoms, penaltyAtoms, sellerNetAtoms, totalBuyerAtoms } = price;
  const treasuryAtoms = String(BigInt(spreadAtoms) + BigInt(penaltyAtoms));
  const receipt = execution?.receipt;
  const txHash = execution?.txHash;
  const mode = input.origin === "eth_call" ? "observed" : input.origin;
  const matchingMode = execution?.mode === mode;
  const settled = matchingMode && receipt?.status === "success" && txHash ? history.find((log) =>
    log.event === "TradeSettled" && sameHash(log.txHash, txHash) &&
    log.blockNumber === receipt.blockNumber && sameHash(log.blockHash, receipt.blockHash) &&
    log.details.offerId === offerId && log.details.proposalId === proposalId &&
    typeof log.details.termsHash === "string" && log.details.termsHash.toLowerCase() === termsHash.toLowerCase() &&
    log.details.baseAmountAtoms === baseAmountAtoms && log.details.sellerNetAtoms === sellerNetAtoms &&
    log.details.treasuryAtoms === treasuryAtoms,
  ) : undefined;
  const matchedPreflight = preflight && preflight.chainId === input.chainId && preflight.origin === input.origin &&
    sameHash(preflight.snapshot.manifestHash, input.snapshot.manifestHash) &&
    preflight.offerId === offerId && preflight.proposalId === proposalId && sameHash(preflight.termsHash, termsHash);
  return {
    version: "1" as const,
    action: "ACCEPT_PROPOSAL" as const,
    functionName: "acceptProposal" as const,
    source: sourceOf(input),
    offerId, proposalId, termsHash,
    price: { grossQuoteAtoms, spreadAtoms, penaltyAtoms, sellerNetAtoms, treasuryAtoms, buyerTotalAtoms: totalBuyerAtoms },
    preflight: matchedPreflight ? { source: sourceOf(preflight), allowed: preflight.allowed, code: preflight.code } : null,
    plan: {
      kind: "conceptual" as const,
      legs: [
        { asset: "EURf", from: "seller", to: "buyer", amountAtoms: baseAmountAtoms },
        { asset: "USDf", from: "buyer", to: "seller", amountAtoms: sellerNetAtoms },
        { asset: "USDf", from: "buyer", to: "treasury", amountAtoms: treasuryAtoms },
      ] as const,
    },
    event: settled ? {
      kind: "event" as const,
      mode,
      name: "TradeSettled" as const,
      txHash: settled.txHash,
      blockHash: settled.blockHash,
      blockNumber: settled.blockNumber,
      logIndex: settled.logIndex,
    } : null,
  };
}

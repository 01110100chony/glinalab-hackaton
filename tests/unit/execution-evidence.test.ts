import assert from "node:assert/strict";
import { test } from "node:test";
import {
  projectSettlementEvidence,
  projectTransactionEvidence,
  projectTransferEvidence,
  type MarketHistoryItem,
  type ScopedAttempt,
  type ScopedReceiptLookup,
  type SettlementEvidenceInput,
  type TransferEvidenceInput,
} from "@lapllace/contracts-api/execution-evidence";

const blockHash = `0x${"91".repeat(32)}` as const;
const txHash = `0x${"af".repeat(32)}` as const;
const termsHash = `0x${"12".repeat(32)}` as const;
const source = {
  origin: "fixture",
  requestId: "fixture-read",
  chainId: "31337",
  snapshot: { blockNumber: "26", blockHash, blockTimestamp: "1777000100", manifestHash: blockHash },
  policyRef: { configHash: termsHash, activationEpoch: "2" },
} as const;

const transfer: TransferEvidenceInput = {
  ...source,
  asset: "EURf",
  recipientRole: "concentration-target",
  amountAtoms: "30000000",
  materialResult: {
    allowed: false, failureMask: "96", primaryReason: "LOCKUP_ACTIVE",
    availableAt: "1777000200", maxIncomingAtoms: "10000000",
  },
  administrativeResult: { allowed: false, code: "TRANSFER_RESTRICTED" },
};

test("projects the four rule verdicts from the aggregate and keeps simulation separate", () => {
  const projection = projectTransferEvidence(transfer);
  assert.equal(projection.source.origin, "fixture");
  assert.equal(projection.evaluator.kind, "aggregate");
  assert.deepEqual(projection.evaluator.rules, [
    { rule: "approval", status: "SATISFIED" },
    { rule: "lockup", status: "VIOLATED" },
    { rule: "concentration", status: "VIOLATED" },
    { rule: "jurisdiction", status: "SATISFIED" },
  ]);
  assert.equal(projection.simulation.code, "TRANSFER_RESTRICTED");

  const balanceLimited = projectTransferEvidence({
    ...transfer,
    materialResult: { ...transfer.materialResult, allowed: true, failureMask: "0", primaryReason: null },
    administrativeResult: { allowed: false, code: "BALANCE_TOO_LOW" },
  });
  assert.equal(balanceLimited.evaluator.rules.every(({ status }) => status === "SATISFIED"), true);
  assert.equal(balanceLimited.simulation.allowed, false);
});

test("leaves the four rule verdicts unobserved for an unknown bit or inconsistent mask", () => {
  for (const failureMask of ["128", "00", "0"]) {
    const projection = projectTransferEvidence({ ...transfer, materialResult: { ...transfer.materialResult, failureMask } });
    assert.equal(projection.evaluator.result, null);
    assert.equal(projection.evaluator.rules.every(({ status }) => status === "UNOBSERVED"), true);
  }
});

const attempt: ScopedAttempt = { requestId: "same-attempt", status: "UNKNOWN", txHash };
const lookup: ScopedReceiptLookup = {
  requestId: attempt.requestId, status: "MINED_SUCCESS", txHash,
  receipt: { origin: "receipt", status: "success", blockNumber: "27", blockHash },
};

test("attaches a receipt only to the matching attempt and keeps unconfirmed states", () => {
  assert.deepEqual(projectTransactionEvidence(attempt, lookup).receipt, lookup.receipt);
  for (const mismatched of [
    { ...lookup, requestId: "another-attempt" },
    { ...lookup, txHash: termsHash },
  ]) {
    const projection = projectTransactionEvidence(attempt, mismatched);
    assert.equal(projection.status, "UNKNOWN");
    assert.equal(projection.receipt, null);
  }
  const contradiction = projectTransactionEvidence(attempt, { ...lookup, status: "MINED_REVERT" });
  assert.equal(contradiction.status, "UNKNOWN");
  assert.equal(contradiction.receipt, null);
  const terminal: ScopedAttempt = { ...attempt, status: "MINED_SUCCESS" };
  assert.equal(projectTransactionEvidence(terminal, { ...lookup, status: "SIGNED", receipt: null }).status, "MINED_SUCCESS");
  const reversed: ScopedReceiptLookup = { ...lookup, status: "MINED_REVERT", receipt: { ...lookup.receipt!, status: "reverted" } };
  assert.equal(projectTransactionEvidence(terminal, reversed).receipt, null);
  assert.equal(projectTransactionEvidence({ requestId: attempt.requestId, status: "CREATED" }, lookup).txHash, null);
});

test("binds the observed market event to the successful receipt and the displayed terms", () => {
  const input: SettlementEvidenceInput = {
    ...source, offerId: "3", proposalId: "4", termsHash, baseAmountAtoms: "30000000", preflight: null,
    price: {
      grossQuoteAtoms: "32340000", spreadAtoms: "323400", penaltyAtoms: "323400",
      sellerNetAtoms: "31693200", totalBuyerAtoms: "32340000",
    },
  };
  const event: MarketHistoryItem = {
    event: "TradeSettled", txHash, blockNumber: "27", blockHash, logIndex: "5",
    details: { offerId: "3", proposalId: "4", termsHash, baseAmountAtoms: "30000000",
      sellerNetAtoms: "31693200", treasuryAtoms: "646800" },
  };
  const execution = projectTransactionEvidence(attempt, lookup, "fixture");
  const projection = projectSettlementEvidence(input, execution, [event]);
  assert.equal(projection.price.buyerTotalAtoms, "32340000");
  assert.equal(projection.price.treasuryAtoms, "646800");
  assert.equal(projection.plan.kind, "conceptual");
  assert.deepEqual(projection.plan.legs.map(({ amountAtoms }) => amountAtoms), ["30000000", "31693200", "646800"]);
  assert.equal(projection.event?.name, "TradeSettled");
  assert.equal(projection.event?.mode, "fixture");
  assert.equal(projectSettlementEvidence(input, projectTransactionEvidence(attempt, lookup), [event]).event, null);
  assert.equal(projectSettlementEvidence(input, execution, [{ ...event, blockHash: termsHash }]).event, null);
  assert.equal(projectSettlementEvidence(input, execution, [{ ...event, details: { ...event.details, offerId: "2" } }]).event, null);
  assert.equal(projectSettlementEvidence(input, projectTransactionEvidence(attempt), [event]).event, null);

  const preflight = { ...source, offerId: "3", proposalId: "4", termsHash, allowed: true, code: null, snapshot: { ...source.snapshot, blockNumber: "25" } };
  assert.equal(projectSettlementEvidence({ ...input, preflight }).preflight?.source.snapshot.blockNumber, "25");
  assert.equal(projectSettlementEvidence({ ...input, preflight: { ...preflight, proposalId: "5" } }).preflight, null);
  assert.equal(projectSettlementEvidence({ ...input, preflight: { ...preflight, origin: "eth_call" } }).preflight, null);
  assert.equal(projectSettlementEvidence({
    ...input, preflight: { ...preflight, snapshot: { ...preflight.snapshot, manifestHash: txHash } },
  }).preflight, null);
});

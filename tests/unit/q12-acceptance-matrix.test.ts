import assert from "node:assert/strict";
import { test } from "node:test";
import { type EvidenceCase, verifyMatrix } from "./q12-acceptance-matrix.ts";

const hash = (digits: number) => "0x" + digits.toString(16).padStart(64, "0");
const candidateSha = "a".repeat(40);

function marketCase(success: boolean) {
  const id = success ? "I20-settled" : "I20-revoked";
  const terms = {
    seller: "seller", buyer: "buyer", treasury: "treasury", baseToken: "EURf", quoteToken: "USDf",
    baseAtoms: "10", sellerNetAtoms: "7", spreadAtoms: "2", penaltyAtoms: "1", totalBuyerAtoms: "10",
    consentedEpochs: {
      seller: { groupEpoch: "1", walletEpoch: "1" },
      buyer: { groupEpoch: "2", walletEpoch: "2" },
      treasury: { groupEpoch: "1", walletEpoch: "1" },
    },
  };
  const before = {
    blockNumber: "40", blockHash: hash(40), policy: { configHash: hash(99), activationEpoch: "1" },
    walletEpochs: structuredClone(terms.consentedEpochs),
    totalSupplyAtoms: { EURf: "1000", USDf: "1000" },
    offer: { id: "1", proposalId: "2", termsHash: hash(80), state: "OPEN" },
    positions: {
      "EURf/seller": { balanceAtoms: "30", allowanceAtoms: "10" },
      "EURf/buyer": { balanceAtoms: "10", allowanceAtoms: null },
      "USDf/buyer": { balanceAtoms: "10", allowanceAtoms: "10" },
      "USDf/seller": { balanceAtoms: "0", allowanceAtoms: null },
      "USDf/treasury": { balanceAtoms: "1", allowanceAtoms: null },
    },
  };
  if (!success) before.walletEpochs.buyer.groupEpoch = "3";
  const after = { ...structuredClone(before), blockNumber: "41", blockHash: hash(41) };
  if (success) {
    after.offer.state = "SETTLED";
    after.positions["EURf/seller"] = { balanceAtoms: "20", allowanceAtoms: "0" };
    after.positions["EURf/buyer"].balanceAtoms = "20";
    after.positions["USDf/buyer"] = { balanceAtoms: "0", allowanceAtoms: "0" };
    after.positions["USDf/seller"].balanceAtoms = "7";
    after.positions["USDf/treasury"].balanceAtoms = "4";
  }
  const receipt = {
    status: success ? "success" : "reverted", hash: hash(success ? 100 : 101),
    blockHash: hash(41), blockNumber: "41", confirmations: "2", gasUsed: "40000", effectiveGasPriceWei: "9",
    settledEvents: success ? 1 : 0,
    legs: success ? [
      { token: "EURf", from: "seller", to: "buyer", amountAtoms: "10", spendAllowance: true },
      { token: "USDf", from: "buyer", to: "seller", amountAtoms: "7", spendAllowance: true },
      { token: "USDf", from: "buyer", to: "treasury", amountAtoms: "3", spendAllowance: true },
    ] : [],
  };
  const publicReceipt = { hash: receipt.hash, blockHash: receipt.blockHash, blockNumber: receipt.blockNumber, status: receipt.status };
  const first = { state: "UNKNOWN", requestAlias: "test-1", hash: receipt.hash, nonce: "0" };
  return {
    id, origin: "fixture", before, after, receipt, terms, chain: { id: "31337", manifestHash: hash(7) },
    clientOutcome: success ? "MINED_SUCCESS" : "MINED_REVERT", refresh: { first, reloaded: structuredClone(first), rpcSubmissions: 1 },
    contextA: { alias: "a", leaseAlias: "one", wallet: "seller", publicAfter: structuredClone(after), publicReceipt: structuredClone(publicReceipt) },
    contextB: { alias: "b", leaseAlias: "two", wallet: "buyer", publicAfter: structuredClone(after), publicReceipt: structuredClone(publicReceipt), foreignPrivateStatus: 404 },
  };
}

test("requires real evidence even when a local settlement and revert balance", () => {
  const report = verifyMatrix({ candidateSha, cases: [marketCase(true), marketCase(false)] });
  assert.deepEqual(report.results, {
    "I10-allowed": "awaiting", "I10-denied": "awaiting", "I20-settled": "local-or-incomplete", "I20-revoked": "local-or-incomplete",
  });
  assert.equal(report.realEvidenceComplete, false);
});

test("rejects a conflicting receipt in the second anonymous context and a reissued unknown", () => {
  const receiptDrift = marketCase(true);
  receiptDrift.contextB.publicReceipt.hash = hash(999);
  assert.throws(() => verifyMatrix({ candidateSha, cases: [receiptDrift] }));
  const replay = marketCase(true);
  replay.refresh.rpcSubmissions = 2;
  assert.throws(() => verifyMatrix({ candidateSha, cases: [replay] }));
});

test("rejects partial balance or allowance changes despite equal contexts", () => {
  const partial = marketCase(false);
  partial.after.positions["USDf/buyer"].allowanceAtoms = "9";
  partial.contextA.publicAfter = structuredClone(partial.after);
  partial.contextB.publicAfter = structuredClone(partial.after);
  assert.throws(() => verifyMatrix({ candidateSha, cases: [partial] }), /USDf\/buyer/u);
});

test("keeps an I10 preflight-only refusal as incomplete real evidence", () => {
  const fixture = marketCase(false);
  fixture.id = "I10-denied";
  fixture.clientOutcome = "PREFLIGHT_DENIED";
  const entry = {
    ...fixture, receipt: null, refresh: undefined,
    transfer: { token: "EURf", from: "seller", to: "buyer", amountAtoms: "10", delegated: false },
    contextA: { ...fixture.contextA, publicReceipt: null }, contextB: { ...fixture.contextB, publicReceipt: null },
  };
  assert.equal(verifyMatrix({ candidateSha, cases: [entry] }).results[fixture.id], "local-or-incomplete");
});

function dualDenial(id: "I10-denied" | "I20-revoked"): EvidenceCase {
  const fixture = marketCase(false);
  return {
    ...fixture,
    id,
    origin: "sepolia",
    chain: { ...fixture.chain, id: "11155111" },
    clientOutcome: "PREFLIGHT_DENIED",
    transfer: id === "I10-denied" ? { token: "EURf", from: "seller", to: "buyer", amountAtoms: "10", delegated: false } : undefined,
    contextA: { ...fixture.contextA, browserObserved: true, foreignPrivateStatus: 404 },
    contextB: { ...fixture.contextB, browserObserved: true },
    refresh: undefined,
    uiDenial: {
      origin: "eth_call", allowed: false, uiSubmissions: 0, reason: "ELIGIBILITY_CHANGED",
      blockHash: fixture.before.blockHash, blockNumber: fixture.before.blockNumber,
      configHash: fixture.before.policy.configHash, activationEpoch: fixture.before.policy.activationEpoch,
    },
    revertEvidence: "chain-outside-ui",
  };
}

test("requires UI simulation and separate chain revert evidence for both negative cases", () => {
  for (const id of ["I10-denied", "I20-revoked"] as const) {
    const entry = dualDenial(id);
    const result = (value: EvidenceCase) => verifyMatrix({ candidateSha, cases: [value] }).results[id];
    assert.equal(result(entry), "observed-sepolia");
    assert.equal(result({ ...entry, revertEvidence: undefined }), "local-or-incomplete");
    assert.equal(result({ ...entry, uiDenial: undefined, clientOutcome: "MINED_REVERT" }), "local-or-incomplete");
    assert.throws(() => result({ ...entry, uiDenial: { ...entry.uiDenial!, blockHash: hash(555) } }));
    assert.throws(() => result({ ...entry, uiDenial: { ...entry.uiDenial!, uiSubmissions: 1 as 0 } }), /must not submit/u);
    assert.throws(() => result({ ...entry, receipt: { ...entry.receipt!, status: "success" } }));
  }
});

test("requires reciprocal 404s and binds the participating wallets to their roles", () => {
  for (const id of ["I10-denied", "I20-revoked"] as const) {
    const entry = dualDenial(id);
    const result = (value: EvidenceCase) => verifyMatrix({ candidateSha, cases: [value] }).results[id];
    assert.equal(result({ ...entry, contextA: { ...entry.contextA, foreignPrivateStatus: undefined } }), "local-or-incomplete");
    assert.throws(() => result({ ...entry, contextA: { ...entry.contextA, foreignPrivateStatus: 200 } }));
    assert.throws(() => result({ ...entry, contextA: { ...entry.contextA, wallet: entry.contextB.wallet } }));
    assert.throws(() => result({ ...entry, contextA: { ...entry.contextA, wallet: "unrelated" } }), /wallet of context A/u);
  }
  const revoked = dualDenial("I20-revoked");
  revoked.contextB.wallet = "unrelated";
  assert.throws(() => verifyMatrix({ candidateSha, cases: [revoked] }), /wallet of context B/u);
});

test("requires observed fixed supply from both blocks even when all sampled balances match", () => {
  const entry = dualDenial("I20-revoked");
  const after = () => {
    entry.contextA.publicAfter = structuredClone(entry.after);
    entry.contextB.publicAfter = structuredClone(entry.after);
  };
  const verify = () => verifyMatrix({ candidateSha, cases: [entry] }).results[entry.id];
  assert.equal(verify(), "observed-sepolia");
  entry.after.totalSupplyAtoms = { EURf: "1001", USDf: "1000" };
  after();
  assert.throws(verify, /Fixed supply changed/u);
  entry.after.totalSupplyAtoms = undefined;
  after();
  assert.throws(verify, /both blocks/u);
  entry.before.totalSupplyAtoms = entry.after.totalSupplyAtoms = { EURf: "1000" };
  after();
  assert.equal(verify(), "local-or-incomplete");
});

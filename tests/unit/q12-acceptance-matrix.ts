import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

type Epochs = Record<string, { groupEpoch: string; walletEpoch: string }>;
type Leg = { token: string; from: string; to: string; amountAtoms: string; spendAllowance: boolean };
type State = {
  blockNumber: string; blockHash: string; policy: { configHash: string; activationEpoch: string }; walletEpochs: Epochs;
  positions: Record<string, { balanceAtoms: string; allowanceAtoms: string | null }>;
  totalSupplyAtoms?: Record<string, string>;
  offer?: { id: string; proposalId: string; termsHash: string; state: string };
};
type PublicReceipt = { hash: string; blockHash: string; blockNumber: string; status: string };
type Receipt = PublicReceipt & {
  confirmations: string; gasUsed: string; effectiveGasPriceWei: string; legs: Leg[]; settledEvents?: number;
};
type Context = {
  alias: string; leaseAlias: string; wallet: string; publicAfter: State; publicReceipt: PublicReceipt | null;
  browserObserved?: boolean; foreignPrivateStatus?: number;
};
type Pending = { state: string; requestAlias: string; hash: string; nonce: string };
type UiDenial = {
  origin: "eth_call"; allowed: false; blockNumber: string; blockHash: string;
  configHash: string; activationEpoch: string; reason: string; uiSubmissions: 0;
};
export type EvidenceCase = {
  id: string; origin: string; chain: { id: string; manifestHash: string }; contextA: Context; contextB: Context;
  before: State; after: State; receipt: Receipt | null; clientOutcome: string;
  transfer?: { token: string; from: string; to: string; amountAtoms: string; delegated: boolean };
  terms?: {
    seller: string; buyer: string; treasury: string; baseToken: string; quoteToken: string;
    baseAtoms: string; sellerNetAtoms: string; spreadAtoms: string; penaltyAtoms: string; totalBuyerAtoms: string;
    consentedEpochs: Epochs;
  };
  refresh?: { first: Pending; reloaded: Pending; rpcSubmissions: number };
  uiDenial?: UiDenial;
  revertEvidence?: "chain-outside-ui";
};

const digest = /^0x(?!0{64}$)[a-f0-9]{64}$/u;
const uint = /^(0|[1-9][0-9]*)$/u;
const ids = ["I10-allowed", "I10-denied", "I20-settled", "I20-revoked"];
const key = (token: string, wallet: string) => `${token}/${wallet}`;

function atoms(value: unknown) {
  assert.ok(typeof value === "string" && uint.test(value), "Expected unsigned decimal atoms");
  return BigInt(value);
}

function observedBlock(state: State) {
  assert.match(state.blockHash, digest);
  return atoms(state.blockNumber);
}

function receiptEvidence(receipt: Receipt, before: State, after: State, success: boolean) {
  assert.equal(receipt.status, success ? "success" : "reverted");
  assert.match(receipt.hash, digest);
  assert.match(receipt.blockHash, digest);
  const included = atoms(receipt.blockNumber);
  assert.ok(observedBlock(before) < included && observedBlock(after) >= included);
  if (after.blockNumber === receipt.blockNumber) assert.equal(after.blockHash, receipt.blockHash);
  assert.ok(atoms(receipt.confirmations) >= 2n);
  assert.ok(atoms(receipt.gasUsed) > 0n);
  atoms(receipt.effectiveGasPriceWei);
}

function changes(before: State, after: State, legs: Leg[]) {
  const deltas = new Map<string, bigint>();
  const spent = new Map<string, bigint>();
  for (const { token, from, to, amountAtoms, spendAllowance } of legs) {
    assert.notEqual(from, to);
    const amount = atoms(amountAtoms);
    assert.ok(amount > 0n);
    for (const [wallet, value] of [[from, -amount], [to, amount]] as const) {
      const slot = key(token, wallet);
      assert.ok(Object.hasOwn(before.positions, slot), "Missing position touched by the receipt");
      deltas.set(slot, (deltas.get(slot) ?? 0n) + value);
    }
    if (spendAllowance) spent.set(key(token, from), (spent.get(key(token, from)) ?? 0n) + amount);
  }
  assert.deepEqual(Object.keys(before.positions).sort(), Object.keys(after.positions).sort());
  for (const [slot, start] of Object.entries(before.positions)) {
    const end = after.positions[slot];
    assert.equal(atoms(end.balanceAtoms), atoms(start.balanceAtoms) + (deltas.get(slot) ?? 0n), slot);
    const used = spent.get(slot) ?? 0n;
    if (start.allowanceAtoms === null) {
      assert.equal(used, 0n);
      assert.equal(end.allowanceAtoms, null);
    } else {
      const allowance = atoms(start.allowanceAtoms);
      const infinite = allowance === (1n << 256n) - 1n;
      assert.equal(atoms(end.allowanceAtoms), allowance - (infinite ? 0n : used), slot);
    }
  }
}

function verifiesSupply(before: State, after: State, tokens: string[]) {
  if (before.totalSupplyAtoms === undefined && after.totalSupplyAtoms === undefined) return false;
  assert.ok(before.totalSupplyAtoms && after.totalSupplyAtoms, "Supply observations must include both blocks");
  assert.deepEqual(before.totalSupplyAtoms, after.totalSupplyAtoms, "Fixed supply changed during the case");
  for (const total of Object.values(before.totalSupplyAtoms)) assert.ok(atoms(total) > 0n, "Supply must be positive");
  return tokens.every((token) => Object.hasOwn(before.totalSupplyAtoms!, token));
}

function evaluate(entry: EvidenceCase) {
  const { id, contextA, contextB, chain, before, after, receipt, terms } = entry;
  assert.notEqual(contextA.alias, contextB.alias);
  assert.notEqual(contextA.leaseAlias, contextB.leaseAlias);
  assert.notEqual(contextA.wallet, contextB.wallet);
  assert.equal(contextB.foreignPrivateStatus, 404);
  if (contextA.foreignPrivateStatus !== undefined) assert.equal(contextA.foreignPrivateStatus, 404);
  const publicReceipt = receipt
    ? { hash: receipt.hash, blockHash: receipt.blockHash, blockNumber: receipt.blockNumber, status: receipt.status } : null;
  for (const context of [contextA, contextB]) {
    assert.deepEqual(context.publicAfter, after, "Independent contexts must identify the same post-state");
    assert.deepEqual(context.publicReceipt, publicReceipt);
  }
  assert.match(chain.manifestHash, digest);
  assert.match(before.policy.configHash, digest);
  atoms(before.policy.activationEpoch);
  assert.deepEqual(before.policy, after.policy);
  assert.deepEqual(before.walletEpochs, after.walletEpochs, "Sample epochs after the setup mutation and before the attempted transaction");
  for (const epochs of Object.values(before.walletEpochs)) {
    atoms(epochs.groupEpoch);
    atoms(epochs.walletEpoch);
  }
  assert.ok(observedBlock(after) >= observedBlock(before));

  const ledger = new Set(Object.keys(before.positions));
  let tokens: string[];
  assert.ok(Object.keys(before.walletEpochs).length > 1);
  const success = id.endsWith("allowed") || id.endsWith("settled");
  if (receipt) receiptEvidence(receipt, before, after, success);
  else assert.equal(id, "I10-denied", "Only an I10 preflight-only denial may lack a receipt");
  if (entry.uiDenial) {
    const denial = entry.uiDenial;
    assert.ok(!success, "A denial cannot describe a successful case");
    assert.equal(entry.clientOutcome, "PREFLIGHT_DENIED");
    assert.equal(denial.origin, "eth_call");
    assert.equal(denial.allowed, false);
    assert.equal(denial.uiSubmissions, 0, "The denied UI must not submit");
    assert.ok(typeof denial.reason === "string" && denial.reason.trim().length);
    assert.equal(denial.blockNumber, before.blockNumber);
    assert.equal(denial.blockHash, before.blockHash);
    assert.equal(denial.configHash, before.policy.configHash);
    assert.equal(denial.activationEpoch, before.policy.activationEpoch);
  }
  if (entry.revertEvidence !== undefined) {
    assert.ok(!success && receipt, "An external revert requires a mined receipt");
    assert.equal(entry.revertEvidence, "chain-outside-ui");
  }

  if (id.startsWith("I10")) {
    assert.ok(entry.transfer);
    const { token, from, to, amountAtoms, delegated } = entry.transfer;
    tokens = [token];
    if (!delegated) assert.equal(contextA.wallet, from, "I10 sender must be the wallet of context A");
    assert.ok(ledger.has(key(token, from)) && ledger.has(key(token, to)));
    assert.ok(before.walletEpochs[from] && before.walletEpochs[to]);
    if (success) {
      assert.ok(receipt);
      assert.deepEqual(receipt.legs, [{ token, from, to, amountAtoms, spendAllowance: delegated }]);
      assert.equal(entry.clientOutcome, "MINED_SUCCESS");
    } else {
      if (!entry.uiDenial) assert.equal(entry.clientOutcome, receipt ? "MINED_REVERT" : "PREFLIGHT_DENIED");
      assert.deepEqual(receipt?.legs ?? [], []);
    }
  } else {
    assert.ok(terms && receipt && before.offer && after.offer);
    const { seller, buyer, treasury, baseToken, quoteToken, baseAtoms, sellerNetAtoms, spreadAtoms, penaltyAtoms, totalBuyerAtoms, consentedEpochs } = terms;
    tokens = [baseToken, quoteToken];
    assert.equal(contextA.wallet, seller, "I20 seller must be the wallet of context A");
    assert.equal(contextB.wallet, buyer, "I20 buyer must be the wallet of context B");
    assert.notEqual(baseToken, quoteToken);
    assert.equal(new Set([seller, buyer, treasury]).size, 3);
    assert.equal(atoms(totalBuyerAtoms), atoms(sellerNetAtoms) + atoms(spreadAtoms) + atoms(penaltyAtoms));
    for (const [token, wallet] of [[baseToken, seller], [baseToken, buyer], [quoteToken, buyer], [quoteToken, seller], [quoteToken, treasury]]) {
      assert.ok(ledger.has(key(token, wallet)) && before.walletEpochs[wallet] && consentedEpochs[wallet]);
    }
    assert.equal(before.offer.id, after.offer.id);
    assert.equal(before.offer.proposalId, after.offer.proposalId);
    assert.match(before.offer.termsHash, digest);
    assert.equal(before.offer.termsHash, after.offer.termsHash);
    assert.equal(before.offer.state, "OPEN");
    if (success) {
      assert.deepEqual(before.walletEpochs, consentedEpochs);
      assert.equal(after.offer.state, "SETTLED");
      assert.equal(entry.clientOutcome, "MINED_SUCCESS");
      assert.equal(receipt.settledEvents, 1);
      const charge = atoms(spreadAtoms) + atoms(penaltyAtoms);
      const expected: Leg[] = [
        { token: baseToken, from: seller, to: buyer, amountAtoms: baseAtoms, spendAllowance: true },
        { token: quoteToken, from: buyer, to: seller, amountAtoms: sellerNetAtoms, spendAllowance: true },
      ];
      if (charge > 0n) expected.push({ token: quoteToken, from: buyer, to: treasury, amountAtoms: String(charge), spendAllowance: true });
      assert.deepEqual(receipt.legs, expected);
    } else {
      assert.notDeepEqual(before.walletEpochs, consentedEpochs);
      assert.deepEqual(before.offer, after.offer);
      if (!entry.uiDenial) assert.equal(entry.clientOutcome, "MINED_REVERT");
      assert.equal(receipt.settledEvents, 0);
      assert.deepEqual(receipt.legs, []);
    }
  }
  changes(before, after, receipt?.legs ?? []);
  const supplyObserved = verifiesSupply(before, after, tokens);
  if (entry.refresh) {
    const { first, reloaded, rpcSubmissions } = entry.refresh;
    assert.equal(first.state, "UNKNOWN");
    assert.deepEqual(first, reloaded, "Refresh must keep the original request, hash and nonce");
    assert.match(first.hash, digest);
    assert.equal(first.hash, receipt?.hash);
    atoms(first.nonce);
    assert.equal(rpcSubmissions, 1);
  }
  return entry.origin === "sepolia" && chain.id === "11155111"
    && Boolean(receipt) && (success ? Boolean(entry.refresh) : Boolean(entry.uiDenial) && entry.revertEvidence === "chain-outside-ui")
    && contextA.browserObserved === true && contextB.browserObserved === true
    && contextA.foreignPrivateStatus === 404 && supplyObserved;
}

export function verifyMatrix(input: { candidateSha: string; cases: EvidenceCase[] }) {
  assert.match(input.candidateSha, /^[a-f0-9]{40}$/u);
  assert.ok(Array.isArray(input.cases));
  const entries = new Map(input.cases.map((entry) => [entry.id, entry]));
  assert.equal(entries.size, input.cases.length);
  assert.ok([...entries.keys()].every((id) => ids.includes(id)));
  const receipts = input.cases.flatMap(({ receipt }) => receipt ? [receipt.hash] : []);
  assert.equal(new Set(receipts).size, receipts.length, "Separate cases must use separate transactions");
  const results = Object.fromEntries(ids.map((id) => [
    id, entries.has(id) ? (evaluate(entries.get(id)!) ? "observed-sepolia" : "local-or-incomplete") : "awaiting",
  ]));
  // The command validates evidence consistency. Release and integration acceptance remain with A1.
  return { candidateSha: input.candidateSha, results,
    realEvidenceComplete: Object.values(results).every((status) => status === "observed-sepolia") };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [file, ...extra] = process.argv.slice(2);
  try {
    assert.ok(file && extra.length === 0, "Usage: node q12-acceptance-matrix.ts evidence.json");
    const result = verifyMatrix(JSON.parse(readFileSync(file, "utf8")));
    console.log(JSON.stringify(result, null, 2));
    if (!result.realEvidenceComplete) process.exitCode = 1;
  } catch {
    console.error("Independent verification failed: invalid or inconsistent evidence");
    process.exitCode = 1;
  }
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { keccak256, toFunctionSelector, toHex, zeroHash } from "viem";
import { buildMigration, buildPlan, deploy, i10Reserve, migrationCaps, sellerGroup } from "./market-i20-plan.mjs";
import { checkReceipt, decodeReviewed, resolveStep, rpcEnvelope, seedAuthorization, verifyNegativeSimulation } from "./market-i20.mjs";
import { checkRoundReadiness, summarizeRound } from "./market-i20-readiness.mjs";

const hash = n => toHex(n, { size: 32 });
const hex = n => toHex(n);
const ts = 1796094000n;
const seller = "0x0000000000000000000000000000000000000100";
const json = (value) => Buffer.from(JSON.stringify(value, (_key, item) => typeof item === "bigint" ? String(item) : item));

function makeState() {
  const players = Object.fromEntries(["admin", "seller", "buyer", "treasury"].map((role, idx) => {
    const nonce = idx ? 0n : 26n;
    return [role, { address: role === "seller" ? seller : deploy[role], sequence: [nonce, nonce, nonce],
      nativeWei: [10n ** 17n, 0n, 296976000000000n, 0n][idx],
      wallet: { suspended: false, epoch: 1n, groupId: role === "seller" ? sellerGroup : hash(idx) }, group: { validUntil: ts + 50000n },
      eur: role === "seller" ? 60000000n : 100000000n, usd: 320000000n, eurGroup: 150000000n,
      usdGroup: role === "buyer" ? 320000000n : 140000000n,
      eurBaseAt: ts - 604800n, usdBaseAt: ts - 604800n, eurAllowance: 0n, usdAllowance: 0n }];
  }));
  return { head: { number: "0x64", hash: hash(100) }, timestamp: ts, baseFee: 8n, pendingBaseFee: 8n,
    players, controls: { economicWindowEnd: ts + 100000n, cycleStartsAt: ts - 1000n },
    migration: [{ id: "link-seller", hash: hash(10) }, { id: "seed-seller", hash: hash(11) }],
    active: { configHash: hash(1), activationEpoch: 1n } };
}

function report() {
  const state = makeState();
  return { state, plan: buildPlan(state) };
}

test("bounds 14 operations by actor, preserves I10, and requires mined terms before encoding an accept", () => {
  const raw = json(report());
  const plan = decodeReviewed(raw, keccak256(raw));
  assert.equal(plan.steps.length, 14);
  assert.equal(plan.seller, seller);
  assert.equal(plan.phase, "rehearsal");
  assert.throws(() => buildPlan({ ...makeState(), migration: undefined }), /Seed/);
  assert.deepEqual(plan.steps.filter(step => step.role === "admin").map(step => step.nonce), ["26", "27", "28", "29"]);
  assert.equal(plan.i10Reserve, String(i10Reserve));
  assert.equal(BigInt(plan.actorFunding.buyer) + 296976000000000n, BigInt(plan.buyerCap));
  assert.equal(plan.steps.filter(step => step.role === "admin").reduce((sum, step) => sum + BigInt(step.worstWei), 0n),
    BigInt(plan.prepareCostWei));
  assert.throws(() => decodeReviewed(raw, hash(1)), /Digest/);
  const edited = report();
  edited.plan.steps[0].to = deploy.buyer;
  const tampered = json(edited);
  assert.throws(() => decodeReviewed(tampered, keccak256(tampered)), /rodada I20/);
  const accept = plan.steps.find(step => step.id === "positive-accept");
  assert.equal(accept.gas, "952504");
  assert.equal(plan.sellerCap, "598309095729440");
  assert.equal(plan.gasCostWei, "1315718410514912");
  assert.equal(accept.data, null);
  assert.throws(() => resolveStep(accept, new Map()), /termsHash/);
  const resolved = resolveStep(accept, new Map([["positive-proposal", { offerId: 7n, proposalId: 9n, termsHash: hash(2) }]]));
  assert.equal(resolved.data.slice(0, 10), toFunctionSelector("acceptProposal(uint256,uint256,(bytes32,uint64),bytes32)"));
  assert.deepEqual(resolved.args, [7n, 9n, { configHash: hash(1), activationEpoch: 1n }, hash(2)]);
});

test("partitions the positive sequence and reserves revert and restore separately", () => {
  const raw = json(report());
  const round = decodeReviewed(raw, keccak256(raw));
  const summary = summarizeRound(round);
  assert.deepEqual(summary.positive.steps.map(step => step.id), ["positive-offer", "positive-proposal", "positive-seller-approve",
    "positive-buyer-approve", "positive-accept"]);
  assert.deepEqual(summary.positive.steps[1].awaiting, ["positive-offer:OfferCreated.offerId"]);
  assert.deepEqual(summary.positive.steps.at(-1).awaiting, ["positive-offer:offerId", "positive-proposal:proposalId/termsHash"]);
  assert.deepEqual(summary.negativeAccept.gasCostByActorWei, { seller: 52111408337824n });
  assert.deepEqual(summary.restoration.gasCostByActorWei, { admin: 10000001600000n });
  assert.equal(Object.values(summary).flatMap(phase => Object.values(phase.gasCostByActorWei)).reduce((a, b) => a + b),
    BigInt(round.gasCostWei));
});

test("checks the two ordered funding receipts and rejects absent or stale funding evidence", async () => {
  const raw = json(report());
  const plan = decodeReviewed(raw, keccak256(raw));
  const headers = new Map(Array.from({ length: 4 }, (_, i) => [hex(100 + i), {
    number: hex(100 + i), hash: hash(100 + i), parentHash: hash(99 + i), baseFeePerGas: "0x8", timestamp: hex(ts + BigInt(i)),
  }]));
  const observed = new Map(plan.steps.slice(0, 2).map((row, i) => {
    const envelope = rpcEnvelope(resolveStep(row, new Map()));
    const block = headers.get(hex(101 + i));
    const tx = { ...envelope, hash: hash(41 + i), input: envelope.data, chainId: hex(deploy.chainId),
      blockNumber: block.number, blockHash: block.hash, transactionIndex: "0x0" };
    return [tx.hash, { tx, receipt: { from: tx.from, to: tx.to, type: tx.type, transactionHash: tx.hash,
      blockNumber: tx.blockNumber, blockHash: tx.blockHash, transactionIndex: tx.transactionIndex, status: "0x1",
      gasUsed: "0x5208", effectiveGasPrice: hex(100000008) } }];
  }));
  let buyerNonce = 0n;
  let buyerBalance = BigInt(plan.buyerCap);
  let head = headers.get(hex(103));
  const rpc = async (method, [a, b] = []) => {
    switch (method) {
      case "eth_chainId": return hex(deploy.chainId);
      case "eth_getBlockByNumber": return ["latest", "pending"].includes(a) ? head : headers.get(a);
      case "eth_getTransactionByHash": return observed.get(a)?.tx;
      case "eth_getTransactionReceipt": return observed.get(a)?.receipt;
      case "eth_getTransactionCount": return a === deploy.buyer ? hex(buyerNonce) : "0x0";
      case "eth_getBalance": {
        assert.equal(b.requireCanonical, true);
        if (a === plan.seller) return b.blockHash === hash(100) ? "0x0" : hex(BigInt(plan.sellerCap));
        if (b.blockHash === hash(101)) return hex(296976000000000n);
        if (b.blockHash === hash(102)) return hex(BigInt(plan.buyerCap));
        return hex(buyerBalance);
      }
      default: assert.fail(`Unexpected ${method}`);
    }
  };
  const hashes = [...observed.keys()];
  const good = await checkRoundReadiness(rpc, plan, hashes);
  assert.equal(good.status, "FUNDING_RECONCILED_REVIEW_ONLY");
  assert.equal(good.next, "positive-offer");
  assert.equal((await checkRoundReadiness(rpc, plan, [hashes[0], null])).funding[1].status, "HASH_REQUIRED");
  await assert.rejects(checkRoundReadiness(rpc, plan, hashes.toReversed()), /envelope/);
  buyerNonce++;
  buyerBalance--;
  const blocked = await checkRoundReadiness(rpc, plan, hashes);
  assert.equal(blocked.status, "BLOCKED");
  assert.equal(blocked.actors[1].funded, false);
  assert.equal(blocked.actors[1].stable, false);
  assert.equal(blocked.next, null);
  head.baseFeePerGas = "0x11";
  head.timestamp = hex(BigInt(plan.expiresAt));
  const expired = await checkRoundReadiness(rpc, plan, hashes);
  assert.deepEqual(expired.blockers, ["buyer:INSUFFICIENT_NATIVE_RESERVE", "buyer:NONCE_CHANGED", "FEE_CAP", "EXPIRED"]);
  head = headers.get(hex(102));
  assert.equal((await checkRoundReadiness(rpc, plan, hashes)).funding[1].status, "UNCONFIRMED");
});

test("accepts only the isolated eligibility revert without logs on the same snapshot", () => {
  const head = { number: "0x64", hash: hash(100) };
  const block = { number: "0x65", parentHash: head.hash,
    calls: [{ status: "0x0", gasUsed: hex(161886), logs: [], returnData: toFunctionSelector("EligibilityChanged()") }] };
  assert.equal(verifyNegativeSimulation([block], head), 161886n);
  assert.throws(() => verifyNegativeSimulation([block, block], head), /sucessor/);
  assert.throws(() => verifyNegativeSimulation([{ ...block, parentHash: hash(2) }], head), /sucessor/);
  assert.throws(() => verifyNegativeSimulation([{ ...block, calls: [{ ...block.calls[0], logs: [{}] }] }], head), /sem logs/);
});

test("funding receipt matches the exact envelope and change in canonical balance after confirmation", async () => {
  const raw = json(report());
  const plan = decodeReviewed(raw, keccak256(raw));
  const step = resolveStep(plan.steps[0], new Map());
  const envelope = rpcEnvelope(step);
  const tx = { ...envelope, hash: hash(1), input: envelope.data, chainId: hex(deploy.chainId), blockNumber: "0x65",
    blockHash: hash(101), transactionIndex: "0x0" };
  const receipt = { from: envelope.from, to: envelope.to, blockNumber: tx.blockNumber, blockHash: tx.blockHash,
    transactionHash: tx.hash, transactionIndex: tx.transactionIndex, logs: [], type: "0x2", status: "0x1", gasUsed: "0x5208",
    effectiveGasPrice: hex(100000008) };
  let credited = envelope.value;
  const rpc = async (method, [a, b]) => {
    switch (method) {
      case "eth_getTransactionByHash": return tx;
      case "eth_getTransactionReceipt": return receipt;
      case "eth_getBlockByNumber": return a === "0x65" ? { number: "0x65", hash: hash(101), parentHash: hash(100), baseFeePerGas: "0x8" } :
        { number: "0x64", hash: hash(100) };
      case "eth_getBalance":
        assert.equal(a, seller);
        assert.equal(b.requireCanonical, true);
        return b.blockHash === hash(100) ? "0x0" : credited;
      default: throw new Error(`Unexpected mock ${method}`);
    }
  };
  assert.equal((await checkReceipt(rpc, step, tx.hash, { number: "0x65" })).status, "UNCONFIRMED");
  assert.equal((await checkReceipt(rpc, step, tx.hash, { number: "0x66" })).status, "CONFIRMED");
  credited = "0x0";
  await assert.rejects(checkReceipt(rpc, step, tx.hash, { number: "0x66" }), /posição nativa/i);
  tx.nonce = "0x1d";
  await assert.rejects(checkReceipt(rpc, step, tx.hash, { number: "0x66" }), /envelope/);
});

test("separates the new seller's link and 60 EURf seed from custody and gas funding", () => {
  const state = makeState();
  const actor = state.players.seller;
  Object.assign(actor, { eur: 0n, usd: 0n, wallet: { ...actor.wallet, groupId: zeroHash, epoch: 0n } });
  state.players.buyer.nativeWei = i10Reserve;
  const plan = buildMigration(state);
  assert.deepEqual(plan.steps.map(step => [step.id, step.from, step.to]), [
    ["link-seller", deploy.admin, deploy.eligibility], ["top-up-buyer-seed", deploy.admin, deploy.buyer],
    ["seed-seller", deploy.buyer, deploy.eur],
  ]);
  assert.deepEqual(plan.steps.at(-1).args, [seller, 60000000n]);
  assert.equal(plan.buyerTopUp, migrationCaps.seed * 100000016n);
  state.players.buyer.nativeWei += plan.buyerTopUp;
  delete state.migration;
  const bytes = json({ state, plan: buildMigration(state) });
  const authorized = decodeReviewed(bytes, keccak256(bytes));
  assert.deepEqual(authorized.steps.map(step => [step.id, step.gas]), [["link-seller", "304843"], ["seed-seller", "270873"]]);
  assert.equal(authorized.gasCostWei, "57571609211456");
  actor.eurGroup = 160000001n;
  assert.throws(() => buildMigration(state), /cap/);
  actor.address = deploy.passiveApproved;
  assert.throws(() => buildMigration(state), /distinto/);
});

test("binds the revised gas cap to the approved seed and preserves the original link authorization", () => {
  const state = makeState();
  const seller = state.players.seller;
  Object.assign(seller, { address: "0xB26Bb1511526631C5f36591495B567274661034b", eur: 0n, usd: 0n,
    wallet: { ...seller.wallet, groupId: zeroHash, epoch: 0n } });
  const plan = JSON.parse(json(buildMigration(state)));
  const [link, seed] = plan.steps.map(step => resolveStep(step, new Map()));
  const reviewed = "0xf5ae16bd603609d876f2266616db84ba19e191e91d43d381dd717f7f5fe539c9";
  const authorization = seedAuthorization(seed, reviewed);
  assert.deepEqual(authorization.step, { ...seed, gas: "274482", worstWei: "27448204391712" });
  assert.match(authorization.digest, /^0x[0-9a-f]{64}$/);
  assert.notEqual(authorization.digest, reviewed);
  assert.deepEqual(seedAuthorization(link, reviewed), { step: link, digest: reviewed });
  assert.deepEqual(seedAuthorization(seed, hash(2)), { step: seed, digest: hash(2) });
  assert.throws(() => seedAuthorization({ ...seed, nonce: "1" }, reviewed), /revisão autorizada/);
  assert.throws(() => seedAuthorization({ ...seed, args: [seller.address, 1n] }, reviewed), /revisão autorizada/);
});

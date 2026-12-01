import assert from "node:assert/strict";
import { test } from "node:test";
import { keccak256, toFunctionSelector, toHex } from "viem";
import { buildPlan, deploy, i10Reserve } from "./market-i20-plan.mjs";
import { checkReceipt, decodeReviewed, resolveStep, rpcEnvelope, verifyNegativeSimulation } from "./market-i20.mjs";

const hash = n => toHex(n, { size: 32 });
const hex = n => toHex(n);
const ts = 1796094000n;
const json = (value) => Buffer.from(JSON.stringify(value, (_key, item) => typeof item === "bigint" ? String(item) : item));

function makeState() {
  const players = Object.fromEntries(["admin", "seller", "buyer", "treasury"].map((role, idx) => {
    const nonce = idx ? 0n : 26n;
    return [role, { address: deploy[role], sequence: [nonce, nonce, nonce], nativeWei: [10n ** 17n, 0n, 296976000000000n, 0n][idx],
      wallet: { suspended: false }, group: { validUntil: ts + 50000n },
      eur: 100000000n, usd: 320000000n, eurGroup: 150000000n, usdGroup: role === "buyer" ? 320000000n : 140000000n,
      eurBaseAt: ts - 604800n, usdBaseAt: ts - 604800n, eurAllowance: 0n, usdAllowance: 0n }];
  }));
  return { head: { number: "0x64", hash: hash(100) }, timestamp: ts, baseFee: 8n, pendingBaseFee: 8n,
    players, controls: { economicWindowEnd: ts + 100000n, cycleStartsAt: ts - 1000n },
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
  assert.equal(accept.data, null);
  assert.throws(() => resolveStep(accept, new Map()), /termsHash/);
  const resolved = resolveStep(accept, new Map([["positive-proposal", { offerId: 7n, proposalId: 9n, termsHash: hash(2) }]]));
  assert.equal(resolved.data.slice(0, 10), toFunctionSelector("acceptProposal(uint256,uint256,(bytes32,uint64),bytes32)"));
  assert.deepEqual(resolved.args, [7n, 9n, { configHash: hash(1), activationEpoch: 1n }, hash(2)]);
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
        assert.equal(a, deploy.seller);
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

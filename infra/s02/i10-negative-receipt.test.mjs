import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decodeFunctionData, encodeErrorResult, encodeFunctionData, encodeFunctionResult, keccak256, toHex } from "viem";
import { restrictedCurrencyAbi as abi } from "../../packages/chain/src/abi/transfer.ts";
import { proveNegativeReceipt, reviewedNegativeScope } from "./i10-negative-receipt.mjs";
import { reviewedNegative0712Scope } from "./i10-negative-0712.mjs";

const recipient = "0x15DBeed8cc4197da6EbfEE834C7dFf0897FD1D62";
const sender = "0x9C0b98B39c731717041f87EDdFC43bd1ebCE4864";
const token = "0xF25502f3C145667A48D1BbC44cca5266778Fe8f4";
const market = "0x75637e82DC059ffF67A3623fD74CE62fc92182a7";
const usd = "0xB7Ef03f80A5A22463C2f2D0Be5505872a5fC6ABf";
const data = encodeFunctionData({ abi, functionName: "transfer", args: [recipient, 30000000n] });
const hash = value => toHex(value, { size: 32 });
const txHash = hash(50);
const fixtureRuntime = "0x60006000fd";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const bytes = value => Buffer.from(JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v));
const proof0712 = readFileSync(new URL("../../docs/evidence/g1-negative-0712-public2-preview.json", import.meta.url));
const decision = { primaryFailure: 3, failureMask: 2n, availableAt: 1795929600n, maxIncomingAtoms: 210000000n,
  configHash: "0xdc6509b79596ca0f1b8e8f6a73b51bf6b13cae3d19c7575a285ff0f0574c88f7", activationEpoch: 1n };
const revert = (mask = 2n) => encodeErrorResult({ abi, errorName: "TransferRestricted",
  args: [3, mask, decision.availableAt, decision.maxIncomingAtoms] });

function scopeFixture(change = () => {}) {
  const preview = { status: "REVIEW_ONLY", chainId: "11155111", sender, token, nonce: "2", amount: "30000000", value: "0",
    type: "eip1559", blockHash: hash(18), blockNumber: "18", negative: { recipient, calldata: data,
      status: "0x0", gasUsed: "70173", returnData: revert(), decision: { ...decision } } };
  const review = { schemaVersion: 1, chainId: "11155111", from: sender, to: token, nonce: "2", value: "0", data,
    gas: "87717", maxFeePerGas: "100000016", maxPriorityFeePerGas: "100000000", type: "eip1559", accessList: [] };
  change(review, preview);
  const previewBytes = bytes(preview);
  const reviewBytes = bytes({ previewSha256: digest(previewBytes), ...review });
  return { reviewBytes, reviewDigest: digest(reviewBytes), previewBytes };
}

function scope(change) {
  const { reviewBytes, reviewDigest, previewBytes } = scopeFixture(change);
  return reviewedNegativeScope(reviewBytes, reviewDigest, previewBytes);
}

function localRpc(change = () => {}) {
  const block = (number, transactions = []) => ({ number: toHex(number), hash: hash(number),
    parentHash: hash(number - 1), transactions, baseFeePerGas: "0x8" });
  const gasUsed = 70173n;
  const price = 100000008n;
  const blocks = new Map([18, 19, 20, 21].map(n => [toHex(n), block(n, n === 20 ? [hash(49), txHash] : [])]));
  const tx = { hash: txHash, from: sender, to: token, input: data, type: "0x2", nonce: "0x2", gas: toHex(87717n), value: "0x0",
    maxFeePerGas: toHex(100000016n), maxPriorityFeePerGas: toHex(100000000n), accessList: [], chainId: toHex(11155111),
    blockNumber: "0x14", blockHash: hash(20), transactionIndex: "0x1" };
  const receipt = { transactionHash: txHash, type: "0x2", status: "0x0", from: sender, to: token, blockNumber: tx.blockNumber,
    blockHash: tx.blockHash, transactionIndex: tx.transactionIndex, contractAddress: null, logs: [], logsBloom: toHex(0, { size: 256 }),
    gasUsed: toHex(gasUsed), effectiveGasPrice: toHex(price) };
  const state = { tx, receipt, blocks, chain: toHex(11155111), latest: "0x15", nonceAfter: 3n, senderBefore: 90000000n,
    senderAfter: 90000000n, recipientBefore: 40000000n, recipientAfter: 40000000n, allowanceAfter: 0n,
    nativeCost: gasUsed * price, decisionAfter: decision, runtime: fixtureRuntime };
  change(state);
  return async (method, params = []) => {
    const [arg, tag] = params;
    if (method === "eth_chainId") return state.chain;
    if (method === "eth_getBlockByNumber") return state.blocks.get(arg === "latest" ? state.latest : arg);
    if (method === "eth_getTransactionByHash") return state.tx;
    if (method === "eth_getTransactionReceipt") return state.receipt;
    assert.equal(tag.requireCanonical, true);
    const after = tag.blockHash === hash(20);
    if (method === "eth_getTransactionCount") return toHex(after ? state.nonceAfter : 2n);
    if (method === "eth_getBalance") return toHex(296976000000000n - (after ? state.nativeCost : 0n));
    if (method === "eth_getCode") {
      assert.equal(arg, token);
      return state.runtime;
    }
    assert.equal(method, "eth_call");
    const call = decodeFunctionData({ abi, data: arg.data });
    switch (call.functionName) {
      case "previewTransfer":
        assert.equal(arg.to, token);
        assert.deepEqual(call.args, [sender, recipient, 30000000n]);
        return encodeFunctionResult({ abi, functionName: call.functionName, result: after ? state.decisionAfter : decision });
      case "balanceOf": {
        assert.equal(arg.to, token);
        const wallet = call.args[0];
        assert.ok([sender, recipient].includes(wallet));
        const position = wallet === sender ? "sender" : "recipient";
        return encodeFunctionResult({ abi, functionName: call.functionName, result: state[position + (after ? "After" : "Before")] });
      }
      case "allowance":
        assert.ok([token, usd].includes(arg.to));
        assert.deepEqual(call.args, [sender, market]);
        return encodeFunctionResult({ abi, functionName: call.functionName, result: after ? state.allowanceAfter : 0n });
      default: assert.fail(`Unexpected call ${call.functionName}`);
    }
  };
}

test("binds the reviewed bytes, exact nonce, limits and simulated policy revert", () => {
  assert.equal(scope().nonce, 2n);
  assert.equal(scope().tokenRuntime, "0xccf09f0aa4c322f3ccf945b5b3b1e41bd29c094c5ae90a586765573cba984b2e");
  assert.equal(scope(review => { review.maxFeePerGas = "1000000000"; }).maxFee, 1000000000n);
  const { reviewBytes, reviewDigest, previewBytes } = scopeFixture();
  assert.throws(() => reviewedNegativeScope(reviewBytes, "f".repeat(64), previewBytes), /Digest/);
  assert.throws(() => reviewedNegativeScope(reviewBytes, reviewDigest, Buffer.concat([previewBytes, Buffer.from(" ")])), /prévia simulada/);
  assert.throws(() => scope(review => { review.nonce = "3"; }), /Prévia não corresponde/);
  assert.throws(() => scope(review => { review.gas = "87718"; }), /fora do escopo/);
  assert.throws(() => scope(review => { review.to = market; }), /fora do escopo/);
  assert.throws(() => scope((_review, preview) => { preview.negative.returnData = revert(4n); }), /Revert ABI/);
});

test("0712 verifies the reviewed digest and refuses a different slot, recipient or budget", () => {
  const accepted = reviewedNegative0712Scope(proof0712, digest(proof0712));
  assert.equal(accepted.nonce, 0n);
  assert.equal(accepted.maxFee * accepted.gasLimit, 877171403472n);
  assert.throws(() => reviewedNegative0712Scope(proof0712, "f".repeat(64)), /Digest/);
  for (const change of [
    p => { p.instance = "g1-0712-contingencia-1"; },
    p => { p.transaction.recipient = p.transaction.from; },
    p => { p.transaction.maxTotalWei = "1"; },
    p => { p.simulation.negativeReturnData = "0x"; },
  ]) {
    const doc = JSON.parse(proof0712);
    change(doc);
    const rewritten = bytes(doc);
    assert.throws(() => reviewedNegative0712Scope(rewritten, digest(rewritten)), /0712/);
  }
});

test("0712 checks explicit group balances, supply, and inclusion deadline", async () => {
  const reviewed = { ...reviewedNegative0712Scope(proof0712, digest(proof0712)), tokenRuntime: keccak256(fixtureRuntime) };
  const reference = JSON.parse(proof0712);
  const parentNumber = BigInt(reviewed.anchor.number) + 1n;
  const minedNumber = parentNumber + 1n;
  const parent = { number: toHex(parentNumber), hash: hash(parentNumber) };
  const mined = { number: toHex(minedNumber), hash: hash(minedNumber), parentHash: parent.hash, baseFeePerGas: "0x8",
    timestamp: toHex(reviewed.notAfter - 1n), transactions: [txHash] };
  const head = { number: toHex(minedNumber + 1n), hash: hash(minedNumber + 1n) };
  const price = 10_000_008n;
  const gasUsed = 70_173n;
  const fixture = (supplyAfter, time = mined.timestamp) => async (method, [arg, block] = []) => {
    if (method === "eth_chainId") return toHex(11155111);
    if (method === "eth_getBlockByNumber") return new Map([[reviewed.anchor.number, reviewed.anchor], [parent.number, parent],
      [mined.number, { ...mined, timestamp: time }], ["latest", head], [head.number, head]]).get(arg);
    const binding = { from: reviewed.sender, to: reviewed.token, type: "0x2", transactionIndex: "0x0", blockNumber: mined.number, blockHash: mined.hash };
    if (method === "eth_getTransactionByHash") return { ...binding, hash: txHash, nonce: "0x0", input: reviewed.transferData,
      value: "0x0", gas: toHex(reviewed.gasLimit), maxFeePerGas: toHex(reviewed.maxFee), maxPriorityFeePerGas: toHex(reviewed.tip), accessList: [], chainId: toHex(11155111) };
    if (method === "eth_getTransactionReceipt") return { ...binding, transactionHash: txHash, status: "0x0",
      logs: [], logsBloom: toHex(0, { size: 256 }), contractAddress: null, gasUsed: toHex(gasUsed), effectiveGasPrice: toHex(price) };
    const after = block.blockHash === mined.hash;
    if (method === "eth_getTransactionCount") return after ? "0x1" : "0x0";
    if (method === "eth_getBalance") return toHex(299610000000000n - (after ? gasUsed * price : 0n));
    if (method === "eth_getCode") return fixtureRuntime;
    assert.equal(method, "eth_call");
    const { functionName } = decodeFunctionData({ abi, data: arg.data });
    const expected = { ...reviewed.expected, primaryFailure: 3, activationEpoch: 1n, failureMask: 2n };
    const values = { totalSupply: after ? supplyAfter : BigInt(reference.positions.supply), balanceOf: 40_000_000n,
      groupBalance: 150_000_000n, previewTransfer: expected };
    return encodeFunctionResult({ abi, functionName, result: values[functionName] });
  };
  assert.equal((await proveNegativeReceipt(fixture(1_000_000_000n), reviewed, txHash)).status, "CONFIRMED_REVERT");
  await assert.rejects(proveNegativeReceipt(fixture(1_000_000_001n), reviewed, txHash), /supply/);
  await assert.rejects(proveNegativeReceipt(fixture(1_000_000_000n, toHex(reviewed.notAfter)), reviewed, txHash), /janela/);
});

test("corroborates a confirmed revert with the policy simulation and conserved positions", async () => {
  const reviewed = { ...scope(), tokenRuntime: keccak256(fixtureRuntime) };
  const result = await proveNegativeReceipt(localRpc(), reviewed, txHash);
  assert.equal(result.status, "CONFIRMED_REVERT");
  assert.equal(result.receipt.status, "0x0");
  assert.deepEqual(result.receipt.logs, []);
  assert.equal(result.receipt.costWei, 7017300561384n);
  assert.ok(!Object.hasOwn(result.receipt, "returnData"));
  assert.equal(result.causeEvidence.returnData, revert());
  assert.equal(result.positions.parent.senderEur, result.positions.block.senderEur);
  assert.equal(result.positions.parent.recipientEur, result.positions.block.recipientEur);
  assert.equal(result.i10BrowserStatus, "NOT_ADJUDICATED");
});

test("rejects changes in EURf positions, G2 allowances, nonce, runtime or policy", async () => {
  const reviewed = { ...scope(), tokenRuntime: keccak256(fixtureRuntime) };
  for (const [change, error] of [
    [s => { s.senderAfter--; }, /Saldos EURf/],
    [s => { s.recipientAfter++; }, /Saldos EURf/],
    [s => { s.allowanceAfter++; }, /allowances/],
    [s => { s.nativeCost++; }, /débito nativo/],
    [s => { s.nonceAfter++; }, /Nonce no bloco/],
    [s => { s.runtime = "0x"; }, /Runtime EURf/],
    [s => { s.decisionAfter = { ...decision, activationEpoch: 2n }; }, /decisão da prévia/],
  ]) await assert.rejects(proveNegativeReceipt(localRpc(change), reviewed, txHash), error);
});

test("rejects divergent chain, envelope, logs and inclusion before historical reads", async () => {
  const reviewed = scope();
  for (const [change, error] of [
    [s => { s.chain = "0x1"; }, /Sepolia/],
    [s => { s.latest = "0x14"; }, /duas confirmações/],
    [s => { s.tx.nonce = "0x3"; }, /Envelope minerado/],
    [s => { s.tx.from = recipient; }, /Envelope minerado/],
    [s => { s.tx.to = market; }, /Envelope minerado/],
    [s => { s.tx.input = "0x"; }, /Envelope minerado/],
    [s => { s.tx.maxFeePerGas = toHex(1000000000n); }, /Envelope minerado/],
    [s => { s.receipt.status = "0x1"; }, /revert sem logs/],
    [s => { s.receipt.logs = [{}]; }, /revert sem logs/],
    [s => { s.blocks.get("0x14").hash = hash(24); }, /cadeia canônica/],
    [s => { s.blocks.get("0x14").transactions[1] = hash(51); }, /índice incompatível/],
    [s => { s.receipt.gasUsed = toHex(87717n); }, /Gás ou preço efetivo/],
    [s => { s.receipt.effectiveGasPrice = toHex(100000009n); }, /Gás ou preço efetivo/],
  ]) await assert.rejects(proveNegativeReceipt(localRpc(change), reviewed, txHash), error);
});

test("rechecks canonical inclusion after reading positions", async () => {
  const reviewed = { ...scope(), tokenRuntime: keccak256(fixtureRuntime) };
  const rpc = localRpc();
  let readsOfInclusion = 0;
  const reorg = async (method, params) => {
    const result = await rpc(method, params);
    if (method === "eth_getBlockByNumber" && params[0] === "0x14" && ++readsOfInclusion === 2) {
      return { ...result, hash: hash(25) };
    }
    return result;
  };
  await assert.rejects(proveNegativeReceipt(reorg, reviewed, txHash), /cadeia canônica/);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters, encodeEventTopics, encodeFunctionResult, keccak256, toHex } from "viem";
import { eligibilityRegistryAbi } from "../../packages/chain/src/abi/transfer.ts";
import { deploy, encodeStep } from "./market-i20-plan.mjs";
import { checkReceipt, rpcEnvelope } from "./market-i20.mjs";
import { checkSuspension, readRecovery, verifyNegativeFence } from "./market-i20-recovery.mjs";

const hash = value => toHex(value, { size: 32 });
const seller = "0x0000000000000000000000000000000000000100";
const round = hash(11);
const negativeHash = hash(12);
const head = { number: "0x6e", hash: hash(110) };
const suspension = { status: "CONFIRMED", hash: hash(13), blockHash: hash(106), walletEpoch: 2n, groupId: hash(5), suspended: true };
const wallet = { epoch: 2n, groupId: suspension.groupId, suspended: true };
const document = { schemaVersion: "1", purpose: "I20_TREASURY_RESTORE", roundDigest: round,
  suspensionHash: suspension.hash, suspensionBlockHash: suspension.blockHash, suspendedEpoch: "2", negativeHash,
  fence: { buyerExclusive: true, adminExclusive: true, sellerQuiesced: true, onlyReviewedAcceptMayBeOutstanding: true } };
const bytes = value => Buffer.from(JSON.stringify(value));
const expected = { from: seller, to: deploy.market, data: "0x12345678", type: "0x2", nonce: "0x5", value: "0x0",
  maxFeePerGas: "0x5f5e110", maxPriorityFeePerGas: "0x5f5e100", gas: "0x7f3a2" };

function fixtures() {
  const settings = { latest: "0x5", pending: "0x5", tx: null, receipt: null, reorg: false };
  const input = { recovery: document, intent: { hash: negativeHash }, seller, expected,
    proposal: { terms: { treasuryEpochs: { walletEpoch: 1n } } }, head, suspension, nonce: 5n };
  const rpc = async (method, [, tag]) => {
    switch (method) {
      case "eth_getTransactionCount": return tag === "pending" ? settings.pending : settings.latest;
      case "eth_getTransactionByHash": return settings.tx;
      case "eth_getTransactionReceipt": return settings.receipt;
      case "eth_getBlockByNumber": return { number: "0x6c", hash: hash(settings.reorg ? 109 : 108) };
      default: assert.fail(method);
    }
  };
  const tx = { ...expected, hash: negativeHash, input: expected.data, chainId: toHex(deploy.chainId),
    accessList: [], blockNumber: null, blockHash: null };
  return { settings, input, rpc, tx };
}

test("separate authorization and a canonical unmodified suspension are required", () => {
  const input = bytes(document);
  assert.equal(readRecovery(input, keccak256(input), round).digest, keccak256(input));
  assert.throws(() => readRecovery(input, hash(14), round), /Digest/);
  const missing = bytes({ ...document, fence: { ...document.fence, buyerExclusive: false } });
  assert.throws(() => readRecovery(missing, keccak256(missing), round), /incompleto/);
  assert.doesNotThrow(() => checkSuspension(document, suspension, wallet, 1n));
  assert.throws(() => checkSuspension(document, { ...suspension, blockHash: hash(104) }, wallet, 1n), /canônico/);
  assert.throws(() => checkSuspension(document, suspension, { ...wallet, epoch: 3n }, 1n), /Pré-estado/);
  assert.throws(() => checkSuspension(document, suspension, { ...wallet, suspended: false }, 1n), /Pré-estado/);
});

test("UNKNOWN exact old accept can be fenced, but unexplained pending or nonstale terms block", async () => {
  const { settings, input, rpc, tx } = fixtures();
  assert.equal((await verifyNegativeFence(rpc, input)).status, "UNKNOWN_STALE_ACCEPT");
  await assert.rejects(verifyNegativeFence(rpc, { ...input, intent: undefined }), /sem prova local/);
  settings.pending = "0x6";
  await assert.rejects(verifyNegativeFence(rpc, input), /pendente não identificado/);
  settings.tx = tx;
  assert.equal((await verifyNegativeFence(rpc, input)).status, "PENDING_STALE_ACCEPT");
  settings.tx = { ...tx, to: deploy.eligibility };
  await assert.rejects(verifyNegativeFence(rpc, input), /pendente não corresponde/);
  settings.tx = tx;
  await assert.rejects(verifyNegativeFence(rpc, {
    ...input, proposal: { terms: { treasuryEpochs: { walletEpoch: 2n } } },
  }), /obsoleto/);
  await assert.rejects(verifyNegativeFence(rpc, { ...input, recovery: { ...document, negativeHash: null } }), /não coincide/);
});

test("a canonical but divergent mined accept allows restoration without accepting the rehearsal", async () => {
  const { rpc, settings, input, tx } = fixtures();
  settings.latest = "0x6";
  settings.pending = "0x6";
  settings.tx = { ...tx, input: "0xaabbccdd", blockNumber: "0x6c", blockHash: hash(108) };
  settings.receipt = { transactionHash: negativeHash, blockNumber: "0x6c", blockHash: hash(108), status: "0x1" };
  assert.deepEqual(await verifyNegativeFence(rpc, input), {
    status: "OBSERVED_RECEIPT_UNADJUDICATED", hash: negativeHash, receiptStatus: "0x1", blockHash: hash(108),
  });
  settings.reorg = true;
  await assert.rejects(verifyNegativeFence(rpc, input), /cadeia canônica/);
  settings.reorg = false;
  await assert.rejects(verifyNegativeFence(rpc, { ...input, head: { ...head, number: "0x6c" } }), /sem confirmação/);
  settings.pending = "0x7";
  await assert.rejects(verifyNegativeFence(rpc, input), /conflito de nonce/);
});

test("valid restoration receipt proves suspended epoch 2 returns to active epoch 3", async () => {
  const restore = { id: "restore-treasury", from: deploy.admin, to: deploy.eligibility, functionName: "setWalletSuspended",
    args: [deploy.treasury, false], nonce: "30", value: "0", gas: "100000", maxFeePerGas: "100000016", maxPriorityFeePerGas: "100000000" };
  restore.data = encodeStep(restore);
  const mined = { number: "0x6c", hash: hash(108), parentHash: hash(107), baseFeePerGas: "0x8" };
  const parent = { number: "0x6b", hash: mined.parentHash };
  const envelope = rpcEnvelope(restore);
  const tx = { ...envelope, hash: hash(50), input: envelope.data, chainId: toHex(deploy.chainId), blockNumber: mined.number,
    blockHash: mined.hash, transactionIndex: "0x0" };
  const event = { address: deploy.eligibility, topics: encodeEventTopics({ abi: eligibilityRegistryAbi,
    eventName: "WalletSuspensionChanged", args: { wallet: deploy.treasury } }),
  data: encodeAbiParameters([{ type: "bool" }, { type: "uint64" }], [false, 3n]) };
  const receipt = { from: tx.from, to: tx.to, transactionHash: tx.hash, blockHash: mined.hash,
    blockNumber: mined.number, transactionIndex: "0x0", type: "0x2", status: "0x1", gasUsed: "0x792b",
    effectiveGasPrice: toHex(100000008), logs: [event] };
  let restoredEpoch = 3n;
  const rpc = async (method, [tag, spec]) => {
    switch (method) {
      case "eth_getTransactionByHash": return tx;
      case "eth_getTransactionReceipt": return receipt;
      case "eth_getBlockByNumber": return tag === mined.number ? mined : parent;
      case "eth_call": return encodeFunctionResult({ abi: eligibilityRegistryAbi, functionName: "walletState",
        result: spec.blockHash === parent.hash ? wallet : { ...wallet, suspended: false, epoch: restoredEpoch } });
      default: assert.fail(method);
    }
  };
  const proof = await checkReceipt(rpc, restore, tx.hash, head);
  assert.equal(proof.status, "CONFIRMED");
  assert.equal(proof.suspended, false);
  assert.equal(proof.walletEpoch, 3n);
  restoredEpoch = 4n;
  await assert.rejects(checkReceipt(rpc, restore, tx.hash, head), /Epoch/);
});

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import * as viem from "viem";
import * as preflight from "./market-preflight.mjs";

const signer = "0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2";
const { toHex, keccak256, serializeTransaction } = viem;
const chainId = 11155111;
let recovered = signer;
// Stub only address recovery: r/s below are synthetic, with no signing or signed files.
const viemMock = mock.module("viem", { namedExports: { ...viem, recoverTransactionAddress: async () => recovered } });
const preflightMock = mock.module("./market-preflight.mjs", { namedExports: { ...preflight,
  preflightMarket: async (rpc, evidence, args) => {
    assert.equal(evidence.assets.length, 2);
    assert.equal(args.gasCap, "34303533");
    assert.equal(args.budgetWei, "3430353848856528");
    return rpc("fixture_preflight");
  },
} });
const { assembleMarketTransaction, loadCandidate, runMarketDeployment, verifyMarketSignature } = await import("./market-deploy.mjs");
preflightMock.restore();
viemMock.restore();

const hash = n => toHex(n, { size: 32 });
const hex = n => toHex(n);
const chain = hex(chainId);
const address = viem.getContractAddress({ from: signer, nonce: 25n });
const data = "0x608001";
const runtime = "0x608002";
const candidate = {
  address, data, expectedRuntime: runtime, args: { economics: { cycleStartsAt: "500", cycleDurationSeconds: "10" } },
  manifest: { blockNumber: "100", blockHash: hash(100) },
  targets: { EURf: { address, codeHash: hash(10) }, USDf: { address, codeHash: hash(11) },
    eligibilityRegistry: { codeHash: hash(12) }, policyRegistry: { codeHash: hash(13) } },
  review: { blockNumber: "101", blockHash: hash(101), treasuryGroupId: hash(14), tokenReceipts: { EURf: hash(21), USDf: hash(22) } },
};
const gas = 34303533n;
const fee = 100000016n;
const tip = 100000000n;
const unsigned = { type: "eip1559", chainId, nonce: 25, value: 0n, data, gas, maxFeePerGas: fee, maxPriorityFeePerGas: tip };
const synthetic = { r: hash(1), s: hash(2), yParity: 0 };
const raw = serializeTransaction(unsigned, synthetic);
const txHash = keccak256(raw);

test("frozen inputs and required type, nonce, fields, gas ceiling and signer", async () => {
  assert.throws(() => loadCandidate(["{}", "{}", "{}"], {}), /congelados/);
  await verifyMarketSignature(raw, data);
  assert.equal(await assembleMarketTransaction(data, `${synthetic.r}${synthetic.s.slice(2)}1b`), raw);
  await assert.rejects(assembleMarketTransaction(data, "0x12"), /65 bytes/);
  for (const fields of [{ chainId: 1 }, { nonce: 26 }, { to: address }, { value: 1n }, { data: "0x6001" },
    { gas: gas + 1n }, { maxFeePerGas: fee + 1n }, { maxPriorityFeePerGas: tip + 1n },
    { accessList: [{ address, storageKeys: [] }] }]) {
    await assert.rejects(verifyMarketSignature(serializeTransaction({ ...unsigned, ...fields }, synthetic), data), /divergente/);
  }
  recovered = address;
  try { await assert.rejects(verifyMarketSignature(raw, data), /divergente/); } finally { recovered = signer; }
});

function fixture(directory) {
  const options = { sends: 0, timeout: false, seen: false, mined: false, head: 104, nonce: 25 };
  const tx = { hash: txHash, from: signer, to: null, chainId: chain, nonce: "0x19", input: data, value: "0x0", type: "0x2",
    accessList: [], gas: hex(gas), maxFeePerGas: hex(fee), maxPriorityFeePerGas: hex(tip), blockNumber: hex(103), blockHash: hash(103) };
  const receipt = { transactionHash: txHash, from: signer, to: null, type: "0x2", blockNumber: hex(103), blockHash: hash(103),
    status: "0x1", contractAddress: address, gasUsed: hex(27442826), effectiveGasPrice: hex(100000008) };
  const rpc = async (method, [target, block] = []) => {
    switch (method) {
      case "eth_chainId": return options.chain ?? chain;
      case "eth_getBlockByNumber": {
        const n = target === "latest" ? options.head : Number(BigInt(target));
        return { hash: hash(options.reorg === n ? n + 1 : n), number: hex(n), baseFeePerGas: "0x8" };
      }
      case "eth_getTransactionCount": return hex(options.nonce);
      case "eth_getTransactionByHash": return options.seen ? tx : null;
      case "eth_getTransactionReceipt": return target === txHash ? options.mined ? receipt : null : { blockNumber: hex(98), blockHash: hash(98) };
      case "fixture_preflight": return { nonce: "25", predictedAddress: address, treasuryGroupId: hash(14), blockTimestamp: options.time ?? "500",
        balanceWei: options.balance ?? "50000000000000000" };
      case "eth_sendRawTransaction": {
        assert.equal(target, raw);
        const persisted = JSON.parse(await readFile(join(directory, "market-sepolia-nonce-25.intent.json")));
        assert.deepEqual(persisted, { hash: txHash, status: "UNKNOWN", nonce: "25", calldataKeccak256: keccak256(data) });
        options.sends++;
        if (options.timeout) throw new Error("test timeout");
        return txHash;
      }
      case "eth_getCode":
        assert.equal(target, address);
        assert.deepEqual(block, { blockHash: hash(103), requireCanonical: true });
        return options.code ?? runtime;
      default: throw new Error(`Unexpected mock ${method}`);
    }
  };
  return { options, receipt, tx, run: (mode) => runMarketDeployment(rpc, { mode, directory, candidate, raw: mode === "submit" ? raw : undefined }) };
}

test("preflight blocks network, reorg and budget; timeout writes one exclusive intent", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "market-review-"));
  t.after(() => rm(directory, { recursive: true }));
  const { options, run } = fixture(directory);
  options.chain = "0x1";
  await assert.rejects(run("preview"), /Sepolia/);
  delete options.chain;
  options.reorg = 100;
  await assert.rejects(run("preview"), /canônica/);
  delete options.reorg;
  options.balance = "3430353848856527";
  await assert.rejects(run("submit"), /saldo/);
  delete options.balance;
  options.time = "510";
  await assert.rejects(run("preview"), /fora da vigência/);
  delete options.time;
  const preview = await run("preview");
  assert.equal(preview.status, "READY_FOR_REVIEW");
  assert.equal(preview.signingHash, keccak256(serializeTransaction(unsigned)));
  options.timeout = true;
  const outcomes = await Promise.allSettled([run("submit"), run("submit")]);
  assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(outcomes.find(result => result.status === "fulfilled").value.status, "UNKNOWN");
  assert.equal((await run("check")).status, "UNKNOWN");
  await assert.rejects(run("submit"), /Intento já existe/);
  assert.equal(options.sends, 1);
});

test("receipt requires exact envelope, gas and canonical runtime with two confirmations", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "market-review-"));
  t.after(() => rm(directory, { recursive: true }));
  const { options, receipt, tx, run } = fixture(directory);
  assert.equal((await run("submit")).status, "SUBMITTED");
  options.seen = true;
  assert.equal((await run("check")).status, "PENDING");
  options.mined = true;
  options.head = 103;
  assert.equal((await run("check")).status, "AWAITING_CONFIRMATIONS");
  options.head = 104;
  tx.nonce = "0x1a";
  await assert.rejects(run("check"), /envelope/);
  tx.nonce = "0x19";
  receipt.gasUsed = hex(gas + 1n);
  await assert.rejects(run("check"), /Recibo/);
  receipt.gasUsed = hex(27442826);
  receipt.effectiveGasPrice = hex(100000009);
  await assert.rejects(run("check"), /Preço efetivo/);
  receipt.effectiveGasPrice = hex(100000008);
  options.reorg = 103;
  await assert.rejects(run("check"), /canônica/);
  delete options.reorg;
  options.code = data;
  await assert.rejects(run("check"), /runtime/);
  delete options.code;
  const confirmed = await run("check");
  assert.equal(confirmed.status, "CONFIRMED");
  assert.equal(confirmed.confirmations, "2");
  assert.equal(confirmed.runtimeKeccak256, keccak256(runtime));
  receipt.status = "0x0";
  options.code = "0x";
  assert.equal((await run("check")).status, "REVERTED");
});

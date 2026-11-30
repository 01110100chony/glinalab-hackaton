import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import * as viem from "viem";
import { privateKeyToAccount } from "viem/accounts";

const chain = "0xaa36a7";
const signer = "0x007fe4921772b7ed32aa28e8edea84f798bb2ec2";
const blockHash = "0x" + "1".repeat(64);
const bytecode = "0x60006000";
const runtime = "0x6000";
const commit = "f".repeat(40);
const syntheticSigner = privateKeyToAccount("0x" + "0".repeat(63) + "1");
let recoveredAddress = signer;

// Exercise real encoding and parsing. The owner's testnet key stays outside this fixture.
mock.module("viem", {
  namedExports: { ...viem, recoverTransactionAddress: async () => recoveredAddress },
});
const { run } = await import("./deploy-probe.mjs");

async function setup(t) {
  recoveredAddress = signer;
  const directory = await mkdtemp(join(tmpdir(), "lapllace-s02-rpc-"));
  t.after(async () => {
    for (const file of ["artifact.json", "signed.hex", "plan.json", "intent.json"]) {
      await rm(join(directory, file), { force: true });
    }
    await rmdir(directory);
  });
  const artifact = join(directory, "artifact.json");
  const signed = join(directory, "signed.hex");
  await writeFile(artifact, JSON.stringify({
    bytecode: { object: bytecode }, deployedBytecode: { object: runtime },
  }));
  await writeFile(signed, await syntheticSigner.signTransaction({
    chainId: 11155111, type: "eip1559", nonce: 2, gas: 100000n,
    maxFeePerGas: 100n, maxPriorityFeePerGas: 10n, data: bytecode, value: 0n,
  }));
  const calls = [];
  const outputs = {
    eth_chainId: chain, eth_getTransactionCount: "0x2", eth_estimateGas: "0xea60",
    eth_getBalance: "0x100000000", eth_getTransactionByHash: null, eth_getTransactionReceipt: null,
    eth_blockNumber: "0x11", eth_getBlockByNumber: { hash: blockHash }, eth_getCode: runtime,
    eth_call: viem.toHex(1_000_000n, { size: 32 }),
    eth_sendRawTransaction: async () => { throw new Error("synthetic timeout"); },
  };
  const rpc = async (method, params) => {
    calls.push([method, params]);
    assert(Object.hasOwn(outputs, method), method);
    const value = outputs[method];
    return typeof value === "function" ? value(params) : value;
  };
  const prepare = (cap = "10000000") => run(rpc, ["prepare", directory, artifact, commit, "100000", "100", "10", cap]);
  const submit = () => run(rpc, ["submit", directory, signed]);
  const check = () => run(rpc, ["check", directory]);
  return { directory, calls, outputs, prepare, submit, check };
}

test("rejects other networks, limits and a stale or mismatched signer before transmission", async t => {
  const { calls, outputs, prepare, submit } = await setup(t);
  outputs.eth_chainId = "0x7a69";
  await assert.rejects(prepare(), /Rede recusada/);
  assert.deepEqual(calls.map(([method]) => method), ["eth_chainId"]);
  outputs.eth_chainId = chain;
  await assert.rejects(prepare("9999999"), /orçamento/);
  await prepare();
  recoveredAddress = syntheticSigner.address;
  await assert.rejects(submit(), /assinatura/);
  recoveredAddress = signer;
  outputs.eth_getTransactionCount = "0x3";
  await assert.rejects(submit(), /Nonce mudou/);
  assert(!calls.some(([method]) => method === "eth_sendRawTransaction"));
});

test("checks the chain again immediately before transmission", async t => {
  const { calls, outputs, prepare, submit } = await setup(t);
  await prepare();
  let checks = 0;
  outputs.eth_chainId = () => checks++ === 0 ? chain : "0x7a69";
  assert.equal((await submit()).status, "UNKNOWN");
  assert.equal(checks, 2);
  assert(!calls.some(([method]) => method === "eth_sendRawTransaction"));
});

test("records a timeout using only public fields and reconciles nonce, receipt and block", async t => {
  const { directory, calls, outputs, prepare, submit, check } = await setup(t);
  const plan = await prepare();
  const intent = await submit();
  assert.equal(intent.status, "UNKNOWN");
  assert.deepEqual(JSON.parse(await readFile(join(directory, "intent.json"), "utf8")), intent);
  assert(!Object.hasOwn(intent, "data"));
  await assert.rejects(submit(), { code: "EEXIST" });
  assert.equal(calls.filter(([method]) => method === "eth_sendRawTransaction").length, 1);
  outputs.eth_getCode = "0x";
  const unknown = await check();
  assert.equal(unknown.status, "UNKNOWN");
  assert.equal(unknown.latestCodeHash, null);
  outputs.eth_getTransactionCount = ([, tag]) => tag === "pending" ? "0x3" : "0x2";
  assert.equal((await check()).status, "NONCE_PENDING_UNKNOWN");
  outputs.eth_getTransactionCount = "0x3";
  assert.equal((await check()).status, "NONCE_CONSUMED_UNKNOWN");

  outputs.eth_getTransactionByHash = {
    hash: intent.hash, from: signer, to: null, nonce: "0x2", value: "0x0",
    input: bytecode, blockHash, blockNumber: "0x10",
  };
  assert.equal((await check()).status, "PENDING");
  outputs.eth_getTransactionReceipt = {
    transactionHash: intent.hash, from: signer, to: null, blockHash, blockNumber: "0x10",
    gasUsed: "0xea60", effectiveGasPrice: "0x64", status: "0x0", contractAddress: null,
  };
  assert.equal((await check()).status, "REVERTED");
  outputs.eth_getTransactionReceipt.status = "0x1";
  outputs.eth_getTransactionReceipt.contractAddress = plan.expectedAddress;
  outputs.eth_blockNumber = "0x10";
  assert.equal((await check()).status, "AWAITING_CONFIRMATIONS");
  outputs.eth_blockNumber = "0x11";
  outputs.eth_getCode = "0x";
  await assert.rejects(check(), /Bytecode vazio/);
  outputs.eth_getCode = "0x60";
  await assert.rejects(check(), /Bytecode difere/);
  outputs.eth_getCode = runtime;
  outputs.eth_call = viem.toHex(1n, { size: 32 });
  await assert.rejects(check(), /atomScale/);
  outputs.eth_call = viem.toHex(1_000_000n, { size: 32 });
  let reads = 0;
  outputs.eth_getBlockByNumber = () => ({ hash: reads++ === 0 ? blockHash : "0x" + "2".repeat(64) });
  assert.equal((await check()).status, "REORG_UNKNOWN");
  outputs.eth_getBlockByNumber = { hash: blockHash };
  const confirmed = await check();
  assert.equal(confirmed.status, "CONFIRMED");
  assert.equal(confirmed.atomScale, "1000000");
  assert.equal(confirmed.confirmations, "2");
  assert(calls.some(([method, args]) => method === "eth_getCode" &&
    args[0] === plan.expectedAddress && args[1] === "latest"));
  assert(calls.some(([method, args]) => method === "eth_getCode" &&
    args[0] === plan.expectedAddress && args[1] === "0x10"));
  assert.equal(calls.find(([method]) => method === "eth_call")[1][1], "0x10");
  assert.equal(calls.filter(([method]) => method === "eth_sendRawTransaction").length, 1);
});

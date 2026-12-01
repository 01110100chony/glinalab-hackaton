import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import * as viem from "viem";
import { httpRpc } from "./g1-register-groups.mjs";

const artifact = JSON.parse(readFileSync(process.env.LENS_TEST_ARTIFACT ?? "contracts/out/MarketLens.sol/MarketLens.json"));
const manifest = JSON.parse(readFileSync(new URL("../../docs/evidence/market-sepolia.manifest.json", import.meta.url)));
const targets = Object.entries(manifest.targets);
const code = new Map(targets.map(([, target], index) => [target.address.toLowerCase(), viem.toHex(0x1000 + index)]));
const fakeHashes = new Map(targets.map(([, target]) => [code.get(target.address.toLowerCase()), target.codeHash]));
const hook = mock.module("viem", { namedExports: { ...viem, keccak256: input => fakeHashes.get(input) ?? viem.keccak256(input) } });
const { buildLens, checkLensReceipt, previewLens } = await import("./lens-preflight.mjs");
hook.restore();

const market = manifest.targets.Market.address;
const operator = manifest.controllers.administrator;
const seedNumber = BigInt(manifest.blockNumber);
const blockHash = value => viem.toHex(value, { size: 32 });
const addressResult = value => viem.padHex(value, { size: 32 }).toLowerCase();
const lens = buildLens(artifact);
const json = value => JSON.parse(JSON.stringify(value, (_, item) => typeof item === "bigint" ? String(item) : item));

test("pins creation, ABI, 32-byte constructor argument and each market immutable", () => {
  assert.equal(lens.evidence.abiEntries, 12);
  assert.equal(lens.evidence.constructorData.toLowerCase(), addressResult(market));
  assert.equal(lens.evidence.initcodeBytes, lens.evidence.creationBytes + 32);
  assert.equal(lens.evidence.immutableOffsets.length, 18);
  const runtime = Buffer.from(lens.expectedRuntime.slice(2), "hex");
  for (const offset of lens.evidence.immutableOffsets) {
    assert.equal(runtime.subarray(offset, offset + 32).toString("hex"), addressResult(market).slice(2));
  }
  assert.throws(() => buildLens({ ...artifact, abi: [] }), /ABI/);
  assert.throws(() => buildLens({ ...artifact, bytecode: { object: "0x00" } }), /Artefato/);
  assert.throws(() => buildLens({ ...artifact, deployedBytecode: { ...artifact.deployedBytecode, immutableReferences: {} } }), /imutável/);
});

function fixture() {
  const start = seedNumber + 10n;
  const settings = { head: start, nonce: 27n, pending: 27n, estimate: 23456789n, runtime: lens.expectedRuntime, market };
  const getters = Object.fromEntries(Object.entries({ baseToken: "EURf", quoteToken: "USDf",
    eligibilityRegistry: "eligibilityRegistry", policyRegistry: "policyRegistry" }).map(([name, key]) =>
    [viem.toFunctionSelector(`${name}()`), manifest.targets[key].address]));
  const txHash = blockHash(42);
  const newLens = viem.getContractAddress({ from: operator, nonce: 31n });
  const mined = start + 1n;
  const marketReceipt = { status: "0x1", to: null, contractAddress: market, blockNumber: viem.toHex(seedNumber), blockHash: manifest.blockHash };
  const tx = { hash: txHash, from: operator, to: null, nonce: "0x1f", chainId: "0xaa36a7", type: "0x2", value: "0x0",
    input: lens.data, accessList: [], gas: viem.toHex((5n * settings.estimate + 3n) / 4n), maxFeePerGas: viem.toHex(100000016n),
    maxPriorityFeePerGas: viem.toHex(100000000n), blockNumber: viem.toHex(mined), blockHash: blockHash(mined), transactionIndex: "0x0" };
  const receipt = { status: "0x1", type: "0x2", transactionHash: txHash, from: operator, to: null, contractAddress: newLens,
    blockNumber: tx.blockNumber, blockHash: tx.blockHash, transactionIndex: "0x0", gasUsed: "0x11", effectiveGasPrice: viem.toHex(100000008n) };
  const seen = [];
  const rpc = async (method, params = []) => {
    seen.push(method);
    const [a, b] = params;
    switch (method) {
      case "eth_chainId": return "0xaa36a7";
      case "eth_getBlockByNumber": {
        if (a === "pending") return { baseFeePerGas: "0x8" };
        const height = a === "latest" ? settings.head : BigInt(a);
        return { number: viem.toHex(height), hash: height === seedNumber ? manifest.blockHash : blockHash(height + (settings.reorg === height ? 1n : 0n)),
          timestamp: "0x6b0e2e00", gasLimit: "0xbebc200", baseFeePerGas: "0x8" };
      }
      case "eth_getCode":
        assert.equal(b.requireCanonical, true);
        if (a === newLens && settings.head > mined) return settings.runtime;
        return code.get(a.toLowerCase()) ?? "0x";
      case "eth_call":
        assert.equal(b.requireCanonical, true);
        if (!a.to) {
          assert.equal(a.data, lens.data);
          assert.equal(a.nonce, viem.toHex(settings.nonce));
          return settings.runtime;
        }
        return addressResult(a.to === newLens ? settings.market : getters[a.data]);
      case "eth_getTransactionCount": return a === operator ? viem.toHex(b === "pending" ? settings.pending : settings.nonce) : "0x0";
      case "eth_getTransactionReceipt": return a === txHash ? receipt : { ...marketReceipt, transactionHash: a };
      case "eth_getTransactionByHash": return a === txHash ? tx : null;
      case "eth_getBalance": return viem.toHex(10n ** 17n);
      case "eth_estimateGas":
        assert.equal(b, viem.toHex(start));
        assert.equal(a.nonce, viem.toHex(settings.nonce));
        assert.equal(a.type, "0x2");
        assert.equal(a.to, undefined);
        return viem.toHex(settings.estimate);
      default: assert.fail(method);
    }
  };
  return { settings, rpc, tx, txHash, mined, seen, start, newLens };
}

test("estimates live nonce only and emits a different conditional CREATE address after I20", async () => {
  const { settings, rpc, seen, newLens } = fixture();
  const preview = () => previewLens(rpc, manifest, artifact, { lastI20Nonce: 30n });
  const plan = await preview();
  assert.equal(plan.status, "CONDITIONAL_AFTER_I20");
  assert.equal(plan.nonce, 27n);
  assert.equal(plan.conditionalNonce, 31n);
  assert.equal(plan.expectedAddress, newLens);
  assert.notEqual(plan.measuredAddress, newLens);
  assert.equal(plan.gasLimit, 29320987n);
  assert.equal(seen.filter(method => method === "eth_estimateGas").length, 1);
  await assert.rejects(checkLensReceipt(rpc, manifest, artifact, json(plan), blockHash(42)), /reestimado/);
  settings.pending++;
  await assert.rejects(preview(), /pendente/);
  settings.pending--;
  settings.runtime = "0x6000";
  await assert.rejects(preview(), /Runtime da criação/);
});

test("production HTTP mode rejects writes before reaching a provider", async () => {
  const rpc = httpRpc("https://example.invalid", "check");
  await assert.rejects(rpc("eth_sendRawTransaction", ["0x02"]), /Método RPC recusado/);
});

test("checks canonical receipt and runtime binding for A3, rejecting mismatch and reorg", async () => {
  const { settings, rpc, tx, txHash, mined, newLens } = fixture();
  settings.nonce = settings.pending = 31n;
  const plan = json(await previewLens(rpc, manifest, artifact, { lastI20Nonce: 30n }));
  const check = () => checkLensReceipt(rpc, manifest, artifact, plan, txHash);
  settings.head = mined + 1n;
  const evidence = await check();
  assert.equal(evidence.status, "VERIFIED_DEPLOYMENT");
  assert.deepEqual(evidence.lens, { address: newLens, codeHash: lens.evidence.runtimeHash });
  settings.market = operator;
  await assert.rejects(check(), /Getter market/);
  settings.market = market;
  settings.reorg = mined;
  await assert.rejects(check(), /canonicidade/);
  delete settings.reorg;
  tx.input = "0x6000";
  await assert.rejects(check(), /Recibo, envelope/);
});

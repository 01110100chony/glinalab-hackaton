import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { keccak256, toHex, toFunctionSelector } from "viem";
import { preflightMarket, readOnlyRpc } from "./market-preflight.mjs";

const artifactPath = process.env.MARKET_PREFLIGHT_TEST_ARTIFACT;
assert.ok(artifactPath, "Set MARKET_PREFLIGHT_TEST_ARTIFACT to the reviewed C21 Market.json.");
const artifact = JSON.parse(await readFile(artifactPath, "utf8"));
const weth = (n) => toHex(n, { size: 32 });
const bytes = (code) => Buffer.from(code.slice(2), "hex");
const rawHash = (code) => createHash("sha256").update(bytes(code)).digest("hex");
const quantity = (n) => toHex(n);
const txHash = (n) => weth(n + 10);
const blockHash = (n) => weth(n + 100);
const eur = "0x9c775e697A054EBc981da58bD23fb7D1f753b316";
const usd = "0x9bC96f19481faA288F919e46E7A36741aEe9D652";
const treasury = "0xC9673acDf6E28E4048683FA3913Fee52b4A22891";
const eligibility = "0xbaebb717f54ded36de4e8fa9fc668d78dd9cdd6c";
const policy = "0x8daa7d901022a06049c7f12f8acc9974a4295796";
const operator = "0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2";
const quoteId = "0x666978747572652d71756f746500000000000000000000000000000000000000";
const addresses = [eur, usd, eligibility, policy];
const code = new Map(addresses.map((addr, i) => [addr, toHex(Uint8Array.of(0x60, i))]));
const evidence = {
  chainId: 11155111,
  eligibilityRegistry: eligibility, policyRegistry: policy, policyRef: { configHash: weth(492), activationEpoch: "1" },
  registryRuntimeHashes: { eligibility: keccak256(code.get(eligibility)), policy: keccak256(code.get(policy)) },
  assets: ["EURf", "USDf"].map((asset, i) => ({
    asset, address: addresses[i], transactionHash: txHash(i), blockHash: blockHash(10 + i),
    blockNumber: String(10 + i), runtimeHash: keccak256(code.get(addresses[i])),
  })),
};
const args = {
  operator, treasury,
  reference: { id: quoteId, rateMicros: "1100000", observedAt: "1795132800" },
  economics: { version: "1", cycleStartsAt: "1795132800", cycleDurationSeconds: "2592000", spreadBps: "100", earlyPenaltyBps: "100" },
  gasCap: "35000000", maxFeePerGas: "100000016", maxPriorityFeePerGas: "100000000", budgetWei: "3500000560000000",
};

const word = (value) => (typeof value === "string" ? value : weth(value)).slice(2).padStart(64, "0");
const words = (...values) => `0x${values.map(word).join("")}`;
const getter = (name) => toFunctionSelector(name);
const economicsHash = keccak256(words(
  keccak256(toHex("LapLlace.MarketEconomics.v1")), 1, 1795132800, 2592000, 100, 100,
));
// Values use AST-ID slot order from the frozen artifact. The finished runtime and initcode
// must match independently recorded hashes in docs/evidence/s02-gas.md.
const values = [1, 1795132800, 1797724800, 100, 100, economicsHash, eur, usd, treasury, eligibility, policy, quoteId, 1100000, 1795132800];
const runtime = bytes(artifact.deployedBytecode.object);
for (const [i, refs] of Object.values(artifact.deployedBytecode.immutableReferences).entries()) {
  for (const { start } of refs) Buffer.from(word(values[i]), "hex").copy(runtime, start);
}
const runtimeHex = `0x${runtime.toString("hex")}`;
const expectedRuntimeHash = "9d6a23a53a9d3fc3babb84f3c8b019fbd4c2c8890ec1245f3dc5d663929a3deb";
const expectedInitcodeHash = "fc2a7b52a6fcacfd198f69132a040b10e0b1e2368715690cbcf63825f53b711e";
assert.equal(rawHash(runtimeHex), expectedRuntimeHash);

function fixture() {
  const options = { pendingNonce: 25, estimate: 27442597, height: 20, pendingBaseFee: 8 };
  const seen = [];
  const head = (n) => ({
    hash: blockHash(n), number: quantity(n), timestamp: quantity(1796000000), gasLimit: quantity(200000000), baseFeePerGas: "0x8",
  });
  const rpc = async (method, params = []) => {
    assert.ok(params.length <= 2);
    seen.push(method);
    const [first, second] = params;
    const pinned = { blockHash: blockHash(20), requireCanonical: true };
    switch (method) {
      case "eth_chainId": return "0xaa36a7";
      case "eth_getBlockByNumber":
        if (first === "latest") return head(options.height);
        if (first === "pending") return { baseFeePerGas: quantity(options.pendingBaseFee) };
        if (options.reorg === Number(BigInt(first))) return { ...head(options.reorg), hash: blockHash(99) };
        return head(Number(BigInt(first)));
      case "eth_getTransactionReceipt": {
        const token = evidence.assets.find(entry => entry.transactionHash === first);
        if (options.missing === first) return null;
        return { ...token, to: null, contractAddress: token.address, status: "0x1", blockNumber: quantity(BigInt(token.blockNumber)) };
      }
      case "eth_getCode":
        if (options.wrongCode === first) return "0x6077";
        if (code.has(first)) return code.get(first);
        assert.deepEqual(second, pinned);
        return "0x";
      case "eth_getTransactionCount":
        if (first !== operator) return "0x0";
        return quantity(second === "pending" ? options.pendingNonce : 25);
      case "eth_getBalance": assert.deepEqual(second, pinned); return quantity(10n ** 17n);
      case "eth_estimateGas":
        assert.equal(second, "0x14");
        assert.equal(first.to, undefined);
        assert.equal(first.value, "0x0");
        assert.equal(first.type, "0x2");
        assert.equal(first.nonce, "0x19");
        assert.equal(rawHash(first.data), expectedInitcodeHash);
        return quantity(options.estimate);
      case "eth_call": {
        assert.deepEqual(second, pinned);
        if (!first.to) return options.badMarketRuntime ? "0x6000" : runtimeHex;
        const selector = first.data.slice(0, 10);
        const index = addresses.indexOf(first.to);
        if (selector === getter("asset()")) return words(index);
        if (selector === getter("decimals()")) return words(6);
        if (selector === getter("symbol()")) return words(32, 4, toHex(index === 0 ? "EURf" : "USDf", { size: 32 }).slice(0, 66));
        if (selector === getter("eligibilityRegistry()")) return words(eligibility);
        if (selector === getter("policyRegistry()")) return words(policy);
        if (selector === getter("activePolicy()")) return words(evidence.policyRef.configHash, 1);
        if (selector === getter("walletState(address)")) return words(weth(493), options.suspended ? 1 : 0, 1);
        if (selector === getter("groupState(bytes32)")) return words(1, 1, 1798608000, 2);
        assert.fail("Unexpected getter");
        break;
      }
      default: assert.fail(`Unexpected RPC method ${method}`);
    }
  };
  return { options, seen, rpc };
}

test("preflight uses two verified creation receipts, pinned state and a single isolated estimate", async () => {
  const { rpc, seen } = fixture();
  const result = await preflightMarket(rpc, evidence, args, artifact);
  assert.equal(result.status, "REVIEW_ONLY");
  assert.equal(result.nonce, "25");
  assert.equal(result.runtimeSha256, expectedRuntimeHash);
  assert.equal(result.initcodeSha256, expectedInitcodeHash);
  assert.equal(result.suggestedGasLimit, "34303247");
  assert.equal(seen.filter(method => method === "eth_estimateGas").length, 1);
  assert.equal(seen.filter(method => method === "eth_getTransactionReceipt").length, 2);
});

test("preflight blocks invalid dependencies, nonce, rates, budget and runtime", async () => {
  for (const [changes, message] of [
    [{ missing: txHash(1) }, /duas confirmações/],
    [{ reorg: 10 }, /reorg/],
    [{ wrongCode: eur }, /Runtime confirmado/],
    [{ suspended: true }, /Tesouraria/],
    [{ pendingNonce: 26 }, /Nonce pendente/],
    [{ pendingBaseFee: 17 }, /Base fee/],
    [{ estimate: 29000000 }, /orçamento incompatível/],
    [{ badMarketRuntime: true }, /Runtime simulado/],
  ]) {
    const { rpc, options } = fixture();
    Object.assign(options, changes);
    await assert.rejects(preflightMarket(rpc, evidence, args, artifact), message);
  }
  const { rpc, seen } = fixture();
  const incompatible = { ...artifact, bytecode: { object: "0x6000" } };
  await assert.rejects(preflightMarket(rpc, evidence, args, incompatible), /congelado/);
  assert.deepEqual(seen, []);
});

test("readonly HTTP transport rejects writes, batch simulation and state override params", async () => {
  let count = 0;
  const rpc = readOnlyRpc("https://example.invalid", async (_url, options) => {
    count++;
    assert.equal(options.redirect, "error");
    assert.deepEqual(JSON.parse(options.body).params, []);
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id: 1, result: "0xaa36a7" }) };
  });
  await assert.rejects(rpc("eth_sendRawTransaction", ["0x6000"]), /fora do preflight/);
  await assert.rejects(rpc("eth_simulateV1", [{}, "latest"]), /fora do preflight/);
  await assert.rejects(rpc("eth_call", [{}, "latest", {}]), /fora do preflight/);
  assert.equal(await rpc("eth_chainId"), "0xaa36a7");
  assert.equal(count, 1);
});

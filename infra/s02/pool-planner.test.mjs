import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { decodeFunctionData, encodeFunctionResult, keccak256, padHex, toHex } from "viem";
import { chainId, planPool, simulateAlternatives } from "./pool-planner.mjs";
import { verifyPoolHost } from "./pool-readiness.mjs";
import { buildMarketCreation } from "./market-preflight.mjs";

const root = process.env.S02_TEST_FROZEN_OUT;
assert.ok(root, "Configure S02_TEST_FROZEN_OUT com o out congelado do ensaio G1/C21.");
const load = async path => JSON.parse(await readFile(path, "utf8"));
const artifacts = Object.fromEntries(await Promise.all(Object.entries({
  eligibilityRegistry: "EligibilityRegistry", policyRegistry: "PolicyRegistry", token: "RestrictedCurrency", market: "Market",
}).map(async ([role, contract]) => [role, await load(join(root, `${contract}.sol`, `${contract}.json`))])));
const policy = await load(new URL("../../fixtures/policy-v1.json", import.meta.url));
const hostNames = ["public", "qa", "ensaio", "banca"];
const wallets = ["sender", "approved", "approved-aux", "not-approved", "blocked-jurisdiction", "concentration-target",
  "concentration-aux", "reserve"];
const groups = wallets.filter(role => !role.endsWith("-aux"));
const address = n => toHex(n, { size: 20 });
const hash = n => toHex(n, { size: 32 });
const keyRef = n => `key:00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function inventory(count, withMarket = true) {
  return {
    schemaVersion: "1", chainId, pricing: { maxFeePerGas: "100000016", maxPriorityFeePerGas: "100000000" },
    hosts: Object.fromEntries(hostNames.map(name => [name, `host-${name}`])),
    instances: Array.from({ length: count }, (_, i) => ({
      instanceId: `fixture-${i}`, host: hostNames[i % hostNames.length],
      deployer: { address: address(1000 + i * 100), keyRef: keyRef(100 * i + 1), nextNonce: "7" },
      senderKeyRef: keyRef(100 * i + 2),
      wallets: Object.fromEntries(wallets.map((role, j) => [role, address(1001 + i * 100 + j)])),
      groups: Object.fromEntries(groups.map((role, j) => [role, {
        groupId: hash(1900 + i * 100 + j), eurBaseAt: "1795324800", usdBaseAt: "1795324800",
      }])),
      validUntil: "1798608000",
      funding: { senderWei: "296976000000000", sellerWei: withMarket ? "350000000000000" : "0" },
      market: withMarket ? {
        sellerKeyRef: keyRef(100 * i + 3),
        reference: { id: hash(80), rateMicros: "1100000", observedAt: "1795132800" },
        economics: { version: "1", cycleStartsAt: "1795132800", cycleDurationSeconds: "2592000", spreadBps: "100", earlyPenaltyBps: "100" },
      } : null,
    })),
  };
}

test("planeja 3, 5 e 10 instâncias, sem sobreposição de inventário e com orçamento reconciliado", () => {
  const projections = simulateAlternatives(100000016n, 296976000000000n, 350000000000000n);
  for (const projected of projections) {
    const input = inventory(Number(projected.instances));
    for (const [i, instance] of input.instances.entries()) instance.host = ["qa", "ensaio", "banca"][i] ?? "public";
    const hosts = planPool(input, artifacts, policy);
    const all = Object.values(hosts).flatMap(host => host.instances);
    assert.equal(all.length, Number(projected.instances));
    assert.equal(all.reduce((sum, row) => sum + row.budget.totalMaxWei, 0n), projected.withMarketTotalWei);
    assert.equal(all.flatMap(row => row.operations).filter(op => op.kind === "funding").length, all.length * 2);
    for (const [role, host] of Object.entries(hosts)) {
      assert.equal(host.access, role === "public" ? "public" : "operator-only");
      assert.equal(BigInt(host.instances.length), projected.hosts[role]);
      assert.ok(host.catalog.instances.every(row =>
        row.status === "unavailable" && input.instances.find(item => item.instanceId === row.instanceId).host === role));
    }
    const first = hosts.qa.instances[0];
    assert.equal(first.operations.length, 26);
    assert.deepEqual(first.operations.map(op => op.nonce), Array.from({ length: 26 }, (_, i) => 7n + BigInt(i)));
    assert.ok(first.operations.every(op => op.calldataHash === keccak256(op.data)));
    assert.ok(first.operations.find(op => op.id === "link:approved-aux").dependsOn.includes("configure:approved"));
    assert.equal(first.market.buyer.address, input.instances[0].wallets.sender);
    assert.equal(first.market.seller.address, input.instances[0].wallets.approved);
    assert.equal(first.allocations.USDf[1].amount, 110000000n);
  }
  const single = planPool(inventory(1, false), artifacts, policy).public.instances[0];
  assert.equal(single.operations.length, 24);
  assert.equal(3n * single.budget.totalMaxWei, projections[0].transferTotalWei);
});

test("recusa alias entre hosts e instâncias, inclusive carteira auxiliar, operador e referência", () => {
  const scenarios = [
    input => { input.hosts.banca = input.hosts.public; },
    input => { input.instances[1].wallets.reserve = input.instances[0].wallets["approved-aux"]; },
    input => { input.instances[1].deployer.address = input.instances[0].wallets.sender; },
    input => { input.instances[2].market.sellerKeyRef = input.instances[0].senderKeyRef; },
    input => { input.instances[2].groups.reserve.groupId = input.instances[0].groups.sender.groupId; },
  ];
  for (const change of scenarios) {
    const input = inventory(3);
    change(input);
    assert.throws(() => planPool(input, artifacts, policy), /repetido/);
  }
  const input = inventory(1);
  input.instances[0].deployer.privateKey = "unexpected-field";
  assert.throws(() => planPool(input, artifacts, policy), /Campos de entrada/);
});

function fixture(host) {
  const instance = host.instances[0];
  const catalog = host.catalog.instances[0];
  const states = new Map();
  const walletState = new Map();
  const receiptBlock = 15;
  const snapshot = 20;
  const options = {};
  function block(number) {
    return { number: toHex(number), hash: hash(100 + number), parentHash: hash(99 + number), timestamp: toHex(1796016000) };
  }
  for (const step of instance.seed) {
    const { groupId, groupState, baseAt, wallet } = step.verify;
    if (groupState) states.set(groupId, { ...states.get(groupId), ...groupState, ...(baseAt ? { baseAt } : {}) });
    if (wallet) walletState.set(wallet.toLowerCase(), step.verify.walletState);
  }
  const tokenBytecode = (asset) => {
    const template = artifacts.token.deployedBytecode;
    const values = [catalog.contracts.eligibilityRegistry, catalog.contracts.policyRegistry, toHex(asset === "EURf" ? 0 : 1), toHex(1000000000n)];
    return patch(template, values);
  };
  function patch(template, values) {
    const runtime = Buffer.from(template.object.slice(2), "hex");
    for (const [i, refs] of Object.values(template.immutableReferences).entries()) {
      for (const { start, length } of refs) Buffer.from(padHex(values[i], { size: length }).slice(2), "hex").copy(runtime, start);
    }
    return `0x${runtime.toString("hex")}`;
  }
  const code = {
    EURf: tokenBytecode("EURf"), USDf: tokenBytecode("USDf"),
    eligibilityRegistry: patch(artifacts.eligibilityRegistry.deployedBytecode, [instance.operator]),
    policyRegistry: patch(artifacts.policyRegistry.deployedBytecode, [instance.operator]),
  };
  const market = instance.operations.find(op => op.kind === "market");
  const marketRuntime = market && buildMarketCreation(artifacts.market, market.args.slice(0, 2),
    [catalog.contracts.eligibilityRegistry, catalog.contracts.policyRegistry], ...market.args.slice(2)).expectedRuntime;
  const txs = new Map(instance.operations.map((operation, index) => [hash(300 + index), operation]));
  const evidence = {
    chainId, hostId: host.hostId, blockNumber: String(snapshot), blockHash: block(snapshot).hash,
    receipts: { [instance.instanceId]: Object.fromEntries([...txs].map(([hash, operation]) => [operation.id, hash])) },
  };
  const rpc = async (method, params = []) => {
    const [first, second] = params;
    if (method === "eth_chainId") return toHex(BigInt(chainId));
    if (method === "eth_getBlockByNumber") {
      const n = Number(BigInt(first));
      const current = block(n);
      if (options.reorg === n) current.hash = hash(900);
      return current;
    }
    if (method === "eth_getTransactionByHash" || method === "eth_getTransactionReceipt") {
      const op = txs.get(first);
      if (options.missing === op.id) return null;
      const common = { type: "0x2", from: op.from, to: op.to, blockHash: block(receiptBlock).hash, blockNumber: toHex(receiptBlock) };
      if (method === "eth_getTransactionByHash") return {
        ...common, hash: first, chainId: toHex(BigInt(chainId)), nonce: toHex(op.nonce), value: toHex(op.value),
        input: options.altered === op.id ? "0x" : op.data, accessList: [], gas: toHex(op.gas),
        maxFeePerGas: toHex(op.maxFeePerGas), maxPriorityFeePerGas: toHex(op.maxPriorityFeePerGas),
      };
      return {
        ...common, transactionHash: first, contractAddress: op.expectedAddress, status: "0x1",
        gasUsed: toHex(op.gas), effectiveGasPrice: toHex(op.maxFeePerGas),
      };
    }
    if (method === "eth_getCode") {
      assert.equal(second.requireCanonical, true);
      if (instance.market && first === instance.market.address) return marketRuntime;
      const [role] = Object.entries(catalog.contracts).find(([, value]) => value === first);
      return code[role];
    }
    if (method === "eth_getBalance") {
      const op = instance.operations.find(op => op.kind === "funding" && op.to === first);
      return toHex(options.funding ?? op.value);
    }
    assert.equal(method, "eth_call");
    assert.deepEqual(second, { blockHash: evidence.blockHash, requireCanonical: true });
    const [role] = Object.entries(catalog.contracts).find(([, value]) => value === first.to.toLowerCase());
    const abi = artifacts[role]?.abi ?? artifacts.token.abi;
    const { functionName, args = [] } = decodeFunctionData({ abi, data: first.data });
    const group = states.get(args[0]);
    const linked = walletState.get(args[0]?.toLowerCase());
    const wallets = instance.allocations[role];
    const lookUp = field => wallets.find(entry => entry.wallet.toLowerCase() === args[0]?.toLowerCase())?.[field];
    const result = {
      administrator: instance.operator, proposer: instance.operator,
      activePolicy: { ...catalog.expectedPolicy, activationEpoch: 1n },
      walletState: linked && { ...linked, epoch: 1n },
      groupState: group && { ...group, epoch: BigInt(group.epoch), validUntil: BigInt(group.validUntil) },
      baseAt: group && BigInt(group.baseAt[args[1] === 0 ? "EUR" : "USD"]),
      asset: role === "EURf" ? 0 : 1, symbol: role, decimals: 6, fixedSupply: 1000000000n, totalSupply: 1000000000n,
      eligibilityRegistry: catalog.contracts.eligibilityRegistry, policyRegistry: catalog.contracts.policyRegistry,
      balanceOf: wallets && (options.badBalance ? 1n : lookUp("amount")),
      groupBalance: wallets?.filter(row => row.groupId === args[0]).reduce((sum, row) => sum + row.amount, 0n),
      previewTransfer: { ...catalog.expectedPolicy, activationEpoch: 1n,
        failureMask: typeof args[1] === "string" && args[1].toLowerCase() === catalog.accounts["not-approved"].address ? 2n : 0n,
        availableAt: 1n, maxIncomingAtoms: 100000000n, primaryFailure: 0 },
    }[functionName];
    return encodeFunctionResult({ abi, functionName, result });
  };
  return { rpc, evidence, options };
}

test("promove somente catálogo público depois dos recibos e do verificador real, preservando reserva", async () => {
  const hosts = planPool(inventory(4), artifacts, policy);
  for (const role of ["public", "banca"]) {
    const host = hosts[role];
    const { rpc, evidence } = fixture(host);
    const result = await verifyPoolHost(rpc, host, evidence, artifacts);
    assert.equal(result.catalog.instances[0].status, role === "public" ? "ready" : "unavailable");
    assert.equal(result.evidence.status, "verified-deployment");
    assert.equal(result.evidence.markets[0].status, "verified-deployment");
    assert.ok(!result.manifest.includes("key:"));
    assert.equal(JSON.parse(result.manifest).instances.length, 1);
    assert.equal(JSON.parse(result.manifest).instances[0].instanceId, host.instances[0].instanceId);
    assert.equal(result.manifestSha256.length, 64);
  }
});

test("recusa recibo ausente, calldata alterado, reorg, saldo ou funding divergentes", async () => {
  const host = planPool(inventory(1, false), artifacts, policy).public;
  for (const [changed, error] of [
    [{ missing: "EURf" }, /Recibo ou envelope/],
    [{ altered: "link:sender" }, /Recibo ou envelope/],
    [{ reorg: 15 }, /cadeia canônica/],
    [{ badBalance: true }, /Saldo inicial/],
    [{ funding: 0n }, /Crédito nativo/],
  ]) {
    const { rpc, options, evidence } = fixture(host);
    Object.assign(options, changed);
    await assert.rejects(verifyPoolHost(rpc, host, evidence, artifacts), error);
    assert.equal(host.catalog.instances[0].status, "unavailable");
  }
});

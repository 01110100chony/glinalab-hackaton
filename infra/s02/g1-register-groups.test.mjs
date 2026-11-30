import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import * as viem from "viem";
import * as published from "./g1-register-groups-evidence.mjs";
import { createSeedPlan, readRegistryAbi } from "./g1-seed-plan.mjs";

const { chainId, administrator, eligibility, policy } = published;
const abis = {
  eligibility: await readRegistryAbi(),
  policy: JSON.parse(await readFile(new URL("../../contracts/out/PolicyRegistry.sol/PolicyRegistry.json", import.meta.url))).abi,
};
const docs = await readFile(new URL("./g1-seed-plan.md", import.meta.url), "utf8");
const input = JSON.parse(docs.match(/<!-- g1-seed-synthetic -->\s*```json\s+([\s\S]+?)\s+```/)[1]);
Object.assign(input, {
  chainId: String(chainId), deploymentSigner: administrator,
  eligibilityRegistry: { address: eligibility.address, administrator, receipt: eligibility.receipt },
  policyRegistry: { address: policy.address, proposer: administrator, receipt: policy.receipt },
});
input.groups.sender.usdBaseAt = "1795324799";
const plan = createSeedPlan(input, abis.eligibility);
const bytecode = ["0x6001", "0x6002"];
const initcode = ["0x6011", "0x6012"];
const fixtureContract = (contract, i) => ({
  ...contract, runtimeHash: viem.keccak256(bytecode[i]), inputHash: viem.keccak256(initcode[i]),
});
const fixtures = [fixtureContract(eligibility, 0), fixtureContract(policy, 1)];
let recovered = administrator;
mock.module("./g1-register-groups-evidence.mjs", {
  namedExports: { ...published, planDigest: plan.planKeccak256, eligibility: fixtures[0], policy: fixtures[1] },
});
mock.module("viem", { namedExports: { ...viem, recoverTransactionAddress: async () => recovered } });
const { run, validateReviewedPlan } = await import("./g1-register-groups.mjs");
const steps = validateReviewedPlan(plan, abis.eligibility);
test("canonical state reads use the verified archive directly; writes stay single-attempt on primary", async (t) => {
  const { httpRpc } = await import("./g1-register-groups.mjs");
  const calls = [];
  const block = { blockHash: eligibility.receipt.blockHash, requireCanonical: true };
  let refuseArchive = false;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { method, params } = JSON.parse(options.body);
    calls.push([url.host, method, params]);
    if (method === "eth_chainId") return Response.json({ jsonrpc: "2.0", id: 1, result: "0xaa36a7" });
    if (url.host === "primary.test" || refuseArchive) {
      return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "secret-provider-detail" } }, { status: 403 });
    }
    return Response.json({ jsonrpc: "2.0", id: 1, result: "0x1234" });
  });
  const rpc = httpRpc("https://primary.test/sensitive", "submit", "https://archive.test/private");
  for (const method of ["eth_getCode", "eth_call", "eth_getBalance"]) {
    const params = [method === "eth_call" ? { to: eligibility.address, data: "0x" } : eligibility.address, block];
    assert.equal(await rpc(method, params), "0x1234");
    assert.deepEqual(calls.at(-1), ["archive.test", method, params]);
  }
  assert.deepEqual(calls.map(([, method]) => method), ["eth_chainId", "eth_getCode", "eth_call", "eth_getBalance"]);
  refuseArchive = true;
  await assert.rejects(rpc("eth_getCode", [eligibility.address, block]), { message: "RPC arquivo eth_getCode falhou (HTTP 403, c\u00f3digo -32602)." });
  for (const [method, params] of [
    ["eth_getBalance", [administrator, "pending"]], ["eth_getTransactionReceipt", [eligibility.receipt.transactionHash]],
    ["eth_getTransactionCount", [administrator, "latest"]], ["eth_estimateGas", [{}, "0x1"]],
    ["eth_sendRawTransaction", ["0x02"]],
  ]) {
    const start = calls.length;
    await assert.rejects(rpc(method, params), { message: `RPC principal ${method} falhou (HTTP 403, c\u00f3digo -32602).` });
    assert.deepEqual(calls.slice(start), [["primary.test", method, params]]);
  }
});

test("wrong archive chain stops concurrent reads before any state request", async (t) => {
  const { httpRpc } = await import("./g1-register-groups.mjs");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([url.host, JSON.parse(options.body).method]);
    return Response.json({ jsonrpc: "2.0", id: 1, result: "0x1" });
  });
  const rpc = httpRpc("https://primary.test", "preflight", "https://archive.test");
  const block = { blockHash: eligibility.receipt.blockHash, requireCanonical: true };
  await Promise.all(["eth_getCode", "eth_getBalance"].map(method =>
    assert.rejects(rpc(method, [eligibility.address, block]), /arquivo.*Sepolia/)));
  assert.deepEqual(calls, [["archive.test", "eth_chainId"]]);
});
const { encodeAbiParameters, encodeEventTopics, encodeFunctionResult, decodeFunctionData, keccak256, toHex } = viem;
const toBlockHash = (block) => toHex(BigInt(block), { size: 32 });

function transaction(envelope, inputData = envelope.data) {
  const { to, nonce, gas, maxFeePerGas, maxPriorityFeePerGas } = envelope;
  return {
    type: "0x2", chainId: toHex(chainId), from: administrator, to, nonce: toHex(nonce),
    input: inputData, value: "0x0", gas: toHex(BigInt(gas)), maxFeePerGas: toHex(BigInt(maxFeePerGas)),
    maxPriorityFeePerGas: toHex(BigInt(maxPriorityFeePerGas)), accessList: [],
  };
}

function signatureFixture(step, changes = {}) {
  const e = step.envelope;
  // Serialize dummy R/S, never invoke a signer. Recovery is mocked independently.
  return viem.serializeTransaction({
    type: "eip1559", chainId, to: e.to, data: e.data, nonce: e.nonce, value: 0n,
    gas: BigInt(e.gas), maxFeePerGas: BigInt(e.maxFeePerGas), maxPriorityFeePerGas: BigInt(e.maxPriorityFeePerGas),
    ...changes,
  }, { r: toHex(1n, { size: 32 }), s: toHex(2n, { size: 32 }), yParity: 0 });
}

function groupEvent(step) {
  return {
    topics: encodeEventTopics({ abi: abis.eligibility, eventName: "GroupConfigured", args: { groupId: step.groupId } }),
    data: encodeAbiParameters([{ type: "bool" }, { type: "uint8" }, { type: "uint64" }, { type: "uint64" }],
      [false, 0, 0n, 1n]),
  };
}

async function setup(t) {
  recovered = administrator;
  const directory = await mkdtemp(join(tmpdir(), "g1-register-groups-"));
  t.after(async () => {
    for (const file of await readdir(directory)) await rm(join(directory, file));
    await rmdir(directory);
  });
  const scenario = {
    latest: 12242539, nonce: 3, pending: 3, chain: chainId,
    balance: 232500000000000000n, baseFee: 8, pendingBaseFee: 8, estimate: 353688, sends: 0,
    liveAdmin: administrator, liveCode: bytecode[0], activeEpoch: 1n,
    txs: new Map(), receipts: new Map(), groups: new Map(), blocks: new Map(), requests: [],
  };
  for (const [i, contract] of fixtures.entries()) {
    const { transactionHash, blockHash, blockNumber } = contract.receipt;
    scenario.blocks.set(Number(blockNumber), blockHash);
    scenario.txs.set(transactionHash, {
      ...transaction({ to: null, nonce: contract.nonce, gas: contract.gas, maxFeePerGas: 100000016n,
        maxPriorityFeePerGas: 100000000n }, initcode[i]), hash: transactionHash, blockHash,
      blockNumber: toHex(BigInt(blockNumber)),
    });
    scenario.receipts.set(transactionHash, {
      type: "0x2", from: administrator, to: null, contractAddress: contract.address, status: "0x1",
      transactionHash, blockHash, blockNumber: toHex(BigInt(blockNumber)),
    });
  }
  const rpc = async (method, params = []) => {
    scenario.requests.push([method, params]);
    const [first, second] = params;
    switch (method) {
      case "eth_chainId": return toHex(scenario.chain);
      case "eth_getBlockByNumber": {
        if (first === "pending") return { baseFeePerGas: toHex(scenario.pendingBaseFee) };
        const block = first === "latest" ? scenario.latest : Number(BigInt(first));
        return { number: toHex(block), hash: scenario.blocks.get(block) ?? toBlockHash(block), baseFeePerGas: toHex(scenario.baseFee) };
      }
      case "eth_getTransactionCount":
        assert.equal(first, administrator);
        return toHex(second === "pending" ? scenario.pending : scenario.nonce);
      case "eth_getTransactionByHash": return scenario.txs.get(first) ?? null;
      case "eth_getTransactionReceipt": return scenario.receipts.get(first) ?? null;
      case "eth_getCode": return first === eligibility.address ? scenario.liveCode : bytecode[1];
      case "eth_getBalance": return toHex(scenario.balance);
      case "eth_estimateGas": return toHex(scenario.estimate);
      case "eth_call": {
        const abi = first.to === eligibility.address ? abis.eligibility : abis.policy;
        const { functionName, args } = decodeFunctionData({ abi, data: first.data });
        const group = scenario.groups.get(args?.[0]);
        if (typeof second === "object") assert.equal(second.requireCanonical, true);
        const block = typeof second === "object" ? BigInt(second.blockHash) : BigInt(second);
        const live = group && block >= BigInt(group.included);
        const results = {
          administrator: scenario.liveAdmin,
          proposer: administrator,
          activePolicy: { configHash: policy.configHash, activationEpoch: scenario.activeEpoch },
          groupState: { approved: false, jurisdiction: 0, validUntil: 0n, epoch: live ? group.epoch : 0n },
          baseAt: live ? (args[1] === 0 ? group.eur : group.usd) : 0n,
        };
        return encodeFunctionResult({ abi, functionName, result: results[functionName] });
      }
      case "eth_sendRawTransaction": {
        scenario.sends++;
        const intent = JSON.parse(await readFile(join(directory, `step-${scenario.nonce - 2}.json`), "utf8"));
        assert.equal(intent.hash, keccak256(first));
        assert.equal(intent.status, "UNKNOWN");
        if (scenario.timeout) throw new Error("fixture timeout");
        return keccak256(first);
      }
      default: assert.fail(`Unexpected RPC: ${method}`);
    }
  };
  const invoke = (options, transport = rpc) => run(transport, { plan, abis, directory, order: 1, ...options });
  const mine = async (step, included = 12242539) => {
    const hash = keccak256(signatureFixture(step));
    const blockHash = toBlockHash(included);
    const blockNumber = toHex(included);
    const tx = { ...transaction(step.envelope), hash, blockHash, blockNumber };
    const receipt = {
      type: "0x2", from: administrator, to: eligibility.address, status: "0x1", contractAddress: null,
      transactionHash: hash, blockHash, blockNumber, gasUsed: toHex(353600), effectiveGasPrice: toHex(100000008),
      logs: [{ ...groupEvent(step), address: eligibility.address, transactionHash: hash, blockHash, blockNumber }],
    };
    const group = { included, epoch: 1n, eur: step.eur, usd: step.usd };
    scenario.txs.set(hash, tx);
    scenario.receipts.set(hash, receipt);
    scenario.groups.set(step.groupId, group);
    scenario.nonce = scenario.pending = step.envelope.nonce + 1;
    await writeFile(join(directory, `step-${step.order}.json`), JSON.stringify({
      chainId, planKeccak256: plan.planKeccak256, order: step.order, nonce: step.envelope.nonce, hash, status: "UNKNOWN",
    }), { flag: "wx" }).catch(error => { if (error.code !== "EEXIST") throw error; });
    return { hash, tx, receipt, group };
  };
  return { scenario, rpc, invoke, mine, directory };
}

test("um passo por vez, com as criações fixadas e limites dos seis registros", async (t) => {
  const { invoke, scenario, mine } = await setup(t);
  assert.deepEqual(steps.map(s => s.envelope.nonce), [3, 4, 5, 6, 7, 8]);
  assert.deepEqual(steps.map(s => s.envelope.gas), ["442110", "442110", "442110", "442110", "442080", "442110"]);
  let cost = 0n;
  for (const [index, step] of steps.entries()) {
    const order = index + 1;
    if (index > 0) {
      await mine(steps[index - 1], scenario.latest);
      scenario.latest++;
    }
    scenario.estimate = order === 5 ? 353664 : 353688;
    const result = await invoke({ mode: "preflight", order });
    assert.deepEqual(result.envelope, step.envelope);
    assert.equal(result.status, "READY_FOR_REVIEW");
    assert.equal(result.batchMaxWei, "265263042442080");
    cost += BigInt(result.maxCostWei);
    const estimates = scenario.requests.filter(([method]) => method === "eth_estimateGas");
    assert.equal(estimates.length, order);
    assert.equal(estimates.at(-1)[1][0].data, step.envelope.data);
    assert.equal(estimates.at(-1)[1][1], toHex(scenario.latest));
  }
  assert.equal(cost, 265263042442080n);
  assert.equal(scenario.sends, 0);
});

test("rejeita alterações do plano, rede e passo fora da faixa", async (t) => {
  const { invoke, scenario } = await setup(t);
  const changed = structuredClone(plan);
  changed.steps[0].calldata = changed.steps[1].calldata;
  await assert.rejects(invoke({ mode: "preflight", plan: changed }), /digest/);
  const { planKeccak256: ignoredDigest, ...body } = changed;
  assert.equal(ignoredDigest, plan.planKeccak256);
  changed.planKeccak256 = keccak256(toHex(JSON.stringify(body)));
  await assert.rejects(invoke({ mode: "preflight", plan: changed }), /digest/);
  await assert.rejects(invoke({ mode: "preflight", order: 7 }), /passo de 1 a 6/);
  assert.equal(scenario.requests.length, 0);
  scenario.chain = 1;
  await assert.rejects(invoke({ mode: "preflight" }), /Rede recusada/);
});

test("bloqueia preflight sem criação, nonce, runtime, admin, política, saldo, fee, grupo vazio ou gás válidos", async (t) => {
  const { invoke, scenario } = await setup(t);
  const preflight = () => invoke({ mode: "preflight" });
  const initial = scenario.receipts.get(policy.receipt.transactionHash);
  scenario.receipts.delete(policy.receipt.transactionHash);
  await assert.rejects(preflight(), /Recibo de criação ausente/);
  scenario.receipts.set(policy.receipt.transactionHash, initial);
  for (const [key, bad, error] of [
    ["pending", 4, /Nonce latest\/pending/],
    ["liveCode", "0x6003", /runtime divergente/],
    ["liveAdmin", policy.address, /Administrador ou proponente/],
    ["activeEpoch", 2n, /Política ativa ou epoch/],
    ["baseFee", 17, /Base fee/],
    ["pendingBaseFee", 17, /Base fee pendente/],
    ["balance", 1n, /Saldo insuficiente/],
    ["estimate", 442111, /Estimativa excede/],
    ["estimate", 353687, /Estimativa diverge/],
  ]) {
    const old = scenario[key];
    scenario[key] = bad;
    await assert.rejects(preflight(), error);
    scenario[key] = old;
  }
  scenario.groups.set(steps[0].groupId, { epoch: 1n, included: scenario.latest, eur: 0n, usd: 0n });
  await assert.rejects(preflight(), /grupo precisa estar vazio/);
});

test("segundo passo exige intento anterior e recibo com envelope, canonicidade e duas confirmações", async (t) => {
  const { invoke, scenario, mine } = await setup(t);
  const second = () => invoke({ mode: "preflight", order: 2 });
  scenario.nonce = scenario.pending = 4;
  await assert.rejects(second(), /Intento local ausente/);
  const { tx, receipt, group } = await mine(steps[0]);
  await assert.rejects(second(), /Passo anterior ainda sem recibo/);
  assert.equal((await invoke({ mode: "check" })).status, "AWAITING_CONFIRMATIONS");
  scenario.latest++;
  for (const [key, bad] of [
    ["from", policy.address], ["to", policy.address], ["input", steps[1].envelope.data],
    ["nonce", "0x4"], ["gas", toHex(442111)], ["maxFeePerGas", toHex(100000017)],
  ]) {
    const old = tx[key];
    tx[key] = bad;
    await assert.rejects(second(), /diverge|correspondem/);
    tx[key] = old;
  }
  scenario.blocks.set(Number(BigInt(receipt.blockNumber)), toBlockHash(999));
  assert.equal((await invoke({ mode: "check" })).reason, "REORG");
  await assert.rejects(second(), /Passo anterior ainda sem recibo/);
  scenario.blocks.clear();
  const validLog = receipt.logs[0];
  receipt.logs = [{ ...validLog, ...groupEvent(steps[1]) }];
  await assert.rejects(second(), /GroupConfigured diverge/);
  receipt.logs = [validLog];
  group.usd++;
  await assert.rejects(second(), /Estado ou marcos/);
  group.usd--;
  const proof = await invoke({ mode: "check" });
  assert.equal(proof.status, "CONFIRMED");
  assert.equal(proof.confirmations, "2");
  assert.deepEqual(proof.baseAt, { EUR: "1795324800", USD: "1795324799" });
  assert.equal(proof.epoch, "1");
  assert.equal((await second()).status, "READY_FOR_REVIEW");
});

test("valida assinatura e envelope antes de persistir e conserva UNKNOWN em timeout sem reemissão", async (t) => {
  const { invoke, scenario, directory, mine } = await setup(t);
  const raw = signatureFixture(steps[0]);
  recovered = policy.address;
  await assert.rejects(invoke({ mode: "submit", raw }), /assinatura ou o envelope/);
  recovered = administrator;
  for (const mismatch of [{ chainId: 1 }, { gas: 442111n }, { value: 1n }, { nonce: 4 }, { data: steps[1].envelope.data }]) {
    await assert.rejects(invoke({ mode: "submit", raw: signatureFixture(steps[0], mismatch) }), /assinatura ou o envelope/);
  }
  assert.deepEqual(await readdir(directory), []);
  scenario.timeout = true;
  const result = await invoke({ mode: "submit", raw });
  assert.equal(result.status, "UNKNOWN");
  assert.equal(scenario.sends, 1);
  assert.equal(JSON.parse(await readFile(join(directory, "step-1.json"), "utf8")).hash, keccak256(raw));
  assert.equal((await invoke({ mode: "check" })).status, "UNKNOWN");
  await assert.rejects(invoke({ mode: "submit", raw }), /Intento já existe/);
  assert.equal(scenario.sends, 1);
  await mine(steps[0]);
  scenario.latest++;
  assert.equal((await invoke({ mode: "check" })).status, "CONFIRMED");
});

test("reconfere a rede depois de persistir e evita envio em troca de rede", async (t) => {
  const { invoke, scenario, directory, rpc } = await setup(t);
  let chainChecks = 0;
  const transport = async (method, params) => {
    if (method === "eth_chainId" && ++chainChecks === 3) return "0x1";
    return rpc(method, params);
  };
  assert.equal((await invoke({ mode: "submit", raw: signatureFixture(steps[0]) }, transport)).status, "UNKNOWN");
  assert.deepEqual(await readdir(directory), ["step-1.json"]);
  assert.equal(scenario.sends, 0);
});

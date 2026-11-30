import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import * as viem from "viem";
import { configurationSteps, finalRegistration } from "./g1-configure-groups-plan.mjs";
import * as evidence from "./g1-register-groups-evidence.mjs";
import { createSeedPlan, readRegistryAbi } from "./g1-seed-plan.mjs";

const { administrator, chainId, eligibility, policy } = evidence;
const abis = {
  eligibility: await readRegistryAbi(),
  policy: JSON.parse(await readFile(new URL("../../contracts/out/PolicyRegistry.sol/PolicyRegistry.json", import.meta.url))).abi,
};
const markdown = await readFile(new URL("./g1-seed-plan.md", import.meta.url), "utf8");
const synthetic = JSON.parse(markdown.match(/<!-- g1-seed-synthetic -->\s*```json\s+([\s\S]+?)\s+```/)[1]);
Object.assign(synthetic, {
  chainId: String(chainId), deploymentSigner: administrator,
  eligibilityRegistry: { address: eligibility.address, administrator, receipt: eligibility.receipt },
  policyRegistry: { address: policy.address, proposer: administrator, receipt: policy.receipt },
});
const plan = createSeedPlan(synthetic, abis.eligibility);
const code = { [eligibility.address]: "0x6001", [policy.address]: "0x6002" };
mock.module("./g1-register-groups-evidence.mjs", {
  namedExports: {
    ...evidence, planDigest: plan.planKeccak256,
    eligibility: { ...eligibility, runtimeHash: viem.keccak256(code[eligibility.address]) },
    policy: { ...policy, runtimeHash: viem.keccak256(code[policy.address]) },
  },
});
mock.module("viem", { namedExports: { ...viem, recoverTransactionAddress: async () => administrator } });
const { runConfiguration, validateReviewedPlan } = await import("./g1-register-groups.mjs");
const registrations = validateReviewedPlan(plan, abis.eligibility);
const steps = configurationSteps(plan, abis.eligibility, registrations);
const registered = { approved: false, jurisdiction: 0, validUntil: 0n, epoch: 1n };
const { toHex, keccak256, encodeAbiParameters, encodeEventTopics, encodeFunctionResult, decodeFunctionData } = viem;

function rawFixture(envelope, changes = {}) {
  return viem.serializeTransaction({
    type: envelope.type, chainId, to: envelope.to, data: envelope.data, nonce: envelope.nonce, value: 0n,
    gas: BigInt(envelope.gas), maxFeePerGas: BigInt(envelope.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(envelope.maxPriorityFeePerGas), ...changes,
  }, { r: toHex(1n, { size: 32 }), s: toHex(2n, { size: 32 }), yParity: 0 });
}

async function setup(t) {
  const directory = await mkdtemp(join(tmpdir(), "g1-configure-groups-"));
  t.after(async () => {
    for (const file of await readdir(directory)) await rm(join(directory, file));
    await rmdir(directory);
  });
  const state = {
    head: 12242724, nonce: 9, tipBaseFee: 8, estimate: 32554n, sends: 0, timeout: false,
    groups: new Map(registrations.map(({ groupId, eur, usd }) => [groupId, { ...registered, eur, usd }])),
    blocks: new Map(), txs: new Map(), receipts: new Map(), requests: [],
  };
  const blockHashAt = (number) => state.blocks.get(number) ?? toHex(number, { size: 32 });
  const mine = (step, blockNumber = state.head, hash = keccak256(rawFixture(step.envelope))) => {
    const { envelope, groupId, after = registered } = step;
    const { approved, jurisdiction, validUntil, epoch } = after;
    const blockHash = blockHashAt(blockNumber);
    const block = { blockNumber: toHex(blockNumber), blockHash };
    const tx = {
      ...block, hash, type: "0x2", chainId: toHex(chainId), from: administrator, to: envelope.to,
      nonce: toHex(envelope.nonce), gas: toHex(BigInt(envelope.gas)), value: "0x0", input: envelope.data,
      maxFeePerGas: toHex(BigInt(envelope.maxFeePerGas)), maxPriorityFeePerGas: toHex(BigInt(envelope.maxPriorityFeePerGas)),
      accessList: [],
    };
    const log = {
      ...block, address: eligibility.address, transactionHash: hash,
      topics: encodeEventTopics({ abi: abis.eligibility, eventName: "GroupConfigured", args: { groupId } }),
      data: encodeAbiParameters([{ type: "bool" }, { type: "uint8" }, { type: "uint64" }, { type: "uint64" }],
        [approved, jurisdiction, validUntil, epoch]),
    };
    const receipt = {
      ...block, transactionHash: hash, type: "0x2", from: administrator, to: eligibility.address,
      status: "0x1", contractAddress: null, gasUsed: toHex(step.estimate ?? 349745n),
      effectiveGasPrice: toHex(100000008), logs: [log],
    };
    state.txs.set(hash, tx);
    state.receipts.set(hash, receipt);
    state.groups.set(groupId, { ...state.groups.get(groupId), ...after });
    state.nonce = envelope.nonce + 1;
    return { tx, receipt };
  };
  const anchorNumber = Number(finalRegistration.blockNumber);
  state.blocks.set(anchorNumber, finalRegistration.blockHash);
  mine(registrations[5], anchorNumber, finalRegistration.hash);

  const rpc = async (method, params = []) => {
    state.requests.push([method, params]);
    const [first, second] = params;
    switch (method) {
      case "eth_chainId": return toHex(chainId);
      case "eth_getTransactionCount": return toHex(state.nonce);
      case "eth_getBlockByNumber": {
        if (first === "pending") return { baseFeePerGas: toHex(state.tipBaseFee) };
        const number = first === "latest" ? state.head : Number(BigInt(first));
        return { number: toHex(number), hash: blockHashAt(number), baseFeePerGas: "0x8" };
      }
      case "eth_getTransactionByHash": return state.txs.get(first) ?? null;
      case "eth_getTransactionReceipt": return state.receipts.get(first) ?? null;
      case "eth_getCode": return code[first];
      case "eth_getBalance": return toHex(10n ** 17n);
      case "eth_estimateGas": return toHex(state.estimate);
      case "eth_call": {
        const abi = first.to === eligibility.address ? abis.eligibility : abis.policy;
        const { functionName, args } = decodeFunctionData({ abi, data: first.data });
        if (typeof second === "object") {
          assert.deepEqual(second, { blockHash: blockHashAt(state.head), requireCanonical: true });
        }
        const group = state.groups.get(args?.[0]);
        const result = {
          administrator,
          proposer: administrator,
          activePolicy: { configHash: policy.configHash, activationEpoch: 1n },
          groupState: group,
          baseAt: args?.[1] === 0 ? group?.eur : group?.usd,
        }[functionName];
        return encodeFunctionResult({ abi, functionName, result });
      }
      case "eth_sendRawTransaction": {
        state.sends++;
        const intent = JSON.parse(await readFile(join(directory, `step-${state.nonce - 2}.json`), "utf8"));
        assert.equal(intent.hash, keccak256(first));
        assert.equal(intent.status, "UNKNOWN");
        if (state.timeout) throw new Error("fixture timeout");
        return intent.hash;
      }
      default: assert.fail(`Unexpected RPC: ${method}`);
    }
  };
  const invoke = (mode, order = 7, overrides = {}) => runConfiguration(rpc, { mode, plan, abis, order, directory, ...overrides });
  return { state, mine, invoke, directory };
}

test("vincula as cinco propostas e avança somente após recibo e efeitos", async (t) => {
  const { state, mine, invoke } = await setup(t);
  assert.deepEqual(steps.map(({ envelope }) => [envelope.nonce, envelope.gas]),
    [[9, "40693"], [10, "40693"], [11, "40849"], [12, "40693"], [13, "40663"]]);
  let total = 0n;
  for (const step of steps) {
    state.estimate = step.estimate;
    const preflight = await invoke("preflight", step.order);
    assert.equal(preflight.batchMaxWei, "20359103257456");
    assert.deepEqual(preflight.envelope, step.envelope);
    assert.equal(state.requests.filter(([method]) => method === "eth_estimateGas").at(-1)[1][0].data, step.envelope.data);
    total += BigInt(preflight.maxCostWei);
    const result = await invoke("submit", step.order, { raw: rawFixture(step.envelope) });
    assert.equal(result.status, "SUBMITTED");
    mine(step);
    assert.equal((await invoke("check", step.order)).status, "AWAITING_CONFIRMATIONS");
    state.head++;
    const check = await invoke("check", step.order);
    assert.equal(check.status, "CONFIRMED");
    assert.equal(check.confirmations, "2");
    assert.equal(check.epoch, "2");
    assert.deepEqual(check.baseAt, { EUR: "1795324800", USD: "1795324800" });
  }
  assert.equal(total, 20359103257456n);
  assert.equal(state.sends, 5);
});

test("rejeita plano, escopo, âncora, nonce, estado inicial, estimativa e taxa divergentes", async (t) => {
  const { state, mine, invoke } = await setup(t);
  await assert.rejects(invoke("preflight", 6), /passo de 7 a 11/);
  await assert.rejects(invoke("preflight", 12), /passo de 7 a 11/);
  const changed = structuredClone(plan);
  changed.steps[6].calldata = changed.steps[7].calldata;
  await assert.rejects(invoke("preflight", 7, { plan: changed }), /digest/);
  const anchor = state.receipts.get(finalRegistration.hash);
  state.receipts.delete(finalRegistration.hash);
  await assert.rejects(invoke("preflight"), /Passo anterior ainda sem recibo/);
  state.receipts.set(finalRegistration.hash, anchor);
  mine(registrations[5], 12242721, finalRegistration.hash);
  await assert.rejects(invoke("preflight"), /recibo final dos registros/);
  mine(registrations[5], Number(finalRegistration.blockNumber), finalRegistration.hash);
  state.nonce++;
  await assert.rejects(invoke("preflight"), /Nonce latest\/pending/);
  state.nonce--;
  const group = state.groups.get(steps[0].groupId);
  group.epoch = 2n;
  await assert.rejects(invoke("preflight"), /Estado ou marcos/);
  group.epoch = 1n;
  group.eur++;
  await assert.rejects(invoke("preflight"), /Estado ou marcos/);
  group.eur--;
  state.tipBaseFee = 17;
  await assert.rejects(invoke("preflight"), /Base fee pendente/);
  state.tipBaseFee = 8;
  state.estimate--;
  await assert.rejects(invoke("preflight"), /Estimativa diverge/);
  state.estimate = 40694n;
  await assert.rejects(invoke("preflight"), /Estimativa excede/);
  assert.equal(state.sends, 0);
});

test("bloqueia envio divergente, preserva UNKNOWN e rejeita recibo ou efeito incorreto", async (t) => {
  const { state, mine, invoke, directory } = await setup(t);
  const step = steps[0];
  await assert.rejects(invoke("submit", 7, { raw: rawFixture(step.envelope, { data: registrations[0].envelope.data }) }),
    /assinatura ou o envelope/);
  assert.deepEqual(await readdir(directory), []);
  state.timeout = true;
  const raw = rawFixture(step.envelope);
  assert.equal((await invoke("submit", 7, { raw })).status, "UNKNOWN");
  assert.equal((await invoke("check")).status, "UNKNOWN");
  await assert.rejects(invoke("submit", 7, { raw }), /Intento já existe/);
  assert.equal(state.sends, 1);
  const { receipt } = mine(step);
  state.head++;
  const [log] = receipt.logs;
  receipt.logs = [{ ...log, data: encodeAbiParameters(
    [{ type: "bool" }, { type: "uint8" }, { type: "uint64" }, { type: "uint64" }], [true, 2, 1798608000n, 2n],
  ) }];
  await assert.rejects(invoke("preflight", 8), /GroupConfigured diverge/);
  receipt.logs = [log];
  state.groups.get(step.groupId).validUntil--;
  await assert.rejects(invoke("check"), /Estado ou marcos/);
  state.groups.get(step.groupId).validUntil++;
  assert.equal((await invoke("check")).status, "CONFIRMED");
});

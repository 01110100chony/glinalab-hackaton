import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import * as viem from "viem";
import { configurationSteps, finalRegistration } from "./g1-configure-groups-plan.mjs";
import { linkPhase } from "./g1-link-wallets-plan.mjs";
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
const { runConfiguration, runLinks, validateReviewedPlan } = await import("./g1-register-groups.mjs");
const registrations = validateReviewedPlan(plan, abis.eligibility);
const steps = configurationSteps(plan, abis.eligibility, registrations);
const links = linkPhase(plan, abis.eligibility, registrations).steps;
const artifact = JSON.parse(await readFile(new URL("../../contracts/out/RestrictedCurrency.sol/RestrictedCurrency.json", import.meta.url)));
const tokenCode = "0x6003";
const { envelope: linkedEnvelope } = links[0];
const fakeTokens = ["EURf", "USDf"].map((id, asset) => {
  const nonce = 22 + asset;
  const wallets = links.map(({ wallet, groupId }, i) => ({
    wallet, groupId, amount: i === 0 ? 1000000000n : 0n,
  }));
  return {
    id, asset, order: 20 + asset, supply: 1000000000n, runtimeHash: viem.keccak256(tokenCode), wallets,
    aggregates: new Map(wallets.map(({ groupId, amount }) => [groupId, amount])),
    creation: viem.getContractAddress({ from: administrator, nonce: BigInt(nonce) }),
    envelope: { ...linkedEnvelope, nonce, to: null, data: asset === 0 ? "0x6010" : "0x6011", gas: asset === 0 ? "15547074" : "15245058" },
  };
});
const fakeFunding = {
  order: 22, id: "funding:sender", estimate: 207391n,
  envelope: { ...linkedEnvelope, nonce: 24, to: links[0].wallet, value: "296976000000000", data: "0x", gas: "259239" },
};
mock.module("./g1-finalize-plan.mjs", {
  namedExports: { finalizationCap: 3402113596821936n, finalizePlan: () => ({ tokens: fakeTokens, funding: fakeFunding }) },
});
const { runFinalization } = await import("./g1-finalize.mjs");
const registered = { approved: false, jurisdiction: 0, validUntil: 0n, epoch: 1n };
const zeroId = `0x${"0".repeat(64)}`;
const { toHex, keccak256, encodeAbiParameters, encodeEventTopics, encodeFunctionResult, decodeFunctionData } = viem;

function rawFixture(envelope, changes = {}) {
  return viem.serializeTransaction({
    type: envelope.type, chainId, to: envelope.to, data: envelope.data, nonce: envelope.nonce, value: BigInt(envelope.value),
    gas: BigInt(envelope.gas), maxFeePerGas: BigInt(envelope.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(envelope.maxPriorityFeePerGas), ...changes,
  }, { r: toHex(1n, { size: 32 }), s: toHex(2n, { size: 32 }), yParity: 0 });
}

async function setup(t, link = false) {
  const directory = await mkdtemp(join(tmpdir(), "g1-configure-groups-"));
  t.after(async () => {
    for (const file of await readdir(directory)) await rm(join(directory, file));
    await rmdir(directory);
  });
  const state = {
    head: 12242724, nonce: 9, tipBaseFee: 8, estimate: 32554n, sends: 0, timeout: false,
    groups: new Map(registrations.map(({ groupId, eur, usd }) => [groupId, { ...registered, eur, usd }])),
    blocks: new Map(), txs: new Map(), receipts: new Map(), wallets: new Map(), tokenState: new Map(), requests: [],
    fundingBlock: Infinity, fundingBalance: 0n, initialBalance: 0n,
  };
  const blockHashAt = (number) => state.blocks.get(number) ?? toHex(number, { size: 32 });
  const blockHeight = (tag) => {
    if (tag === "pending") return state.head + 1;
    const value = typeof tag === "object" ? tag.blockHash : tag;
    for (const [number, hash] of state.blocks) if (hash === value) return number;
    return Number(BigInt(value));
  };
  const mine = (step, blockNumber = state.head, hash = keccak256(rawFixture(step.envelope))) => {
    const { envelope, groupId, after = registered } = step;
    const { approved, jurisdiction, validUntil, epoch } = after;
    const blockHash = blockHashAt(blockNumber);
    const block = { blockNumber: toHex(blockNumber), blockHash };
    const tx = {
      ...block, hash, type: "0x2", chainId: toHex(chainId), from: administrator, to: envelope.to,
      nonce: toHex(envelope.nonce), gas: toHex(BigInt(envelope.gas)), value: toHex(BigInt(envelope.value)), input: envelope.data,
      maxFeePerGas: toHex(BigInt(envelope.maxFeePerGas)), maxPriorityFeePerGas: toHex(BigInt(envelope.maxPriorityFeePerGas)),
      accessList: [],
    };
    const log = step.wallet ? {
      ...block, address: eligibility.address, transactionHash: hash,
      topics: encodeEventTopics({ abi: abis.eligibility, eventName: "WalletLinked", args: { wallet: step.wallet, groupId } }),
      data: "0x",
    } : {
      ...block, address: eligibility.address, transactionHash: hash,
      topics: encodeEventTopics({ abi: abis.eligibility, eventName: "GroupConfigured", args: { groupId } }),
      data: encodeAbiParameters([{ type: "bool" }, { type: "uint8" }, { type: "uint64" }, { type: "uint64" }],
        [approved, jurisdiction, validUntil, epoch]),
    };
    const receipt = {
      ...block, transactionHash: hash, type: "0x2", from: administrator, to: envelope.to,
      status: "0x1", contractAddress: null, gasUsed: toHex(step.estimate ?? 349745n),
      effectiveGasPrice: toHex(100000008), logs: [log],
    };
    state.txs.set(hash, tx);
    state.receipts.set(hash, receipt);
    state.groups.set(groupId, { ...state.groups.get(groupId), ...after });
    if (step.wallet) state.wallets.set(step.wallet.toLowerCase(), { groupId, suspended: false, epoch: 1n });
    state.nonce = envelope.nonce + 1;
    return { tx, receipt };
  };
  const mineFinal = (step) => {
    const { envelope } = step;
    const hash = keccak256(rawFixture(envelope));
    const block = { blockNumber: toHex(state.head), blockHash: blockHashAt(state.head) };
    const tx = {
      ...block, hash, type: "0x2", chainId: toHex(chainId), from: administrator, to: envelope.to, input: envelope.data,
      nonce: toHex(envelope.nonce), gas: toHex(BigInt(envelope.gas)), value: toHex(BigInt(envelope.value)),
      maxFeePerGas: toHex(BigInt(envelope.maxFeePerGas)), maxPriorityFeePerGas: toHex(BigInt(envelope.maxPriorityFeePerGas)), accessList: [],
    };
    const receipt = {
      ...block, transactionHash: hash, type: "0x2", from: administrator, to: envelope.to, status: "0x1",
      contractAddress: step.creation ?? null, gasUsed: toHex(state.estimate), effectiveGasPrice: toHex(100000008), logs: [],
    };
    if (step.creation) state.tokenState.set(step.creation, { code: tokenCode, decimals: 6 });
    else {
      state.fundingBlock = state.head;
      state.fundingBalance = BigInt(envelope.value);
      receipt.logs.push({
        ...block, transactionHash: hash, removed: false, address: "0xfffffffffffffffffffffffffffffffffffffffe",
        topics: [
          "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
          viem.padHex(envelope.from, { size: 32 }), viem.padHex(envelope.to, { size: 32 }),
        ],
        data: toHex(BigInt(envelope.value), { size: 32 }),
      });
    }
    state.txs.set(hash, tx);
    state.receipts.set(hash, receipt);
    state.nonce++;
    return receipt;
  };
  const anchorNumber = Number(finalRegistration.blockNumber);
  state.blocks.set(anchorNumber, finalRegistration.blockHash);
  mine(registrations[5], anchorNumber, finalRegistration.hash);
  if (link) {
    const { anchor } = linkPhase(plan, abis.eligibility, registrations);
    const number = Number(anchor.blockNumber);
    state.head = number + 2;
    state.blocks.set(number, anchor.blockHash);
    for (const step of steps.slice(0, -1)) state.groups.set(step.groupId, {
      ...state.groups.get(step.groupId), ...step.after,
    });
    mine(anchor.step, number, anchor.hash);
  }

  const rpc = async (method, params = []) => {
    state.requests.push([method, params]);
    const [first, second] = params;
    switch (method) {
      case "eth_chainId": return toHex(chainId);
      case "eth_getTransactionCount": return toHex(state.nonce);
      case "eth_getBlockByNumber": {
        if (first === "pending") return { baseFeePerGas: toHex(state.tipBaseFee) };
        const number = first === "latest" ? state.head : Number(BigInt(first));
        return { number: toHex(number), hash: blockHashAt(number), parentHash: blockHashAt(number - 1), baseFeePerGas: "0x8" };
      }
      case "eth_getTransactionByHash": return state.txs.get(first) ?? null;
      case "eth_getTransactionReceipt": return state.receipts.get(first) ?? null;
      case "eth_getCode": return code[first] ?? state.tokenState.get(first)?.code ?? "0x";
      case "eth_getBalance": return first === administrator ? toHex(10n ** 17n) :
        toHex(blockHeight(second) >= state.fundingBlock ? state.fundingBalance : state.initialBalance);
      case "eth_estimateGas": return toHex(state.estimate);
      case "eth_call": {
        const token = fakeTokens.find(({ creation }) => creation === first.to);
        const abi = token ? artifact.abi : first.to === eligibility.address ? abis.eligibility : abis.policy;
        const { functionName, args } = decodeFunctionData({ abi, data: first.data });
        if (typeof second === "object") {
          assert.deepEqual(second, { blockHash: blockHashAt(blockHeight(second)), requireCanonical: true });
        }
        if (token) {
          const result = {
            asset: token.asset, symbol: token.id, decimals: state.tokenState.get(first.to).decimals,
            totalSupply: token.supply, fixedSupply: token.supply, eligibilityRegistry: eligibility.address, policyRegistry: policy.address,
            balanceOf: token.wallets.find(({ wallet }) => wallet.toLowerCase() === args?.[0]?.toLowerCase())?.amount,
            groupBalance: token.aggregates.get(args?.[0]),
          }[functionName];
          return encodeFunctionResult({ abi, functionName, result });
        }
        const group = state.groups.get(args?.[0]);
        const result = {
          administrator,
          proposer: administrator,
          activePolicy: { configHash: policy.configHash, activationEpoch: 1n },
          groupState: group,
          baseAt: args?.[1] === 0 ? group?.eur : group?.usd,
          walletState: state.wallets.get(args?.[0]?.toLowerCase()) ?? { groupId: zeroId, suspended: false, epoch: 0n },
        }[functionName];
        return encodeFunctionResult({ abi, functionName, result });
      }
      case "eth_sendRawTransaction": {
        state.sends++;
        const intent = JSON.parse(await readFile(join(state.sendDirectory ?? directory, `step-${state.nonce - 2}.json`), "utf8"));
        assert.equal(intent.hash, keccak256(first));
        assert.equal(intent.status, "UNKNOWN");
        if (state.timeout) throw new Error("fixture timeout");
        return intent.hash;
      }
      default: assert.fail(`Unexpected RPC: ${method}`);
    }
  };
  const operation = link ? runLinks : runConfiguration;
  const invoke = (mode, order = link ? 12 : 7, overrides = {}) => operation(rpc, { mode, plan, abis, order, directory, ...overrides });
  return { state, mine, mineFinal, invoke, directory, rpc };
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

test("prova a âncora e os oito vínculos incrementalmente, incluindo reserva e timeout", async (t) => {
  const { state, mine, invoke, directory } = await setup(t, true);
  const phase = linkPhase(plan, abis.eligibility, registrations);
  const first = phase.steps[0];
  state.estimate = first.estimate;
  state.groups.get(registrations[5].groupId).epoch = 2n;
  await assert.rejects(invoke("preflight"), /Estado ou marcos/);
  state.groups.get(registrations[5].groupId).epoch = 1n;
  state.wallets.set(first.wallet.toLowerCase(), { groupId: first.groupId, suspended: false, epoch: 1n });
  await assert.rejects(invoke("preflight"), /carteira precisa estar sem vínculo/);
  state.wallets.clear();
  await assert.rejects(invoke("preflight", 20), /passo de 12 a 19/);
  for (const step of phase.steps) {
    state.estimate = step.estimate;
    assert.equal((await invoke("preflight", step.order)).batchMaxWei, "243868439018944");
    const raw = rawFixture(step.envelope);
    state.timeout = step.order === 12;
    const result = await invoke("submit", step.order, { raw });
    assert.equal(result.status, state.timeout ? "UNKNOWN" : "SUBMITTED");
    const intent = await readFile(join(directory, `step-${step.order}.json`), "utf8");
    assert.equal(JSON.parse(intent).hash, keccak256(raw));
    await assert.rejects(invoke("submit", step.order, { raw }), /Intento já existe/);
    mine(step);
    state.head++;
    const wallet = state.wallets.get(step.wallet.toLowerCase());
    wallet.suspended = true;
    await assert.rejects(invoke("check", step.order), /Vínculo da carteira/);
    wallet.suspended = false;
    const receipt = await invoke("check", step.order);
    assert.equal(receipt.status, "CONFIRMED");
    assert.equal(receipt.walletEpoch, "1");
    assert.equal(receipt.epoch, step.order === 19 ? "1" : "2");
  }
  assert.equal(state.sends, 8);
});

test("duas criações isoladas e funding dependem dos vínculos e produzem prova conjunta", async (t) => {
  const { state, mine, mineFinal, invoke, directory, rpc } = await setup(t, true);
  const finalDirectory = await mkdtemp(join(tmpdir(), "g1-finalization-"));
  t.after(async () => {
    for (const file of await readdir(finalDirectory)) await rm(join(finalDirectory, file));
    await rmdir(finalDirectory);
  });
  const run = (mode, step, raw) => runFinalization(rpc, {
    mode, plan, abis, order: step.order, directory: finalDirectory, linksDirectory: directory, artifact, snapshot: {}, raw,
  });
  state.nonce = 22;
  await assert.rejects(run("preflight", fakeTokens[0]), /Intento local ausente/);
  state.nonce = 14;
  for (const step of links) {
    state.estimate = step.estimate;
    await invoke("submit", step.order, { raw: rawFixture(step.envelope) });
    mine(step);
    state.head++;
  }
  state.sendDirectory = finalDirectory;
  for (const token of fakeTokens) {
    state.estimate = BigInt(token.envelope.gas) + 1n;
    await assert.rejects(run("preflight", token), /Estimativa excede/);
    state.estimate = BigInt(token.envelope.gas) * 4n / 5n + 1n;
    await assert.rejects(run("preflight", token), /margem de 25%/);
    state.estimate = 12000000n;
    const preflight = await run("preflight", token);
    assert.equal(preflight.envelope.to, null);
    const [, [estimated]] = state.requests.filter(([method]) => method === "eth_estimateGas").at(-1);
    assert.equal(estimated.to, undefined);
    assert.equal(estimated.data, token.envelope.data);
    await run("submit", token, rawFixture(token.envelope));
    const receipt = mineFinal(token);
    state.head++;
    const contractAddress = receipt.contractAddress;
    receipt.contractAddress = eligibility.address;
    await assert.rejects(run("check", token), /Recibo ou custo/);
    receipt.contractAddress = contractAddress;
    const tokenState = state.tokenState.get(token.creation);
    tokenState.code = "0x6004";
    await assert.rejects(run("check", token), /Runtime, metadados/);
    tokenState.code = tokenCode;
    tokenState.decimals = 18;
    await assert.rejects(run("check", token), /Runtime, metadados/);
    tokenState.decimals = 6;
    assert.equal((await run("check", token)).supply, "1000000000");
  }
  state.estimate = fakeFunding.estimate;
  state.initialBalance = 1n;
  await assert.rejects(run("preflight", fakeFunding), /saldo confirmado e pendente zero/);
  state.initialBalance = 0n;
  await assert.rejects(run("submit", fakeFunding, rawFixture(fakeFunding.envelope, { value: 1n })), /assinatura ou o envelope/);
  await run("submit", fakeFunding, rawFixture(fakeFunding.envelope));
  const fundingReceipt = mineFinal(fakeFunding);
  state.head++;
  const [fundingLog] = fundingReceipt.logs;
  for (const logs of [
    [], [fundingLog, fundingLog], [{ ...fundingLog, address: policy.address }],
    [{ ...fundingLog, removed: true }], [{ ...fundingLog, transactionHash: zeroId }],
    [{ ...fundingLog, blockHash: zeroId }], [{ ...fundingLog, blockNumber: "0x1" }],
    [{ ...fundingLog, topics: [zeroId, ...fundingLog.topics.slice(1)] }],
    [{ ...fundingLog, topics: [fundingLog.topics[0], zeroId, fundingLog.topics[2]] }],
    [{ ...fundingLog, topics: [...fundingLog.topics.slice(0, 2), zeroId] }],
    [{ ...fundingLog, data: zeroId }],
  ]) {
    fundingReceipt.logs = logs;
    await assert.rejects(run("check", fakeFunding), /Log nativo do funding/);
  }
  fundingReceipt.logs = [fundingLog];
  state.fundingBalance--;
  await assert.rejects(run("check", fakeFunding), /saldo do funding/);
  state.fundingBalance++;
  const result = await run("check", fakeFunding);
  assert.equal(result.balanceWei, "296976000000000");
  assert.equal(result.seedEvidence.assets.length, 2);
  const { manifest, manifestSha256 } = result.seedEvidence;
  assert.equal(manifest.chainId, "11155111");
  assert.equal(manifest.blockNumber, result.blockNumber);
  assert.equal(manifest.blockHash, result.blockHash);
  assert.equal(manifest.instances[0].instanceId, "g1-transfer-sepolia-1");
  assert.deepEqual(Object.keys(manifest.instances[0].targets).sort(), ["EURf", "USDf", "eligibilityRegistry", "policyRegistry"]);
  for (const { asset, address, runtimeHash } of result.seedEvidence.assets) {
    assert.deepEqual(manifest.instances[0].targets[asset], { address, codeHash: runtimeHash });
  }
  assert.equal(manifestSha256, createHash("sha256").update(JSON.stringify(manifest)).digest("hex"));
  assert.equal(result.seedEvidence.links.length, 8);
  assert.equal(result.seedEvidence.policyRef.activationEpoch, "1");
  assert.equal(state.sends, 11);
});

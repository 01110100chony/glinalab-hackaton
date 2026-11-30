import { createHash } from "node:crypto";
import { open, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  decodeEventLog, decodeFunctionData, decodeFunctionResult, encodeFunctionData,
  keccak256, parseTransaction, recoverTransactionAddress, toHex,
} from "viem";
import { administrator, chainId, eligibility, planDigest, policy } from "./g1-register-groups-evidence.mjs";
import { configurationCap, configurationSteps, finalRegistration } from "./g1-configure-groups-plan.mjs";
import { linkPhase } from "./g1-link-wallets-plan.mjs";
import { readRegistryAbi } from "./g1-seed-plan.mjs";

const roles = ["sender", "approved", "not-approved", "blocked-jurisdiction", "concentration-target", "reserve"];
const gasLimit = [442110n, 442110n, 442110n, 442110n, 442080n, 442110n];
const gasEstimate = [353688n, 353688n, 353688n, 353688n, 353664n, 353688n];
const fee = 100000016n;
const priority = 100000000n;
const batchMaxWei = 265263042442080n;
const creationFee = 100000016n;
const creationPriority = 100000000n;
const bytes = /^0x(?:[a-f0-9]{2})+$/i;
const hash = /^0x[a-f0-9]{64}$/i;
const quantity = /^0x(?:0|[1-9a-f][a-f0-9]*)$/i;
const policyArtifact = new URL("../../contracts/out/PolicyRegistry.sol/PolicyRegistry.json", import.meta.url);
const registered = { approved: false, jurisdiction: 0, validUntil: 0n, epoch: 1n };
const emptyGroup = { ...registered, epoch: 0n };

class OperationError extends Error {}

function requireThat(condition, message) {
  if (!condition) throw new OperationError(message);
}

export function equalHex(a, b) {
  return typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
}

export function rpcNumber(value) {
  requireThat(typeof value === "string" && quantity.test(value), "Quantidade RPC inválida.");
  return BigInt(value);
}

function referenceMatches(actual, expected) {
  return equalHex(actual?.transactionHash, expected.transactionHash) &&
    equalHex(actual?.blockHash, expected.blockHash) && actual?.blockNumber === expected.blockNumber;
}

export function validateReviewedPlan(plan, abi) {
  const { planKeccak256, ...body } = plan;
  requireThat(equalHex(planKeccak256, planDigest) && equalHex(keccak256(toHex(JSON.stringify(body))), planDigest),
    "O digest do plano diverge do plano fixado para revisão.");
  const { eligibilityRegistry, policyRegistry } = body.prerequisites ?? {};
  requireThat(body.chainId === String(chainId) && body.scenario === "sepolia-review" &&
    equalHex(body.deploymentSigner, administrator) && equalHex(eligibilityRegistry?.administrator, administrator) &&
    equalHex(policyRegistry?.proposer, administrator) && equalHex(eligibilityRegistry?.address, eligibility.address) &&
    equalHex(policyRegistry?.address, policy.address) && referenceMatches(eligibilityRegistry?.receipt, eligibility.receipt) &&
    referenceMatches(policyRegistry?.receipt, policy.receipt), "Rede, papéis ou criações do plano divergentes.");
  requireThat(body.abiSha256 === createHash("sha256").update(JSON.stringify(abi)).digest("hex"),
    "ABI Foundry difere da ABI do plano revisado.");
  requireThat(body.steps?.length === 19 && gasLimit.reduce((sum, gas) => sum + gas * fee, 0n) === batchMaxWei,
    "Estrutura ou teto do lote inválido.");
  return roles.map((role, i) => {
    const { order, id, functionName, calldata, calldataKeccak256, verify } = body.steps[i];
    requireThat(order === i + 1 && id === `register:${role}` && functionName === "registerGroup" &&
      typeof calldata === "string" && bytes.test(calldata) && equalHex(keccak256(calldata), calldataKeccak256),
    "Passo de registro ou hash do calldata divergente.");
    const decoded = decodeFunctionData({ abi, data: calldata });
    const [groupId, eur, usd] = decoded.args ?? [];
    requireThat(decoded.functionName === "registerGroup" &&
      equalHex(encodeFunctionData({ abi, functionName, args: decoded.args }), calldata) &&
      equalHex(groupId, verify?.groupId) && String(eur) === verify?.baseAt?.EUR && String(usd) === verify?.baseAt?.USD,
    "O calldata não codifica exatamente o registro esperado.");
    return {
      order, id, groupId, eur, usd,
      envelope: {
        chainId, type: "eip1559", from: administrator, to: eligibility.address,
        nonce: 3 + i, data: calldata, value: "0", gas: gasLimit[i].toString(),
        maxFeePerGas: fee.toString(), maxPriorityFeePerGas: priority.toString(), accessList: [],
      },
    };
  });
}

async function checkChain(rpc) {
  requireThat(rpcNumber(await rpc("eth_chainId")) === BigInt(chainId), "Rede recusada. Use Sepolia 11155111.");
}

async function blockAt(rpc, tag) {
  const block = await rpc("eth_getBlockByNumber", [tag, false]);
  requireThat(block && typeof block.hash === "string" && hash.test(block.hash) &&
    (tag === "latest" || rpcNumber(block.number) === rpcNumber(tag)), "Bloco indisponível ou inconsistente.");
  rpcNumber(block.number);
  return block;
}

async function canonical(rpc, receipt) {
  return equalHex((await blockAt(rpc, receipt.blockNumber)).hash, receipt.blockHash);
}

async function nonceState(rpc) {
  const [latest, pending] = await Promise.all(["latest", "pending"].map(async tag =>
    rpcNumber(await rpc("eth_getTransactionCount", [administrator, tag]))));
  requireThat(pending >= latest, "Nonces latest/pending inconsistentes.");
  return { latest, pending };
}

async function checkNonce(rpc, nonce) {
  const { latest, pending } = await nonceState(rpc);
  requireThat(latest === BigInt(nonce) && pending === BigInt(nonce),
    "Nonce latest/pending divergente. Reconcilie antes de autorizar.");
}

export async function call(rpc, abi, to, functionName, block, args = []) {
  const data = encodeFunctionData({ abi, functionName, args });
  return decodeFunctionResult({ abi, functionName, data: await rpc("eth_call", [{ to, data }, block]) });
}

async function checkRuntime(rpc, contract, block) {
  const code = await rpc("eth_getCode", [contract.address, block]);
  requireThat(typeof code === "string" && bytes.test(code) && equalHex(keccak256(code), contract.runtimeHash),
    "Hash do runtime divergente no bloco consultado.");
}

async function checkControl(rpc, abi, contract, getter, block) {
  const [, controller] = await Promise.all([
    checkRuntime(rpc, contract, block),
    call(rpc, abi, contract.address, getter, block),
  ]);
  requireThat(equalHex(controller, administrator), "Administrador ou proponente divergente.");
}

function commonEnvelope(tx, nonce, gas, maxFee, tip, value = 0n) {
  return tx && tx.type === "0x2" && equalHex(tx.from, administrator) &&
    rpcNumber(tx.chainId) === BigInt(chainId) && rpcNumber(tx.nonce) === BigInt(nonce) &&
    rpcNumber(tx.value) === BigInt(value) && rpcNumber(tx.gas) === BigInt(gas) &&
    rpcNumber(tx.maxFeePerGas) === BigInt(maxFee) && rpcNumber(tx.maxPriorityFeePerGas) === BigInt(tip) &&
    Array.isArray(tx.accessList) && tx.accessList.length === 0;
}

async function getObservation(rpc, txHash) {
  const [tx, receipt] = await Promise.all([
    rpc("eth_getTransactionByHash", [txHash]),
    rpc("eth_getTransactionReceipt", [txHash]),
  ]);
  requireThat(!tx || equalHex(tx.hash, txHash), "Hash devolvido para a transação diverge.");
  if (receipt) {
    requireThat(tx && equalHex(receipt.transactionHash, txHash) && receipt.type === "0x2" &&
      equalHex(receipt.from, administrator) && typeof receipt.blockHash === "string" && hash.test(receipt.blockHash) &&
      equalHex(tx.blockHash, receipt.blockHash) && rpcNumber(tx.blockNumber) === rpcNumber(receipt.blockNumber),
    "Transação e recibo não correspondem.");
  }
  return { tx, receipt };
}

async function checkCreation(rpc, contract, head) {
  const { tx, receipt } = await getObservation(rpc, contract.receipt.transactionHash);
  requireThat(receipt && receipt.status === "0x1" && receipt.to === null &&
    equalHex(receipt.contractAddress, contract.address) && equalHex(receipt.blockHash, contract.receipt.blockHash) &&
    rpcNumber(receipt.blockNumber) === BigInt(contract.receipt.blockNumber) &&
    commonEnvelope(tx, contract.nonce, contract.gas, creationFee, creationPriority) && tx.to === null &&
    typeof tx.input === "string" && bytes.test(tx.input) && equalHex(keccak256(tx.input), contract.inputHash),
  "Recibo de criação ausente ou divergente da evidência.");
  requireThat(rpcNumber(head.number) > rpcNumber(receipt.blockNumber) && await canonical(rpc, receipt),
    "Criação precisa de duas confirmações e bloco canônico.");
}

function matchesGroup(state, expected) {
  return state.approved === expected.approved && state.jurisdiction === expected.jurisdiction &&
    state.validUntil === expected.validUntil && state.epoch === expected.epoch;
}

export async function checkGroup(rpc, abi, step, block, expected = step.after ?? registered) {
  const { groupId, eur, usd } = step;
  const read = (name, args) => call(rpc, abi, eligibility.address, name, block, args);
  const [state, eurBaseAt, usdBaseAt] = await Promise.all([
    read("groupState", [groupId]), read("baseAt", [groupId, 0]), read("baseAt", [groupId, 1]),
  ]);
  requireThat(matchesGroup(state, expected) &&
    eurBaseAt === (expected.epoch === 0n ? 0n : eur) && usdBaseAt === (expected.epoch === 0n ? 0n : usd),
  expected.epoch === 0n ? "O grupo precisa estar vazio no snapshot." : "Estado ou marcos do grupo divergem do esperado.");
}

export async function checkWallet(rpc, abi, step, block, linked) {
  const state = await call(rpc, abi, eligibility.address, "walletState", block, [step.wallet]);
  const groupId = linked ? step.groupId : `0x${"0".repeat(64)}`;
  requireThat(equalHex(state.groupId, groupId) && state.suspended === false && state.epoch === (linked ? 1n : 0n),
    linked ? "Vínculo da carteira diverge do esperado." : "A carteira precisa estar sem vínculo no snapshot.");
}

function intentFields(step, txHash) {
  return { chainId, planKeccak256: planDigest, order: step.order, nonce: step.envelope.nonce, hash: txHash, status: "UNKNOWN" };
}

function intentPath(directory, step) {
  return join(directory, `step-${step.order}.json`);
}

async function readIntent(directory, step) {
  let intent;
  try {
    intent = JSON.parse(await readFile(intentPath(directory, step), "utf8"));
  } catch {
    throw new OperationError("Intento local ausente ou ilegível. Reconcilie o passo antes de avançar.");
  }
  const expected = intentFields(step, intent?.hash);
  requireThat(intent && typeof intent.hash === "string" && hash.test(intent.hash) &&
    Object.keys(intent).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) => intent[key] === value), "Intento local não corresponde ao passo.");
  return intent;
}

async function verifyReceipt(rpc, abi, step, intent, head) {
  const { tx, receipt } = await getObservation(rpc, intent.hash);
  const { nonce, gas, maxFeePerGas, maxPriorityFeePerGas, data, to, value } = step.envelope;
  const matchesTo = (actual) => to === null ? actual === null : equalHex(actual, to);
  if (tx) {
    requireThat(commonEnvelope(tx, nonce, gas, maxFeePerGas, maxPriorityFeePerGas, value) &&
      matchesTo(tx.to) && equalHex(tx.input, data), "Envelope da transação registrada diverge.");
  }
  const evidence = { order: step.order, hash: intent.hash };
  if (!receipt) return { ...evidence, status: "UNKNOWN" };
  const used = rpcNumber(receipt.gasUsed);
  const effective = rpcNumber(receipt.effectiveGasPrice);
  requireThat(matchesTo(receipt.to) && (receipt.status === "0x1" && step.creation ?
    equalHex(receipt.contractAddress, step.creation) : receipt.contractAddress === null) &&
    used > 0n && used <= BigInt(gas) && effective > 0n && effective <= fee &&
    (receipt.status === "0x0" || receipt.status === "0x1"), "Recibo ou custo da transação diverge.");
  const included = rpcNumber(receipt.blockNumber);
  const latest = rpcNumber(head.number);
  if (latest <= included) return { ...evidence, status: "AWAITING_CONFIRMATIONS" };
  if (!await canonical(rpc, receipt)) return { ...evidence, status: "UNKNOWN", reason: "REORG" };
  if (receipt.status === "0x0") return { ...evidence, status: "REVERTED" };

  const effects = step.proof ? await step.proof(rpc, receipt) : await proveRegistryEffects(rpc, abi, step, receipt);
  if (!await canonical(rpc, receipt) || !equalHex((await blockAt(rpc, head.number)).hash, head.hash)) {
    return { ...evidence, status: "UNKNOWN", reason: "REORG" };
  }
  return {
    ...evidence, ...effects, status: "CONFIRMED", blockNumber: included.toString(), blockHash: receipt.blockHash,
    confirmations: (latest - included + 1n).toString(), gasUsed: used.toString(),
    effectiveGasPrice: effective.toString(), costWei: (used * effective + BigInt(value)).toString(),
  };
}

async function proveRegistryEffects(rpc, abi, step, receipt) {
  const [log] = receipt.logs ?? [];
  requireThat(receipt.logs?.length === 1 && equalHex(log.address, eligibility.address) && log.removed !== true &&
    equalHex(log.transactionHash, receipt.transactionHash) && equalHex(log.blockHash, receipt.blockHash) &&
    rpcNumber(log.blockNumber) === rpcNumber(receipt.blockNumber), "Evento do registro ausente ou sem vínculo com o recibo.");
  const after = step.after ?? registered;
  const eventName = step.wallet ? "WalletLinked" : "GroupConfigured";
  const event = decodeEventLog({ abi, eventName, topics: log.topics, data: log.data });
  requireThat(event.eventName === eventName && equalHex(event.args.groupId, step.groupId) &&
    (step.wallet ? equalHex(event.args.wallet, step.wallet) : matchesGroup(event.args, after)), `${eventName} diverge do esperado.`);
  const block = { blockHash: receipt.blockHash, requireCanonical: true };
  const effects = [checkRuntime(rpc, eligibility, block), checkGroup(rpc, abi, step, block, after)];
  if (step.wallet) effects.push(checkWallet(rpc, abi, step, block, true));
  await Promise.all(effects);
  return {
    groupId: step.groupId, epoch: after.epoch.toString(),
    baseAt: { EUR: step.eur.toString(), USD: step.usd.toString() },
    ...(step.wallet ? { wallet: step.wallet, walletEpoch: "1" } : {}),
  };
}

async function provePredecessor(rpc, abi, predecessor, directory, head, anchor) {
  const intent = anchor ?? await readIntent(directory, predecessor);
  const result = await verifyReceipt(rpc, abi, predecessor, intent, head);
  requireThat(result.status === "CONFIRMED", "Passo anterior ainda sem recibo canônico e efeitos confirmados.");
  if (anchor) {
    requireThat(result.blockNumber === anchor.blockNumber && equalHex(result.blockHash, anchor.blockHash),
      predecessor.order === 6 ? "O recibo final dos registros diverge da evidência." : "O recibo final das configurações diverge da evidência.");
  }
  return result;
}

async function preflight(rpc, abis, step, previous, directory, cap, anchor, groups, priorPhase) {
  const envelope = step.envelope;
  const head = await blockAt(rpc, "latest");
  await checkNonce(rpc, envelope.nonce);
  if (priorPhase) {
    for (const dependency of priorPhase.steps) {
      await provePredecessor(rpc, abis.eligibility, dependency, priorPhase.directory, head);
    }
  } else if (previous) {
    await provePredecessor(rpc, abis.eligibility, previous, directory, head, anchor);
  } else {
    await Promise.all([
      checkCreation(rpc, eligibility, head),
      checkCreation(rpc, policy, head),
    ]);
  }

  const baseFee = rpcNumber(head.baseFeePerGas);
  const current = { blockHash: head.hash, requireCanonical: true };
  const cost = BigInt(envelope.gas) * fee + BigInt(envelope.value);
  requireThat(baseFee + priority <= fee, "Base fee e prioridade excedem o teto fixado.");
  const [balance, active, pendingBlock] = await Promise.all([
    rpc("eth_getBalance", [administrator, current]),
    call(rpc, abis.policy, policy.address, "activePolicy", current),
    rpc("eth_getBlockByNumber", ["pending", false]),
    checkControl(rpc, abis.eligibility, eligibility, "administrator", current),
    checkControl(rpc, abis.policy, policy, "proposer", current),
    ...(step.before ? [step.before(rpc, current)] : (groups ?? [step]).map(group =>
      checkGroup(rpc, abis.eligibility, group, current, step.wallet ? group.after ?? registered : step.after ? registered : emptyGroup))),
    ...(step.wallet ? [checkWallet(rpc, abis.eligibility, step, current, false)] : []),
  ]);
  requireThat(equalHex(active.configHash, policy.configHash) && active.activationEpoch === 1n,
    "Política ativa ou epoch diverge da evidência.");
  requireThat(rpcNumber(balance) >= cost, "Saldo insuficiente para o teto individual.");
  const pendingBaseFee = rpcNumber(pendingBlock?.baseFeePerGas);
  requireThat(pendingBaseFee + priority <= fee, "Base fee pendente excede o teto fixado com a prioridade.");
  const estimate = rpcNumber(await rpc("eth_estimateGas", [{
    type: "0x2", from: envelope.from, ...(envelope.to ? { to: envelope.to } : {}),
    nonce: toHex(envelope.nonce), data: envelope.data, value: toHex(BigInt(envelope.value)),
    gas: toHex(BigInt(envelope.gas)), maxFeePerGas: toHex(fee), maxPriorityFeePerGas: toHex(priority),
    accessList: [],
  }, head.number]));
  requireThat(estimate > 0n && estimate <= BigInt(envelope.gas), "Estimativa excede o teto individual ou é inválida.");
  if (step.creation) {
    requireThat((5n * estimate + 3n) / 4n <= BigInt(envelope.gas), "Estimativa com margem de 25% excede o limite da criação.");
  }
  const expectedEstimate = step.estimate ?? gasEstimate[step.order - 1];
  requireThat(expectedEstimate === undefined || estimate === expectedEstimate, "Estimativa diverge do valor revisado para este passo.");
  await checkChain(rpc);
  await checkNonce(rpc, envelope.nonce);
  requireThat(equalHex((await blockAt(rpc, head.number)).hash, head.hash), "Snapshot perdeu canonicidade durante o preflight.");
  return {
    status: "READY_FOR_REVIEW", planKeccak256: planDigest, order: step.order, id: step.id, envelope,
    blockNumber: rpcNumber(head.number).toString(), blockHash: head.hash, gasEstimate: estimate.toString(),
    maxCostWei: cost.toString(), batchMaxWei: cap.toString(),
    baseFeePerGas: baseFee.toString(), pendingBaseFeePerGas: pendingBaseFee.toString(), balanceWei: rpcNumber(balance).toString(),
  };
}

async function verifySignature(raw, envelope) {
  requireThat(typeof raw === "string" && bytes.test(raw), "Transação serializada inválida.");
  const tx = parseTransaction(raw);
  requireThat(tx.type === "eip1559" && tx.chainId === chainId && tx.nonce === envelope.nonce &&
    (envelope.to === null ? tx.to == null : equalHex(tx.to, envelope.to)) &&
    equalHex(tx.data ?? "0x", envelope.data) && (tx.value ?? 0n) === BigInt(envelope.value) &&
    tx.gas === BigInt(envelope.gas) && tx.maxFeePerGas === fee && tx.maxPriorityFeePerGas === priority &&
    !tx.accessList?.length && equalHex(await recoverTransactionAddress({ serializedTransaction: raw }), administrator),
  "A assinatura ou o envelope diverge do passo revisado.");
}

async function writeIntent(directory, step, intent) {
  const handle = await open(intentPath(directory, step), "wx", 0o600);
  try {
    await handle.writeFile(JSON.stringify(intent) + "\n");
    await handle.sync();
  } finally {
    await handle.close();
  }
  if (process.platform !== "win32") {
    const parent = await open(directory, "r");
    try {
      await parent.sync();
    } finally {
      await parent.close();
    }
  }
}

export function run(rpc, options) {
  return runPhase(rpc, options, 1, 6, (_plan, _abi, registrations) => ({ steps: registrations, cap: batchMaxWei }));
}

export function runConfiguration(rpc, options) {
  return runPhase(rpc, options, 7, 11, (plan, abi, registrations) => ({
    steps: configurationSteps(plan, abi, registrations), cap: configurationCap,
    anchor: { ...finalRegistration, step: registrations.at(-1) },
  }));
}

export function runLinks(rpc, options) {
  return runPhase(rpc, options, 12, 19, linkPhase);
}

export async function runPhase(rpc, options, first, last, buildPhase) {
  const { mode, plan, abis, order, directory, raw } = options;
  requireThat(Number.isInteger(order) && order >= first && order <= last && typeof directory === "string" &&
    ["preflight", "submit", "check"].includes(mode), `Use um único passo de ${first} a ${last} e um modo válido.`);
  const registrations = validateReviewedPlan(plan, abis.eligibility);
  const { steps, cap, anchor: phaseAnchor, groups, priorPhase, report } = buildPhase(plan, abis.eligibility, registrations);
  const index = order - first;
  const step = steps[index];
  await checkChain(rpc);
  if (mode === "check") {
    const intent = await readIntent(directory, step);
    const head = await blockAt(rpc, "latest");
    const result = await verifyReceipt(rpc, abis.eligibility, step, intent, head);
    let seedEvidence;
    if (report && index === steps.length - 1 && result.status === "CONFIRMED") {
      const dependencies = [];
      for (const predecessor of priorPhase.steps) {
        dependencies.push(await provePredecessor(rpc, abis.eligibility, predecessor, priorPhase.directory, head));
      }
      const tokens = [];
      for (const predecessor of steps.slice(0, -1)) {
        tokens.push(await provePredecessor(rpc, abis.eligibility, predecessor, directory, head));
      }
      seedEvidence = await report(rpc, result, dependencies, tokens);
      requireThat(equalHex((await blockAt(rpc, toHex(BigInt(result.blockNumber)))).hash, result.blockHash),
        "O bloco final do seed perdeu canonicidade.");
    }
    const { latest, pending } = await nonceState(rpc);
    await checkChain(rpc);
    return { ...result, ...(seedEvidence ? { seedEvidence } : {}), latestNonce: latest.toString(), pendingNonce: pending.toString() };
  }
  if (mode === "submit") await verifySignature(raw, step.envelope);
  try {
    await stat(intentPath(directory, step));
    throw new OperationError("Intento já existe. Reconcilie com check e preserve o arquivo.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const anchor = index === 0 ? phaseAnchor : undefined;
  const previous = anchor?.step ?? steps[index - 1];
  const result = await preflight(rpc, abis, step, previous, directory, cap, anchor, anchor ? groups : undefined,
    index === 0 ? priorPhase : undefined);
  if (mode === "preflight") return result;

  const intent = intentFields(step, keccak256(raw));
  await writeIntent(directory, step, intent);
  try {
    await checkChain(rpc);
    await checkNonce(rpc, step.envelope.nonce);
    requireThat(equalHex(await rpc("eth_sendRawTransaction", [raw]), intent.hash), "Hash de envio divergente.");
  } catch {
    return intent;
  }
  return { ...intent, status: "SUBMITTED", preflight: {
    blockNumber: result.blockNumber, blockHash: result.blockHash, gasEstimate: result.gasEstimate,
    pendingBaseFeePerGas: result.pendingBaseFeePerGas, maxCostWei: result.maxCostWei,
  } };
}

const rpcMethods = new Set([
  "eth_chainId", "eth_getBlockByNumber", "eth_getTransactionCount", "eth_getTransactionByHash",
  "eth_getTransactionReceipt", "eth_getCode", "eth_call", "eth_getBalance", "eth_estimateGas",
]);

export function httpRpc(endpoint, mode, archiveEndpoint) {
  const url = new URL(endpoint);
  requireThat(url.protocol === "https:" && !url.username && !url.password, "Configure o RPC HTTPS autorizado.");
  const archive = archiveEndpoint && new URL(archiveEndpoint);
  requireThat(!archive || (archive.protocol === "https:" && !archive.username && !archive.password), "Configure o RPC de arquivo HTTPS autorizado.");
  async function request(target, role, method, params) {
    let failure = "transporte";
    try {
      const response = await fetch(target, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      failure = `HTTP ${response.status}`;
      const body = await response.json();
      if (response.ok && body?.jsonrpc === "2.0" && body.id === 1 && !body.error && Object.hasOwn(body, "result")) {
        return body.result;
      }
      if (Number.isSafeInteger(body?.error?.code)) {
        failure += `, código ${body.error.code}`;
      }
    } catch {
      // Suppress RPC URLs, signed payloads and provider response details.
    }
    throw new OperationError(`RPC ${role} ${method} falhou (${failure}).`);
  }
  let archiveChain;
  return async (method, params = []) => {
    requireThat(rpcMethods.has(method) || (mode === "submit" && method === "eth_sendRawTransaction"), "Método RPC recusado.");
    const block = params[1];
    const canReadArchive = archive && ["eth_call", "eth_getCode", "eth_getBalance"].includes(method) &&
      block?.requireCanonical === true && hash.test(block.blockHash);
    if (canReadArchive) {
      archiveChain ??= request(archive, "arquivo", "eth_chainId", []);
      requireThat(await archiveChain === toHex(chainId), "RPC arquivo fora da Sepolia 11155111.");
      return request(archive, "arquivo", method, params);
    }
    return request(url, "principal", method, params);
  };
}

export function runConfigurationCli() {
  return runCli(runConfiguration, /^(?:[7-9]|1[01])$/, "7..11");
}

export async function runCli(operation, acceptedOrder, range, extraOptions) {
  try {
    const [mode, planFile, order, directory, ...rest] = process.argv.slice(2);
    const signedFile = mode === "submit" ? rest.shift() : undefined;
    requireThat(acceptedOrder.test(order) && planFile && directory && (extraOptions || rest.length === 0) &&
      ((mode === "submit" && signedFile) || ["preflight", "check"].includes(mode)),
    `Uso: <preflight|submit|check> <plano.json> <${range}> <dir-intentos> [arquivo-assinado-para-submit]`);
    requireThat((await stat(directory)).isDirectory(), "Informe o diretório persistente de intentos.");
    const plan = JSON.parse(await readFile(planFile, "utf8"));
    const abis = {
      eligibility: await readRegistryAbi(),
      policy: JSON.parse(await readFile(policyArtifact, "utf8")).abi,
    };
    const raw = signedFile ? (await readFile(signedFile, "utf8")).trim() : undefined;
    const result = await operation(httpRpc(process.env.SEPOLIA_RPC_URL, mode, process.env.SEPOLIA_ARCHIVE_RPC_URL), {
      mode, plan, abis, order: Number(order), directory, raw, ...(extraOptions ? await extraOptions(rest, directory) : {}),
    });
    console.log(JSON.stringify(result));
    if (!["READY_FOR_REVIEW", "SUBMITTED", "CONFIRMED"].includes(result.status)) process.exitCode = 2;
  } catch (error) {
    console.error(error instanceof OperationError ? error.message :
      error.code === "EEXIST" ? "Intento já existe. Reconcilie com check." : "Falha de leitura, decodificação ou persistência local.");
    process.exitCode = 1;
  }
}

if (import.meta.main) await runCli(run, /^[1-6]$/, "1..6");

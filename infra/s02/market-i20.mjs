import { open, readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { keccak256, parseSignature, parseTransaction, recoverTransactionAddress, serializeTransaction, toFunctionSelector, toHex } from "viem";
import { equalHex, httpRpc, rpcNumber } from "./g1-register-groups.mjs";
import { atHash, blockAt, buildPlan, call, canonical, chain, deploy, encodeStep, event, fee, i10Reserve, margin, need, observe, openingEstimates, tip } from "./market-i20-plan.mjs";

const hashPattern = /^0x[0-9a-f]{64}$/i;
const deny = toFunctionSelector("EligibilityChanged()");
const json = (value) => JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item, 2);
export const isRevert = (step) => step.id === "negative-accept";

function number(plan, path) {
  const value = plan[path];
  need(typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value), `Inteiro ${path} inválido.`);
  return BigInt(value);
}

function normalizeArgs(args) {
  return args.map(item => item?.configHash ? { ...item, activationEpoch: BigInt(item.activationEpoch) } :
    typeof item === "string" && /^\d+$/.test(item) ? BigInt(item) : item);
}

export function decodeReviewed(input, digest) {
  need(hashPattern.test(digest) && equalHex(keccak256(input), digest), "Digest do plano difere da revisão.");
  const report = JSON.parse(Buffer.from(input).toString("utf8"));
  const { plan, state } = report;
  need(plan?.status === "REVIEW_ONLY" && plan.adminBudgetAvailable === true && plan.feesUsable === true &&
    Array.isArray(plan.steps) && new Set(plan.steps.map(step => step.id)).size === plan.steps.length,
  "Plano não disponível para revisão operacional.");
  const actors = ["admin", "seller", "buyer", "treasury"].map(role => {
    const row = state?.players?.[role];
    need(row && equalHex(row.address, deploy[role]) && row.sequence.length === 3, "Ator do plano inválido.");
    const fields = role === "admin" ? ["nativeWei"] :
      ["nativeWei", "eur", "usd", "eurGroup", "usdGroup", "eurBaseAt", "usdBaseAt", "eurAllowance", "usdAllowance"];
    const actor = { ...row, ...Object.fromEntries(fields.map(key => [key, number(row, key)])),
      sequence: row.sequence.map((_, index) => number(row.sequence, index)) };
    if (role !== "admin") actor.group = { ...row.group, validUntil: number(row.group, "validUntil") };
    return [role, actor];
  });
  const recomputed = buildPlan({ ...state, players: Object.fromEntries(actors), timestamp: number(state, "timestamp"),
    baseFee: number(state, "baseFee"), pendingBaseFee: number(state, "pendingBaseFee"),
    controls: { cycleStartsAt: number(state.controls, "cycleStartsAt"), economicWindowEnd: number(state.controls, "economicWindowEnd") },
    active: { configHash: state.active.configHash, activationEpoch: number(state.active, "activationEpoch") } });
  need(json(plan) === json(recomputed), "Operações ou limites diferem da rodada I20 calculada.");
  return plan;
}

export function resolveStep(step, prior) {
  const args = normalizeArgs(step.args);
  if (step.id.endsWith("-proposal")) {
    const created = prior.get(step.id.replace(/proposal$/, "offer"));
    need(created?.offerId > 0n, "A proposta aguarda recibo de oferta.");
    args[0] = created.offerId;
  }
  if (step.id.endsWith("-accept")) {
    const proposal = prior.get(step.id.replace(/accept$/, "proposal"));
    need(proposal?.offerId > 0n && proposal.proposalId > 0n && hashPattern.test(proposal.termsHash),
      "Aceite aguarda os IDs e o termsHash canônicos da proposta.");
    args[0] = proposal.offerId;
    args[1] = proposal.proposalId;
    args[3] = proposal.termsHash;
  }
  const data = encodeStep(step, args);
  need(step.data === null || equalHex(step.data, data), "Calldata diverge do plano.");
  return { ...step, args, data };
}

export function rpcEnvelope(step) {
  const limits = ["gas", "nonce", "value", "maxFeePerGas", "maxPriorityFeePerGas"];
  return { from: step.from, to: step.to, data: step.data, type: "0x2", accessList: [],
    ...Object.fromEntries(limits.map(key => [key, toHex(number(step, key))])) };
}

function signingEnvelope(step) {
  need(number(step, "nonce") <= BigInt(Number.MAX_SAFE_INTEGER), "Nonce fora do limite suportado.");
  return { type: "eip1559", chainId: Number(deploy.chainId), to: step.to, data: step.data, nonce: Number(step.nonce),
    gas: number(step, "gas"), value: number(step, "value"), maxFeePerGas: fee, maxPriorityFeePerGas: tip };
}

export async function verifySignature(step, raw) {
  const expected = signingEnvelope(step);
  const tx = parseTransaction(raw);
  need(tx.type === expected.type && tx.chainId === expected.chainId && tx.nonce === expected.nonce &&
    equalHex(tx.to, expected.to) && equalHex(tx.data ?? "0x", expected.data) && (tx.value ?? 0n) === expected.value &&
    tx.gas === expected.gas && tx.maxFeePerGas === fee && tx.maxPriorityFeePerGas === tip && !tx.accessList?.length &&
    equalHex(await recoverTransactionAddress({ serializedTransaction: raw }), step.from), "Assinatura ou envelope divergente.");
}

async function nonces(rpc, step, head) {
  const observed = await Promise.all([atHash(head), "latest", "pending"].map(tag => rpc("eth_getTransactionCount", [step.from, tag])));
  need(observed.every(value => rpcNumber(value) === number(step, "nonce")), "Nonce do ator mudou ou está pendente.");
}

export function verifyNegativeSimulation(result, head) {
  const [block] = result ?? [];
  const [callResult] = block?.calls ?? [];
  const revertData = callResult?.returnData === "0x" ? callResult.error?.data : callResult?.returnData;
  need(result?.length === 1 && block.calls.length === 1 && equalHex(block.parentHash, head.hash) &&
    rpcNumber(block.number) === rpcNumber(head.number) + 1n && callResult.status === "0x0" &&
    Array.isArray(callResult.logs) && callResult.logs.length === 0 && equalHex(revertData, deny),
  "Simulação deve demonstrar EligibilityChanged sem logs no sucessor canônico.");
  return rpcNumber(callResult.gasUsed);
}

export async function previewStep(rpc, simulate, step, report, { recovery = false } = {}) {
  const { head, timestamp, controls, active, players, baseFee, pendingBaseFee } = report;
  const tx = rpcEnvelope(step);
  await nonces(rpc, step, head);
  need(equalHex(step.from, players[step.role].address) && rpcNumber(tx.gas) <= rpcNumber(head.gasLimit) &&
    rpcNumber(tx.maxFeePerGas) === fee && rpcNumber(tx.maxPriorityFeePerGas) === tip &&
    baseFee + tip <= fee && pendingBaseFee + tip <= fee, "Ator, gás ou taxa inutilizável.");
  const balance = players[step.role].nativeWei;
  const total = number(step, "gas") * fee + number(step, "value");
  need(balance >= total, "Funding do ator ainda não cobre o teto da operação.");
  if (step.role === "buyer") need(balance >= total + i10Reserve, "Preserve a reserva I10.");
  if (step.id === "suspend-treasury") need(balance >= total + 100000n * fee, "Reserve o custo da restauração antes da suspensão.");
  if (step.id !== "restore-treasury") {
    need(timestamp >= controls.cycleStartsAt && timestamp < controls.economicWindowEnd, "Janela econômica encerrada.");
  }
  if (step.functionName === "createOffer" || step.functionName === "createProposal") {
    const offerExpiry = step.args.at(-2);
    const proposed = step.args.at(-1);
    need(offerExpiry > timestamp && offerExpiry <= controls.economicWindowEnd && equalHex(proposed.configHash, active.configHash) &&
      proposed.activationEpoch === active.activationEpoch, "Validade ou política do envelope mudou.");
  }
  if (step.functionName === "acceptProposal") {
    const proposal = await call(rpc, "market", "getProposal", step.args.slice(0, 2), head);
    need(proposal.expiresAt > timestamp + 30n && equalHex(proposal.terms.termsHash, step.args[3]),
      "Proposta expirando ou termos alterados.");
  }
  const treasurySuspended = players.treasury.wallet.suspended;
  need(treasurySuspended === (isRevert(step) || step.id === "restore-treasury"), "Suspensão da tesouraria diverge da etapa.");
  if (recovery) need(step.id === "restore-treasury" && players.seller.sequence.every(value => value === players.seller.sequence[0]),
    "Recuperação exige seller sem operação pendente.");
  let measured;
  if (isRevert(step)) {
    measured = verifyNegativeSimulation(await simulate(tx, head.number), head);
  } else {
    measured = rpcNumber(await rpc("eth_estimateGas", [tx, head.number]));
    if (step.functionName) await rpc("eth_call", [tx, atHash(head)]);
  }
  need(measured > 0n && margin(measured) <= number(step, "gas"), "Gás medido com margem excede o teto revisado.");
  await canonical(rpc, head);
  await nonces(rpc, step, head);
  await chain(rpc);
  return { status: "READY_FOR_REVIEW", blockNumber: head.number, blockHash: head.hash, step, measuredGas: measured, marginGas: margin(measured),
    signingHash: keccak256(serializeTransaction(signingEnvelope(step))), recovery };
}

function transferProof(receipt, token, from, to, amount) {
  return event(receipt, token, "Transfer", args => equalHex(args.from, from) && equalHex(args.to, to) && args.value === amount);
}

async function verifyEffects(rpc, step, receipt, mined) {
  const [a, b, c, d] = step.args;
  if (isRevert(step)) {
    need(receipt.logs.length === 0, "Aceite revertido com logs inesperados.");
    const parent = await blockAt(rpc, toHex(rpcNumber(receipt.blockNumber) - 1n));
    need(equalHex(parent?.hash, mined.parentHash), "Pai canônico do revert não confere.");
    const snapshot = async (block) => Promise.all([
      ...["eur", "usd"].flatMap(token => [deploy.seller, deploy.buyer, deploy.treasury].map(actor =>
        call(rpc, token, "balanceOf", [actor], block))),
      call(rpc, "eur", "allowance", [deploy.seller, deploy.market], block),
      call(rpc, "usd", "allowance", [deploy.buyer, deploy.market], block),
      call(rpc, "market", "offerStatus", [a], block), call(rpc, "market", "proposalStatus", [a, b], block),
    ]);
    const [before, after] = await Promise.all([snapshot(parent), snapshot(mined)]);
    need(before.every((value, index) => value === after[index]), "Revert: saldos, allowances ou estados divergiram.");
    return { before, after };
  }
  if (step.functionName === "createOffer") {
    const { offerId } = event(receipt, "market", "OfferCreated", args => equalHex(args.seller, step.from));
    const offer = await call(rpc, "market", "getOffer", [offerId], mined);
    need(equalHex(offer.seller, step.from) && offer.baseAmountAtoms === a && offer.expiresAt === b &&
      equalHex(offer.offeredPolicyRef.configHash, c.configHash) && offer.offeredPolicyRef.activationEpoch === c.activationEpoch,
    "Oferta confirmada diverge.");
    return { offerId };
  }
  if (step.functionName === "createProposal") {
    const { offerId, proposalId } = event(receipt, "market", "ProposalCreated", args => args.offerId === a && equalHex(args.buyer, step.from));
    const proposal = await call(rpc, "market", "getProposal", [offerId, proposalId], mined);
    need(equalHex(proposal.buyer, step.from) && proposal.bidRateMicros === b && proposal.expiresAt === c &&
      equalHex(proposal.consentedPolicyRef.configHash, d.configHash) && proposal.consentedPolicyRef.activationEpoch === d.activationEpoch &&
      proposal.terms.totalBuyerAtoms === 32340000n && proposal.terms.sellerNetAtoms === 31693200n &&
      proposal.terms.spreadAtoms === 323400n && proposal.terms.penaltyAtoms === 323400n && hashPattern.test(proposal.terms.termsHash),
    "Proposta confirmada diverge.");
    return { offerId, proposalId, termsHash: proposal.terms.termsHash };
  }
  if (step.functionName === "approve") {
    const token = step.role === "seller" ? "eur" : "usd";
    event(receipt, token, "Approval", args => equalHex(args.owner, step.from) && equalHex(args.spender, a) && args.value === b);
    need(await call(rpc, token, "allowance", [step.from, a], mined) === b, "Allowance não corresponde ao recibo.");
  }
  if (step.functionName === "acceptProposal") {
    event(receipt, "market", "TradeSettled", args => args.offerId === a && args.proposalId === b && equalHex(args.termsHash, d) &&
      equalHex(args.seller, deploy.seller) && equalHex(args.buyer, deploy.buyer) && equalHex(args.treasury, deploy.treasury) &&
      args.baseAmountAtoms === 30000000n && args.sellerNetAtoms === 31693200n && args.treasuryAtoms === 646800n);
    transferProof(receipt, "eur", deploy.seller, deploy.buyer, 30000000n);
    transferProof(receipt, "usd", deploy.buyer, deploy.seller, 31693200n);
    transferProof(receipt, "usd", deploy.buyer, deploy.treasury, 646800n);
    const [offerStatus, proposalStatus, eurAllowance, usdAllowance] = await Promise.all([
      call(rpc, "market", "offerStatus", [a], mined), call(rpc, "market", "proposalStatus", [a, b], mined),
      call(rpc, "eur", "allowance", [deploy.seller, deploy.market], mined), call(rpc, "usd", "allowance", [deploy.buyer, deploy.market], mined),
    ]);
    need(offerStatus === 1 && proposalStatus === 3 && eurAllowance === 0n && usdAllowance === 0n, "Liquidação não encerrou oferta e allowances.");
  }
  if (step.functionName === "setWalletSuspended") {
    const change = event(receipt, "eligibility", "WalletSuspensionChanged", args => equalHex(args.wallet, a) && args.suspended === b);
    const wallet = await call(rpc, "eligibility", "walletState", [a], mined);
    need(wallet.suspended === b && wallet.epoch === change.epoch, "Epoch da tesouraria diverge do evento.");
  }
  if (!step.functionName) {
    const parent = await blockAt(rpc, toHex(rpcNumber(receipt.blockNumber) - 1n));
    need(equalHex(parent?.hash, mined.parentHash), "Pai canônico do funding não confere.");
    const [before, after] = await Promise.all([parent, mined].map(async block =>
      rpcNumber(await rpc("eth_getBalance", [step.to, atHash(block)]))));
    need(after - before === number(step, "value"), "Posição nativa não prova o funding.");
  }
  return {};
}

export async function checkReceipt(rpc, step, hash, head) {
  need(hashPattern.test(hash), "Hash de transação inválido.");
  const [tx, receipt] = await Promise.all([rpc("eth_getTransactionByHash", [hash]), rpc("eth_getTransactionReceipt", [hash])]);
  if (!receipt || rpcNumber(head.number) <= rpcNumber(receipt.blockNumber)) return { status: "UNCONFIRMED", hash };
  const expected = rpcEnvelope(step);
  need(tx && equalHex(tx.hash, hash) && equalHex(receipt.transactionHash, hash) && equalHex(tx.from, expected.from) &&
    equalHex(receipt.from, expected.from) && equalHex(tx.to, expected.to) && equalHex(receipt.to, expected.to) &&
    equalHex(tx.input, expected.data) && tx.type === expected.type && receipt.type === expected.type &&
    rpcNumber(tx.chainId) === deploy.chainId && ["nonce", "gas", "value", "maxFeePerGas", "maxPriorityFeePerGas"].every(key =>
      rpcNumber(tx[key]) === rpcNumber(expected[key])) && Array.isArray(tx.accessList) && tx.accessList.length === 0 &&
    tx.blockNumber === receipt.blockNumber && equalHex(tx.blockHash, receipt.blockHash) &&
    receipt.status === (isRevert(step) ? "0x0" : "0x1") && rpcNumber(receipt.gasUsed) > 0n &&
    rpcNumber(receipt.gasUsed) <= number(step, "gas"), "Recibo ou envelope diverge do passo.");
  const mined = await canonical(rpc, { number: receipt.blockNumber, hash: receipt.blockHash });
  const transactionIndex = rpcNumber(receipt.transactionIndex);
  need(transactionIndex === rpcNumber(tx.transactionIndex), "Índice do recibo diverge da transação.");
  const price = rpcNumber(receipt.effectiveGasPrice);
  const withTip = rpcNumber(mined.baseFeePerGas) + tip;
  need(price === (withTip < fee ? withTip : fee), "Taxa efetiva diverge do recibo.");
  const effects = await verifyEffects(rpc, step, receipt, mined);
  await canonical(rpc, mined);
  return { status: "CONFIRMED", hash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash,
    transactionIndex, receiptStatus: receipt.status, gasUsed: rpcNumber(receipt.gasUsed),
    costWei: rpcNumber(receipt.gasUsed) * price, ...effects };
}

function orderedReceipt(result, precedingBlock) {
  need(result.status !== "CONFIRMED" || rpcNumber(result.blockNumber) > rpcNumber(precedingBlock),
    "Cada operação deve suceder o bloco do último recibo confirmado.");
  return result;
}

async function persist(path, value, directory) {
  const file = await open(path, "wx", 0o600);
  try { await file.writeFile(`${json(value)}\n`); await file.sync(); } finally { await file.close(); }
  if (process.platform !== "win32") {
    const parent = await open(directory, "r");
    try { await parent.sync(); } finally { await parent.close(); }
  }
}

async function journal(path, digest, id) {
  try {
    const intent = JSON.parse(await readFile(path, "utf8"));
    need(intent.step === id && equalHex(intent.digest, digest) && hashPattern.test(intent.hash) && intent.status === "UNKNOWN",
      "Intento não corresponde ao passo e ao plano.");
    return intent;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export async function operate(rpc, simulate, { mode, directory, plan, digest, id, input, recovery = false }) {
  const dir = await realpath(directory);
  need(["preview", "assemble", "submit", "check"].includes(mode) && (!recovery || id === "restore-treasury"), "Modo de operação inválido.");
  const index = plan.steps.findIndex(step => step.id === id);
  need(index >= 0, "Etapa fora do plano.");
  const path = step => join(dir, `${step.from.toLowerCase()}-${step.nonce}.intent.json`);
  const prior = new Map();
  let precedingBlock = plan.anchor.number;
  await chain(rpc);
  await canonical(rpc, plan.anchor);
  const head = await blockAt(rpc, "latest");
  for (const previous of plan.steps.slice(0, index)) {
    const intent = await journal(path(previous), digest, previous.id);
    if (recovery && isRevert(previous) && !intent) continue;
    const result = intent && await checkReceipt(rpc, resolveStep(previous, prior), intent.hash, head);
    need(result?.status === "CONFIRMED", `Aguardando recibo e efeitos de ${previous.id}.`);
    prior.set(previous.id, orderedReceipt(result, precedingBlock));
    precedingBlock = result.blockNumber;
  }
  const step = resolveStep(plan.steps[index], prior);
  const intentPath = path(step);
  const existing = await journal(intentPath, digest, id);
  if (mode === "check") {
    return existing ? orderedReceipt(await checkReceipt(rpc, step, existing.hash, head), precedingBlock) : { status: "NO_INTENT" };
  }
  need(!existing, "Intento já existe. Reconcilie com check.");
  const report = await observe(rpc, { restoring: step.id === "restore-treasury" });
  need(equalHex(report.active.configHash, plan.policy.configHash) && report.active.activationEpoch === BigInt(plan.policy.activationEpoch),
    "Política mudou desde a revisão do plano.");
  const preview = await previewStep(rpc, simulate, step, report, { recovery });
  if (mode === "preview") return preview;
  const payload = (await readFile(input, "utf8")).trim();
  if (mode === "assemble") need(/^0x[0-9a-f]{130}$/i.test(payload), "Assinatura precisa ter 65 bytes.");
  else need(/^0x02(?:[0-9a-f]{2})+$/i.test(payload), "Use um envelope EIP-1559 serializado.");
  const raw = mode === "assemble" ? serializeTransaction(signingEnvelope(step), parseSignature(payload)) : payload;
  await verifySignature(step, raw);
  const hash = keccak256(raw);
  if (mode === "assemble") {
    const file = join(dir, `${id}.raw`);
    const handle = await open(file, "wx", 0o600);
    try { await handle.writeFile(`${raw}\n`); } finally { await handle.close(); }
    return { status: "ASSEMBLED", hash };
  }
  const intent = { digest, hash, step: id, status: "UNKNOWN" };
  await persist(intentPath, intent, dir);
  try {
    await chain(rpc);
    await nonces(rpc, step, report.head);
    need(equalHex(await rpc("eth_sendRawTransaction", [raw]), hash), "Hash devolvido diverge.");
    return { ...intent, status: "SUBMITTED" };
  } catch { return intent; }
}

function validatedSimulator(endpoint) {
  const url = new URL(endpoint);
  need(url.protocol === "https:" && !url.username && !url.password, "RPC HTTPS obrigatório.");
  return async (tx, block) => {
    try {
      const body = { jsonrpc: "2.0", id: 1, method: "eth_simulateV1", params: [
        { validation: true, traceTransfers: false, blockStateCalls: [{ calls: [tx] }] }, block,
      ] };
      const response = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
        headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (response.ok && payload.id === 1 && !payload.error && payload.jsonrpc === "2.0") return payload.result;
    } catch { /* Do not print RPC credentials or params. */ }
    throw new Error("Simulação isolada validada indisponível.");
  };
}

if (import.meta.main) {
  try {
    const [mode, directory, planFile, digest, id, ...remaining] = process.argv.slice(2);
    const recovery = remaining.includes("--recover");
    const inputs = remaining.filter(value => value !== "--recover");
    const endpoint = process.env.SEPOLIA_RPC_URL;
    const rpc = httpRpc(endpoint, mode, process.env.SEPOLIA_ARCHIVE_RPC_URL);
    if (mode === "plan") {
      need(!directory, "Uso: market-i20.mjs plan");
      const state = await observe(rpc);
      const plan = buildPlan(state);
      console.log(json({ state, plan, openingEstimates: await openingEstimates(rpc, plan) }));
    } else {
      need(directory && planFile && digest && id && inputs.length === (["assemble", "submit"].includes(mode) ? 1 : 0),
        "Uso: market-i20.mjs <preview|assemble|submit|check> <diretório> <plano> <digest> <etapa> [arquivo] [--recover]");
      const plan = decodeReviewed(await readFile(planFile), digest);
      const result = await operate(rpc, validatedSimulator(endpoint), { mode, directory, plan, digest, id, recovery, input: inputs[0] });
      console.log(json(result));
      if (!["READY_FOR_REVIEW", "ASSEMBLED", "SUBMITTED", "CONFIRMED"].includes(result.status)) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error.code === "EEXIST" ? "Arquivo exclusivo já existe. Preserve e reconcilie." :
      error.name === "Error" && !error.code ? error.message : "Operação I20 recusada. Detalhes omitidos.");
    process.exitCode = 1;
  }
}

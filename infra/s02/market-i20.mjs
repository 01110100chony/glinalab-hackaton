import { lstat, open, readFile, realpath } from "node:fs/promises";
import { basename, join } from "node:path";
import { keccak256, parseSignature, parseTransaction, recoverTransactionAddress, serializeTransaction, toFunctionSelector, toHex, zeroHash } from "viem";
import { equalHex, httpRpc, rpcNumber } from "./g1-register-groups.mjs";
import { atHash, blockAt, buildMigration, buildPlan, call, canonical, chain, deploy, encodeStep, event, fee, feesFit, i10Reserve, margin,
  migrationCaps, need, newSeller, observe, observeRestoration, openingEstimates, requireSeedPosition, seedAtoms, sellerGroup, tip } from "./market-i20-plan.mjs";
import { checkSuspension, readRecovery, verifyNegativeFence } from "./market-i20-recovery.mjs";
import { checkNegativeState, decodeNegative, proveAcceptBeforeSuspension, separateNegativeJournal, validateNegativeDirectory, verifySealedPositive } from "./market-i20-negative-scope.mjs";

const hashPattern = /^0x[0-9a-f]{64}$/i;
const deny = toFunctionSelector("EligibilityChanged()");
const json = (value) => JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item, 2);
const seedAmendment = {
  planDigest: "0xf5ae16bd603609d876f2266616db84ba19e191e91d43d381dd717f7f5fe539c9",
  seller: "0xB26Bb1511526631C5f36591495B567274661034b",
  nonce: "0",
  gas: 274482n,
};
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

function readReviewed(input, digest) {
  need(hashPattern.test(digest) && equalHex(keccak256(input), digest), "Digest do plano difere da revisão.");
  const report = JSON.parse(Buffer.from(input).toString("utf8"));
  const { plan, state } = report;
  need(plan?.schemaVersion === "2" && ["migration", "rehearsal"].includes(plan.phase) && plan.status === "REVIEW_ONLY" &&
    plan.adminBudgetAvailable === true && plan.feesUsable === true &&
    Array.isArray(plan.steps) && new Set(plan.steps.map(step => step.id)).size === plan.steps.length,
  "Plano não disponível para revisão operacional.");
  const { renewal } = plan;
  if (Object.hasOwn(plan, "renewal")) {
    need(plan.phase === "rehearsal" && hashPattern.test(renewal?.originalDigest) && Array.isArray(renewal.funding) &&
      renewal.funding.length === 2 && renewal.funding.every((proof, i) =>
        proof.id === ["fund-seller", "fund-buyer"][i] && hashPattern.test(proof.hash) && hashPattern.test(proof.blockHash) &&
        rpcNumber(proof.blockNumber) > 0n) && !equalHex(renewal.funding[0].hash, renewal.funding[1].hash),
    "Vínculo de renovação ou provas do funding inválidos.");
  }
  const seller = newSeller(plan.seller);
  const actors = ["admin", "seller", "buyer", "treasury"].map(role => {
    const row = state?.players?.[role];
    need(row && equalHex(row.address, role === "seller" ? seller : deploy[role]) && row.sequence.length === 3, "Ator do plano inválido.");
    const fields = role === "admin" ? ["nativeWei"] :
      ["nativeWei", "eur", "usd", "eurGroup", "usdGroup", "eurBaseAt", "usdBaseAt", "eurAllowance", "usdAllowance"];
    const actor = { ...row, ...Object.fromEntries(fields.map(key => [key, number(row, key)])),
      sequence: row.sequence.map((_, index) => number(row.sequence, index)) };
    if (role !== "admin") {
      actor.group = { ...row.group, validUntil: number(row.group, "validUntil") };
      actor.wallet = { ...row.wallet, epoch: number(row.wallet, "epoch") };
    }
    return [role, actor];
  });
  const build = plan.phase === "migration" ? buildMigration : buildPlan;
  const observed = { ...state, players: Object.fromEntries(actors), timestamp: number(state, "timestamp"),
    baseFee: number(state, "baseFee"), pendingBaseFee: number(state, "pendingBaseFee"),
    controls: { cycleStartsAt: number(state.controls, "cycleStartsAt"), economicWindowEnd: number(state.controls, "economicWindowEnd") },
    active: { configHash: state.active.configHash, activationEpoch: number(state.active, "activationEpoch") } };
  const recomputed = build(observed, renewal);
  need(json(plan) === json(recomputed), "Operações ou limites diferem da rodada I20 calculada.");
  return { plan, state: observed, digest };
}

export function decodeReviewed(input, digest) {
  return readReviewed(input, digest).plan;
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

export function seedAuthorization(step, digest) {
  if (step.id !== "seed-seller" || !equalHex(digest, seedAmendment.planDigest)) return { step, digest };
  need(step.role === "buyer" && equalHex(step.from, deploy.buyer) && equalHex(step.to, deploy.eur) &&
    step.nonce === seedAmendment.nonce && step.value === "0" && step.gas === String(migrationCaps.seed) &&
    step.maxFeePerGas === String(fee) && step.maxPriorityFeePerGas === String(tip) &&
    step.functionName === "transfer" && step.args.length === 2 &&
    equalHex(step.args[0], seedAmendment.seller) && step.args[1] === seedAtoms, "Seed diverge da revisão autorizada.");
  const gas = String(seedAmendment.gas);
  const worstWei = String(seedAmendment.gas * fee);
  return { step: { ...step, gas, worstWei },
    digest: keccak256(toHex(`LapLlace/I20/seed-seller/v2:${seedAmendment.planDigest}:${gas}:${worstWei}`)) };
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

export async function previewStep(rpc, simulate, step, report, renewed = false) {
  const { head, timestamp, controls, active, players } = report;
  const tx = rpcEnvelope(step);
  await nonces(rpc, step, head);
  need(equalHex(step.from, players[step.role].address) && rpcNumber(tx.gas) <= rpcNumber(head.gasLimit) &&
    rpcNumber(tx.maxFeePerGas) === fee && rpcNumber(tx.maxPriorityFeePerGas) === tip &&
    feesFit(report, renewed), "Ator, gás ou taxa inutilizável.");
  const balance = players[step.role].nativeWei;
  const total = number(step, "gas") * fee + number(step, "value");
  need(balance >= total, "Funding do ator ainda não cobre o teto da operação.");
  if (step.role === "buyer") need(balance >= total + i10Reserve, "Preserve a reserva I10.");
  if (step.id === "suspend-treasury") need(balance >= total + 100000n * fee, "Reserve o custo da restauração antes da suspensão.");
  if (step.id === "link-seller") {
    need(equalHex(players.seller.wallet.groupId, zeroHash) && players.seller.wallet.epoch === 0n &&
      players.seller.nativeWei === 0n && players.seller.sequence.every(value => value === 0n), "Seller deixou de estar no estado inicial.");
    requireSeedPosition(players, timestamp);
  }
  if (["seed-seller", "top-up-buyer-seed"].includes(step.id)) {
    need(equalHex(players.seller.wallet.groupId, sellerGroup) && players.seller.wallet.epoch === 1n, "O vínculo novo do seller deve estar confirmado.");
    requireSeedPosition(players, timestamp);
  }
  if (step.id === "top-up-buyer-seed") {
    const shortage = i10Reserve + migrationCaps.seed * fee - players.buyer.nativeWei;
    need(shortage === number(step, "value") && players.buyer.sequence.every(value => value === players.buyer.sequence[0]),
      "Top-up deve corresponder à falta de gas atual do buyer, com nonce estável.");
  }
  if (step.id === "fund-seller") need(players.seller.eur === seedAtoms && !players.seller.wallet.suspended,
    "Funding do seller depende do seed confirmado e saldo íntegro.");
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
    signingHash: keccak256(serializeTransaction(signingEnvelope(step))) };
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
      ...["eur", "usd"].flatMap(token => [step.from, deploy.buyer, deploy.treasury].map(actor =>
        call(rpc, token, "balanceOf", [actor], block))),
      call(rpc, "eur", "allowance", [step.from, deploy.market], block),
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
      equalHex(args.seller, step.from) && equalHex(args.buyer, deploy.buyer) && equalHex(args.treasury, deploy.treasury) &&
      args.baseAmountAtoms === 30000000n && args.sellerNetAtoms === 31693200n && args.treasuryAtoms === 646800n);
    transferProof(receipt, "eur", step.from, deploy.buyer, 30000000n);
    transferProof(receipt, "usd", deploy.buyer, step.from, 31693200n);
    transferProof(receipt, "usd", deploy.buyer, deploy.treasury, 646800n);
    const [offerStatus, proposalStatus, eurAllowance, usdAllowance] = await Promise.all([
      call(rpc, "market", "offerStatus", [a], mined), call(rpc, "market", "proposalStatus", [a, b], mined),
      call(rpc, "eur", "allowance", [step.from, deploy.market], mined), call(rpc, "usd", "allowance", [deploy.buyer, deploy.market], mined),
    ]);
    need(offerStatus === 1 && proposalStatus === 3 && eurAllowance === 0n && usdAllowance === 0n, "Liquidação não encerrou oferta e allowances.");
  }
  if (step.functionName === "setWalletSuspended") {
    const change = event(receipt, "eligibility", "WalletSuspensionChanged", args => equalHex(args.wallet, a) && args.suspended === b);
    const wallet = await call(rpc, "eligibility", "walletState", [a], mined);
    const parent = await blockAt(rpc, toHex(rpcNumber(receipt.blockNumber) - 1n));
    need(equalHex(parent?.hash, mined.parentHash), "Pai da alteração da tesouraria não canônico.");
    const before = await call(rpc, "eligibility", "walletState", [a], parent);
    need(wallet.suspended === b && before.suspended === !b && wallet.epoch === change.epoch && wallet.epoch === before.epoch + 1n &&
      equalHex(before.groupId, wallet.groupId), "Epoch da tesouraria diverge do evento e do pré-estado.");
    return { walletEpoch: wallet.epoch, groupId: wallet.groupId, suspended: wallet.suspended };
  }
  if (step.id === "link-seller") {
    event(receipt, "eligibility", "WalletLinked", args => equalHex(args.wallet, a) && equalHex(args.groupId, b));
    const wallet = await call(rpc, "eligibility", "walletState", [a], mined);
    need(equalHex(wallet.groupId, sellerGroup) && wallet.epoch === 1n && !wallet.suspended, "Recibo não confirma o novo vínculo.");
  }
  if (step.id === "seed-seller") {
    transferProof(receipt, "eur", deploy.buyer, a, b);
    const parent = await blockAt(rpc, toHex(rpcNumber(receipt.blockNumber) - 1n));
    need(equalHex(parent?.hash, mined.parentHash), "Pai do seed não canônico.");
    const balances = async (block) => Promise.all([
      call(rpc, "eur", "balanceOf", [a], block), call(rpc, "eur", "balanceOf", [deploy.buyer], block),
      call(rpc, "eur", "groupBalance", [sellerGroup], block),
    ]);
    const [before, after] = await Promise.all([balances(parent), balances(mined)]);
    need(before[0] === 0n && after[0] === seedAtoms && before[1] - after[1] === seedAtoms &&
      after[2] - before[2] === seedAtoms && after[1] >= 30000000n && after[2] <= 220000000n,
    "Saldos do seed ou espaço para I10 divergem.");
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
  const withTip = rpcNumber(mined.baseFeePerGas) + number(step, "maxPriorityFeePerGas");
  const maxFee = number(step, "maxFeePerGas");
  need(price === (withTip < maxFee ? withTip : maxFee), "Taxa efetiva diverge do recibo.");
  const effects = await verifyEffects(rpc, step, receipt, mined);
  await canonical(rpc, mined);
  return { status: "CONFIRMED", hash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash,
    transactionIndex, receiptStatus: receipt.status, gasUsed: rpcNumber(receipt.gasUsed),
    costWei: rpcNumber(receipt.gasUsed) * price, ...effects };
}

export async function proveMigration(rpc, seller, hashes, head) {
  need(hashes.length === 2 && !equalHex(...hashes), "Informe os dois hashes distintos do vínculo e seed.");
  const operations = [
    { id: "link-seller", from: deploy.admin, to: deploy.eligibility, functionName: "linkWallet", args: [seller, sellerGroup], cap: migrationCaps.link },
    { id: "seed-seller", from: deploy.buyer, to: deploy.eur, functionName: "transfer", args: [seller, seedAtoms], cap: migrationCaps.seed },
  ];
  const evidence = [];
  for (const [i, operation] of operations.entries()) {
    const hash = hashes[i];
    need(hashPattern.test(hash), "Hash de vínculo ou seed malformado.");
    const tx = await rpc("eth_getTransactionByHash", [hash]);
    const cap = operation.id === "seed-seller" && tx && equalHex(seller, seedAmendment.seller) &&
      rpcNumber(tx.nonce) === BigInt(seedAmendment.nonce) ? seedAmendment.gas : operation.cap;
    need(tx && rpcNumber(tx.gas) <= cap, "Transação de migração ausente ou fora do teto.");
    const step = { ...operation, data: encodeStep(operation), gas: String(rpcNumber(tx.gas)), nonce: String(rpcNumber(tx.nonce)),
      maxFeePerGas: String(fee), maxPriorityFeePerGas: String(tip), value: "0" };
    const receipt = await checkReceipt(rpc, step, hash, head);
    need(receipt.status === "CONFIRMED", "Migração aguarda os dois recibos e duas confirmações.");
    if (i) orderedReceipt(receipt, evidence[0].blockNumber);
    evidence.push({ id: step.id, hash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, nonce: step.nonce, gas: step.gas });
  }
  return evidence;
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

const intentAt = (dir, step) => join(dir, `${step.from.toLowerCase()}-${step.nonce}.intent.json`);

function originalFunding(original, seller) {
  const { plan } = original;
  const [sell, buy] = plan.steps;
  need(plan.phase === "rehearsal" && !plan.renewal && equalHex(plan.seller, seller) && sell?.id === "fund-seller" &&
    buy?.id === "fund-buyer" && number(buy, "nonce") === number(sell, "nonce") + 1n,
  "A renovação exige os dois fundings do envelope original, sem encadear renovações.");
  return [sell, buy];
}

async function proveOriginalFunding(rpc, original, seller, dir, head) {
  const steps = originalFunding(original, seller);
  await canonical(rpc, original.plan.anchor);
  const funding = [];
  let precedingBlock = original.plan.anchor.number;
  for (const row of steps) {
    const intent = await journal(intentAt(dir, row), original.digest, row.id);
    need(intent, `Renovação aguarda o intento original de ${row.id}.`);
    const result = orderedReceipt(await checkReceipt(rpc, resolveStep(row, new Map()), intent.hash, head), precedingBlock);
    need(result.status === "CONFIRMED", `Renovação aguarda o recibo canônico de ${row.id}.`);
    funding.push({ id: row.id, hash: result.hash, blockNumber: result.blockNumber, blockHash: result.blockHash,
      creditWei: number(row, "value"), costWei: result.costWei });
    precedingBlock = result.blockNumber;
  }
  need(!equalHex(funding[0].hash, funding[1].hash), "Os dois recibos de funding precisam ser distintos.");
  return funding;
}

async function requireNoTradeArtifacts(dir, original) {
  const candidates = original.plan.steps.slice(2);
  const paths = [join(dir, `${original.digest.slice(2)}.negative-accept.fence.json`),
    ...candidates.flatMap(step => [intentAt(dir, step), join(dir, `${step.id}.raw`)])];
  for (const path of paths) {
    try { await lstat(path); } catch (error) { if (error.code === "ENOENT") continue; throw error; }
    throw new Error("Diário contém tentativa ou envelope de comércio. Reconcilie antes de renovar.");
  }
}

function requirePristineState(original, state, funding) {
  const { plan, state: before } = original;
  need(state.timestamp >= number(plan, "expiresAt"), "A janela original ainda está vigente.");
  need(equalHex(state.active.configHash, plan.policy.configHash) && state.active.activationEpoch === number(plan.policy, "activationEpoch") &&
    state.controls.economicWindowEnd === before.controls.economicWindowEnd && state.controls.cycleStartsAt === before.controls.cycleStartsAt &&
    json(state.migration) === json(before.migration), "Política, economia ou migração divergem do envelope original.");
  const [sell, buy] = originalFunding(original, state.players.seller.address);
  const credits = { seller: number(sell, "value"), buyer: number(buy, "value"), treasury: 0n,
    admin: -number(sell, "value") - number(buy, "value") - funding[0].costWei - funding[1].costWei };
  const positions = ["address", "eur", "usd", "eurGroup", "usdGroup", "eurBaseAt", "usdBaseAt", "eurAllowance", "usdAllowance", "wallet", "group"];
  for (const role of ["admin", "seller", "buyer", "treasury"]) {
    const initial = before.players[role];
    const current = state.players[role];
    const nonce = initial.sequence[0] + (role === "admin" ? 2n : 0n);
    need(current.sequence.length === 3 && current.sequence.every(value => value === nonce),
      "Nonce canônico ou pendente diverge. A rodada pode ter sido iniciada.");
    need(current.nativeWei === initial.nativeWei + credits[role] && positions.every(key => json(current[key]) === json(initial[key])) &&
      (role === "admin" || (current.eurAllowance === 0n && current.usdAllowance === 0n)),
    "Posições, allowances ou epochs divergentes depois dos fundings.");
  }
}

function fundingBinding(funding) {
  return funding.map(({ id, hash, blockNumber, blockHash }) => ({ id, hash, blockNumber, blockHash }));
}

export async function renewRound(rpc, directory, originalBytes, originalDigest, {
  observeState = observe, verifyMigration = proveMigration,
} = {}) {
  const original = readReviewed(originalBytes, originalDigest);
  originalFunding(original, original.plan.seller);
  const dir = await realpath(directory);
  await requireNoTradeArtifacts(dir, original);
  await chain(rpc);
  const state = await observeState(rpc, { seller: original.plan.seller });
  const funding = await proveOriginalFunding(rpc, original, original.plan.seller, dir, state.head);
  state.migration = await verifyMigration(rpc, original.plan.seller, original.plan.migration.map(item => item.hash), state.head);
  requirePristineState(original, state, funding);
  const plan = buildPlan(state, { originalDigest, funding: fundingBinding(funding) });
  need(plan.feesUsable && plan.adminBudgetAvailable && plan.expiresAt > number(original.plan, "expiresAt"),
    "Taxas, orçamento ou extensão da janela exigem nova revisão.");
  const estimates = await openingEstimates(rpc, plan);
  await requireSameRenewalNonces(rpc, state);
  for (const proof of funding) await canonical(rpc, { number: proof.blockNumber, hash: proof.blockHash });
  await requireNoTradeArtifacts(dir, original);
  return { state, plan, settledFunding: funding, openingEstimates: estimates };
}

async function requireSameRenewalNonces(rpc, state) {
  await Promise.all(Object.values(state.players).map(async player => {
    const observed = await Promise.all(["latest", "pending"].map(tag => rpc("eth_getTransactionCount", [player.address, tag])));
    need(observed.every(current => rpcNumber(current) === player.sequence[0]), "Nonce mudou durante a renovação.");
  }));
  await canonical(rpc, state.head);
  await chain(rpc);
}

async function verifyRecoverySuspension(rpc, plan, digest, recovery, path, head) {
  const step = resolveStep(plan.steps.find(item => item.id === "suspend-treasury"), new Map());
  const intent = await journal(path(step), digest, step.id);
  need(intent && equalHex(intent.hash, recovery.suspensionHash), "Restauração exige o intento e recibo da suspensão aprovada.");
  const suspension = await checkReceipt(rpc, step, intent.hash, head);
  need(suspension.status === "CONFIRMED" && equalHex(suspension.blockHash, recovery.suspensionBlockHash) &&
    suspension.walletEpoch === number(plan, "treasuryEpoch") + 1n && suspension.walletEpoch === BigInt(recovery.suspendedEpoch),
  "A suspensão não está confirmada no bloco e epoch da autorização.");
  return suspension;
}

async function recoveryContext(rpc, plan, digest, recovery, path, report, suspension) {
  checkSuspension(recovery, suspension, report.players.treasury.wallet, number(plan, "treasuryEpoch"));
  const negative = plan.steps.find(item => isRevert(item));
  const intent = await journal(path(negative), digest, negative.id);
  let proposal;
  let expected;
  if (recovery.negativeHash) {
    const prior = new Map();
    for (const id of ["negative-offer", "negative-proposal"]) {
      const step = resolveStep(plan.steps.find(item => item.id === id), prior);
      const proof = await journal(path(step), digest, id);
      need(proof, "Fence exige a oferta e proposta negativas registradas.");
      const result = await checkReceipt(rpc, step, proof.hash, report.head);
      need(result.status === "CONFIRMED" && rpcNumber(result.blockNumber) < rpcNumber(suspension.blockNumber),
        "Oferta e proposta precisam ser canônicas e anteriores à suspensão.");
      prior.set(id, result);
    }
    const step = resolveStep(negative, prior);
    proposal = await call(rpc, "market", "getProposal", step.args.slice(0, 2), report.head);
    need(equalHex(proposal.terms.termsHash, step.args[3]) && equalHex(proposal.buyer, deploy.buyer), "Termos canônicos do fence divergem.");
    expected = rpcEnvelope(step);
  }
  const disposition = await verifyNegativeFence(rpc, { recovery, intent, seller: plan.seller, expected, proposal,
    head: report.head, suspension, nonce: number(negative, "nonce") });
  await canonical(rpc, report.head);
  return disposition;
}

async function fenceRecord(path, recovery, directory) {
  try {
    await persist(path, { digest: recovery.digest, roundDigest: recovery.roundDigest, negativeHash: recovery.negativeHash }, directory);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const saved = JSON.parse(await readFile(path, "utf8"));
    need(equalHex(saved.digest, recovery.digest), "Fence já pertence a outra autorização.");
  }
}

async function noFence(path, message) {
  try {
    await readFile(path);
    throw new Error(message);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export async function operate(rpc, simulate, { mode, directory, plan, digest, id, input, recovery, originalBytes, negative }) {
  const dir = await realpath(directory);
  need(Boolean(negative) === (plan.round === "NEGATIVE_AFTER_SEALED_POSITIVE") &&
    (!negative || negative.plan === plan && !originalBytes), "Contexto do prefixo selado divergente.");
  if (negative) validateNegativeDirectory(dir);
  else need(basename(dir).toLowerCase() !== separateNegativeJournal.toLowerCase(), "Diário reservado à rodada negativa.");
  need(["preview", "assemble", "submit", "check"].includes(mode) && (!recovery || id === "restore-treasury"), "Modo de operação inválido.");
  const index = plan.steps.findIndex(step => step.id === id);
  need(index >= 0, "Etapa fora do plano.");
  need(Boolean(plan.renewal) === Boolean(originalBytes), "Forneça o arquivo original somente ao operar uma renovação.");
  const original = plan.renewal && readReviewed(originalBytes, plan.renewal.originalDigest);
  const path = step => intentAt(dir, step);
  const prior = new Map();
  let precedingBlock = plan.anchor.number;
  const fencePath = join(dir, `${digest.slice(2)}.negative-accept.fence.json`);
  const fenced = "Aceite negativo bloqueado pelo fence durável de restauração.";
  if (id === "negative-accept" && mode !== "check") await noFence(fencePath, fenced);
  if (id === "restore-treasury" && mode !== "check" && !recovery) {
    await noFence(fencePath, "Use a autorização de restauração já vinculada ao fence.");
  }
  await chain(rpc);
  await canonical(rpc, plan.anchor);
  const head = await blockAt(rpc, "latest");
  if (negative) await verifySealedPositive(rpc, negative, head, resolveStep, checkReceipt);
  const funding = original && await proveOriginalFunding(rpc, original, plan.seller, dir, head);
  if (original) {
    need(json(fundingBinding(funding)) === json(plan.renewal.funding) &&
      rpcNumber(funding[1].blockNumber) < rpcNumber(plan.anchor.number), "Fundings originais divergem da renovação revisada.");
  }
  let suspension;
  if (recovery) {
    suspension = await verifyRecoverySuspension(rpc, plan, digest, recovery, path, head);
    orderedReceipt(suspension, plan.anchor.number);
    precedingBlock = suspension.blockNumber;
  }
  for (const previous of recovery ? [] : plan.steps.slice(0, index)) {
    const intent = await journal(path(previous), digest, previous.id);
    const result = intent && await checkReceipt(rpc, resolveStep(previous, prior), intent.hash, head);
    need(result?.status === "CONFIRMED", `Aguardando recibo e efeitos de ${previous.id}.`);
    prior.set(previous.id, orderedReceipt(result, precedingBlock));
    precedingBlock = result.blockNumber;
  }
  const authorization = seedAuthorization(resolveStep(plan.steps[index], prior), digest);
  const { step } = authorization;
  const intentPath = path(step);
  const authorizationDigest = recovery?.digest ?? authorization.digest;
  const existing = await journal(intentPath, authorizationDigest, id);
  if (mode === "check") {
    if (!existing) return { status: "NO_INTENT" };
    const result = orderedReceipt(await checkReceipt(rpc, step, existing.hash, head), precedingBlock);
    if (!recovery || result.status !== "CONFIRMED") return result;
    need(result.walletEpoch === suspension.walletEpoch + 1n && equalHex(result.groupId, suspension.groupId),
      "Restauração não confirma a transição do epoch autorizado.");
    return { ...result, status: "TREASURY_RESTORED", rehearsalStatus: "NOT_ADJUDICATED" };
  }
  need(!existing, "Intento já existe. Reconcilie com check.");
  const report = recovery ? await observeRestoration(rpc) : await observe(rpc, {
    seller: plan.seller, migrating: plan.phase === "migration", restoring: step.id === "restore-treasury",
  });
  if (!recovery && plan.migration && index === 0) {
    const evidence = await proveMigration(rpc, plan.seller, plan.migration.map(item => item.hash), report.head);
    need(json(evidence) === json(plan.migration), "Provas do vínculo e seed mudaram.");
    if (original) {
      requirePristineState(original, { ...report, migration: evidence }, funding);
      await requireSameRenewalNonces(rpc, report);
    }
  }
  if (!recovery) {
    if (plan.phase === "rehearsal" && step.functionName && id !== "restore-treasury") {
      need(report.timestamp < number(plan, "expiresAt"), "Janela comercial do envelope expirou.");
    }
    need(equalHex(report.active.configHash, plan.policy.configHash) && report.active.activationEpoch === BigInt(plan.policy.activationEpoch),
      "Política mudou desde a revisão do plano.");
    const nextBuyer = plan.steps.slice(index).find(item => item.role === "buyer");
    const lastBuyer = plan.steps.findLast(item => item.role === "buyer");
    const buyerNonce = nextBuyer ? number(nextBuyer, "nonce") : number(lastBuyer, "nonce") + 1n;
    need(report.players.buyer.sequence.every(value => value === buyerNonce), "Nonce do buyer mudou fora da rodada exclusiva I20.");
    if (id === "suspend-treasury" || id === "restore-treasury") {
      const epoch = number(plan, "treasuryEpoch") + (id === "restore-treasury" ? 1n : 0n);
      need(report.players.treasury.wallet.epoch === epoch, "Epoch da tesouraria mudou desde a revisão do plano.");
    }
  }
  const disposition = recovery && await recoveryContext(rpc, plan, digest, recovery, path, report, suspension);
  if (negative && !recovery) {
    checkNegativeState(negative, report, prior, step);
    if (id === "suspend-treasury") await proveAcceptBeforeSuspension(rpc, plan, prior, report.head, resolveStep);
  }
  const preview = await previewStep(rpc, simulate, step, report, Boolean(original || negative));
  if (recovery) Object.assign(preview, { disposition, rehearsalStatus: "NOT_ADJUDICATED" });
  if (mode === "preview") return preview;
  if (recovery) await fenceRecord(fencePath, recovery, dir);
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
  const intent = { digest: authorizationDigest, hash, step: id, status: "UNKNOWN" };
  await persist(intentPath, intent, dir);
  try {
    await chain(rpc);
    await nonces(rpc, step, report.head);
    if (plan.phase === "rehearsal" && step.functionName && id !== "restore-treasury") {
      need(rpcNumber((await blockAt(rpc, "latest")).timestamp) < number(plan, "expiresAt"), "Janela comercial do envelope expirou.");
    }
    if (id === "negative-accept") await noFence(fencePath, fenced);
    if (id === "restore-treasury" && !recovery) await noFence(fencePath, "Use a autorização de contingência vinculada ao fence.");
    if (recovery) {
      const current = await observeRestoration(rpc);
      await canonical(rpc, { number: suspension.blockNumber, hash: suspension.blockHash });
      await recoveryContext(rpc, plan, digest, recovery, path, current, suspension);
      await nonces(rpc, step, current.head);
      need(feesFit(current, Boolean(original || negative)) &&
        current.players.admin.nativeWei >= fee * number(step, "gas"), "Taxa ou saldo mudou na restauração.");
    }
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
    const originalIndex = remaining.indexOf("--original");
    need(originalIndex < 0 || originalIndex === remaining.length - 2, "--original <plano> precisa ser o último argumento.");
    const originalFile = originalIndex < 0 ? undefined : remaining[originalIndex + 1];
    const flags = originalIndex < 0 ? remaining : remaining.slice(0, originalIndex);
    const negativeOnly = flags.at(-1) === "--negative";
    const args = negativeOnly ? flags.slice(0, -1) : flags;
    const flagIndex = args.indexOf("--recover");
    const inputs = flagIndex < 0 ? args : args.slice(0, flagIndex);
    const recoveryArgs = flagIndex < 0 ? [] : args.slice(flagIndex + 1);
    const endpoint = process.env.SEPOLIA_RPC_URL;
    const rpc = httpRpc(endpoint, mode, process.env.SEPOLIA_ARCHIVE_RPC_URL);
    if (mode === "renew") {
      need(directory && planFile && digest && !id && !remaining.length, "Uso: market-i20.mjs renew <diretório> <plano-original> <digest-original>.");
      console.log(json(await renewRound(rpc, directory, await readFile(planFile), digest)));
    } else if (mode === "plan") {
      need(directory && !id && !remaining.length && Boolean(planFile) === Boolean(digest), "Uso: market-i20.mjs plan <seller> [<link-hash> <seed-hash>]");
      const migration = !planFile;
      const state = await observe(rpc, { seller: directory, migrating: migration });
      if (!migration) state.migration = await proveMigration(rpc, state.players.seller.address, [planFile, digest], state.head);
      const plan = (migration ? buildMigration : buildPlan)(state);
      console.log(json({ state, plan, openingEstimates: await openingEstimates(rpc, plan) }));
    } else {
      need(directory && planFile && digest && id && inputs.length === (["assemble", "submit"].includes(mode) ? 1 : 0) &&
        (flagIndex < 0 || (id === "restore-treasury" && recoveryArgs.length === 2)),
      "Uso: market-i20.mjs <preview|assemble|submit|check> <diretório> <plano> <digest> <etapa> [arquivo] [--recover <autorização> <digest>] [--negative | --original <plano>]");
      const file = await readFile(planFile);
      need(!negativeOnly || !originalFile, "O envelope negativo não reutiliza o diário de funding.");
      const negative = negativeOnly ? decodeNegative(file, digest) : undefined;
      const plan = negative?.plan ?? decodeReviewed(file, digest);
      const recovery = recoveryArgs.length ? readRecovery(await readFile(recoveryArgs[0]), recoveryArgs[1], digest) : undefined;
      const result = await operate(rpc, validatedSimulator(endpoint), { mode, directory, plan, digest, id, recovery, input: inputs[0],
        originalBytes: originalFile && await readFile(originalFile), negative });
      console.log(json(result));
      if (!["READY_FOR_REVIEW", "ASSEMBLED", "SUBMITTED", "CONFIRMED", "TREASURY_RESTORED"].includes(result.status)) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error.code === "EEXIST" ? "Arquivo exclusivo já existe. Preserve e reconcilie." :
      error.name === "Error" && !error.code ? error.message : "Operação I20 recusada. Detalhes omitidos.");
    process.exitCode = 1;
  }
}

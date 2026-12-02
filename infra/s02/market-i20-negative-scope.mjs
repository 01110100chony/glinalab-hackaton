import { basename, join, resolve } from "node:path";
import { keccak256, toHex } from "viem";
import { equalHex, rpcNumber } from "./g1-register-groups.mjs";
import { atHash, deploy, encodeStep, fee, i10Reserve, need, tip } from "./market-i20-plan.mjs";

export const negativeReviewDigest = "0x34bca39c188b25d6cabf66dbd9a1942f0772be425de0d7e1791e630be9c7e808";
const seller = "0xB26Bb1511526631C5f36591495B567274661034b";
const reviewBytes = value => Buffer.from(JSON.stringify(value, null, 2) + "\n");
const positiveCaps = [
  ["positive-offer", "seller", deploy.market, "createOffer", 1899641, 99999982],
  ["positive-proposal", "buyer", deploy.market, "createProposal", 2785994, 99999981],
  ["positive-seller-approve", "seller", deploy.eur, "approve", 155253, 99999983],
  ["positive-buyer-approve", "buyer", deploy.usd, "approve", 155253, 99999983],
  ["positive-accept", "seller", deploy.market, "acceptProposal", 952504, 99999989],
];
export const separateNegativeJournal = "LapLlaceSepoliaI20Negative-v1";
const lot = "30000000", quote = "32340000";
const positiveOwnIds = ["positive-offer", "positive-proposal", "positive-seller-approve", "positive-buyer-approve", "positive-accept"];

function stepRow(id, role, to, method, nonce, gas, priority, args) {
  const from = role === "seller" ? seller : deploy[role];
  const step = { id, role, from, to, functionName: method, args, chainId: String(deploy.chainId), type: "eip1559",
    nonce: String(nonce), value: "0", gas: String(gas), maxFeePerGas: String(fee), maxPriorityFeePerGas: String(priority),
    worstWei: String(BigInt(gas) * fee) };
  const typedArgs = args.map(arg => {
    if (arg?.configHash) return { ...arg, activationEpoch: BigInt(arg.activationEpoch) };
    return typeof arg === "string" && /^\d+$/.test(arg) ? BigInt(arg) : arg;
  });
  return { ...step, data: args.includes(null) ? null : encodeStep(step, typedArgs) };
}

export function compileNegative(source) {
  need(equalHex(keccak256(reviewBytes(source)), negativeReviewDigest), "O candidato basal difere dos bytes revisados por A1.");
  const { policy } = source.scope;
  const deadline = source.deadline;
  const baseline = source.state;
  const positiveArgs = [[lot, deadline, policy], [null, "1078000", deadline, policy], [deploy.market, lot],
    [deploy.market, quote], [null, null, policy, null]];
  const predecessors = positiveCaps.map(([id, role, to, method, gas, priority], i) => ({
    proof: source.positive.proofs[i],
    step: stepRow(id, role, to, method, source.positive.proofs[i].nonce, gas, priority, positiveArgs[i]),
  }));
  const args = [
    [lot, deadline, policy], [null, "1078000", deadline, policy], [deploy.market, lot], [deploy.market, quote],
    [deploy.treasury, true], [null, null, policy, null], [deploy.treasury, false],
  ];
  const steps = source.steps.map((row, i) => stepRow(row.id, row.role, row.to, row.method, row.nonce, row.gas, tip, args[i]));
  need(steps.reduce((sum, row) => sum + BigInt(row.worstWei), 0n) === 620365799258512n, "Teto da rodada negativa diverge.");
  return { plan: { schemaVersion: "2", phase: "rehearsal", status: "REVIEW_ONLY", round: "NEGATIVE_AFTER_SEALED_POSITIVE",
    reviewDigest: negativeReviewDigest, positiveDigest: source.scope.positiveDigest,
    anchor: source.anchor, seller, expiresAt: deadline, treasuryEpoch: baseline.treasury.wallet.epoch, policy, i10Reserve: String(i10Reserve), steps },
    source, predecessors };
}

export function negativeDocument(input) {
  const source = JSON.parse(Buffer.from(input).toString("utf8"));
  need(equalHex(keccak256(input), negativeReviewDigest), "Bytes do candidato basal divergentes.");
  const { plan } = compileNegative(source);
  const bytes = reviewBytes({ plan, source });
  return { bytes, digest: keccak256(bytes) };
}

export function decodeNegative(input, digest) {
  need(equalHex(keccak256(input), digest), "Digest do envelope negativo diverge.");
  const doc = JSON.parse(Buffer.from(input).toString("utf8"));
  const compiled = compileNegative(doc.source);
  need(reviewBytes({ plan: compiled.plan, source: compiled.source }).equals(Buffer.from(input)), "Escopo do envelope negativo diverge.");
  return compiled;
}

export function validateNegativeDirectory(directory, localRoot = process.env.LOCALAPPDATA) {
  need(localRoot && basename(directory) === separateNegativeJournal &&
    resolve(directory).toLowerCase() === resolve(join(localRoot, separateNegativeJournal)).toLowerCase(),
    "Use o diário negativo dedicado no diretório local de aplicação.");
}

export async function verifySealedPositive(rpc, negative, head, resolveStep, checkReceipt) {
  let previous = 0n;
  const prior = new Map();
  for (const { step, proof } of negative.predecessors) {
    need(positiveOwnIds[prior.size] === step.id, "Ordem do prefixo positivo inválida.");
    const result = await checkReceipt(rpc, resolveStep(step, prior), proof.hash, head);
    need(result.status === "CONFIRMED" && equalHex(result.blockHash, proof.blockHash) &&
      rpcNumber(result.blockNumber) === rpcNumber(proof.number) && rpcNumber(result.blockNumber) > previous &&
      result.gasUsed === BigInt(proof.gasUsed) && result.costWei === BigInt(proof.gasUsed) * BigInt(proof.effectiveGasPrice),
      "Prova selada da liquidação positiva diverge.");
    prior.set(step.id, result);
    previous = rpcNumber(result.blockNumber);
  }
  need(previous < rpcNumber(negative.plan.anchor.number) &&
    prior.get("positive-offer").offerId === BigInt(negative.source.positive.offerId) &&
    prior.get("positive-proposal").proposalId === BigInt(negative.source.positive.proposalId) &&
    equalHex(prior.get("positive-proposal").termsHash,negative.source.scope.positiveTermsHash), "IDs ou termos positivos divergem.");
}

export function checkNegativeState(negative, report, prior, step) {
  const baseline = negative.source.state;
  const suspension = prior.get("suspend-treasury");
  const expectTreasurySuspended = step.id === "negative-accept" || step.id === "restore-treasury";
  for (const role of ["seller", "buyer", "treasury"]) {
    const actor = report.players[role];
    const expected = baseline[role];
    const walletEpoch = BigInt(expected.wallet.epoch) + (role === "treasury" && expectTreasurySuspended ? 1n : 0n);
    need(equalHex(actor.wallet.groupId, expected.wallet.groupId) && actor.wallet.epoch === walletEpoch &&
      actor.wallet.suspended === (role === "treasury" && expectTreasurySuspended) && actor.group.approved &&
      actor.group.epoch === BigInt(expected.group.epoch) && actor.group.validUntil === BigInt(expected.group.validUntil) &&
      actor.group.jurisdiction === expected.group.jurisdiction &&
      actor.eur === BigInt(expected.position.eur) && actor.usd === BigInt(expected.position.usd), "Estado basal pós-liquidação diverge.");
    need(actor.eurAllowance === (role === "seller" && prior.has("negative-seller-approve") ? BigInt(lot) : 0n) &&
      actor.usdAllowance === (role === "buyer" && prior.has("negative-buyer-approve") ? BigInt(quote) : 0n),
      "Allowance negativa diverge dos recibos confirmados.");
  }
  if (expectTreasurySuspended) need(suspension?.walletEpoch === report.players.treasury.wallet.epoch,
    "Epoch da suspensão não coincide com o recibo.");
  if (step.id === "negative-offer" || step.id === "suspend-treasury") {
    need(report.timestamp + 1800n < BigInt(negative.plan.expiresAt), "A fase negativa exige pelo menos 30 minutos de janela.");
  }
  for (const role of ["seller", "buyer", "admin"]) {
    const remaining = negative.plan.steps.filter(row => row.role === role && !prior.has(row.id));
    const actor = report.players[role];
    const cap = remaining.reduce((sum,row) => sum + BigInt(row.worstWei),role === "buyer" ? i10Reserve : 0n);
    const last = negative.plan.steps.findLast(row => row.role === role);
    const nonce = remaining.length ? BigInt(remaining[0].nonce) : BigInt(last.nonce) + 1n;
    need(actor.sequence.every(value => value === nonce) && actor.nativeWei >= cap, "Nonce ou reserva remanescente diverge.");
  }
}

export async function proveAcceptBeforeSuspension(rpc, plan, prior, head, resolveStep) {
  // Probe the exact acceptance calldata before making consent stale. This is an eth_call only.
  const accept = resolveStep(plan.steps.find(row => row.id === "negative-accept"), prior);
  await rpc("eth_call", [{ from: accept.from, to: accept.to, data: accept.data, value: "0x0",
    gas: toHex(952504n) }, atHash(head)]);
}

import { readFile } from "node:fs/promises";
import { equalHex, httpRpc, rpcNumber } from "./g1-register-groups.mjs";
import { atHash, blockAt, canonical, chain, fee, need, tip } from "./market-i20-plan.mjs";
import { checkReceipt, decodeReviewed, resolveStep } from "./market-i20.mjs";

const roles = ["seller", "buyer"];
const fundingIds = ["fund-seller", "fund-buyer"];
const hashPattern = /^0x[0-9a-f]{64}$/i;
const json = value => JSON.stringify(value, (_, item) => typeof item === "bigint" ? String(item) : item, 2);

export function summarizeRound(plan) {
  need(plan.phase === "rehearsal" && fundingIds.every((id, i) => plan.steps[i]?.id === id),
    "Use o envelope pós-seed com os dois fundings originais.");
  const budgets = {};
  const groups = {
    funding: step => fundingIds.includes(step.id),
    positive: step => step.id.startsWith("positive-"),
    negativePreparation: step => step.id.startsWith("negative-") && step.id !== "negative-accept",
    suspension: step => step.id === "suspend-treasury",
    negativeAccept: step => step.id === "negative-accept",
    restoration: step => step.id === "restore-treasury",
  };
  for (const [phase, match] of Object.entries(groups)) {
    const steps = plan.steps.filter(match);
    const gasCostByActorWei = Object.fromEntries([...new Set(steps.map(step => step.role))].map(role => [role,
      steps.filter(step => step.role === role).reduce((sum, step) => sum + BigInt(step.gas) * BigInt(step.maxFeePerGas), 0n),
    ]));
    budgets[phase] = { steps, gasCostByActorWei, transferredWei: steps.reduce((sum, step) => sum + BigInt(step.value), 0n) };
  }
  return budgets;
}

export async function checkRoundReadiness(rpc, plan, hashes) {
  const budget = summarizeRound(plan);
  need(hashes.length === 2 && hashes.every(hash => hash === null || hashPattern.test(hash)) &&
    (!hashes[1] || (hashes[0] && !equalHex(...hashes))), "Informe os hashes distintos na ordem dos fundings.");
  await chain(rpc);
  const head = await blockAt(rpc, "latest");
  await canonical(rpc, plan.anchor);
  const funding = [];
  let previous = rpcNumber(plan.anchor.number);
  for (const [i, row] of budget.funding.steps.entries()) {
    const hash = hashes[i];
    const proof = hash ? await checkReceipt(rpc, resolveStep(row, new Map()), hash, head) : { status: "HASH_REQUIRED" };
    if (proof.status === "CONFIRMED") {
      need((i === 0 || funding[i - 1].status === "CONFIRMED") && rpcNumber(proof.blockNumber) > previous,
        "Recibos de funding fora da ordem do envelope.");
      previous = rpcNumber(proof.blockNumber);
    }
    funding.push({ id: row.id, expectedNonce: row.nonce, ...proof });
  }
  const actors = await Promise.all(roles.map(async role => {
    const step = plan.steps.find(item => item.role === role);
    const [nativeWei, ...nonces] = await Promise.all([
      rpc("eth_getBalance", [step.from, atHash(head)]).then(rpcNumber),
      ...[atHash(head), "latest", "pending"].map(tag => rpc("eth_getTransactionCount", [step.from, tag]).then(rpcNumber)),
    ]);
    const reservedWei = BigInt(plan[`${role}Cap`]);
    return { role, address: step.from, nativeWei, reservedWei, nonces, expectedNonce: BigInt(step.nonce),
      stable: nonces.every(nonce => nonce === BigInt(step.nonce)), funded: nativeWei >= reservedWei };
  }));
  const pending = await blockAt(rpc, "pending");
  const [baseFeePerGas, pendingBaseFeePerGas] = [head, pending].map(block => rpcNumber(block.baseFeePerGas));
  const feesFit = [baseFeePerGas, pendingBaseFeePerGas].every(base => base + tip <= fee);
  const beforeExpiry = rpcNumber(head.timestamp) < BigInt(plan.expiresAt);
  const blockers = [
    ...funding.filter(row => row.status !== "CONFIRMED").map(row => `${row.id}:${row.status}`),
    ...actors.filter(row => !row.funded).map(row => `${row.role}:INSUFFICIENT_NATIVE_RESERVE`),
    ...actors.filter(row => !row.stable).map(row => `${row.role}:NONCE_CHANGED`),
    ...(!feesFit ? ["FEE_CAP"] : []), ...(!beforeExpiry ? ["EXPIRED"] : []),
  ];
  await canonical(rpc, head);
  for (const proof of funding.filter(row => row.status === "CONFIRMED")) {
    await canonical(rpc, { number: proof.blockNumber, hash: proof.blockHash });
  }
  await chain(rpc);
  const ready = blockers.length === 0;
  return { status: ready ? "FUNDING_RECONCILED_REVIEW_ONLY" : "BLOCKED",
    snapshot: { number: head.number, hash: head.hash, timestamp: head.timestamp, baseFeePerGas },
    funding, actors, blockers, feesFit, pendingBaseFeePerGas, beforeExpiry, expiresAt: plan.expiresAt, i10ReserveWei: plan.i10Reserve,
    next: ready ? "positive-offer" : null, budget };
}

if (import.meta.main) {
  try {
    const [file, digest, ...hashes] = process.argv.slice(2);
    need(file && digest && hashes.length === 2, "Uso: market-i20-readiness.mjs <plano> <digest> <seller-hash|-> <buyer-hash|->.");
    const plan = decodeReviewed(await readFile(file), digest);
    const rpc = httpRpc(process.env.SEPOLIA_RPC_URL, "check", process.env.SEPOLIA_ARCHIVE_RPC_URL);
    console.log(json(await checkRoundReadiness(rpc, plan, hashes.map(hash => hash === "-" ? null : hash))));
  } catch (error) {
    console.error(error.code ? "Leitura I20 incompleta." : error.message);
    process.exitCode = 1;
  }
}

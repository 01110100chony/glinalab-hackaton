import { readFile } from "node:fs/promises";
import { decodeFunctionResult, keccak256, toHex } from "viem";
import { restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { equalHex, httpRpc, rpcNumber } from "./g1-register-groups.mjs";
import { atHash, call, canonical, chain, deploy, encodeStep, fee, i10Reserve, margin, need, observe, tip } from "./market-i20-plan.mjs";
import { checkReceipt, resolveStep } from "./market-i20.mjs";

const seller = "0xB26Bb1511526631C5f36591495B567274661034b";
const hashPattern = /^0x[0-9a-f]{64}$/i;
const lot = 30000000n;
const quote = 32340000n;
const json = value => JSON.stringify(value, (_key, item) => typeof item === "bigint" ? String(item) : item, 2);

function reviewedStep(plan, id, role, from, to, method) {
  const rows = plan.steps.filter(row => row.id === id);
  need(rows.length === 1, "Plano precisa de um único passo revisado por ID.");
  const step = resolveStep(rows[0], new Map());
  need(step.role === role && equalHex(step.from, from) && equalHex(step.to, to) && step.functionName === method &&
    step.value === "0" && step.chainId === String(deploy.chainId) && step.type === "eip1559" &&
    step.maxFeePerGas === String(fee) && step.maxPriorityFeePerGas === String(tip), "Escopo do passo I20 divergente.");
  return step;
}

export function cleanupScope(bytes, digest) {
  need(hashPattern.test(digest) && equalHex(keccak256(bytes), digest), "Digest da rodada diverge.");
  const { plan } = JSON.parse(Buffer.from(bytes).toString("utf8"));
  need(plan?.schemaVersion === "2" && plan.phase === "rehearsal" && plan.status === "REVIEW_ONLY" &&
    equalHex(plan.seller, seller) && Array.isArray(plan.steps) && /^[1-9]\d*$/.test(plan.treasuryEpoch),
  "Rodada precisa ser o I20 dedicado pós-seed.");
  const offer = reviewedStep(plan, "negative-offer", "seller", seller, deploy.market, "createOffer");
  const restoration = reviewedStep(plan, "restore-treasury", "admin", deploy.admin, deploy.eligibility, "setWalletSuspended");
  const expectedApprovals = [
    ["negative-seller-approve", "seller", seller, deploy.eur, lot],
    ["negative-buyer-approve", "buyer", deploy.buyer, deploy.usd, quote],
  ];
  for (const [id, role, from, token, amount] of expectedApprovals) {
    const approval = reviewedStep(plan, id, role, from, token, "approve");
    need(approval.args.length === 2 && equalHex(approval.args[0], deploy.market) && approval.args[1] === amount,
      "SKU, spender ou limite do allowance original divergente.");
  }
  need(offer.args.length === 3 && offer.args[0] === lot && offer.args[1] === BigInt(plan.expiresAt) &&
    equalHex(offer.args[2].configHash, plan.policy.configHash) && offer.args[2].activationEpoch === BigInt(plan.policy.activationEpoch) &&
    restoration.args.length === 2 && equalHex(restoration.args[0], deploy.treasury) && restoration.args[1] === false,
  "Oferta residual ou restauração fora do escopo.");
  return { digest, seller, offer, restoration, initialTreasuryEpoch: BigInt(plan.treasuryEpoch), anchor: plan.anchor };
}

export function cleanupActions(offerId, status, players) {
  need(typeof offerId === "bigint" && offerId > 0n && [0, 2, 3].includes(status),
    "Oferta residual precisa estar aberta, cancelada ou expirada. Liquidação é divergência.");
  need(equalHex(players.seller.address, seller) && equalHex(players.buyer.address, deploy.buyer), "Signers dedicados divergentes.");
  need([0n, lot].includes(players.seller.eurAllowance) && [0n, quote].includes(players.buyer.usdAllowance) &&
    players.seller.usdAllowance === 0n && players.buyer.eurAllowance === 0n,
  "Allowance fora do SKU ou quantidade exata do I20.");
  const steps = [];
  const nonce = {};
  for (const role of ["seller", "buyer"]) {
    const values = players[role].sequence;
    need(values.length === 3 && values.every(value => typeof value === "bigint" && value === values[0]),
      "Nonce no snapshot, latest e pending precisa coincidir.");
    nonce[role] = values[0];
  }
  const add = (id, role, to, functionName, args, asset) => {
    const step = { id, role, from: players[role].address, to, functionName, args, asset, value: 0n,
      chainId: deploy.chainId, type: "eip1559", nonce: nonce[role]++, measuredNonce: players[role].sequence[0],
      maxFeePerGas: fee, maxPriorityFeePerGas: tip, dependsOn: steps.length ? [steps.at(-1).id] : [] };
    steps.push({ ...step, data: encodeStep(step) });
  };
  if (status === 0) add("cancel-residual-offer", "seller", deploy.market, "cancelOffer", [offerId], null);
  if (players.seller.eurAllowance) add("revoke-seller-eurf", "seller", deploy.eur, "approve", [deploy.market, 0n], "EURf");
  if (players.buyer.usdAllowance) add("revoke-buyer-usdf", "buyer", deploy.usd, "approve", [deploy.market, 0n], "USDf");
  return steps;
}

async function verifyStableNonce(rpc, player, head) {
  const reads = await Promise.all([atHash(head), "latest", "pending"].map(tag => rpc("eth_getTransactionCount", [player.address, tag])));
  need(reads.every(value => rpcNumber(value) === player.sequence[0]), "Nonce dedicado mudou durante o preflight.");
}

export async function preflightCleanup(rpc, scope, offerHash, restoreHash) {
  const state = await observe(rpc, { seller: scope.seller, restoring: true });
  const { head, players, baseFee, pendingBaseFee } = state;
  await canonical(rpc, scope.anchor);
  const [offer, restored] = await Promise.all([
    checkReceipt(rpc, scope.offer, offerHash, head), checkReceipt(rpc, scope.restoration, restoreHash, head),
  ]);
  const treasury = players.treasury.wallet;
  need(offer.status === "CONFIRMED" && restored.status === "CONFIRMED" && offer.offerId > 0n &&
    rpcNumber(offer.blockNumber) > rpcNumber(scope.anchor.number) && rpcNumber(restored.blockNumber) > rpcNumber(offer.blockNumber) &&
    restored.suspended === false && restored.walletEpoch === scope.initialTreasuryEpoch + 2n &&
    treasury.suspended === false && treasury.epoch === restored.walletEpoch && equalHex(treasury.groupId, restored.groupId),
  "Aguardando oferta residual e restauração confirmadas, sem divergência de epoch.");
  const status = await call(rpc, "market", "offerStatus", [offer.offerId], head);
  const actions = cleanupActions(offer.offerId, status, players);
  if (actions.length) need(baseFee + tip <= fee && pendingBaseFee + tip <= fee, "Taxas acima do teto I20.");
  const costs = { seller: 0n, buyer: 0n };
  const steps = [];
  for (const step of actions) {
    // Estimate at the observed nonce. Later nonces depend on the preceding real confirmations.
    const tx = { from: step.from, to: step.to, data: step.data, value: "0x0", type: "0x2", accessList: [],
      nonce: toHex(step.measuredNonce), maxFeePerGas: toHex(fee), maxPriorityFeePerGas: toHex(tip) };
    const estimate = rpcNumber(await rpc("eth_estimateGas", [tx, head.number]));
    const gas = margin(estimate);
    need(estimate > 0n && gas <= rpcNumber(head.gasLimit), "Estimativa de limpeza fora do limite do bloco.");
    const simulation = await rpc("eth_call", [{ ...tx, gas: toHex(gas) }, atHash(head)]);
    need(step.asset === null ? simulation === "0x" : decodeFunctionResult({
      abi: restrictedCurrencyAbi, functionName: "approve", data: simulation,
    }) === true, "Simulação não confirmou o efeito esperado do método.");
    const maxCostWei = gas * fee;
    costs[step.role] += maxCostWei;
    const reserve = step.role === "buyer" ? i10Reserve : 0n;
    need(costs[step.role] + reserve <= players[step.role].nativeWei, "Saldo nativo não cobre a limpeza e a reserva aplicável.");
    steps.push({ ...step, estimate, gas, maxCostWei });
  }
  await Promise.all([canonical(rpc, head), ...[offer, restored].map(proof => canonical(rpc, {
    number: proof.blockNumber, hash: proof.blockHash,
  })), ...[players.seller, players.buyer].map(player => verifyStableNonce(rpc, player, head))]);
  await chain(rpc);
  return { status: steps.length ? "REVIEW_ONLY" : "ALREADY_CLEAN", rehearsalStatus: "NOT_ADJUDICATED", chainId: deploy.chainId,
    roundDigest: scope.digest, snapshot: head, offerId: offer.offerId, offerStatus: status, offerReceipt: offer, restoreReceipt: restored,
    marketReceipt: state.marketReceipt, baseFee, pendingBaseFee, positions: players, steps, maxCostByActorWei: costs,
    totalMaxCostWei: costs.seller + costs.buyer, i10ReserveWei: i10Reserve };
}

if (import.meta.main) {
  try {
    const [planFile, digest, offerHash, restoreHash] = process.argv.slice(2);
    need(process.argv.length === 6 && hashPattern.test(offerHash) && hashPattern.test(restoreHash) && !equalHex(offerHash, restoreHash),
      "Uso: i20-cleanup-preflight.mjs <plano-I20> <keccak-do-plano> <hash-oferta-negativa> <hash-restore>.");
    const scope = cleanupScope(await readFile(planFile), digest);
    const rpc = httpRpc(process.env.SEPOLIA_RPC_URL, "check", process.env.SEPOLIA_ARCHIVE_RPC_URL);
    console.log(json(await preflightCleanup(rpc, scope, offerHash, restoreHash)));
  } catch (error) {
    console.error(error.name === "Error" && !error.code ? error.message : "Leitura da limpeza recusada. Detalhes omitidos.");
    process.exitCode = 1;
  }
}

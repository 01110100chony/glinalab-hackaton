import { decodeEventLog, decodeFunctionResult, encodeFunctionData, keccak256, toHex } from "viem";
import { marketAbi } from "../../packages/chain/src/abi/market.ts";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { equalHex, rpcNumber } from "./g1-register-groups.mjs";

export const deploy = {
  chainId: 11155111n, block: 12247420n,
  hash: "0x97c7bfd4f9fa3213bf68121f4e169b476db2d02f0d06b50a338d2d5e5a09ef35",
  market: "0x75637e82DC059ffF67A3623fD74CE62fc92182a7",
  runtime: "0x4bb2fe068c3d67564d13ebdbcfd2cffbebf40e9d334b993aa6dfe4da3cb77108",
  initcode: "0x6c98f49817a5d6735df4cb72b3d052a596fa61c74332050db4a003ccae309fa8",
  admin: "0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2",
  eur: "0xF25502f3C145667A48D1BbC44cca5266778Fe8f4", usd: "0xB7Ef03f80A5A22463C2f2D0Be5505872a5fC6ABf",
  eligibility: "0xBaEbB717f54Ded36DE4e8fA9fc668D78dD9CdD6C", policy: "0x8daA7D901022a06049C7f12F8Acc9974A4295796",
  seller: "0xDD569136a924783E48558DE87D64e6E68a4730fc", buyer: "0x9C0b98B39c731717041f87EDdFC43bd1ebCE4864",
  treasury: "0x1E4Ebc09bEEF3138B3EdFc14DD8FA291ab7d8c71",
};
export const fee = 100000016n;
export const tip = 100000000n;
export const i10Reserve = 157259701403472n;
const lot = 30000000n;
const rate = 1078000n;
const gross = 32340000n;
const treasuryFee = 646800n;
const net = gross - treasuryFee;
const economicsHash = "0x0511da2d27bb96efa365c8b41dd6d76e2551577febc078ce1d15d90a52534ad3";
const policyHash = "0xdc6509b79596ca0f1b8e8f6a73b51bf6b13cae3d19c7575a285ff0f0574c88f7";
const codeHashes = {
  market: deploy.runtime, eur: "0xccf09f0aa4c322f3ccf945b5b3b1e41bd29c094c5ae90a586765573cba984b2e",
  usd: "0xe30b1fc86b9bd5b0eb642bdc053eb9506c0ec7018f5af7d14dd23d5f2edc7fbc",
  eligibility: "0x0569c4dc2ff1b53f747e6529518d5cf4467e77909bb0e62f0da38149c0c9f5e4",
  policy: "0x5a0a58576ad0ac5ec48fd98d39c1c098cfec02a035320d2f4cac2ca36fdf84f2",
};
const abi = { market: marketAbi, eur: restrictedCurrencyAbi, usd: restrictedCurrencyAbi,
  eligibility: eligibilityRegistryAbi, policy: policyRegistryAbi };
const phaseRoles = ["seller", "buyer", "treasury"];

export function need(ok, message) {
  if (!ok) throw new Error(message);
}

export const min = (a, b) => a < b ? a : b;
export const margin = (gas) => (5n * gas + 3n) / 4n;
export const blockAt = (rpc, tag) => rpc("eth_getBlockByNumber", [tag, false]);
export const atHash = (block) => ({ blockHash: block.hash, requireCanonical: true });

export async function call(rpc, target, name, args, block) {
  const data = encodeFunctionData({ abi: abi[target], functionName: name, args });
  return decodeFunctionResult({ abi: abi[target], functionName: name,
    data: await rpc("eth_call", [{ to: deploy[target], data }, atHash(block)]) });
}

export function encodeStep(step, args = step.args) {
  const target = Object.keys(abi).find(key => equalHex(deploy[key], step.to));
  return step.functionName ? encodeFunctionData({ abi: abi[target], functionName: step.functionName, args }) : "0x";
}

export async function canonical(rpc, block) {
  const mined = await blockAt(rpc, block.number);
  need(mined?.number === block.number && equalHex(mined.hash, block.hash), "Bloco fora da cadeia canônica.");
  return mined;
}

export async function chain(rpc) {
  need(rpcNumber(await rpc("eth_chainId")) === deploy.chainId, "Exige Sepolia 11155111.");
}

async function observeActor(rpc, role, block) {
  const address = deploy[role];
  const nativeWei = rpc("eth_getBalance", [address, atHash(block)]).then(rpcNumber);
  need(await rpc("eth_getCode", [address, atHash(block)]) === "0x", `A carteira ${role} passou a ter código.`);
  const sequence = await Promise.all([atHash(block), "latest", "pending"].map(tag =>
    rpc("eth_getTransactionCount", [address, tag]).then(rpcNumber)));
  if (role === "admin") return { address, nativeWei: await nativeWei, sequence };
  const [wallet, eur, usd, eurAllowance, usdAllowance] = await Promise.all([
    call(rpc, "eligibility", "walletState", [address], block), call(rpc, "eur", "balanceOf", [address], block),
    call(rpc, "usd", "balanceOf", [address], block), call(rpc, "eur", "allowance", [address, deploy.market], block),
    call(rpc, "usd", "allowance", [address, deploy.market], block),
  ]);
  const [group, eurGroup, usdGroup, eurBaseAt, usdBaseAt] = await Promise.all([
    call(rpc, "eligibility", "groupState", [wallet.groupId], block), call(rpc, "eur", "groupBalance", [wallet.groupId], block),
    call(rpc, "usd", "groupBalance", [wallet.groupId], block), call(rpc, "eligibility", "baseAt", [wallet.groupId, 0], block),
    call(rpc, "eligibility", "baseAt", [wallet.groupId, 1], block),
  ]);
  return { address, wallet, group, eur, usd, eurGroup, usdGroup, eurAllowance, usdAllowance, eurBaseAt, usdBaseAt,
    nativeWei: await nativeWei, sequence };
}

export async function observe(rpc, { restoring = false } = {}) {
  await chain(rpc);
  const [head, pending, tx, receipt] = await Promise.all([
    blockAt(rpc, "latest"), blockAt(rpc, "pending"), rpc("eth_getTransactionByHash", [deploy.hash]),
    rpc("eth_getTransactionReceipt", [deploy.hash]),
  ]);
  need(tx && receipt && equalHex(tx.hash, deploy.hash) && equalHex(receipt.transactionHash, deploy.hash) &&
    equalHex(tx.from, deploy.admin) && equalHex(receipt.from, deploy.admin) && tx.to === null && receipt.to === null &&
    rpcNumber(tx.nonce) === 25n && keccak256(tx.input) === deploy.initcode && receipt.status === "0x1" &&
    equalHex(receipt.contractAddress, deploy.market) && equalHex(receipt.blockHash, tx.blockHash) &&
    tx.blockNumber === receipt.blockNumber && rpcNumber(receipt.blockNumber) === deploy.block &&
    rpcNumber(head.number) > deploy.block, "Criação Market fora da evidência congelada.");
  await canonical(rpc, { number: receipt.blockNumber, hash: receipt.blockHash });
  const oldCode = await rpc("eth_getCode", [deploy.market, { blockHash: receipt.blockHash, requireCanonical: true }]);
  need(keccak256(oldCode) === deploy.runtime, "Runtime do Market no recibo diverge.");
  for (const [key, hash] of Object.entries(codeHashes)) {
    need(keccak256(await rpc("eth_getCode", [deploy[key], atHash(head)])) === hash, `Runtime de ${key} diverge.`);
  }
  const control = [["baseToken", deploy.eur], ["quoteToken", deploy.usd], ["treasury", deploy.treasury],
    ["eligibilityRegistry", deploy.eligibility], ["policyRegistry", deploy.policy], ["economicsHash", economicsHash],
    ["referenceQuoteId", "0x2fc7d9641f9293aca796ddbad33deb3cd92f3c382343cff0e67ef5f6bc8bd12e"],
    ["referenceRateMicros", 1100000n], ["referenceObservedAt", 1795996800n], ["economicsVersion", 1n],
    ["cycleStartsAt", 1795996800n], ["economicWindowEnd", 1798588800n], ["spreadBps", 100], ["earlyPenaltyBps", 100]];
  const controls = Object.fromEntries(await Promise.all(control.map(async ([name, expected]) => {
    const actual = await call(rpc, "market", name, [], head);
    need(actual === expected || equalHex(actual, expected), `Parâmetro Market ${name} diverge.`);
    return [name, actual];
  })));
  const [active, administrator, actors] = await Promise.all([
    call(rpc, "policy", "activePolicy", [], head), call(rpc, "eligibility", "administrator", [], head),
    Promise.all(["admin", ...phaseRoles].map(async role => [role, await observeActor(rpc, role, head)])),
  ]);
  const players = Object.fromEntries(actors);
  need(equalHex(active.configHash, policyHash) && active.activationEpoch === 1n && equalHex(administrator, deploy.admin),
    "Política ou administrador divergente.");
  const timestamp = rpcNumber(head.timestamp);
  const groups = phaseRoles.map(role => players[role].wallet.groupId.toLowerCase());
  const jurisdictions = { seller: 2, buyer: 1, treasury: 1 };
  need(new Set(groups).size === 3 && phaseRoles.every(role => {
    const { wallet, group } = players[role];
    return wallet.epoch > 0n && group.approved && group.jurisdiction === jurisdictions[role] && (restoring || group.validUntil > timestamp);
  }), "Atores precisam de grupos disjuntos e vigentes.");
  await canonical(rpc, head);
  await chain(rpc);
  return { head: { number: head.number, hash: head.hash, timestamp: head.timestamp, gasLimit: head.gasLimit }, timestamp,
    pendingBaseFee: rpcNumber(pending.baseFeePerGas), baseFee: rpcNumber(head.baseFeePerGas),
    marketReceipt: { blockNumber: rpcNumber(receipt.blockNumber), blockHash: receipt.blockHash, hash: deploy.hash,
      gasUsed: rpcNumber(receipt.gasUsed) }, controls, active, players };
}

export function buildPlan(observed) {
  const { players, controls, active, timestamp } = observed;
  const expiresAt = min(timestamp + 86400n, [controls.economicWindowEnd, ...phaseRoles.map(role =>
    players[role].group.validUntil)].reduce(min));
  need(expiresAt > timestamp && timestamp >= controls.cycleStartsAt, "Janela econômica imprópria para o ensaio.");
  need(phaseRoles.every(role => !players[role].wallet.suspended) && players.seller.eur >= 2n * lot &&
    players.buyer.usd >= 2n * gross && players.seller.eurAllowance === 0n && players.buyer.usdAllowance === 0n,
  "Seed da rodada exige atores ativos, posições suficientes e allowances iniciais zero.");
  need(players.seller.eurBaseAt + 604800n <= timestamp && players.buyer.usdBaseAt + 604800n <= timestamp,
    "Carência de uma perna ainda não maturou.");
  need(players.seller.usdGroup + net <= 250000000n && players.treasury.usdGroup + treasuryFee <= 250000000n &&
    players.buyer.eurGroup + lot <= 250000000n, "Cap agregado insuficiente para a rodada positiva.");

  const steps = [];
  const nextNonces = Object.fromEntries(Object.entries(players).map(([role, actor]) => [role, actor.sequence[0]]));
  need(Object.values(players).every(actor => actor.sequence.every(value => value === actor.sequence[0])), "Há nonce pendente ou cabeça divergente.");
  const add = (id, role, target, functionName, args, gas, { value = 0n, awaiting = [] } = {}) => {
    const to = deploy[target];
    const data = awaiting.length ? null : encodeStep({ functionName, to, args });
    steps.push({ id, role, to: deploy[target], from: deploy[role], chainId: deploy.chainId, nonce: nextNonces[role]++,
      type: "eip1559", value, data, functionName, args, gas, maxFeePerGas: fee, maxPriorityFeePerGas: tip,
      worstWei: value + gas * fee, dependsOn: steps.length ? [steps.at(-1).id] : [], awaiting });
  };
  const costs = { offer: 2084358n, proposal: 3057429n, approve: 170378n, accept: 933867n,
    suspend: 100000n, revert: 521114n, funding: 259239n };
  const sellerCap = fee * (2n * (costs.offer + costs.approve) + costs.accept + costs.revert);
  const buyerCap = fee * (2n * (costs.proposal + costs.approve)) + i10Reserve;
  const fundingValue = (role, cap) => cap > players[role].nativeWei ? cap - players[role].nativeWei : 0n;
  const actorFunding = { seller: fundingValue("seller", sellerCap), buyer: fundingValue("buyer", buyerCap) };
  for (const role of ["seller", "buyer"]) {
    if (actorFunding[role]) add(`fund-${role}`, "admin", role, null, [], costs.funding, { value: actorFunding[role] });
  }
  for (const round of ["positive", "negative"]) {
    add(`${round}-offer`, "seller", "market", "createOffer", [lot, expiresAt, active], costs.offer);
    add(`${round}-proposal`, "buyer", "market", "createProposal", [null, rate, expiresAt, active], costs.proposal,
      { awaiting: [`${round}-offer:OfferCreated.offerId`] });
    add(`${round}-seller-approve`, "seller", "eur", "approve", [deploy.market, lot], costs.approve);
    add(`${round}-buyer-approve`, "buyer", "usd", "approve", [deploy.market, gross], costs.approve);
    if (round === "negative") add("suspend-treasury", "admin", "eligibility", "setWalletSuspended", [deploy.treasury, true], costs.suspend);
    add(`${round}-accept`, "seller", "market", "acceptProposal", [null, null, active, null],
      round === "positive" ? costs.accept : costs.revert, { awaiting: [`${round}-offer:offerId`, `${round}-proposal:proposalId/termsHash`] });
  }
  add("restore-treasury", "admin", "eligibility", "setWalletSuspended", [deploy.treasury, false], costs.suspend);
  const prepareCostWei = steps.filter(step => step.role === "admin").reduce((sum, step) => sum + step.worstWei, 0n);
  return { status: "REVIEW_ONLY", anchor: observed.head, expiresAt, policy: active, lot, rate, gross, net, treasuryFee,
    sellerCap, buyerCap, i10Reserve, actorFunding, prepareCostWei,
    gasCostWei: steps.reduce((sum, step) => sum + step.gas * fee, 0n),
    adminBudgetAvailable: players.admin.nativeWei >= prepareCostWei,
    feesUsable: [observed.baseFee, observed.pendingBaseFee].every(base => base + tip <= fee), steps };
}

export async function openingEstimates(rpc, plan) {
  const steps = plan.steps.filter(step => step.id.startsWith("fund-") || /^positive-(?:seller-approve|buyer-approve|offer)$/.test(step.id));
  const rows = [];
  for (const step of steps) {
    const tx = { from: step.from, to: step.to, data: step.data, value: toHex(step.value) };
    try {
      const estimate = rpcNumber(await rpc("eth_estimateGas", [tx, plan.anchor.number]));
      rows.push({ id: step.id, estimate, marginGas: margin(estimate), gasCap: step.gas, status: "REFERENCE_ONLY" });
    } catch {
      rows.push({ id: step.id, gasCap: step.gas, status: "UNAVAILABLE" });
    }
  }
  await canonical(rpc, plan.anchor);
  return rows;
}

export function event(receipt, target, name, predicate) {
  const matching = receipt.logs.filter(log => equalHex(log.address, deploy[target])).flatMap(log => {
    try {
      const item = decodeEventLog({ abi: abi[target], eventName: name, data: log.data, topics: log.topics });
      return item.eventName === name && predicate(item.args) ? [item.args] : [];
    } catch { return []; }
  });
  need(matching.length === 1, `Recibo exige um evento ${name} correspondente.`);
  return matching[0];
}

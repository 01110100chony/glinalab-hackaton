import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, keccak256, toHex } from "viem";
import { restrictedCurrencyAbi as abi } from "../../packages/chain/src/abi/transfer.ts";
import { equalHex, httpRpc, rpcNumber } from "./g1-register-groups.mjs";
import { atHash, blockAt, canonical, chain, deploy, need } from "./market-i20-plan.mjs";

const recipient = "0x15DBeed8cc4197da6EbfEE834C7dFf0897FD1D62";
const amount = 30000000n;
const gasLimit = 87717n;
const tip = 100000000n;
const maxFees = [100000016n, 1000000000n];
const tokenRuntime = "0xccf09f0aa4c322f3ccf945b5b3b1e41bd29c094c5ae90a586765573cba984b2e";
const policyV1 = "0xdc6509b79596ca0f1b8e8f6a73b51bf6b13cae3d19c7575a285ff0f0574c88f7";
const hashPattern = /^0x[0-9a-f]{64}$/i;
const digestPattern = /^[0-9a-f]{64}$/i;
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const emptyAccessList = list => Array.isArray(list) && list.length === 0;
const transferData = encodeFunctionData({ abi, functionName: "transfer", args: [recipient, amount] });

function decimal(value) {
  need(typeof value === "string" && /^(0|[1-9][0-9]{0,19})$/.test(value), "Quantidade decimal inválida na evidência I10.");
  return BigInt(value);
}

function matchesDecision(actual, expected) {
  return actual.primaryFailure === 3 && actual.failureMask === 2n && actual.activationEpoch === 1n &&
    equalHex(actual.configHash, expected.configHash) && actual.availableAt === expected.availableAt &&
    actual.maxIncomingAtoms === expected.maxIncomingAtoms;
}

export function reviewedNegativeScope(reviewBytes, reviewDigest, previewBytes) {
  need(digestPattern.test(reviewDigest) && equalHex(reviewDigest, sha256(reviewBytes)), "Digest do envelope revisado diverge.");
  const review = JSON.parse(reviewBytes);
  const previewDigest = sha256(previewBytes);
  need(equalHex(review.previewSha256, previewDigest), "Digest da prévia simulada diverge.");
  const nonce = decimal(review.nonce);
  const maxFee = decimal(review.maxFeePerGas);
  need(review.schemaVersion === 1 && review.chainId === String(deploy.chainId) && equalHex(review.from, deploy.buyer) &&
    equalHex(review.to, deploy.eur) && equalHex(review.data, transferData) && review.value === "0" && review.type === "eip1559" &&
    emptyAccessList(review.accessList) && nonce < (1n << 64n) - 1n && decimal(review.gas) === gasLimit &&
    maxFees.includes(maxFee) && decimal(review.maxPriorityFeePerGas) === tip, "Envelope fora do escopo I10 negativo.");

  const preview = JSON.parse(previewBytes);
  const negative = preview.negative;
  need(preview.status === "REVIEW_ONLY" && preview.chainId === review.chainId && equalHex(preview.sender, deploy.buyer) &&
    equalHex(preview.token, deploy.eur) && preview.amount === String(amount) && preview.value === "0" && preview.type === review.type &&
    decimal(preview.nonce) === nonce && hashPattern.test(preview.blockHash) && decimal(preview.blockNumber) > 0n &&
    equalHex(negative?.recipient, recipient) && equalHex(negative?.calldata, transferData) && negative.status === "0x0",
  "Prévia não corresponde à operação revisada.");
  const { decision, returnData } = negative;
  const expected = { availableAt: decimal(decision?.availableAt), maxIncomingAtoms: decimal(decision?.maxIncomingAtoms), configHash: policyV1 };
  const error = decodeErrorResult({ abi, data: returnData });
  const simulatedGas = decimal(negative.gasUsed);
  need(matchesDecision({ ...decision, activationEpoch: decimal(decision.activationEpoch),
    failureMask: decimal(decision.failureMask), availableAt: expected.availableAt, maxIncomingAtoms: expected.maxIncomingAtoms }, expected) && error.errorName === "TransferRestricted" &&
    error.args[0] === 3 && error.args[1] === 2n && error.args[2] === expected.availableAt &&
    error.args[3] === expected.maxIncomingAtoms && simulatedGas > 0n && (5n * simulatedGas + 3n) / 4n <= gasLimit,
  "Revert ABI ou gás da prévia diverge do I10 negativo.");
  return { reviewDigest, previewDigest, nonce, maxFee, simulatedGas, expected, returnData, tokenRuntime,
    sender: deploy.buyer, token: deploy.eur, recipient, amount, transferData, gasLimit, tip, market: deploy.market, usd: deploy.usd,
    anchor: { number: toHex(BigInt(preview.blockNumber)), hash: preview.blockHash } };
}

async function tokenRead(rpc, block, functionName, args, to) {
  const data = encodeFunctionData({ abi, functionName, args });
  return decodeFunctionResult({ abi, functionName, data: await rpc("eth_call", [{ to, data }, atHash(block)]) });
}

async function checkDecision(rpc, block, { expected, tokenRuntime, sender, token, recipient, amount }) {
  const [code, decision] = await Promise.all([
    rpc("eth_getCode", [token, atHash(block)]), tokenRead(rpc, block, "previewTransfer", [sender, recipient, amount], token),
  ]);
  need(keccak256(code) === tokenRuntime && matchesDecision(decision, expected), "Runtime EURf ou decisão da prévia mudou.");
  return decision;
}

async function positions(rpc, block, { sender, token, recipient, market, usd, groups }) {
  const [senderEur, recipientEur, senderNative, nonce, marketPositions, groupPositions] = await Promise.all([
    tokenRead(rpc, block, "balanceOf", [sender], token), tokenRead(rpc, block, "balanceOf", [recipient], token),
    rpc("eth_getBalance", [sender, atHash(block)]).then(rpcNumber),
    rpc("eth_getTransactionCount", [sender, atHash(block)]).then(rpcNumber),
    market ? Promise.all([tokenRead(rpc, block, "allowance", [sender, market], token),
      tokenRead(rpc, block, "allowance", [sender, market], usd)]) : undefined,
    groups ? Promise.all([...groups.map(group => tokenRead(rpc, block, "groupBalance", [group], token)),
      tokenRead(rpc, block, "totalSupply", [], token)]) : undefined,
  ]);
  return { senderEur, recipientEur, senderNative, nonce,
    ...(marketPositions && { senderEurAllowance: marketPositions[0], senderUsdAllowance: marketPositions[1] }),
    ...(groupPositions && { senderGroupEur: groupPositions[0], recipientGroupEur: groupPositions[1], totalSupply: groupPositions[2] }) };
}

export async function proveNegativeReceipt(rpc, scope, hash) {
  const { sender, token, recipient, amount, transferData, gasLimit, tip, maxFee, nonce } = scope;
  need(hashPattern.test(hash), "Hash de transação inválido.");
  await chain(rpc);
  const [tx, receipt, head] = await Promise.all([
    rpc("eth_getTransactionByHash", [hash]), rpc("eth_getTransactionReceipt", [hash]), blockAt(rpc, "latest"),
  ]);
  need(tx && receipt && head && hashPattern.test(receipt.blockHash) &&
    rpcNumber(head.number) > rpcNumber(receipt.blockNumber), "Recibo ausente ou sem duas confirmações.");
  need(equalHex(tx.hash, hash) && equalHex(receipt.transactionHash, hash) && equalHex(tx.from, sender) &&
    equalHex(receipt.from, sender) && equalHex(tx.to, token) && equalHex(receipt.to, token) &&
    equalHex(tx.input, transferData) && tx.type === "0x2" && receipt.type === "0x2" && emptyAccessList(tx.accessList) &&
    rpcNumber(tx.chainId) === deploy.chainId && rpcNumber(tx.nonce) === nonce && rpcNumber(tx.value) === 0n &&
    rpcNumber(tx.gas) === gasLimit && rpcNumber(tx.maxFeePerGas) === maxFee && rpcNumber(tx.maxPriorityFeePerGas) === tip &&
    tx.blockNumber === receipt.blockNumber && equalHex(tx.blockHash, receipt.blockHash) &&
    tx.transactionIndex === receipt.transactionIndex, "Envelope minerado diverge do I10 revisado.");
  need(receipt.status === "0x0" && Array.isArray(receipt.logs) && receipt.logs.length === 0 &&
    /^0x0{512}$/.test(receipt.logsBloom) && receipt.contractAddress === null, "Recibo precisa mostrar revert sem logs.");

  const [anchor, mined] = await Promise.all([canonical(rpc, scope.anchor), canonical(rpc, {
    number: receipt.blockNumber, hash: receipt.blockHash,
  })]);
  const parent = await canonical(rpc, { number: toHex(rpcNumber(mined.number) - 1n), hash: mined.parentHash });
  const index = rpcNumber(receipt.transactionIndex);
  need(rpcNumber(anchor.number) <= rpcNumber(parent.number) && Array.isArray(mined.transactions) &&
    index < BigInt(mined.transactions.length) && equalHex(mined.transactions[Number(index)], hash),
  "Prévia posterior à inclusão ou índice incompatível com o bloco canônico.");
  if (scope.notAfter !== undefined) need(rpcNumber(mined.timestamp) < scope.notAfter, "Inclusão fora da janela do envelope revisado.");
  const baseFee = rpcNumber(mined.baseFeePerGas);
  const gasUsed = rpcNumber(receipt.gasUsed);
  const price = rpcNumber(receipt.effectiveGasPrice);
  const expectedPrice = baseFee + tip < maxFee ? baseFee + tip : maxFee;
  need(gasUsed > 0n && gasUsed < gasLimit && baseFee <= maxFee && price === expectedPrice,
    "Gás ou preço efetivo do recibo diverge do envelope.");

  const [before, after, decision, anchorNonce] = await Promise.all([
    positions(rpc, parent, scope), positions(rpc, mined, scope), checkDecision(rpc, anchor, scope),
    rpc("eth_getTransactionCount", [sender, atHash(anchor)]).then(rpcNumber),
    checkDecision(rpc, parent, scope), checkDecision(rpc, mined, scope),
  ]);
  const costWei = gasUsed * price;
  need(anchorNonce === nonce && before.nonce === nonce && after.nonce === before.nonce + 1n &&
    before.senderNative - after.senderNative === costWei,
    "Nonce no bloco ou débito nativo diferente do único envelope I10.");
  need(["senderEur", "recipientEur", "senderEurAllowance", "senderUsdAllowance"].every(key => before[key] === after[key]),
    "Saldos EURf ou allowances do sender mudaram entre os blocos.");
  need(["senderGroupEur", "recipientGroupEur", "totalSupply"].every(key => before[key] === after[key]),
    "Saldos de grupo ou supply EURf mudaram entre os blocos.");
  await Promise.all([anchor, parent, mined, head].map(block => canonical(rpc, block)));
  await chain(rpc);
  return { status: "CONFIRMED_REVERT", chainId: deploy.chainId, sender, token, recipient, amount,
    reviewSha256: scope.reviewDigest, envelope: { nonce, data: transferData, value: 0n, type: "eip1559",
      gasLimit, maxFeePerGas: maxFee, maxPriorityFeePerGas: tip, accessList: [] },
    receipt: { hash, blockNumber: mined.number, blockHash: mined.hash, transactionIndex: index,
      status: receipt.status, logs: receipt.logs, gasUsed, effectiveGasPrice: price, costWei },
    positions: { parent: { number: parent.number, hash: parent.hash, ...before }, block: { number: mined.number, hash: mined.hash, ...after } },
    causeEvidence: { source: "PRIOR_VALIDATED_SIMULATION_AND_HISTORICAL_PREVIEWS", previewSha256: scope.previewDigest,
      anchor: scope.anchor, simulatedGas: scope.simulatedGas, errorName: "TransferRestricted", returnData: scope.returnData, decision },
    i10BrowserStatus: "NOT_ADJUDICATED" };
}

if (import.meta.main) {
  try {
    need(process.argv.length === 6,
      "Uso: i10-negative-receipt.mjs <envelope-revisado.json> <sha256-revisado> <previa.json> <hash-tx>.");
    const [review, digest, preview, hash] = process.argv.slice(2);
    const scope = reviewedNegativeScope(await readFile(review), digest, await readFile(preview));
    const rpc = httpRpc(process.env.SEPOLIA_RPC_URL, "check", process.env.SEPOLIA_ARCHIVE_RPC_URL);
    console.log(JSON.stringify(await proveNegativeReceipt(rpc, scope, hash), (_, value) => typeof value === "bigint" ? String(value) : value, 2));
  } catch (error) {
    console.error(error.name === "Error" && !error.code ? error.message : "Evidência I10 negativa inválida ou indisponível.");
    process.exitCode = 1;
  }
}

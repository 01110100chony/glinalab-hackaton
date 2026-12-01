import { keccak256 } from "viem";
import { equalHex, rpcNumber } from "./g1-register-groups.mjs";
import { atHash, canonical, deploy, need } from "./market-i20-plan.mjs";

const hashPattern = /^0x[0-9a-f]{64}$/i;

export function readRecovery(input, digest, roundDigest) {
  need(hashPattern.test(digest) && equalHex(keccak256(input), digest), "Digest de restauração não aprovado.");
  const recovery = JSON.parse(Buffer.from(input).toString("utf8"));
  need(recovery.purpose === "I20_TREASURY_RESTORE" && recovery.schemaVersion === "1" &&
    equalHex(recovery.roundDigest, roundDigest) && !equalHex(digest, roundDigest) &&
    hashPattern.test(recovery.suspensionHash) && hashPattern.test(recovery.suspensionBlockHash) &&
    typeof recovery.suspendedEpoch === "string" && /^[1-9]\d*$/.test(recovery.suspendedEpoch) &&
    ["adminExclusive", "buyerExclusive", "sellerQuiesced", "onlyReviewedAcceptMayBeOutstanding"].every(key => recovery.fence?.[key] === true) &&
    (recovery.negativeHash === null || hashPattern.test(recovery.negativeHash)), "Autorização ou fence de restauração incompleto.");
  return { ...recovery, digest };
}

export function checkSuspension(recovery, suspension, wallet, initialEpoch) {
  need(suspension?.status === "CONFIRMED" && equalHex(suspension.hash, recovery.suspensionHash) &&
    equalHex(suspension.blockHash, recovery.suspensionBlockHash) && suspension.suspended === true &&
    suspension.walletEpoch === BigInt(recovery.suspendedEpoch) && suspension.walletEpoch === initialEpoch + 1n &&
    wallet.suspended === true && wallet.epoch === suspension.walletEpoch && equalHex(wallet.groupId, suspension.groupId),
  "Pré-estado da suspensão diverge do recibo canônico aprovado.");
}

function sameEnvelope(tx, expected) {
  return equalHex(tx.from, expected.from) && equalHex(tx.to, expected.to) && equalHex(tx.input, expected.data) &&
    tx.type === expected.type && rpcNumber(tx.chainId) === deploy.chainId &&
    ["nonce", "value", "gas", "maxFeePerGas", "maxPriorityFeePerGas"].every(key =>
      rpcNumber(tx[key]) === rpcNumber(expected[key])) && Array.isArray(tx.accessList) && tx.accessList.length === 0;
}

export async function verifyNegativeFence(rpc, { recovery, intent, seller, expected, proposal, head, suspension, nonce }) {
  const hashes = [intent?.hash, recovery.negativeHash].filter(Boolean);
  need(!intent || equalHex(intent.hash, recovery.negativeHash), "Intento negativo não coincide com a autorização de restauração.");
  const [atBlock, latest, pending] = (await Promise.all([atHash(head), "latest", "pending"].map(tag =>
    rpc("eth_getTransactionCount", [seller, tag])))).map(rpcNumber);
  need(atBlock === latest && pending >= latest, "Nonce do seller sem snapshot estável.");
  if (!hashes.length) {
    need(latest === nonce && pending === nonce, "Seller com nonce consumido ou pendente sem hash autorizado.");
    return { status: "NO_ACCEPT_RECORDED" };
  }
  const hash = hashes[0];
  need(proposal?.terms?.treasuryEpochs.walletEpoch === suspension.walletEpoch - 1n && expected,
    "Proposta não prova que o consentimento ficará obsoleto durante e após a restauração.");
  const [tx, receipt] = await Promise.all([rpc("eth_getTransactionByHash", [hash]), rpc("eth_getTransactionReceipt", [hash])]);
  if (receipt) {
    need(tx && equalHex(tx.hash, hash) && equalHex(receipt.transactionHash, hash) && equalHex(tx.from, seller) &&
      rpcNumber(tx.nonce) === nonce && tx.blockNumber === receipt.blockNumber && equalHex(tx.blockHash, receipt.blockHash) &&
      rpcNumber(head.number) > rpcNumber(receipt.blockNumber) && latest === nonce + 1n && pending === latest,
    "Recibo divergente ainda sem confirmação ou com conflito de nonce.");
    await canonical(rpc, { number: receipt.blockNumber, hash: receipt.blockHash });
    return { status: "OBSERVED_RECEIPT_UNADJUDICATED", hash, receiptStatus: receipt.status, blockHash: receipt.blockHash };
  }
  if (!tx) {
    need(intent && latest === nonce && pending === nonce, "Transação sem prova local ou nonce pendente não identificado.");
    return { status: "UNKNOWN_STALE_ACCEPT", hash };
  }
  need(equalHex(tx.hash, hash) && tx.blockHash === null && tx.blockNumber === null && sameEnvelope(tx, expected) &&
    latest === nonce && pending <= nonce + 1n, "Transação pendente não corresponde ao aceite obsoleto autorizado.");
  return { status: "PENDING_STALE_ACCEPT", hash };
}

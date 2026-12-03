import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { decodeFunctionResult, encodeErrorResult, encodeFunctionData, keccak256, toHex } from "viem";
import { restrictedCurrencyAbi as abi, eligibilityRegistryAbi } from "../../packages/chain/src/abi/transfer.ts";
import { equalHex, httpRpc, rpcNumber } from "./g1-register-groups.mjs";
import { approvedRpc, verifySimulatedTransfer } from "./i10-negative.mjs";
import { proveNegativeReceipt } from "./i10-negative-receipt.mjs";
import { atHash, blockAt, canonical, chain, need } from "./market-i20-plan.mjs";

// Only this expired, previously admitted public slot is eligible for this preview.
const instance = "g1-0712-publico-2";
const manifestSha256 = "aa8ffe382eeb7a86ecd45d47734e0585d16fbbf5ef7c60b7aa46ac8f9fdcae5b";
const sender = "0xc9485cd703045ba1d76016b41fb69b297e8539b4";
const recipient = "0xd21bc9d884d5583f070bc054a38b17535efbb8bb";
const control = "0x4dcf16117cf2e49b99458bac782613a08fdf0650";
const groups = ["0x3b9f1c5f4fc89e82ac1207556eff2bb0e5e1d352516aa8b5e9192bee9debe17e",
  "0x7e2544638555fd0f0c1163dc12b3babf9f816460dc9093229626ec18221ba645"];
const token = "0x55fdf422c72cc755f2cc81497a8e0bb737449bf3";
const tokenRuntime = "0x915315dd14ae3c5e8602530f4b16a2245919de31f2f1ec542288c93cbb925071";
const registry = "0xc7c9c449065b22bf1104d774fa083cdb9ea73ab0";
const registryRuntime = "0x0569c4dc2ff1b53f747e6529518d5cf4467e77909bb0e62f0da38149c0c9f5e4";
const configHash = "0x3debe10f423c14ab761d20c3db566ed0c0a60222e7ee86751e125f47f3a9feb9";
const amount = 30_000_000n;
const tip = 10_000_000n;
const simGasLimit = 500_000n;
const cutoffUtc = "2026-12-05T02:59:00Z";
const cutoffSecs = BigInt(Date.parse(cutoffUtc) / 1000);
const transfer = recipient => encodeFunctionData({ abi, functionName: "transfer", args: [recipient, amount] });
const transferData = transfer(recipient);
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const margin = gas => (gas * 5n + 3n) / 4n;

function integer(value) {
  need(typeof value === "string" && /^(0|[1-9][0-9]{0,19})$/.test(value), "Quantidade inválida no preflight 0712.");
  return BigInt(value);
}

export async function previewNegative0712(rpc, blockTag = "latest") {
  need(blockTag === "latest" || /^0x[1-9a-f][0-9a-f]*$/.test(blockTag), "Snapshot 0712 inválido.");
  await chain(rpc);
  const [anchor, pending] = await Promise.all([blockAt(rpc, blockTag), blockAt(rpc, "pending")]);
  const number = rpcNumber(anchor.number);
  const timestamp = rpcNumber(anchor.timestamp);
  need(timestamp < cutoffSecs, "Janela de submissão encerrada.");
  const ageMs = BigInt(Date.now()) - timestamp * 1000n;
  need(ageMs >= -10_000n && ageMs <= 300_000n, "Snapshot antigo para a prévia 0712.");
  const tag = atHash(anchor);
  const maxBase = [anchor, pending].map(block => rpcNumber(block.baseFeePerGas)).reduce((a, b) => a > b ? a : b);
  const maxFee = 2n * maxBase + tip;
  need(maxFee <= 1_000_000_000n, "Preço do gás acima do teto para revisão.");
  const nonce = tag => rpc("eth_getTransactionCount", [sender, tag]);
  const read = async (address, abi, functionName, args) => decodeFunctionResult({ abi, functionName,
    data: await rpc("eth_call", [{ to: address, data: encodeFunctionData({ abi, functionName, args }) }, tag]) });
  const [sequence, senderNative, eurfRuntime, eligibilityRuntime, senderRuntime, senderWallet, recipientWallet] = await Promise.all([
    Promise.all([tag, "latest", "pending"].map(nonce)), rpc("eth_getBalance", [sender, tag]).then(rpcNumber),
    rpc("eth_getCode", [token, tag]), rpc("eth_getCode", [registry, tag]), rpc("eth_getCode", [sender, tag]),
    read(registry, eligibilityRegistryAbi, "walletState", [sender]), read(registry, eligibilityRegistryAbi, "walletState", [recipient]),
  ]);
  need(sequence.every(n => n === "0x0") && senderRuntime === "0x" && equalHex(keccak256(eurfRuntime), tokenRuntime) &&
    equalHex(keccak256(eligibilityRuntime), registryRuntime) &&
    [senderWallet, recipientWallet].every((wallet, i) => equalHex(wallet.groupId, groups[i])), "Nonce, grupo ou runtime diverge do manifesto 0712.");
  const simulate = async (destination, mask) => {
    const decision = await read(token, abi, "previewTransfer", [sender, destination, amount]);
    need(decision.failureMask === mask && decision.primaryFailure === (mask ? 3 : 0) &&
      decision.activationEpoch === 1n && equalHex(decision.configHash, configHash), "Decisão atual diverge do cenário 0712.");
    const response = await rpc("eth_simulateV1", [{ validation: true, traceTransfers: false, blockStateCalls: [{ calls: [{
      from: sender, to: token, value: "0x0", nonce: "0x0", data: transfer(destination), gas: toHex(simGasLimit),
      maxFeePerGas: toHex(maxFee), maxPriorityFeePerGas: toHex(tip),
    }] }] }, anchor.number]);
    return { ...verifySimulatedTransfer(response, anchor, decision, mask), decision };
  };
  const [negative, positive, senderAtoms, recipientAtoms, senderGroupAtoms, recipientGroupAtoms, supply] = await Promise.all([
    simulate(recipient, 2n), simulate(control, 0n), read(token, abi, "balanceOf", [sender]), read(token, abi, "balanceOf", [recipient]),
    ...groups.map(group => read(token, abi, "groupBalance", [group])), read(token, abi, "totalSupply", []),
  ]);
  const gasLimit = margin(negative.gasUsed);
  need(senderAtoms >= amount && senderNative >= gasLimit * maxFee && gasLimit < simGasLimit, "Saldo ou gás fora do limite 0712.");
  const [, latestNonce, pendingNonce] = await Promise.all([canonical(rpc, anchor), nonce("latest"), nonce("pending")]);
  need(latestNonce === "0x0" && pendingNonce === "0x0", "Nonce mudou durante a leitura.");
  return { schemaVersion: "1", status: "REVIEW_ONLY_UNSIGNED", chainId: "11155111", instance, manifestSha256,
    observedAtBlock: number, observedBlockHash: anchor.hash, blockTimestamp: timestamp, latestSuggestedCutoffUtc: cutoffUtc,
    expectedPolicy: negative.decision, maxBaseFeeObserved: maxBase,
    transaction: { type: "EIP-1559", from: sender, to: token, recipient, nonce: "0", amountAtoms: amount,
      data: transferData, valueWei: "0", gasLimit, maxFeePerGasWei: maxFee, maxPriorityFeePerGasWei: tip, maxTotalWei: gasLimit * maxFee, accessList: [] },
    simulation: { negativeStatus: negative.status, negativeGasUsed: negative.gasUsed, negativeReturnData: negative.returnData,
      negativeLogs: "0", controlStatus: positive.status, controlGasUsed: positive.gasUsed },
    positions: { senderAtoms, recipientAtoms, senderGroupAtoms, recipientGroupAtoms, supply, senderNative },
  };
}

export function reviewedNegative0712Scope(bytes, digest) {
  need(/^[0-9a-f]{64}$/.test(digest) && sha256(bytes) === digest, "Digest do escopo 0712 diverge.");
  const preview = JSON.parse(bytes);
  const { transaction: tx, simulation: sim, expectedPolicy: decision } = preview;
  need(preview.schemaVersion === "1" && preview.status === "REVIEW_ONLY_UNSIGNED" && preview.chainId === "11155111" &&
    preview.instance === instance && preview.manifestSha256 === manifestSha256 && preview.latestSuggestedCutoffUtc === cutoffUtc &&
    /^0x[0-9a-f]{64}$/.test(preview.observedBlockHash) && integer(preview.observedAtBlock) > 0n && integer(preview.blockTimestamp) < cutoffSecs &&
    equalHex(tx?.from, sender) && equalHex(tx?.to, token) && equalHex(tx?.recipient, recipient) && equalHex(tx?.data, transferData) &&
    tx.nonce === "0" && tx.type === "EIP-1559" && tx.valueWei === "0" && integer(tx.amountAtoms) === amount &&
    Array.isArray(tx.accessList) && tx.accessList.length === 0, "Envelope fora do escopo 0712.");
  const expected = { availableAt: integer(decision?.availableAt), maxIncomingAtoms: integer(decision?.maxIncomingAtoms), configHash };
  const returnData = encodeErrorResult({ abi, errorName: "TransferRestricted", args: [3, 2n, expected.availableAt, expected.maxIncomingAtoms] });
  const simulatedGas = integer(sim?.negativeGasUsed);
  const gasLimit = integer(tx.gasLimit);
  const maxFee = integer(tx.maxFeePerGasWei);
  need(decision.primaryFailure === 3 && decision.failureMask === "2" && decision.activationEpoch === "1" &&
    equalHex(decision.configHash, configHash) && sim.negativeStatus === "0x0" && sim.negativeLogs === "0" &&
    sim.controlStatus === "0x1" && equalHex(sim.negativeReturnData, returnData) && simulatedGas > 0n &&
    gasLimit === margin(simulatedGas) && gasLimit < simGasLimit && integer(tx.maxPriorityFeePerGasWei) === tip &&
    maxFee === 2n * integer(preview.maxBaseFeeObserved) + tip && maxFee <= 1_000_000_000n && integer(tx.maxTotalWei) === gasLimit * maxFee,
  "Motivo ou orçamento do preflight 0712 diverge.");
  return { sender, token, recipient, amount, transferData, tokenRuntime, groups, nonce: 0n, gasLimit, tip, maxFee,
    reviewDigest: digest, previewDigest: digest, expected, returnData, simulatedGas, notAfter: cutoffSecs,
    anchor: { number: toHex(integer(preview.observedAtBlock)), hash: preview.observedBlockHash } };
}

if (import.meta.main) {
  try {
    const [mode, path, digest, hash, ...rest] = process.argv.slice(2);
    let output;
    if (mode === "preview" && !digest) output = await previewNegative0712(approvedRpc(process.env.SEPOLIA_RPC_URL), path);
    else {
      need(mode === "check" && path && digest && hash && !rest.length,
        "Uso: i10-negative-0712.mjs preview [bloco-hex] | check <escopo.json> <sha256-do-escopo> <hash-da-transação>.");
      const scope = reviewedNegative0712Scope(await readFile(path), digest);
      output = await proveNegativeReceipt(httpRpc(process.env.SEPOLIA_RPC_URL, "check", process.env.SEPOLIA_ARCHIVE_RPC_URL), scope, hash);
    }
    console.log(JSON.stringify(output, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
  } catch (error) {
    console.error(error.name === "Error" && !error.code ? error.message : "Prévia ou prova 0712 inválida ou indisponível.");
    process.exitCode = 1;
  }
}

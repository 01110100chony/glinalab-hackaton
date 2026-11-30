import { createHash } from "node:crypto";
import { open, readFile, realpath, stat } from "node:fs/promises";
import { join } from "node:path";
import { getContractAddress, keccak256, parseSignature, parseTransaction, recoverTransactionAddress, serializeTransaction, toHex } from "viem";
import { equalHex, httpRpc, rpcNumber } from "./g1-register-groups.mjs";
import { buildMarketCreation, MarketPreflightError, preflightMarket } from "./market-preflight.mjs";

const chainId = 11155111;
const signer = "0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2";
const nonce = 25n;
const gas = 34303533n;
const maxFee = 100000016n;
const tip = 100000000n;
const maxCostWei = gas * maxFee;
const hashPattern = /^0x[0-9a-f]{64}$/i;
const inputHashes = [
  "dec2b412cd963c6cb3ce899f652370c396b6c548028f1059d7bbbce7d403adae",
  "c4d74c65404b8e048db0663c3edd16b3803a9f974dca4594ccc571de054832e4",
  "78e9239285ea802cf596d57fcd51e567fe3917bafdd738609c8d0078c268aeb0",
];
class MarketOperationError extends Error {}

function need(condition, message) {
  if (!condition) throw new MarketOperationError(message);
}

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hashCode = (code) => sha(Buffer.from(code.slice(2), "hex"));

function envelope(data) {
  return { type: "eip1559", chainId, nonce: Number(nonce), value: 0n, data,
    gas, maxFeePerGas: maxFee, maxPriorityFeePerGas: tip };
}

export function loadCandidate([manifestBytes, reviewBytes, argsBytes], artifact) {
  need([manifestBytes, reviewBytes, argsBytes].every((file, i) => sha(file) === inputHashes[i]),
    "Manifesto, revisão ou argumentos diferem dos arquivos congelados.");
  const [manifest, review, args] = [manifestBytes, reviewBytes, argsBytes].map(file => JSON.parse(file));
  const { targets } = manifest.instances[0];
  const registries = [targets.eligibilityRegistry.address, targets.policyRegistry.address];
  const pair = [targets.EURf.address, targets.USDf.address];
  const creation = buildMarketCreation(artifact, pair, registries, args.treasury, args.reference, args.economics);
  const address = getContractAddress({ from: signer, nonce });
  need(manifest.chainId === String(chainId) && review.chainId === String(chainId) &&
    equalHex(review.operator, signer) && equalHex(args.operator, signer) && equalHex(review.predictedAddress, address) &&
    equalHex(review.treasury, args.treasury) && equalHex(review.tokens.EURf, pair[0]) &&
    equalHex(review.tokens.USDf, pair[1]) && equalHex(review.eligibilityRegistry, registries[0]) &&
    equalHex(review.policyRegistry, registries[1]) && equalHex(review.calldata, creation.data) &&
    equalHex(review.economicsHash, creation.economicsHash) && hashCode(creation.data) === review.initcodeSha256 &&
    hashCode(creation.expectedRuntime) === review.runtimeSha256 &&
    equalHex(keccak256(creation.expectedRuntime), review.runtimeKeccak256) &&
    review.status === "REVIEW_ONLY" && review.blockNumber === "12246007" && review.estimate === "27442826" &&
    review.nonce === String(nonce) && review.value === "0" && review.transactionType === "eip1559" &&
    review.suggestedGasLimit === String(gas) && (BigInt(review.estimate) * 5n + 3n) / 4n === gas &&
    review.maxFeePerGas === String(maxFee) && review.maxPriorityFeePerGas === String(tip) &&
    review.maxCostWei === String(maxCostWei) && args.maxFeePerGas === String(maxFee) &&
    args.maxPriorityFeePerGas === String(tip), "Candidato Market incoerente com o envelope congelado.");
  return { manifest, review, args, targets, artifact, address, ...creation };
}

async function onSepolia(rpc) {
  need(rpcNumber(await rpc("eth_chainId")) === BigInt(chainId), "RPC precisa estar na Sepolia.");
}

async function nonceState(rpc) {
  return Promise.all(["latest", "pending"].map(async tag => rpcNumber(await rpc("eth_getTransactionCount", [signer, tag]))));
}

function blockRead(rpc, tag) {
  return rpc("eth_getBlockByNumber", [tag, false]);
}

async function verifyAnchor(rpc, number, hash) {
  const tag = toHex(BigInt(number));
  const block = await blockRead(rpc, tag);
  need(block?.number === tag && equalHex(block.hash, hash), "Âncora histórica ausente ou fora da cadeia canônica.");
  return block;
}

async function preview(rpc, candidate) {
  const { manifest, review, args, targets, artifact } = candidate;
  const anchors = [[manifest.blockNumber, manifest.blockHash], [review.blockNumber, review.blockHash]];
  await Promise.all(anchors.map(([number, hash]) => verifyAnchor(rpc, number, hash)));
  const assets = await Promise.all(Object.entries(review.tokenReceipts).map(async ([asset, transactionHash]) => {
    const receipt = await rpc("eth_getTransactionReceipt", [transactionHash]);
    need(receipt && rpcNumber(receipt.blockNumber) < BigInt(manifest.blockNumber), "Recibo de token posterior ao seed.");
    return { asset, transactionHash, blockHash: receipt.blockHash, blockNumber: rpcNumber(receipt.blockNumber).toString(),
      address: targets[asset].address, runtimeHash: targets[asset].codeHash };
  }));
  const evidence = {
    chainId, assets, policyRef: review.policyRef, eligibilityRegistry: review.eligibilityRegistry, policyRegistry: review.policyRegistry,
    registryRuntimeHashes: { eligibility: targets.eligibilityRegistry.codeHash, policy: targets.policyRegistry.codeHash },
  };
  const current = await preflightMarket(rpc, evidence, { ...args, gasCap: String(gas), budgetWei: String(maxCostWei) }, artifact);
  const { cycleStartsAt, cycleDurationSeconds } = args.economics;
  const time = BigInt(current.blockTimestamp);
  need(current.nonce === String(nonce) && equalHex(current.predictedAddress, candidate.address) &&
    equalHex(current.treasuryGroupId, review.treasuryGroupId) && BigInt(current.balanceWei) >= maxCostWei,
  "Nonce, destino, grupo de tesouraria ou saldo diverge da operação congelada.");
  need(time >= BigInt(cycleStartsAt) && time < BigInt(cycleStartsAt) + BigInt(cycleDurationSeconds),
    "Ciclo econômico congelado fora da vigência.");
  return { ...current, status: "READY_FOR_REVIEW", maxCostWei: String(maxCostWei), calldataKeccak256: keccak256(candidate.data),
    signingHash: keccak256(serializeTransaction(envelope(candidate.data))) };
}

export async function verifyMarketSignature(raw, data) {
  need(/^0x(?:[0-9a-f]{2})+$/i.test(raw), "Transação serializada inválida.");
  const tx = parseTransaction(raw);
  need(tx.type === "eip1559" && tx.chainId === chainId && BigInt(tx.nonce ?? -1) === nonce && tx.to == null &&
    (tx.value ?? 0n) === 0n && !tx.accessList?.length && equalHex(tx.data, data) && tx.gas === gas &&
    tx.maxFeePerGas === maxFee && tx.maxPriorityFeePerGas === tip &&
    equalHex(await recoverTransactionAddress({ serializedTransaction: raw }), signer), "Assinatura ou envelope Market divergente.");
}

export async function assembleMarketTransaction(data, signature) {
  need(/^0x[0-9a-f]{130}$/i.test(signature), "Assinatura local precisa ter 65 bytes.");
  const raw = serializeTransaction(envelope(data), parseSignature(signature));
  await verifyMarketSignature(raw, data);
  return raw;
}

async function persistExclusive(file, contents, directory) {
  const handle = await open(file, "wx", 0o600);
  try {
    await handle.writeFile(`${contents}\n`);
    await handle.sync();
  } finally {
    await handle.close();
  }
  if (process.platform !== "win32") {
    const parent = await open(directory, "r");
    try { await parent.sync(); } finally { await parent.close(); }
  }
}

async function reconcile(rpc, candidate, intent) {
  need(hashPattern.test(intent.hash) && intent.status === "UNKNOWN" && intent.nonce === String(nonce) &&
    equalHex(intent.calldataKeccak256, keccak256(candidate.data)), "Intento não corresponde ao candidato.");
  const [tx, receipt, states, head] = await Promise.all([
    rpc("eth_getTransactionByHash", [intent.hash]), rpc("eth_getTransactionReceipt", [intent.hash]),
    nonceState(rpc), blockRead(rpc, "latest"),
  ]);
  const result = { ...intent, latestNonce: String(states[0]), pendingNonce: String(states[1]) };
  if (!tx && !receipt) return result;
  need(tx && equalHex(tx.hash, intent.hash) && equalHex(tx.from, signer) && tx.to === null &&
    rpcNumber(tx.chainId) === BigInt(chainId) && tx.type === "0x2" && rpcNumber(tx.nonce) === nonce &&
    rpcNumber(tx.value) === 0n && equalHex(tx.input, candidate.data) && rpcNumber(tx.gas) === gas &&
    rpcNumber(tx.maxFeePerGas) === maxFee && rpcNumber(tx.maxPriorityFeePerGas) === tip &&
    Array.isArray(tx.accessList) && tx.accessList.length === 0, "Transação observada diverge do envelope.");
  if (!receipt) return { ...result, status: "PENDING" };
  const height = rpcNumber(receipt.blockNumber);
  const used = rpcNumber(receipt.gasUsed);
  const price = rpcNumber(receipt.effectiveGasPrice);
  need(equalHex(receipt.transactionHash, intent.hash) && equalHex(receipt.from, signer) && receipt.to === null &&
    receipt.type === "0x2" && hashPattern.test(receipt.blockHash) && equalHex(tx.blockHash, receipt.blockHash) &&
    tx.blockNumber === receipt.blockNumber && used > 0n && used <= gas && price > 0n && price <= maxFee &&
    ["0x0", "0x1"].includes(receipt.status), "Recibo Market divergente.");
  const observed = { ...result, blockNumber: String(height), blockHash: receipt.blockHash,
    gasUsed: String(used), effectiveGasPrice: String(price), costWei: String(used * price) };
  if (rpcNumber(head?.number) <= height) return { ...observed, status: "AWAITING_CONFIRMATIONS" };
  const mined = await verifyAnchor(rpc, height, receipt.blockHash);
  const baseWithTip = rpcNumber(mined.baseFeePerGas) + tip;
  need(price === (baseWithTip < maxFee ? baseWithTip : maxFee), "Preço efetivo diverge do bloco e envelope EIP-1559.");
  const code = await rpc("eth_getCode", [candidate.address, { blockHash: receipt.blockHash, requireCanonical: true }]);
  if (receipt.status === "0x0") {
    need((receipt.contractAddress == null || equalHex(receipt.contractAddress, candidate.address)) && code === "0x",
      "Recibo revertido com efeito inesperado.");
  } else {
    need(equalHex(receipt.contractAddress, candidate.address) && equalHex(code, candidate.expectedRuntime),
      "Endereço CREATE ou runtime integral diverge no bloco do recibo.");
  }
  await verifyAnchor(rpc, height, receipt.blockHash);
  await onSepolia(rpc);
  return { ...observed, status: receipt.status === "0x1" ? "CONFIRMED" : "REVERTED", address: candidate.address,
    runtimeKeccak256: keccak256(code), confirmations: String(rpcNumber(head.number) - height + 1n) };
}

export async function runMarketDeployment(rpc, { mode, directory, candidate, raw }) {
  need(["preview", "submit", "check"].includes(mode) && Boolean(raw) === (mode === "submit"), "Modo ou argumentos inválidos.");
  const dir = await realpath(directory);
  const intentFile = join(dir, "market-sepolia-nonce-25.intent.json");
  await onSepolia(rpc);
  if (mode === "check") return reconcile(rpc, candidate, JSON.parse(await readFile(intentFile, "utf8")));
  try {
    await stat(intentFile);
    throw new MarketOperationError("Intento já existe. Use check no mesmo diretório.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (raw) await verifyMarketSignature(raw, candidate.data);
  const reviewed = await preview(rpc, candidate);
  if (mode === "preview") return reviewed;
  const intent = { hash: keccak256(raw), status: "UNKNOWN", nonce: String(nonce), calldataKeccak256: reviewed.calldataKeccak256 };
  await persistExclusive(intentFile, JSON.stringify(intent), dir);
  try {
    await onSepolia(rpc);
    need((await nonceState(rpc)).every(value => value === nonce), "Nonce mudou após o intento.");
    need(equalHex(await rpc("eth_sendRawTransaction", [raw]), intent.hash), "Hash devolvido pelo RPC diverge.");
    return { ...intent, status: "SUBMITTED" };
  } catch {
    return intent;
  }
}

if (import.meta.main) {
  try {
    const [mode, directory, ...files] = process.argv.slice(2);
    const extra = { preview: 0, assemble: 1, submit: 1, check: 0 }[mode];
    need(files.length === 4 + extra,
      "Uso: <preview|assemble|submit|check> <diretório> <manifesto> <revisão> <args> <Market.json> [assinatura-ou-envelope]");
    const [manifest, review, args, artifact] = await Promise.all(files.slice(0, 4).map(file => readFile(file)));
    const candidate = loadCandidate([manifest, review, args], JSON.parse(artifact));
    if (mode === "assemble") {
      const dir = await realpath(directory);
      const signature = (await readFile(files[4], "utf8")).trim();
      const raw = await assembleMarketTransaction(candidate.data, signature);
      await persistExclusive(join(dir, "market-sepolia-nonce-25.raw"), raw, dir);
      console.log(JSON.stringify({ status: "ASSEMBLED", hash: keccak256(raw) }));
    } else {
      const rpc = httpRpc(process.env.SEPOLIA_RPC_URL, mode, process.env.SEPOLIA_ARCHIVE_RPC_URL);
      const raw = mode === "submit" ? (await readFile(files[4], "utf8")).trim() : undefined;
      const result = await runMarketDeployment(rpc, { mode, directory, candidate, raw });
      console.log(JSON.stringify(result, null, 2));
      if (!["CONFIRMED", "READY_FOR_REVIEW", "SUBMITTED"].includes(result.status)) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error.code === "EEXIST" ? "Intento já existe. Reconcilie com check." :
      error instanceof MarketOperationError || error instanceof MarketPreflightError || modeSafeError(error) ?
        error.message : "Falha local ou RPC. Detalhes omitidos.");
    process.exitCode = 1;
  }
}

function modeSafeError(error) {
  return error instanceof Error && /^RPC (?:principal|arquivo) eth_[a-zA-Z]+ falhou \([a-zA-ZÀ-ÿ0-9 ,]+\)\.$/.test(error.message);
}

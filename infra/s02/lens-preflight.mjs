import { readFile } from "node:fs/promises";
import { decodeFunctionResult, encodeDeployData, encodeFunctionData, getContractAddress, keccak256, padHex, toHex } from "viem";
import { marketLensAbi } from "../../packages/chain/src/abi/lens.ts";
import { marketAbi } from "../../packages/chain/src/abi/market.ts";
import { equalHex, httpRpc, rpcNumber } from "./g1-register-groups.mjs";

const chainId = 11155111n;
const operator = "0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2";
const market = "0x75637e82DC059ffF67A3623fD74CE62fc92182a7";
const marketTx = "0x97c7bfd4f9fa3213bf68121f4e169b476db2d02f0d06b50a338d2d5e5a09ef35";
const marketBlock = "0x8040e886545f4cb8b0a8f505ac1e0fe829af250ad466c53aa2bc734b8d502e27";
const marketRuntime = "0x4bb2fe068c3d67564d13ebdbcfd2cffbebf40e9d334b993aa6dfe4da3cb77108";
const marketHeight = 12247420n;
const creationHash = "0x95368f66b26aab211ea8fda848e5f389f61818dd87605ed92938a599bbd7918d";
const templateHash = "0x660aab5e99c7b1a284fb98383a4852263ee6b1b80500a692e0223cc0605f2575";
const immutableOffsets = [124, 286, 722, 1135, 1291, 1402, 1658, 1856, 2694, 2845, 3008, 4312, 4489, 4700, 4844, 4994, 5129, 5288];
const tip = 100000000n;
const wordPattern = /^0x[0-9a-f]{64}$/i;
const manifestFile = new URL("../../docs/evidence/market-sepolia.manifest.json", import.meta.url);
const getterBindings = { EURf: "baseToken", USDf: "quoteToken", eligibilityRegistry: "eligibilityRegistry", policyRegistry: "policyRegistry" };

class LensPreflightError extends Error {}

function need(condition, message) {
  if (!condition) throw new LensPreflightError(message);
}
const stringify = value => JSON.stringify(value, (_key, item) => typeof item === "bigint" ? String(item) : item, 2);
const pinned = hash => ({ blockHash: hash, requireCanonical: true });

export function buildLens(artifact) {
  const creation = artifact?.bytecode?.object;
  const template = artifact?.deployedBytecode?.object;
  need(creation && template && keccak256(creation) === creationHash && keccak256(template) === templateHash,
    "Artefato Lens diverge da compilação revisada.");
  need(JSON.stringify(artifact.abi) === JSON.stringify(marketLensAbi), "ABI Foundry do Lens diverge da congelada para P11.");
  const entries = Object.values(artifact.deployedBytecode.immutableReferences ?? {});
  const offsets = entries[0]?.map(entry => entry.start);
  need(entries.length === 1 && entries[0].every(entry => entry.length === 32) &&
    JSON.stringify(offsets) === JSON.stringify(immutableOffsets), "Referências do único imutável Market divergentes.");
  const data = encodeDeployData({ abi: marketLensAbi, bytecode: creation, args: [market] });
  const constructorData = `0x${data.slice(creation.length)}`;
  const word = padHex(market, { size: 32 });
  need(equalHex(constructorData, word), "Construtor não codifica o Market revisado.");
  const runtime = Buffer.from(template.slice(2), "hex");
  for (const offset of offsets) {
    need(runtime.subarray(offset, offset + 32).every(value => value === 0), "Posição do imutável não está vazia.");
    Buffer.from(word.slice(2), "hex").copy(runtime, offset);
  }
  const expectedRuntime = `0x${runtime.toString("hex")}`;
  return { data, expectedRuntime, evidence: {
    creationBytes: (creation.length - 2) / 2, creationHash, runtimeTemplateHash: templateHash,
    constructorArgs: [market], constructorData, immutableOffsets: offsets, initcodeBytes: (data.length - 2) / 2,
    initcodeHash: keccak256(data), runtimeBytes: runtime.length, runtimeHash: keccak256(expectedRuntime),
    abiHash: keccak256(toHex(JSON.stringify(marketLensAbi))), abiEntries: marketLensAbi.length,
  } };
}

async function checkChain(rpc) {
  need(rpcNumber(await rpc("eth_chainId")) === chainId, "RPC fora da Sepolia 11155111.");
}

async function blockAt(rpc, tag) {
  const block = await rpc("eth_getBlockByNumber", [tag, false]);
  need(block && wordPattern.test(block.hash), "Bloco canônico indisponível.");
  return block;
}

async function canonical(rpc, number, hash) {
  const block = await blockAt(rpc, number);
  need(block.number === number && equalHex(block.hash, hash), "Âncora perdeu canonicidade.");
  return block;
}

async function getter(rpc, to, abi, functionName, hash) {
  const data = encodeFunctionData({ abi, functionName });
  return decodeFunctionResult({ abi, functionName, data: await rpc("eth_call", [{ to, data }, pinned(hash)]) });
}

async function proveMarket(rpc, manifest, head) {
  need(manifest.chainId === String(chainId) && manifest.blockNumber === String(marketHeight) &&
    equalHex(manifest.blockHash, marketBlock) && equalHex(manifest.targets?.Market?.address, market) &&
    equalHex(manifest.targets?.Market?.codeHash, marketRuntime), "Manifesto não identifica o Market revisado.");
  const receipt = await rpc("eth_getTransactionReceipt", [marketTx]);
  need(receipt?.status === "0x1" && receipt.to === null && equalHex(receipt.transactionHash, marketTx) &&
    equalHex(receipt.contractAddress, market) && equalHex(receipt.blockHash, marketBlock) &&
    rpcNumber(receipt.blockNumber) === marketHeight && rpcNumber(head.number) > marketHeight,
  "Market aguarda recibo revisado e duas confirmações.");
  await canonical(rpc, receipt.blockNumber, marketBlock);
  for (const key of ["Market", ...Object.keys(getterBindings)]) {
    const target = manifest.targets[key];
    const code = await rpc("eth_getCode", [target.address, pinned(head.hash)]);
    need(code !== "0x" && equalHex(keccak256(code), target.codeHash), `Runtime de ${key} diverge.`);
    if (key !== "Market") {
      need(equalHex(await getter(rpc, market, marketAbi, getterBindings[key], head.hash), target.address), `Vínculo ${key} diverge.`);
    }
  }
  return { transactionHash: marketTx, blockNumber: String(marketHeight), blockHash: marketBlock, targets: manifest.targets };
}

async function liveNonces(rpc) {
  const nonces = await Promise.all(["latest", "pending"].map(async tag => rpcNumber(await rpc("eth_getTransactionCount", [operator, tag]))));
  need(nonces[0] === nonces[1], "Nonce administrativo pendente diverge.");
  return nonces[0];
}

async function requireEmpty(rpc, address, hash) {
  need(await rpc("eth_getCode", [address, pinned(hash)]) === "0x" &&
    rpcNumber(await rpc("eth_getTransactionCount", [address, pinned(hash)])) === 0n, "Endereço previsto de criação já ocupado.");
}

export async function previewLens(rpc, manifest, artifact, { lastI20Nonce, blockNumber = "latest" }) {
  const lens = buildLens(artifact);
  need(typeof lastI20Nonce === "bigint" && lastI20Nonce >= 0n && lastI20Nonce < (1n << 64n) - 2n,
    "Nonce administrativo do I20 fora do intervalo.");
  const reserved = lastI20Nonce + 1n;
  await checkChain(rpc);
  const head = await blockAt(rpc, blockNumber);
  need(blockNumber === "latest" || head.number === blockNumber, "RPC retornou outra altura.");
  const dependencies = await proveMarket(rpc, manifest, head);
  const nonce = await liveNonces(rpc);
  need(nonce <= reserved && rpcNumber(await rpc("eth_getTransactionCount", [operator, pinned(head.hash)])) === nonce,
    "Nonce mudou ou a sequência administrativa I20 precisa ser revista.");
  const measuredAddress = getContractAddress({ from: operator, nonce });
  const expectedAddress = getContractAddress({ from: operator, nonce: reserved });
  for (const address of new Set([measuredAddress, expectedAddress])) await requireEmpty(rpc, address, head.hash);
  const pending = await rpc("eth_getBlockByNumber", ["pending", false]);
  const baseFee = rpcNumber(head.baseFeePerGas);
  const pendingBase = rpcNumber(pending.baseFeePerGas);
  const fee = 2n * (baseFee > pendingBase ? baseFee : pendingBase) + tip;
  const balance = rpcNumber(await rpc("eth_getBalance", [operator, pinned(head.hash)]));
  const tx = { type: "0x2", from: operator, nonce: toHex(nonce), value: "0x0", data: lens.data,
    maxFeePerGas: toHex(fee), maxPriorityFeePerGas: toHex(tip), accessList: [] };
  await canonical(rpc, head.number, head.hash);
  const estimate = rpcNumber(await rpc("eth_estimateGas", [tx, head.number]));
  const gasLimit = (5n * estimate + 3n) / 4n;
  need(estimate > 0n && gasLimit <= rpcNumber(head.gasLimit) && gasLimit * fee <= balance, "Estimativa com margem supera bloco ou saldo.");
  const execution = await rpc("eth_call", [{ ...tx, gas: toHex(gasLimit) }, pinned(head.hash)]);
  need(equalHex(execution, lens.expectedRuntime), "Runtime da criação isolada diverge dos imutáveis esperados.");
  await canonical(rpc, head.number, head.hash);
  await checkChain(rpc);
  need(await liveNonces(rpc) === nonce, "Nonce mudou durante a leitura.");
  return {
    schemaVersion: "1", status: reserved === nonce ? "REVIEW_ONLY" : "CONDITIONAL_AFTER_I20", chainId: String(chainId),
    from: operator, to: null, value: "0", type: "eip1559", accessList: [], nonce, lastPlannedI20AdminNonce: lastI20Nonce,
    conditionalNonce: reserved, expectedAddress, measuredAddress, snapshot: { number: head.number, hash: head.hash, timestamp: head.timestamp },
    blockGasLimit: rpcNumber(head.gasLimit), baseFee, pendingBase, maxFeePerGas: fee, maxPriorityFeePerGas: tip,
    estimate, marginBps: 2500, gasLimit, debitCapWei: gasLimit * fee, balanceWei: balance, calldata: lens.data,
    artifact: lens.evidence, dependencies,
  };
}

export async function checkLensReceipt(rpc, manifest, artifact, plan, txHash) {
  const lens = buildLens(artifact);
  const nonce = BigInt(plan.nonce);
  const address = getContractAddress({ from: operator, nonce });
  const gasLimit = BigInt(plan.gasLimit);
  const fee = BigInt(plan.maxFeePerGas);
  need(wordPattern.test(txHash) && plan.schemaVersion === "1" && plan.chainId === String(chainId) && plan.status === "REVIEW_ONLY" &&
    plan.nonce === plan.conditionalNonce && nonce === BigInt(plan.lastPlannedI20AdminNonce) + 1n &&
    equalHex(plan.from, operator) && plan.to === null && plan.type === "eip1559" && plan.value === "0" &&
    Array.isArray(plan.accessList) && plan.accessList.length === 0 &&
    equalHex(plan.expectedAddress, address) && equalHex(plan.calldata, lens.data) &&
    equalHex(plan.artifact.runtimeHash, lens.evidence.runtimeHash) && equalHex(plan.artifact.initcodeHash, lens.evidence.initcodeHash) &&
    gasLimit === (5n * BigInt(plan.estimate) + 3n) / 4n && gasLimit > 0n && gasLimit <= BigInt(plan.blockGasLimit) &&
    fee === 2n * (BigInt(plan.baseFee) > BigInt(plan.pendingBase) ? BigInt(plan.baseFee) : BigInt(plan.pendingBase)) + tip &&
    BigInt(plan.maxPriorityFeePerGas) === tip && BigInt(plan.debitCapWei) === gasLimit * fee,
  "Evidence plan precisa ser o candidato final reestimado no nonce escolhido.");
  await checkChain(rpc);
  await canonical(rpc, plan.snapshot.number, plan.snapshot.hash);
  const [head, tx, receipt] = await Promise.all([blockAt(rpc, "latest"), rpc("eth_getTransactionByHash", [txHash]),
    rpc("eth_getTransactionReceipt", [txHash])]);
  need(tx && receipt?.status === "0x1" && equalHex(tx.hash, txHash) && equalHex(receipt.transactionHash, txHash) &&
    tx.to === null && receipt.to === null && tx.type === "0x2" && receipt.type === "0x2" &&
    equalHex(tx.from, operator) && equalHex(receipt.from, operator) && equalHex(receipt.contractAddress, address) &&
    rpcNumber(tx.chainId) === chainId && rpcNumber(tx.nonce) === nonce && rpcNumber(tx.value) === 0n &&
    equalHex(tx.input, lens.data) && Array.isArray(tx.accessList) && tx.accessList.length === 0 &&
    rpcNumber(tx.gas) === gasLimit && rpcNumber(tx.maxFeePerGas) === fee && rpcNumber(tx.maxPriorityFeePerGas) === tip &&
    tx.blockNumber === receipt.blockNumber && equalHex(tx.blockHash, receipt.blockHash) &&
    tx.transactionIndex === receipt.transactionIndex && rpcNumber(head.number) > rpcNumber(receipt.blockNumber) &&
    rpcNumber(receipt.blockNumber) > rpcNumber(plan.snapshot.number), "Recibo, envelope ou confirmações do Lens divergentes.");
  const included = await canonical(rpc, receipt.blockNumber, receipt.blockHash);
  const used = rpcNumber(receipt.gasUsed);
  const price = rpcNumber(receipt.effectiveGasPrice);
  const baseWithTip = rpcNumber(included.baseFeePerGas) + tip;
  need(used > 0n && used <= gasLimit && price === (baseWithTip < fee ? baseWithTip : fee), "Gás ou preço efetivo divergente.");
  const dependencies = await proveMarket(rpc, manifest, head);
  for (const hash of [receipt.blockHash, head.hash]) {
    need(equalHex(await rpc("eth_getCode", [address, pinned(hash)]), lens.expectedRuntime), "Runtime confirmado do Lens diverge.");
    need(equalHex(await getter(rpc, address, marketLensAbi, "market", hash), market), "Getter market() diverge do vínculo previsto.");
  }
  await canonical(rpc, receipt.blockNumber, receipt.blockHash);
  await canonical(rpc, head.number, head.hash);
  await checkChain(rpc);
  return { status: "VERIFIED_DEPLOYMENT", chainId: String(chainId), lens: { address, codeHash: lens.evidence.runtimeHash },
    market, receipt: { transactionHash: txHash, blockNumber: rpcNumber(receipt.blockNumber), blockHash: receipt.blockHash,
      gasUsed: used, effectiveGasPrice: price, costWei: used * price }, dependencies, abiHash: lens.evidence.abiHash };
}

if (import.meta.main) {
  try {
    const [mode, file, ...args] = process.argv.slice(2);
    need(file, "Informe o MarketLens.json revisado.");
    const artifact = JSON.parse(await readFile(file, "utf8"));
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    const rpc = httpRpc(process.env.SEPOLIA_RPC_URL, "check", process.env.SEPOLIA_ARCHIVE_RPC_URL);
    if (mode === "preview") {
      need([1, 2].includes(args.length) && /^(0|[1-9][0-9]*)$/.test(args[0]) &&
        (args.length === 1 || /^0x[1-9a-f][0-9a-f]*$/i.test(args[1])), "Uso: preview <artefato> <último-nonce-I20> [bloco-hex].");
      console.log(stringify(await previewLens(rpc, manifest, artifact, { lastI20Nonce: BigInt(args[0]), blockNumber: args[1] })));
    } else {
      need(mode === "check" && args.length === 3 && wordPattern.test(args[1]), "Uso: check <artefato> <plano> <keccak-do-plano> <tx-hash>.");
      const bytes = await readFile(args[0]);
      need(equalHex(keccak256(bytes), args[1]), "Digest do plano final diverge.");
      console.log(stringify(await checkLensReceipt(rpc, manifest, artifact, JSON.parse(bytes), args[2])));
    }
  } catch (error) {
    const safeRpc = /^RPC (?:principal|arquivo) eth_[a-zA-Z]+ falhou \([a-zA-ZÀ-ÿ0-9 ,]+\)\.$/;
    console.error(error instanceof LensPreflightError || safeRpc.test(error.message) ? error.message : "Leitura Lens recusada. Detalhes do provedor e do host omitidos.");
    process.exitCode = 1;
  }
}

import { open, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  getContractAddress,
  keccak256,
  parseTransaction,
  recoverTransactionAddress,
  toFunctionSelector,
  toHex,
} from "viem";

const chainId = 11155111;
const signer = "0x007fe4921772b7ed32aa28e8edea84f798bb2ec2";
const hashPattern = /^0x[\da-f]{64}$/i;
const hexPattern = /^0x(?:[\da-f]{2})+$/i;
const quantity = /^0x(?:0|[1-9a-f][\da-f]*)$/i;
const scale = toHex(1_000_000n, { size: 32 });
const selector = toFunctionSelector("atomScale()");
const planKeys = [
  "chainId", "signer", "commit", "nonce", "gasEstimate", "gas", "maxFeePerGas",
  "maxPriorityFeePerGas", "maxCostWei", "creationHash", "runtimeHash", "expectedAddress",
];

class ProbeError extends Error {}

function requireThat(condition, message) {
  if (!condition) throw new ProbeError(message);
}

function numberFromHex(value) {
  requireThat(typeof value === "string" && quantity.test(value), "Quantidade RPC inválida.");
  return BigInt(value);
}

function decimal(value) {
  requireThat(typeof value === "string" && /^(0|[1-9]\d*)$/.test(value), "Use inteiros decimais.");
  return BigInt(value);
}

function sameHex(left, right) {
  return typeof left === "string" && typeof right === "string" && left.toLowerCase() === right.toLowerCase();
}

async function checkChain(rpc) {
  requireThat(
    numberFromHex(await rpc("eth_chainId")) === BigInt(chainId),
    "Rede recusada. O chain ID deve ser 11155111.",
  );
}

async function nonces(rpc) {
  const latest = numberFromHex(await rpc("eth_getTransactionCount", [signer, "latest"]));
  const pending = numberFromHex(await rpc("eth_getTransactionCount", [signer, "pending"]));
  requireThat(pending >= latest, "Nonces RPC inconsistentes.");
  return { latest, pending };
}

async function jsonFile(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

async function writeExclusive(file, data) {
  const handle = await open(file, "wx", 0o600);
  try {
    await handle.writeFile(JSON.stringify(data, null, 2) + "\n");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function prepare(rpc, [directory, artifact, commit, gas, maxFee, priority, cap]) {
  requireThat(artifact && /^[\da-f]{40}$/i.test(commit), "Informe o artefato e o SHA completo.");
  const gasLimit = decimal(gas);
  const maxFeePerGas = decimal(maxFee);
  const maxPriorityFeePerGas = decimal(priority);
  const maxCostWei = decimal(cap);
  requireThat(
    gasLimit > 0n && maxFeePerGas > 0n && maxPriorityFeePerGas <= maxFeePerGas &&
      gasLimit * maxFeePerGas <= maxCostWei,
    "Os limites de gás e tarifa excedem o orçamento informado ou são inválidos.",
  );
  const { bytecode, deployedBytecode } = await jsonFile(artifact);
  const data = bytecode?.object;
  const runtime = deployedBytecode?.object;
  requireThat(hexPattern.test(data) && hexPattern.test(runtime), "Bytecodes Foundry inválidos.");
  const { latest, pending } = await nonces(rpc);
  requireThat(latest === pending && latest <= BigInt(Number.MAX_SAFE_INTEGER), "Signer com nonce pendente ou inválido.");
  const estimate = numberFromHex(await rpc("eth_estimateGas", [{
    from: signer, data, value: "0x0", nonce: toHex(latest),
    maxFeePerGas: toHex(maxFeePerGas), maxPriorityFeePerGas: toHex(maxPriorityFeePerGas),
  }, "pending"]));
  requireThat(estimate > 0n && estimate <= gasLimit, "Estimativa do probe excede o limite aprovado.");
  const balance = numberFromHex(await rpc("eth_getBalance", [signer, "pending"]));
  requireThat(balance >= gasLimit * maxFeePerGas, "Saldo Sepolia insuficiente para o teto da transação.");
  const plan = {
    chainId, signer, commit, nonce: latest.toString(), gasEstimate: estimate.toString(),
    gas, maxFeePerGas: maxFee, maxPriorityFeePerGas: priority, maxCostWei: cap,
    creationHash: keccak256(data), runtimeHash: keccak256(runtime),
    expectedAddress: getContractAddress({ from: signer, nonce: latest }),
  };
  await writeExclusive(join(directory, "plan.json"), plan);
  return plan;
}

function validatePlan(plan) {
  requireThat(
    Object.keys(plan).length === planKeys.length && planKeys.every(key => Object.hasOwn(plan, key)) &&
      plan.chainId === chainId && plan.signer === signer && typeof plan.commit === "string" &&
      /^[\da-f]{40}$/i.test(plan.commit) &&
      typeof plan.creationHash === "string" && typeof plan.runtimeHash === "string" &&
      hashPattern.test(plan.creationHash) && hashPattern.test(plan.runtimeHash),
    "Plano S02 inválido.",
  );
  const nonce = decimal(plan.nonce);
  const gas = decimal(plan.gas);
  const estimate = decimal(plan.gasEstimate);
  const maxFee = decimal(plan.maxFeePerGas);
  requireThat(
    nonce <= BigInt(Number.MAX_SAFE_INTEGER) && estimate > 0n && estimate <= gas &&
      maxFee > 0n && decimal(plan.maxPriorityFeePerGas) <= maxFee &&
      gas * maxFee <= decimal(plan.maxCostWei) &&
      sameHex(plan.expectedAddress, getContractAddress({ from: signer, nonce })),
    "Limites ou endereço do plano inválidos.",
  );
  return nonce;
}

async function submit(rpc, plan, nonce, [directory, signedFile]) {
  requireThat(signedFile, "Informe o arquivo assinado localmente pelo proprietário.");
  const serializedTransaction = (await readFile(signedFile, "utf8")).trim();
  requireThat(hexPattern.test(serializedTransaction), "Transação serializada inválida.");
  const tx = parseTransaction(serializedTransaction);
  requireThat(
    tx.type === "eip1559" && tx.chainId === chainId && BigInt(tx.nonce ?? -1) === nonce &&
      !tx.to && (tx.value ?? 0n) === 0n && tx.data && sameHex(keccak256(tx.data), plan.creationHash) &&
      !tx.accessList?.length && tx.gas === decimal(plan.gas) &&
      tx.maxFeePerGas === decimal(plan.maxFeePerGas) &&
      tx.maxPriorityFeePerGas === decimal(plan.maxPriorityFeePerGas) &&
      sameHex(await recoverTransactionAddress({ serializedTransaction }), signer),
    "A assinatura ou os campos da transação divergem do plano Sepolia.",
  );
  const { latest, pending } = await nonces(rpc);
  requireThat(latest === nonce && pending === nonce, "Nonce mudou. Reconcilie antes de qualquer ação.");
  const balance = numberFromHex(await rpc("eth_getBalance", [signer, "pending"]));
  requireThat(balance >= tx.gas * tx.maxFeePerGas, "Saldo insuficiente para transmitir.");
  const intent = { ...plan, hash: keccak256(serializedTransaction), status: "UNKNOWN" };
  await writeExclusive(join(directory, "intent.json"), intent);
  try {
    await checkChain(rpc);
    const hash = await rpc("eth_sendRawTransaction", [serializedTransaction]);
    requireThat(sameHex(hash, intent.hash), "Hash devolvido pelo RPC diverge.");
  } catch {
    return intent;
  }
  return { ...intent, status: "SUBMITTED" };
}

async function reconcile(rpc, plan, nonce, directory) {
  const intent = await jsonFile(join(directory, "intent.json"));
  requireThat(
    typeof intent.hash === "string" && hashPattern.test(intent.hash) &&
      planKeys.every(key => plan[key] === intent[key]),
    "Intento não corresponde ao plano.",
  );
  const states = await nonces(rpc);
  const tx = await rpc("eth_getTransactionByHash", [intent.hash]);
  const receipt = await rpc("eth_getTransactionReceipt", [intent.hash]);
  const evidence = {
    ...plan, hash: intent.hash, latestNonce: states.latest.toString(), pendingNonce: states.pending.toString(),
  };
  if (!receipt) {
    requireThat(!tx || sameHex(tx.hash, intent.hash), "Hash da transação observada diverge.");
    const code = await rpc("eth_getCode", [plan.expectedAddress, "latest"]);
    requireThat(code === "0x" || (typeof code === "string" && hexPattern.test(code)), "Estado de bytecode inválido.");
    const status = tx ? "PENDING" : states.latest > nonce ? "NONCE_CONSUMED_UNKNOWN" :
      states.pending > nonce ? "NONCE_PENDING_UNKNOWN" : "UNKNOWN";
    return { ...evidence, status, latestCodeHash: code === "0x" ? null : keccak256(code) };
  }
  requireThat(
    tx && sameHex(tx.hash, intent.hash) && sameHex(tx.from, signer) && tx.to === null &&
      numberFromHex(tx.nonce) === nonce && numberFromHex(tx.value) === 0n &&
      typeof tx.input === "string" && hexPattern.test(tx.input) &&
      sameHex(keccak256(tx.input), plan.creationHash) &&
      sameHex(receipt.transactionHash, intent.hash) && sameHex(receipt.from, signer) &&
      receipt.to === null && sameHex(tx.blockHash, receipt.blockHash) &&
      tx.blockNumber === receipt.blockNumber && typeof receipt.blockHash === "string" &&
      hashPattern.test(receipt.blockHash),
    "Transação ou recibo divergente.",
  );
  const block = numberFromHex(receipt.blockNumber);
  const latest = numberFromHex(await rpc("eth_blockNumber"));
  const observed = {
    ...evidence, blockNumber: block.toString(), blockHash: receipt.blockHash,
    receiptStatus: numberFromHex(receipt.status).toString(),
    gasUsed: numberFromHex(receipt.gasUsed).toString(),
    effectiveGasPrice: numberFromHex(receipt.effectiveGasPrice).toString(),
  };
  if (latest <= block) return { ...observed, status: "AWAITING_CONFIRMATIONS" };
  const blockAtHeight = () => rpc("eth_getBlockByNumber", [receipt.blockNumber, false]);
  if (!sameHex((await blockAtHeight())?.hash, receipt.blockHash)) return { ...observed, status: "REORG_UNKNOWN" };
  if (observed.receiptStatus === "0") return { ...observed, status: "REVERTED" };
  requireThat(
    observed.receiptStatus === "1" && sameHex(receipt.contractAddress, plan.expectedAddress),
    "Recibo sem contrato no endereço esperado.",
  );
  const code = await rpc("eth_getCode", [plan.expectedAddress, receipt.blockNumber]);
  requireThat(typeof code === "string" && hexPattern.test(code), "Bytecode vazio ou inválido no bloco do recibo.");
  requireThat(sameHex(keccak256(code), plan.runtimeHash), "Bytecode difere do artefato Foundry.");
  const result = await rpc("eth_call", [{ to: plan.expectedAddress, data: selector }, receipt.blockNumber]);
  requireThat(sameHex(result, scale), "atomScale diverge de 1000000 no bloco do recibo.");
  if (!sameHex((await blockAtHeight())?.hash, receipt.blockHash)) return { ...observed, status: "REORG_UNKNOWN" };
  return {
    ...observed, status: "CONFIRMED", network: "sepolia", address: plan.expectedAddress,
    atomScale: "1000000", confirmations: (latest - block + 1n).toString(),
  };
}

export async function run(rpc, [mode, directory, ...args]) {
  requireThat(
    Boolean(directory) && ((mode === "prepare" && args.length === 6) ||
      (mode === "submit" && args.length === 1) || (mode === "check" && args.length === 0)),
    "Uso: prepare <diretório> <artefato> <commit> <gas> <maxFeeWei> <priorityWei> <capWei> | submit <diretório> <arquivo-assinado> | check <diretório>",
  );
  await checkChain(rpc);
  if (mode === "prepare") return prepare(rpc, [directory, ...args]);
  const plan = await jsonFile(join(directory, "plan.json"));
  const nonce = validatePlan(plan);
  if (mode === "submit") return submit(rpc, plan, nonce, [directory, ...args]);
  return reconcile(rpc, plan, nonce, directory);
}

function httpRpc(endpoint) {
  const url = new URL(endpoint);
  requireThat(url.protocol === "https:" && !url.username && !url.password, "Configure um RPC HTTPS autorizado.");
  return async (method, params = []) => {
    try {
      const response = await fetch(url, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(12_000),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const body = await response.json();
      if (!response.ok || body.jsonrpc !== "2.0" || body.id !== 1 || body.error || !("result" in body)) {
        throw new Error();
      }
      return body.result;
    } catch {
      throw new ProbeError(`RPC ${method} falhou. Detalhes do provedor omitidos.`);
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await run(httpRpc(process.env.SEPOLIA_RPC_URL), process.argv.slice(2));
    console.log(JSON.stringify(result));
    if (result.status && !["CONFIRMED", "SUBMITTED"].includes(result.status)) process.exitCode = 2;
  } catch (error) {
    console.error(error instanceof ProbeError ? error.message :
      error.code === "EEXIST" ? "Evidência já existe. Preserve o diretório e reconcilie." :
        "S02 falhou ao ler, validar ou gravar dados locais. Detalhes omitidos.");
    process.exitCode = 1;
  }
}

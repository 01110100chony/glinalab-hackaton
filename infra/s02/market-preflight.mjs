import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  decodeFunctionResult, encodeAbiParameters, encodeDeployData, encodeFunctionData, getContractAddress,
  isAddress, keccak256, padHex, parseAbi, parseAbiParameters, toHex,
} from "viem";

const chainId = 11155111n;
const hashPattern = /^0x[0-9a-f]{64}$/i;
const codePattern = /^0x(?:[0-9a-f]{2})+$/i;
const quantityPattern = /^0x(?:0|[1-9a-f][0-9a-f]*)$/i;
const zeroAddress = toHex(0, { size: 20 });
const zeroHash = toHex(0, { size: 32 });
const creationSha256 = "418f4ba134d6f5d41fdc7a6d7703fe3a8812d909273d4a278be29cac5189c1db";
const templateSha256 = "26200de4ffd29b3abc5849b86e8229d59d35fd78b04aca93391e7be6d76538b2";
const getterAbi = parseAbi([
  "function asset() view returns (uint8)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function eligibilityRegistry() view returns (address)",
  "function policyRegistry() view returns (address)",
  "function activePolicy() view returns ((bytes32 configHash, uint64 activationEpoch))",
  "function walletState(address) view returns ((bytes32 groupId, bool suspended, uint64 epoch))",
  "function groupState(bytes32) view returns ((bool approved, uint8 jurisdiction, uint64 validUntil, uint64 epoch))",
]);
const constructorAbi = parseAbi([
  "constructor(address base, address quote, address treasury, (bytes32 id, uint256 rateMicros, uint64 observedAt) referenceQuote, (uint64 version, uint64 cycleStartsAt, uint64 cycleDurationSeconds, uint16 spreadBps, uint16 earlyPenaltyBps) economics)",
]);
const economicsAbi = parseAbiParameters("bytes32, (uint64, uint64, uint64, uint16, uint16)");
// PUSH32 data offsets cross-checked against the frozen artifact's getters and immutableReferences.
const positions = [
  [1025, 7456, 10797], [845], [1135, 7562, 7617, 7681, 10558, 10611, 10661, 10875, 11992],
  [986, 12087], [659, 12046], [717, 7510, 10837], [1174, 2954, 3514], [560, 3010, 3561],
  [908, 3198, 6626, 6741], [1064, 3073, 5153, 5335, 6855, 7074], [497, 1377, 10052, 11730],
  [947, 3625], [599, 3663], [1315, 3701],
];
const methods = new Set([
  "eth_chainId", "eth_getBlockByNumber", "eth_getTransactionReceipt", "eth_getTransactionCount", "eth_getBalance",
  "eth_getCode", "eth_call", "eth_estimateGas",
]);

export class MarketPreflightError extends Error {}

function need(condition, message) {
  if (!condition) throw new MarketPreflightError(message);
}

function same(a, b) {
  return typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
}

function address(value) {
  need(typeof value === "string" && isAddress(value) && !same(value, zeroAddress), "Endereço público inválido.");
  return value;
}

function hash(value) {
  need(typeof value === "string" && hashPattern.test(value) && !same(value, zeroHash), "Hash obrigatório inválido.");
  return value;
}

function uint(value, size = 256) {
  need(typeof value === "string" && /^(0|[1-9][0-9]{0,77})$/.test(value), "Use string decimal sem sinal.");
  const number = BigInt(value);
  need(number < (1n << BigInt(size)), "Inteiro fora da largura ABI.");
  return number;
}

function quantity(value) {
  need(typeof value === "string" && quantityPattern.test(value), "Quantidade RPC inválida.");
  return BigInt(value);
}

function sha(code) {
  need(typeof code === "string" && codePattern.test(code), "Bytecode ausente ou inválido.");
  return createHash("sha256").update(Buffer.from(code.slice(2), "hex")).digest("hex");
}

function reviewInputs(evidence, args, artifact) {
  const seed = evidence.seedEvidence ?? evidence;
  need(seed.chainId === Number(chainId) && Array.isArray(seed.assets) && seed.assets.length === 2,
    "Use evidência Sepolia dos dois tokens confirmados.");
  const tokens = ["EURf", "USDf"].map(symbol => {
    const token = seed.assets.find(entry => entry.asset === symbol);
    need(token, "Evidência do token ausente.");
    return { symbol, address: address(token.address), transactionHash: hash(token.transactionHash),
      blockHash: hash(token.blockHash), blockNumber: uint(token.blockNumber), runtimeHash: hash(token.runtimeHash) };
  });
  need(!same(tokens[0].address, tokens[1].address) && !same(tokens[0].transactionHash, tokens[1].transactionHash),
    "Os tokens devem ter criações distintas.");
  const registries = [address(seed.eligibilityRegistry), address(seed.policyRegistry)];
  need(!same(...registries), "Registries precisam ser distintos.");
  const ref = { configHash: hash(seed.policyRef.configHash), activationEpoch: uint(seed.policyRef.activationEpoch, 64) };
  const registryRuntimeHashes = [hash(seed.registryRuntimeHashes.eligibility), hash(seed.registryRuntimeHashes.policy)];
  const operator = address(args.operator);
  const treasury = address(args.treasury);
  const gasCap = uint(args.gasCap);
  const fee = uint(args.maxFeePerGas);
  const priority = uint(args.maxPriorityFeePerGas);
  const budget = uint(args.budgetWei);
  need(gasCap > 0n && gasCap <= 4294967295n && fee > 0n && fee >= priority && budget > 0n,
    "Limites ou taxas inválidos.");
  const [eur, usd] = tokens.map(token => token.address);
  return {
    tokens, registries, registryRuntimeHashes, ref, operator, treasury, gasCap, fee, priority, budget,
    ...buildMarketCreation(artifact, [eur, usd], registries, treasury, args.reference, args.economics),
  };
}

export function buildMarketCreation(artifact, [eur, usd], registries, treasury, reference, economics) {
  const quote = [hash(reference.id), uint(reference.rateMicros), uint(reference.observedAt, 64)];
  const config = [uint(economics.version, 64), uint(economics.cycleStartsAt, 64),
    uint(economics.cycleDurationSeconds, 64), uint(economics.spreadBps, 16), uint(economics.earlyPenaltyBps, 16)];
  const end = config[1] + config[2];
  need(quote[1] > 0n && quote[2] > 0n && config[0] > 0n && config[2] > 0n &&
    end < (1n << 64n) && config[3] + config[4] < 10_000n, "Referência ou economia fora dos limites do construtor.");
  const creation = artifact.bytecode.object;
  const template = artifact.deployedBytecode.object;
  need(sha(creation) === creationSha256 && sha(template) === templateSha256, "Use o artefato Market congelado de C21.");
  const data = encodeDeployData({ abi: constructorAbi, bytecode: creation, args: [eur, usd, treasury, quote, config] });
  const domain = keccak256(toHex("LapLlace.MarketEconomics.v1"));
  const economicsHash = keccak256(encodeAbiParameters(economicsAbi, [domain, config]));
  const immutableValues = [toHex(config[0]), toHex(config[1]), toHex(end), toHex(config[3]), toHex(config[4]), economicsHash,
    eur, usd, treasury, ...registries, quote[0], toHex(quote[1]), toHex(quote[2])];
  const runtime = Buffer.from(template.slice(2), "hex");
  for (const [i, offsets] of positions.entries()) {
    const word = Buffer.from(padHex(immutableValues[i], { size: 32 }).slice(2), "hex");
    for (const offset of offsets) word.copy(runtime, offset);
  }
  const expectedRuntime = `0x${runtime.toString("hex")}`;
  return { quote, economicsHash, data, expectedRuntime };
}

export async function preflightMarket(rpc, evidence, args, artifact) {
  const plan = reviewInputs(evidence, args, artifact);
  const { tokens, registries, registryRuntimeHashes, operator, treasury, gasCap, fee, priority, budget } = plan;
  const call = async (to, functionName, block, args = []) => {
    const data = encodeFunctionData({ abi: getterAbi, functionName, args });
    return decodeFunctionResult({
      abi: getterAbi, functionName, data: await rpc("eth_call", [{ to, data }, block]),
    });
  };
  const blockAt = (tag) => rpc("eth_getBlockByNumber", [tag, false]);
  const checkChain = async () => need(quantity(await rpc("eth_chainId")) === chainId, "RPC precisa estar na Sepolia.");
  const checkCanonical = async (number, expected) => {
    const block = await blockAt(number);
    need(block && quantity(block.number) === quantity(number) && same(block.hash, expected), "Bloco reorg ou indisponível.");
  };
  const readNonces = async () => {
    const [latest, pending] = await Promise.all(["latest", "pending"].map(tag => rpc("eth_getTransactionCount", [operator, tag])));
    need(quantity(latest) === quantity(pending), "Nonce pendente diverge.");
    return quantity(latest);
  };
  const checkRuntime = async (target, block, expected) => {
    const code = await rpc("eth_getCode", [target, block]);
    need(typeof code === "string" && codePattern.test(code) && same(keccak256(code), expected),
      "Runtime confirmado do token ou registry diverge.");
  };
  await checkChain();
  const head = await blockAt("latest");
  const height = quantity(head?.number);
  const block = { blockHash: hash(head.hash), requireCanonical: true };
  const timestamp = quantity(head.timestamp);
  need(plan.quote[2] <= timestamp && gasCap <= quantity(head.gasLimit), "Referência futura ou teto acima do limite do bloco.");

  // Reopen both real creation receipts and compare dependency identity at the receipt and estimate blocks.
  for (const [i, token] of tokens.entries()) {
    const receipt = await rpc("eth_getTransactionReceipt", [token.transactionHash]);
    need(receipt && receipt.status === "0x1" && receipt.to === null &&
      same(receipt.transactionHash, token.transactionHash) && same(receipt.contractAddress, token.address) &&
      same(receipt.blockHash, token.blockHash) && quantity(receipt.blockNumber) === token.blockNumber &&
      height > token.blockNumber, "A criação de cada token precisa de recibo canônico e duas confirmações.");
    await checkCanonical(receipt.blockNumber, receipt.blockHash);
    await checkRuntime(token.address, { blockHash: receipt.blockHash, requireCanonical: true }, token.runtimeHash);
    await checkRuntime(token.address, block, token.runtimeHash);
    const [asset, decimals, symbol, eligibility, policy] = await Promise.all([
      call(token.address, "asset", block), call(token.address, "decimals", block), call(token.address, "symbol", block),
      call(token.address, "eligibilityRegistry", block), call(token.address, "policyRegistry", block),
    ]);
    need(asset === i && decimals === 6 && symbol === token.symbol && same(eligibility, registries[0]) &&
      same(policy, registries[1]), "Par ERC-20 ou bindings dos tokens divergentes.");
  }
  await Promise.all(registries.map((registry, i) => checkRuntime(registry, block, registryRuntimeHashes[i])));
  const observed = await call(registries[1], "activePolicy", block);
  need(same(observed.configHash, plan.ref.configHash) && observed.activationEpoch === plan.ref.activationEpoch,
    "Referência da política ativa diverge.");
  const wallet = await call(registries[0], "walletState", block, [treasury]);
  need(!same(wallet.groupId, zeroHash) && wallet.epoch > 0n && !wallet.suspended, "Tesouraria precisa estar vinculada e ativa.");
  const group = await call(registries[0], "groupState", block, [wallet.groupId]);
  need(group.approved && group.jurisdiction > 0 && group.jurisdiction <= 3 && group.epoch > 0n &&
    group.validUntil > timestamp, "Grupo da tesouraria inelegível no bloco de revisão.");

  const nonce = await readNonces();
  const atBlock = await rpc("eth_getTransactionCount", [operator, block]);
  need(quantity(atBlock) === nonce, "Nonce do snapshot diverge de latest/pending.");
  const predicted = getContractAddress({ from: operator, nonce });
  need(await rpc("eth_getCode", [predicted, block]) === "0x" &&
    quantity(await rpc("eth_getTransactionCount", [predicted, block])) === 0n, "Endereço CREATE já ocupado.");
  const pending = await blockAt("pending");
  const baseFee = quantity(head.baseFeePerGas);
  const pendingBaseFee = quantity(pending?.baseFeePerGas);
  need(fee >= baseFee + priority && fee >= pendingBaseFee + priority, "Base fee e prioridade excedem a max fee.");
  const tx = {
    from: operator, nonce: toHex(nonce), type: "0x2", value: "0x0", data: plan.data,
    gas: toHex(gasCap), maxFeePerGas: toHex(fee), maxPriorityFeePerGas: toHex(priority), accessList: [],
  };
  // eth_estimateGas takes the block height, bounded by canonical hash checks. Both creation calls are isolated.
  await checkCanonical(head.number, head.hash);
  const estimate = quantity(await rpc("eth_estimateGas", [tx, head.number]));
  const suggestedGas = (5n * estimate + 3n) / 4n;
  const maxCostWei = suggestedGas * fee;
  const balance = quantity(await rpc("eth_getBalance", [operator, block]));
  need(estimate > 0n && suggestedGas <= gasCap && gasCap * fee <= balance && maxCostWei <= budget,
    "Estimativa com margem, saldo ou orçamento incompatível.");
  const runtime = await rpc("eth_call", [tx, block]);
  need(same(runtime, plan.expectedRuntime), "Runtime simulado do Market difere da criação revisada.");
  await checkCanonical(head.number, head.hash);
  await checkChain();
  need(await readNonces() === nonce, "Nonce mudou durante o preflight.");
  return {
    status: "REVIEW_ONLY", chainId: chainId.toString(), blockNumber: height.toString(), blockHash: head.hash,
    blockTimestamp: timestamp.toString(), blockGasLimit: quantity(head.gasLimit).toString(),
    tokenReceipts: Object.fromEntries(tokens.map(token => [token.symbol, token.transactionHash])),
    tokens: Object.fromEntries(tokens.map(token => [token.symbol, token.address])),
    eligibilityRegistry: registries[0], policyRegistry: registries[1], economicsHash: plan.economicsHash,
    treasury, treasuryGroupId: wallet.groupId, policyRef: { configHash: observed.configHash, activationEpoch: observed.activationEpoch.toString() },
    operator, predictedAddress: predicted, nonce: nonce.toString(), value: "0", transactionType: "eip1559",
    calldata: plan.data, initcodeBytes: (plan.data.length - 2) / 2, initcodeSha256: sha(plan.data),
    runtimeBytes: (runtime.length - 2) / 2, runtimeSha256: sha(runtime), runtimeKeccak256: keccak256(runtime),
    estimate: estimate.toString(), suggestedGasLimit: suggestedGas.toString(), gasCap: gasCap.toString(),
    balanceWei: balance.toString(), baseFeePerGas: baseFee.toString(), pendingBaseFeePerGas: pendingBaseFee.toString(),
    maxFeePerGas: fee.toString(), maxPriorityFeePerGas: priority.toString(), maxCostWei: maxCostWei.toString(),
  };
}

export function readOnlyRpc(endpoint, request = fetch) {
  const url = new URL(endpoint);
  need(url.protocol === "https:" && !url.username && !url.password, "Use RPC HTTPS aprovado.");
  return async (method, params = []) => {
    need(methods.has(method) && params.length <= 2, "Método ou parâmetros fora do preflight somente leitura.");
    try {
      const response = await request(url, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const body = await response.json();
      if (response.ok && body.jsonrpc === "2.0" && body.id === 1 && !body.error && Object.hasOwn(body, "result")) {
        return body.result;
      }
    } catch {
      // Keep endpoint and request details out of logs.
    }
    throw new Error(`RPC ${method} indisponível ou rejeitou a leitura.`);
  };
}

if (import.meta.main) {
  try {
    const files = process.argv.slice(2);
    need(files.length === 3, "Uso: market-preflight.mjs <evidência-G1.json> <args-G2.json> <Market.json-congelado>");
    const [evidence, args, artifact] = await Promise.all(files.map(async file => JSON.parse(await readFile(file, "utf8"))));
    const result = await preflightMarket(readOnlyRpc(process.env.SEPOLIA_RPC_URL), evidence, args, artifact);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

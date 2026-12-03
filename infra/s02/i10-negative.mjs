import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { decodeErrorResult, decodeEventLog, decodeFunctionResult, encodeEventTopics, encodeFunctionData,
  keccak256, parseAbi, toHex } from "viem";
import { equalHex, rpcNumber } from "./g1-register-groups.mjs";

const admin = "0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2";
const approved = "0xDD569136a924783E48558DE87D64e6E68a4730fc";
const notApproved = "0x15DBeed8cc4197da6EbfEE834C7dFf0897FD1D62";
const manifestHash = "dec2b412cd963c6cb3ce899f652370c396b6c548028f1059d7bbbce7d403adae";
const policyV1 = "0xdc6509b79596ca0f1b8e8f6a73b51bf6b13cae3d19c7575a285ff0f0574c88f7";
const chainId = 11155111n;
const amount = 30000000n;
const funding = 296976000000000n;
const mask = 2n;
const tip = 100000000n;
const allowedRuntimeFee = 1000000000n;
const simulationGas = 500000n;
const abi = parseAbi([
  "event WalletLinked(address indexed wallet, bytes32 indexed groupId)",
  "function walletState(address) view returns ((bytes32 groupId, bool suspended, uint64 epoch))",
  "function groupState(bytes32) view returns ((bool approved, uint8 jurisdiction, uint64 validUntil, uint64 epoch))",
  "function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)",
  "function previewTransfer(address,address,uint256) view returns ((uint256 failureMask,uint64 availableAt,uint256 maxIncomingAtoms,bytes32 configHash,uint64 activationEpoch,uint8 primaryFailure))",
  "error TransferRestricted(uint8 primaryFailure,uint256 failureMask,uint64 availableAt,uint256 maxIncomingAtoms)",
]);

function need(condition, message) {
  if (!condition) throw new Error(message);
}

export function planNegativeBudget({ balance, estimate, allowedEstimate, baseFee, pendingBaseFee }) {
  const withMargin = (gas) => (gas * 5n + 3n) / 4n;
  const gasLimit = withMargin(estimate);
  const allowedGasLimit = withMargin(allowedEstimate);
  const maxFee = 2n * (baseFee > pendingBaseFee ? baseFee : pendingBaseFee) + tip;
  const maxCost = gasLimit * maxFee;
  const allowedReserveFee = maxFee > allowedRuntimeFee ? maxFee : allowedRuntimeFee;
  const allowedReserve = allowedGasLimit * allowedReserveFee;
  return { gasLimit, allowedGasLimit, maxFee, maxCost, allowedReserveFee, allowedReserve, totalReserve: maxCost + allowedReserve,
    canFundBoth: balance >= maxCost + allowedReserve };
}

export function verifySimulatedTransfer(response, head, decision, expectedMask) {
  need(Array.isArray(response) && response.length === 1 && response[0].calls?.length === 1 &&
    equalHex(response[0].parentHash, head.hash) && rpcNumber(response[0].number) === rpcNumber(head.number) + 1n,
  "Simulação precisa conter uma chamada no sucessor do snapshot.");
  const [call] = response[0].calls;
  const gasUsed = rpcNumber(call.gasUsed);
  need(gasUsed > 0n && gasUsed < simulationGas, "Simulação sem medição de gás utilizável.");
  if (expectedMask === mask) {
    const data = call.returnData === "0x" ? call.error?.data : call.returnData;
    need(call.status === "0x0" && Array.isArray(call.logs) && call.logs.length === 0 && /^0x[0-9a-f]{264}$/i.test(data),
      "Execução não retornou o revert ABI esperado.");
    const error = decodeErrorResult({ abi, data });
    need(error.errorName === "TransferRestricted" && error.args[0] === 3 && error.args[1] === mask &&
      error.args[2] === decision.availableAt && error.args[3] === decision.maxIncomingAtoms, "Revert diverge da decisão da política.");
    return { gasUsed, status: call.status, returnData: data };
  }
  need(call.status === "0x1" && decodeFunctionResult({ abi, functionName: "transfer", data: call.returnData }) === true,
    "A transferência de controle não passou.");
  return { gasUsed, status: call.status, returnData: call.returnData };
}

export function approvedRpc(endpoint, request = fetch) {
  const url = new URL(endpoint);
  need(url.protocol === "https:" && !url.username && !url.password, "Use um RPC HTTPS público aprovado.");
  const methods = new Set(["eth_chainId", "eth_getBlockByNumber", "eth_getTransactionReceipt", "eth_getLogs", "eth_getCode",
    "eth_call", "eth_getBalance", "eth_getTransactionCount", "eth_simulateV1"]);
  return async (method, params = []) => {
    need(methods.has(method) && params.length <= 2, "Método fora da leitura isolada.");
    try {
      const response = await request(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(18000),
        headers: { "content-type": "application/json" }, body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }) });
      const body = await response.json();
      if (response.ok && body.id === 1 && body.jsonrpc === "2.0" && !body.error && Object.hasOwn(body, "result")) return body.result;
    } catch {
      // Do not log endpoint details.
    }
    throw new Error(`RPC ${method} indisponível ou rejeitou a leitura.`);
  };
}

export async function proveNegative(rpc, manifest) {
  async function checkChain() {
    need(rpcNumber(await rpc("eth_chainId")) === chainId, "RPC fora da Sepolia.");
  }
  await checkChain();
  const { targets } = manifest.instances[0];
  const eur = targets.EURf.address;
  const registry = targets.eligibilityRegistry.address;
  const snapshot = toHex(BigInt(manifest.blockNumber));
  const seed = await rpc("eth_getBlockByNumber", [snapshot, true]);
  need(manifest.chainId === String(chainId) && seed?.number === snapshot && equalHex(seed.hash, manifest.blockHash), "Seed fora da cadeia canônica.");
  const fundingTx = seed.transactions.find(tx => equalHex(tx.from, admin) && tx.nonce === "0x18" &&
    tx.to && rpcNumber(tx.value) === funding && tx.input === "0x");
  need(fundingTx, "Funding dedicado ausente no bloco do manifesto.");
  const { to: sender } = fundingTx;
  const receipt = await rpc("eth_getTransactionReceipt", [fundingTx.hash]);
  need(receipt?.status === "0x1" && equalHex(receipt.transactionHash, fundingTx.hash) && equalHex(receipt.blockHash, seed.hash) &&
    equalHex(receipt.from, admin) && equalHex(receipt.to, sender) && receipt.blockNumber === snapshot, "Recibo de funding divergente.");

  const head = await rpc("eth_getBlockByNumber", ["latest", false]);
  const block = { blockHash: head.hash, requireCanonical: true };
  need(rpcNumber(head.number) > rpcNumber(snapshot), "Funding aguarda duas confirmações.");
  const read = async (to, functionName, args) => decodeFunctionResult({ abi, functionName, data: await rpc("eth_call", [
    { to, data: encodeFunctionData({ abi, functionName, args }) }, block,
  ]) });
  const [code, usdCode, registryCode, logs, balance, latest, pending, atBlock, pendingBlock, amountAvailable] = await Promise.all([
    rpc("eth_getCode", [eur, block]), rpc("eth_getCode", [targets.USDf.address, block]), rpc("eth_getCode", [registry, block]), rpc("eth_getLogs", [{
      address: registry, fromBlock: toHex(BigInt(manifest.blockNumber) - 500n), toBlock: snapshot,
      topics: encodeEventTopics({ abi, eventName: "WalletLinked" }),
    }]), rpc("eth_getBalance", [sender, block]), rpc("eth_getTransactionCount", [sender, "latest"]),
    rpc("eth_getTransactionCount", [sender, "pending"]), rpc("eth_getTransactionCount", [sender, block]),
    rpc("eth_getBlockByNumber", ["pending", false]), read(eur, "balanceOf", [sender]),
  ]);
  need(equalHex(keccak256(code), targets.EURf.codeHash) && equalHex(keccak256(usdCode), targets.USDf.codeHash) &&
    equalHex(keccak256(registryCode), targets.eligibilityRegistry.codeHash), "Runtime de moeda ou Registry diverge do manifesto.");
  need(latest === pending && latest === atBlock && amountAvailable >= amount && !equalHex(sender, admin),
    "Nonce ou saldo EURf do sender dedicado diverge.");
  const wallets = await Promise.all(logs.map(async log => {
    need(!log.removed && equalHex(log.address, registry), "Evento de vínculo inválido.");
    const { args: { wallet, groupId } } = decodeEventLog({ abi, eventName: "WalletLinked", topics: log.topics, data: log.data });
    const [state, group, atoms] = await Promise.all([
      read(registry, "walletState", [wallet]), read(registry, "groupState", [groupId]), read(eur, "balanceOf", [wallet]),
    ]);
    need(equalHex(state.groupId, groupId) && state.epoch > 0n && !state.suspended, "Vínculo do seed mudou.");
    return { wallet, groupId, group, atoms };
  }));
  const denied = wallets.find(({ wallet }) => equalHex(wallet, notApproved));
  const allowed = wallets.find(({ wallet }) => equalHex(wallet, approved));
  need(wallets.length === 8 && new Set(wallets.map(({ wallet }) => wallet.toLowerCase())).size === 8 &&
    wallets.some(({ wallet }) => equalHex(wallet, sender)) && denied?.group.approved === false &&
    denied.group.jurisdiction === 1 && denied.group.epoch === 2n && allowed?.group.approved === true &&
    allowed.group.jurisdiction === 2 && allowed.group.epoch === 2n && !equalHex(allowed.groupId, denied.groupId) &&
    ![approved, notApproved].some(wallet => equalHex(wallet, sender) || equalHex(wallet, admin)),
  "Os papéis not-approved e approved do G1 não correspondem aos vínculos esperados.");
  const baseFee = rpcNumber(head.baseFeePerGas);
  const pendingBaseFee = rpcNumber(pendingBlock?.baseFeePerGas);
  const simFee = planNegativeBudget({ balance: 0n, estimate: 0n, allowedEstimate: 0n, baseFee, pendingBaseFee }).maxFee;
  need(rpcNumber(balance) >= simulationGas * simFee, "Saldo insuficiente para o teto da simulação validada.");

  const simulate = async ({ wallet }, expectedMask) => {
    const decision = await read(eur, "previewTransfer", [sender, wallet, amount]);
    need(decision.failureMask === expectedMask && decision.primaryFailure === (expectedMask === mask ? 3 : 0) &&
      equalHex(decision.configHash, policyV1) && decision.activationEpoch === 1n,
      "A decisão de preview diverge do cenário I10.");
    const data = encodeFunctionData({ abi, functionName: "transfer", args: [wallet, amount] });
    const tx = { from: sender, to: eur, value: "0x0", nonce: latest, gas: toHex(simulationGas),
      maxFeePerGas: toHex(simFee), maxPriorityFeePerGas: toHex(tip), data };
    const response = await rpc("eth_simulateV1", [{ validation: true, traceTransfers: false,
      blockStateCalls: [{ calls: [tx] }] }, head.number]);
    return { recipient: wallet, calldata: data, ...verifySimulatedTransfer(response, head, decision, expectedMask), decision };
  };
  const [negative, positive] = await Promise.all([simulate(denied, mask), simulate(allowed, 0n)]);
  const budget = planNegativeBudget({ balance: rpcNumber(balance), estimate: negative.gasUsed,
    allowedEstimate: positive.gasUsed, baseFee, pendingBaseFee });
  const controls = await Promise.all(wallets.map(async ({ wallet, groupId, atoms, group }) => {
    const [usdAtoms, nativeWei] = await Promise.all([
      read(targets.USDf.address, "balanceOf", [wallet]), rpc("eth_getBalance", [wallet, block]),
    ]);
    return { wallet, groupId, eurAtoms: atoms, usdAtoms, nativeWei: rpcNumber(nativeWei), ...group };
  }));
  const [again, canonical, againLatest, againPending] = await Promise.all([
    rpc("eth_getBlockByNumber", [snapshot, false]), rpc("eth_getBlockByNumber", [head.number, false]),
    rpc("eth_getTransactionCount", [sender, "latest"]), rpc("eth_getTransactionCount", [sender, "pending"]),
  ]);
  await checkChain();
  need(equalHex(again?.hash, seed.hash) && equalHex(canonical?.hash, head.hash) && latest === againLatest && latest === againPending,
    "Reorg ou alteração de nonce durante a leitura.");
  return { status: budget.canFundBoth ? "REVIEW_ONLY" : "BLOCKED_FUNDING", chainId, blockNumber: rpcNumber(head.number), blockHash: head.hash,
    sender, token: eur, registry, fundingTxHash: fundingTx.hash, nonce: rpcNumber(latest), amount, value: 0n, type: "eip1559",
    balanceWei: rpcNumber(balance), baseFee, pendingBaseFee, tip, negative, positive, budget,
    wallets: controls };
}

if (import.meta.main) {
  try {
    need(process.argv.length === 3, "Uso: i10-negative.mjs <manifesto-G1.json>");
    const bytes = await readFile(process.argv[2]);
    need(createHash("sha256").update(bytes).digest("hex") === manifestHash, "Manifesto G1 difere do congelado.");
    const result = await proveNegative(approvedRpc(process.env.SEPOLIA_RPC_URL), JSON.parse(bytes));
    console.log(JSON.stringify(result, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { custom, decodeFunctionResult, encodeFunctionData, keccak256, toHex } from "viem";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";
import { parseG1Json, verifyG1Manifest } from "../../packages/server/src/session/verify-g1-manifest.ts";
import { chainId, hash32, json, need, readPlanInputs, uint, writeHost } from "./pool-planner.mjs";
import { httpRpc } from "./g1-register-groups.mjs";

const methods = new Map([
  ["eth_chainId", 0], ["eth_getBlockByNumber", 2], ["eth_getTransactionReceipt", 1],
  ["eth_getTransactionByHash", 1], ["eth_getCode", 2], ["eth_getBalance", 2], ["eth_call", 2], ["eth_getTransactionCount", 2],
]);
const quantityPattern = /^0x(?:0|[1-9a-f][0-9a-f]*)$/i;
const codePattern = /^0x(?:[0-9a-f]{2})+$/i;

function quantity(value) {
  need(typeof value === "string" && quantityPattern.test(value), "Quantidade RPC inválida.");
  return BigInt(value);
}

function same(left, right) {
  return typeof left === "string" && typeof right === "string" && left.toLowerCase() === right.toLowerCase();
}

function verifyKeys(object, keys) {
  need(object && typeof object === "object" && !Array.isArray(object) && Object.keys(object).length === keys.length &&
    keys.every(key => Object.hasOwn(object, key)), "Campos da evidência divergentes do plano.");
}

async function verifyReceipt(rpc, operation, txHash, height, expectedHash) {
  const [tx, receipt] = await Promise.all([
    rpc("eth_getTransactionByHash", [txHash]),
    rpc("eth_getTransactionReceipt", [txHash]),
  ]);
  const matchTo = value => operation.to === null ? value === null : same(value, operation.to);
  need(tx && receipt && same(tx.hash, txHash) && same(receipt.transactionHash, txHash) &&
    same(tx.from, operation.from) && same(receipt.from, operation.from) && matchTo(tx.to) && matchTo(receipt.to) &&
    tx.type === "0x2" && receipt.type === "0x2" && quantity(tx.chainId) === BigInt(chainId) &&
    quantity(tx.nonce) === operation.nonce && quantity(tx.value) === operation.value && same(tx.input, operation.data) &&
    Array.isArray(tx.accessList) && tx.accessList.length === 0 &&
    quantity(tx.gas) > 0n && quantity(tx.gas) <= operation.gas &&
    quantity(tx.maxFeePerGas) <= operation.maxFeePerGas && quantity(tx.maxPriorityFeePerGas) <= operation.maxPriorityFeePerGas &&
    quantity(receipt.gasUsed) > 0n && quantity(receipt.gasUsed) <= quantity(tx.gas) &&
    quantity(receipt.effectiveGasPrice) <= quantity(tx.maxFeePerGas) && receipt.status === "0x1" &&
    (operation.expectedAddress ? same(receipt.contractAddress, operation.expectedAddress) : receipt.contractAddress === null) &&
    same(tx.blockHash, receipt.blockHash) && quantity(tx.blockNumber) === quantity(receipt.blockNumber),
  `Recibo ou envelope difere da operação ${operation.id}.`);
  const blockNumber = quantity(receipt.blockNumber);
  const blockHash = hash32(receipt.blockHash);
  need(blockNumber <= height, "Recibo posterior ao snapshot.");
  const canonical = await rpc("eth_getBlockByNumber", [receipt.blockNumber, false]);
  need(canonical && quantity(canonical.number) === blockNumber && same(canonical.hash, blockHash), "Recibo fora da cadeia canônica.");
  if (operation.expectedAddress) {
    const code = await rpc("eth_getCode", [operation.expectedAddress, { blockHash, requireCanonical: true }]);
    need(typeof code === "string" && codePattern.test(code) && same(keccak256(code), expectedHash),
      `Runtime da criação ${operation.id} diverge no recibo.`);
  }
  return blockNumber;
}

async function verifyState(rpc, instance, artifacts, block, timestamp) {
  const eligibility = instance.targets.eligibilityRegistry.address;
  const call = async (to, abi, functionName, args) => {
    const data = encodeFunctionData({ abi, functionName, args });
    return decodeFunctionResult({ abi, functionName, data: await rpc("eth_call", [{ to, data }, block]) });
  };
  const registryCall = (name, args) => call(eligibility, artifacts.eligibilityRegistry.abi, name, args);
  const registered = new Map(instance.seed.filter(step => step.functionName === "registerGroup")
    .map(step => [step.verify.groupId, step.verify]));
  const configured = new Map(instance.seed.filter(step => step.functionName === "configureGroup")
    .map(step => [step.verify.groupId, step.verify.groupState]));
  for (const [groupId, registration] of registered) {
    const expected = configured.get(groupId) ?? registration.groupState;
    const [group, eur, usd] = await Promise.all([
      registryCall("groupState", [groupId]), registryCall("baseAt", [groupId, 0]), registryCall("baseAt", [groupId, 1]),
    ]);
    need(group.approved === expected.approved && group.jurisdiction === expected.jurisdiction &&
      group.validUntil === BigInt(expected.validUntil) && group.epoch === BigInt(expected.epoch) &&
      (!group.approved || group.validUntil > timestamp) &&
      eur === BigInt(registration.baseAt.EUR) && usd === BigInt(registration.baseAt.USD),
    "Estado, validade ou marcos do grupo divergem do seed.");
  }
  for (const { verify } of instance.seed.filter(step => step.functionName === "linkWallet")) {
    const wallet = await registryCall("walletState", [verify.wallet]);
    need(same(wallet.groupId, verify.walletState.groupId) && wallet.epoch === 1n && wallet.suspended === false,
      "Carteira do seed ausente, suspensa ou em outro grupo.");
  }
  for (const [asset, wallets] of Object.entries(instance.allocations)) {
    const tokenCall = (name, args) => call(instance.targets[asset].address, artifacts.token.abi, name, args);
    const groups = new Map();
    for (const { wallet, groupId, amount } of wallets) {
      need(await tokenCall("balanceOf", [wallet]) === amount, "Saldo inicial de carteira diverge.");
      groups.set(groupId, (groups.get(groupId) ?? 0n) + amount);
    }
    for (const [group, balance] of groups) {
      need(await tokenCall("groupBalance", [group]) === balance, "Saldo agregado de grupo diverge.");
    }
  }
  for (const operation of instance.operations.filter(op => op.kind === "funding")) {
    const reserve = operation.id === "funding:sender" ? instance.usage.senderWei : instance.usage.sellerWei;
    need(operation.value >= reserve && quantity(await rpc("eth_getBalance", [operation.to, block])) >= operation.value,
      "Crédito nativo menor que o funding ou que a reserva de uso do ator.");
  }
  const token = instance.targets.EURf.address;
  const sender = instance.seed.find(step => step.id === "link:sender").verify.wallet;
  const approved = instance.seed.find(step => step.id === "link:approved").verify.wallet;
  const blocked = instance.seed.find(step => step.id === "link:not-approved").verify.wallet;
  const [allowed, denied] = await Promise.all([approved, blocked].map(to =>
    call(token, artifacts.token.abi, "previewTransfer", [sender, to, 30000000n])));
  need(allowed.failureMask === 0n && denied.failureMask === 2n, "Prévia da demonstração diverge na política ativa.");
  if (instance.market) {
    const code = await rpc("eth_getCode", [instance.market.address, block]);
    need(typeof code === "string" && codePattern.test(code) && same(keccak256(code), instance.market.codeHash),
      "Runtime do Market no snapshot diverge.");
  }
}

function selectInstances(profile, publicIds) {
  const isPublic = profile.profile === "public" || profile.profile === "banca";
  if (!isPublic) {
    need(publicIds === undefined, "QA e ensaio ficam fora de PUBLIC_INSTANCE_IDS.");
    return { isPublic, instances: profile.instances };
  }
  need(typeof publicIds === "string" && publicIds.trim() !== "", "Informe PUBLIC_INSTANCE_IDS para a janela pública.");
  const ids = publicIds.split(",").map(item => item.trim());
  const available = new Set(profile.instances.map(({ instanceId }) => instanceId));
  need(new Set(ids).size === ids.length && ids.every(id => available.has(id)),
    "PUBLIC_INSTANCE_IDS contém repetição ou instância fora do perfil selecionado.");
  return { isPublic, instances: profile.instances.filter(({ instanceId }) => ids.includes(instanceId)) };
}

/** Read-only reconciliation of one service profile from the global inventory. */
export async function verifyPoolHost(rpc, profile, evidence, artifacts, publicIds) {
  verifyKeys(evidence, ["chainId", "serviceId", "profile", "blockNumber", "blockHash", "receipts"]);
  const { isPublic, instances } = selectInstances(profile, publicIds);
  need(instances.length > 0 && evidence.chainId === chainId && evidence.serviceId === profile.serviceId &&
    evidence.profile === profile.profile, "Serviço, perfil ou rede da evidência diverge.");
  need(quantity(await rpc("eth_chainId")) === BigInt(chainId), "RPC fora de Sepolia.");
  const height = uint(evidence.blockNumber, 64);
  const blockHash = hash32(evidence.blockHash);
  const [canonical, child] = await Promise.all([height, height + 1n].map(n => rpc("eth_getBlockByNumber", [toHex(n), false])));
  need(canonical && child && quantity(canonical.number) === height && same(canonical.hash, blockHash) &&
    quantity(child.number) === height + 1n && same(child.parentHash, blockHash) && !same(child.hash, blockHash),
  "Snapshot canônico precisa de confirmação adicional.");
  const at = { blockHash, requireCanonical: true };
  verifyKeys(evidence.receipts, instances.map(({ instanceId }) => instanceId));
  const used = new Set();
  for (const instance of instances) {
    const receipts = evidence.receipts[instance.instanceId];
    verifyKeys(receipts, instance.operations.map(({ id }) => id));
    let previous = 0n;
    for (const operation of instance.operations) {
      const hash = hash32(receipts[operation.id]);
      need(!used.has(hash), "Recibo repetido.");
      used.add(hash);
      const runtime = operation.kind === "market" ? instance.market?.codeHash : instance.targets[operation.id]?.codeHash;
      const inclusion = await verifyReceipt(rpc, operation, hash, height, runtime);
      need(inclusion >= previous, "Recibos fora da ordem de nonce.");
      previous = inclusion;
    }
    await verifyState(rpc, instance, artifacts, at, quantity(canonical.timestamp));
  }

  const manifest = json({
    schemaVersion: "1", chainId, blockNumber: height.toString(), blockHash,
    instances: instances.map(({ instanceId, targets }) => ({ instanceId, targets })),
  });
  const manifestSha256 = createHash("sha256").update(manifest, "utf8").digest("hex");
  const selected = new Set(instances.map(({ instanceId }) => instanceId));
  const candidate = { chainId, instances: profile.catalog.instances.filter(row => selected.has(row.instanceId))
    .map(row => ({ ...row, status: "ready" })) };
  const transport = custom({ request: ({ method, params }) => rpc(method, params) }, { retryCount: 0 });
  const check = await verifyG1Manifest(validateRealPoolCatalog(candidate), Buffer.from(manifest, "utf8"), manifestSha256, transport);
  need(check.ok, `Verificador do manifesto recusou a prontidão (${check.code}).`);
  const head = await rpc("eth_getBlockByNumber", ["latest", false]);
  const current = { blockHash: hash32(head.hash), requireCanonical: true };
  need(quantity(head.number) > height, "Snapshot sem confirmação corrente.");
  for (const instance of instances) {
    await verifyState(rpc, instance, artifacts, current, quantity(head.timestamp));
    const policyAbi = artifacts.policyRegistry.abi;
    const policyAddress = instance.targets.policyRegistry.address;
    const policy = decodeFunctionResult({ abi: policyAbi, functionName: "activePolicy", data: await rpc("eth_call", [{
      to: policyAddress, data: encodeFunctionData({ abi: policyAbi, functionName: "activePolicy" }),
    }, current]) });
    const expected = candidate.instances.find(row => row.instanceId === instance.instanceId).expectedPolicy;
    need(same(policy.configHash, expected.configHash) && policy.activationEpoch === BigInt(expected.activationEpoch),
      "A política ativa mudou após o seed.");
    for (const { to } of instance.operations.filter(op => op.kind === "funding")) {
      const nonces = await Promise.all(["latest", "pending"].map(tag => rpc("eth_getTransactionCount", [to, tag])));
      need(nonces.every(n => quantity(n) === 0n), "Signer participante já usado ou com transação pendente.");
    }
  }
  const headCheck = await rpc("eth_getBlockByNumber", [head.number, false]);
  need(same(headCheck?.hash, current.blockHash), "Cabeça de verificação deixou a cadeia canônica.");
  return {
    catalog: candidate, manifest, manifestSha256, isPublic,
    evidence: {
      serviceId: profile.serviceId, profile: profile.profile, status: "verified-deployment",
      blockNumber: height.toString(), blockHash, verifiedAtBlockHash: current.blockHash, receipts: evidence.receipts,
      markets: instances.filter(row => row.market).map(({ instanceId, market }) => ({
        instanceId, address: market.address, codeHash: market.codeHash, status: "verified-deployment",
      })),
    },
  };
}

function readOnly(endpoint) {
  const read = httpRpc(endpoint, "check", process.env.SEPOLIA_ARCHIVE_RPC_URL);
  return async (method, params = []) => {
    need(methods.get(method) === params.length, "Método ou parâmetros fora da verificação somente leitura.");
    return read(method, params);
  };
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    need(args.length === 5, "Uso: pool-readiness.mjs <inventory.json> <artifacts.json> <perfil> <evidence.json> <new-output-dir>");
    const [inventory, artifactsFile, role, evidenceFile, directory] = args;
    const { hosts, artifacts } = await readPlanInputs(inventory, artifactsFile);
    need(Object.hasOwn(hosts, role), "Perfil inválido.");
    const evidence = parseG1Json(await readFile(evidenceFile));
    const result = await verifyPoolHost(readOnly(process.env.SEPOLIA_RPC_URL), hosts[role], evidence, artifacts, process.env.PUBLIC_INSTANCE_IDS);
    await mkdir(directory, { mode: 0o700 });
    await writeHost(directory, role, {
      [result.isPublic ? "catalog.json" : "catalog.reserved.json"]: result.catalog, "manifest.json": result.manifest,
      "manifest.sha256": result.manifestSha256 + "\n", "evidence.json": result.evidence,
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

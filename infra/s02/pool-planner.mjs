import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  decodeFunctionData, encodeAbiParameters, encodeDeployData, getContractAddress, keccak256, padHex, parseAbiParameters, toHex,
} from "viem";
import { RECIPIENT_ROLES } from "../../packages/contracts-api/src/index.ts";
import { normalizeScenarioAddress, validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";
import { parseG1Json } from "../../packages/server/src/session/verify-g1-manifest.ts";
import { encodeSeedSteps } from "./g1-seed-plan.mjs";
import { initializedRuntime } from "./g1-finalize-plan.mjs";
import { buildMarketCreation } from "./market-preflight.mjs";

export const chainId = "11155111";
const hostRoles = ["public", "qa", "ensaio", "banca"];
const groupRoles = ["sender", ...RECIPIENT_ROLES, "reserve"];
const walletRoles = ["sender", "approved", "approved-aux", "not-approved", "blocked-jurisdiction",
  "concentration-target", "concentration-aux", "reserve"];
const assetRoles = ["EURf", "USDf"];
const targetRoles = ["eligibilityRegistry", "policyRegistry", ...assetRoles];
const assetUnits = [[150, 100, 50, 40, 25, 180, 50, 405], [320, 110, 0, 65, 90, 140, 0, 275]];
const cap = {
  eligibilityRegistry: 5580147n, policyRegistry: 6341032n, EURf: 15429394n, USDf: 15129757n,
  funding: 259239n, market: 34303247n,
};
const transferActionGas = 2n * 148488n;
const marketActionGas = 2084358n + 170378n + 3057429n + 170378n + 933867n;
const policyEncoding = parseAbiParameters("bytes32, uint256, address, uint8, (uint16, uint64), (uint16, uint64), uint16");
const fixture = new URL("../../fixtures/policy-v1.json", import.meta.url);
const idPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const keyPattern = /^key:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const codePattern = /^0x(?:[0-9a-fA-F]{2})+$/;

export function need(condition, message) {
  if (!condition) throw new Error(message);
}

function fields(value, expected) {
  need(value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key)), "Campos de entrada inválidos.");
}

export function uint(value, bits = 256) {
  need(typeof value === "string" && /^(0|[1-9][0-9]{0,77})$/.test(value), "Use inteiro decimal em string.");
  const n = BigInt(value);
  need(n < (1n << BigInt(bits)), "Inteiro fora do intervalo.");
  return n;
}

export function hash32(value) {
  need(typeof value === "string" && /^0x(?!0{64}$)[0-9a-f]{64}$/i.test(value), "Hash obrigatório inválido.");
  return value.toLowerCase();
}

function unique(value, seen) {
  need(!seen.has(value), "Recurso repetido no inventário global.");
  seen.add(value);
  return value;
}

function validateMarket(value) {
  if (value === null) return null;
  fields(value, ["sellerKeyRef", "reference", "economics"]);
  fields(value.reference, ["id", "rateMicros", "observedAt"]);
  fields(value.economics, ["version", "cycleStartsAt", "cycleDurationSeconds", "spreadBps", "earlyPenaltyBps"]);
  return value;
}

function readSigners(value, refs) {
  need(typeof value === "string" && keyPattern.test(value), "Use referência opaca key:UUIDv4, sem chave ou URI.");
  return unique(value, refs);
}

function controllerRuntime(artifact, controller) {
  const { object, immutableReferences } = artifact.deployedBytecode;
  const references = Object.values(immutableReferences);
  need(codePattern.test(object) && references.length === 1 && references[0].length > 0, "Artefato de registry inválido.");
  const bytes = Buffer.from(object.slice(2), "hex");
  for (const { start, length } of references[0]) {
    need(Number.isSafeInteger(start) && start >= 0 && start + length <= bytes.length && length === 32 &&
      bytes.subarray(start, start + length).every(byte => byte === 0), "Imutável de registry fora do template.");
    Buffer.from(padHex(controller, { size: length }).slice(2), "hex").copy(bytes, start);
  }
  return keccak256(`0x${bytes.toString("hex")}`);
}

function policyConfig(policy) {
  return {
    formatVersion: Number(policy.formatVersion),
    eur: { maxConcentrationBps: Number(policy.eur.capBps), lockDurationSeconds: policy.eur.lockDurationSeconds },
    usd: { maxConcentrationBps: Number(policy.usd.capBps), lockDurationSeconds: policy.usd.lockDurationSeconds },
    allowedPairsMask: Number(policy.pairsMask),
  };
}

function configHash(registry, policy) {
  const domain = keccak256(toHex("LapLlace.PolicyConfig.v1"));
  const { formatVersion, eur, usd, allowedPairsMask } = policy;
  return keccak256(encodeAbiParameters(policyEncoding, [
    domain, BigInt(chainId), registry, formatVersion, [eur.maxConcentrationBps, BigInt(eur.lockDurationSeconds)],
    [usd.maxConcentrationBps, BigInt(usd.lockDurationSeconds)], allowedPairsMask,
  ]));
}

function referenceGas(step) {
  if (step.functionName === "registerGroup") return step.id === "register:concentration-target" ? 442080n : 442110n;
  if (step.functionName === "linkWallet") return step.id.startsWith("link:concentration") ? 304813n : 304843n;
  if (step.id === "configure:not-approved") return 40849n;
  return step.id === "configure:concentration-target" ? 40663n : 40693n;
}

function budgets(operations, market, fees) {
  const sum = (kind, key) => operations.filter(op => op.kind === kind).reduce((total, op) => total + BigInt(op[key]), 0n);
  const rows = {
    transferSeedGas: sum("seed", "gas"),
    transferActionGas,
    marketDeployGas: sum("market", "gas"),
    marketActionGas: market ? marketActionGas : 0n,
    fundingGas: sum("funding", "gas"),
    fundingValueWei: sum("funding", "value"),
  };
  const allGas = rows.transferSeedGas + rows.transferActionGas + rows.marketDeployGas + rows.marketActionGas + rows.fundingGas;
  return { ...rows, gasOnlyMaxWei: allGas * fees, totalMaxWei: allGas * fees + rows.fundingValueWei };
}

export function json(value) {
  return JSON.stringify(value, (_key, entry) => typeof entry === "bigint" ? entry.toString() : entry, 2) + "\n";
}

export function planPool(input, artifacts, policyFixture) {
  fields(input, ["schemaVersion", "chainId", "hosts", "pricing", "instances"]);
  fields(input.hosts, hostRoles);
  fields(input.pricing, ["maxFeePerGas", "maxPriorityFeePerGas"]);
  const maxFee = uint(input.pricing.maxFeePerGas);
  const tip = uint(input.pricing.maxPriorityFeePerGas);
  need(input.schemaVersion === "1" && input.chainId === chainId && maxFee > 0n && tip <= maxFee &&
    Array.isArray(input.instances) && input.instances.length > 0, "Inventário, rede ou taxas inválidos.");
  const hostIds = new Set();
  for (const host of Object.values(input.hosts)) {
    need(typeof host === "string" && idPattern.test(host), "Host deve ser um identificador privado de runtime.");
    unique(host, hostIds);
  }
  const addresses = new Set();
  const refs = new Set();
  const ids = new Set();
  const groupsSeen = new Set();
  const hosts = Object.fromEntries(hostRoles.map(role => [role, {
    hostId: input.hosts[role], access: role === "public" ? "public" : "operator-only",
    instances: [], catalog: { chainId, instances: [] },
  }]));
  const policy = policyConfig(policyFixture);
  for (const instance of input.instances) {
    fields(instance, ["instanceId", "host", "deployer", "senderKeyRef", "wallets", "groups", "validUntil", "funding", "market"]);
    fields(instance.deployer, ["address", "keyRef", "nextNonce"]);
    fields(instance.wallets, walletRoles);
    fields(instance.groups, groupRoles);
    fields(instance.funding, ["senderWei", "sellerWei"]);
    need(typeof instance.instanceId === "string" && idPattern.test(instance.instanceId) &&
      Object.hasOwn(hosts, instance.host), "Instância ou host inválido.");
    const instanceId = unique(instance.instanceId, ids);
    const operator = unique(normalizeScenarioAddress(instance.deployer.address), addresses);
    const deployerRef = readSigners(instance.deployer.keyRef, refs);
    const senderKeyRef = readSigners(instance.senderKeyRef, refs);
    const wallets = Object.fromEntries(walletRoles.map(role => [role, unique(normalizeScenarioAddress(instance.wallets[role]), addresses)]));
    const groups = Object.fromEntries(groupRoles.map(role => {
      const group = instance.groups[role];
      fields(group, ["groupId", "eurBaseAt", "usdBaseAt"]);
      return [role, { groupId: unique(hash32(group.groupId), groupsSeen),
        eurBaseAt: uint(group.eurBaseAt, 64).toString(), usdBaseAt: uint(group.usdBaseAt, 64).toString() }];
    }));
    const expiry = uint(instance.validUntil, 64);
    need(Object.values(groups).every(group => [group.eurBaseAt, group.usdBaseAt].every(anchor => BigInt(anchor) < expiry)),
      "Validade deve suceder os marcos do seed.");
    const funding = [uint(instance.funding.senderWei), uint(instance.funding.sellerWei)];
    const market = validateMarket(instance.market);
    const sellerKeyRef = market ? readSigners(market.sellerKeyRef, refs) : null;
    need(funding[0] > 0n && (market ? funding[1] > 0n : funding[1] === 0n), "Funding deve corresponder aos signers participantes.");

    let nonce = uint(instance.deployer.nextNonce, 64);
    const operations = [];
    const contracts = {};
    const runtimes = {};
    function add(id, kind, to, data, args, gas, value = 0n, creates = false) {
      need(nonce < (1n << 64n) - 1n, "Nonce excede o limite de transações.");
      const expectedAddress = creates ? unique(getContractAddress({ from: operator, nonce }).toLowerCase(), addresses) : null;
      operations.push({
        id, kind, dependsOn: operations.length ? [operations.at(-1).id] : [], nonce, chainId,
        type: "eip1559", from: operator, to, value, args, data, calldataHash: keccak256(data), expectedAddress,
        gas, maxFeePerGas: maxFee, maxPriorityFeePerGas: tip,
      });
      nonce++;
      return expectedAddress;
    }
    function deploy(role, kind, artifact, args) {
      need(codePattern.test(artifact.bytecode.object), "Bytecode de criação ausente.");
      const data = encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode.object, args });
      contracts[role] = add(role, kind, null, data, args, cap[role], 0n, true);
    }
    deploy("eligibilityRegistry", "seed", artifacts.eligibilityRegistry, [operator]);
    const config = { ...policy,
      eur: { ...policy.eur, lockDurationSeconds: BigInt(policy.eur.lockDurationSeconds) },
      usd: { ...policy.usd, lockDurationSeconds: BigInt(policy.usd.lockDurationSeconds) },
    };
    deploy("policyRegistry", "seed", artifacts.policyRegistry, [operator, config]);
    for (const role of targetRoles.slice(0, 2)) runtimes[role] = controllerRuntime(artifacts[role], operator);
    const abi = artifacts.eligibilityRegistry.abi;
    const seed = encodeSeedSteps(abi, groups, wallets, expiry.toString());
    for (const step of seed) {
      const { args } = decodeFunctionData({ abi, data: step.calldata });
      add(step.id, "seed", contracts.eligibilityRegistry, step.calldata, args, referenceGas(step));
      operations.at(-1).dependsOn = [...new Set([...operations.at(-1).dependsOn, ...step.dependsOn])];
    }
    const links = seed.filter(step => step.functionName === "linkWallet");
    const allocations = Object.fromEntries(assetRoles.map((asset, i) => {
      const wallets = links.map(({ verify }, j) => ({ wallet: verify.wallet, groupId: verify.walletState.groupId,
        amount: BigInt(assetUnits[i][j]) * 1000000n }));
      const supply = wallets.reduce((sum, item) => sum + item.amount, 0n);
      const pair = [contracts.eligibilityRegistry, contracts.policyRegistry];
      deploy(asset, "seed", artifacts.token, [...pair, i,
        wallets.filter(w => w.amount > 0n).map(({ wallet, amount }) => ({ wallet, amount }))]);
      runtimes[asset] = keccak256(initializedRuntime(artifacts.token, [...pair, toHex(i), toHex(supply)]));
      return [asset, wallets];
    }));
    add("funding:sender", "funding", wallets.sender, "0x", [], cap.funding, funding[0]);
    let marketBinding = null;
    if (market) {
      const pair = [contracts.EURf, contracts.USDf];
      const registries = [contracts.eligibilityRegistry, contracts.policyRegistry];
      const treasury = wallets["concentration-target"];
      const { data, expectedRuntime } = buildMarketCreation(artifacts.market, pair, registries, treasury, market.reference, market.economics);
      const address = add("market", "market", null, data, [...pair, treasury, market.reference, market.economics], cap.market, 0n, true);
      add("funding:seller", "funding", wallets.approved, "0x", [], cap.funding, funding[1]);
      marketBinding = {
        address, codeHash: keccak256(expectedRuntime), treasury,
        seller: { address: wallets.approved, keyRef: sellerKeyRef }, buyer: { address: wallets.sender, keyRef: senderKeyRef },
      };
    }
    const accounts = Object.fromEntries(["sender", ...RECIPIENT_ROLES].map(role => [
      role, { address: wallets[role], groupId: groups[role].groupId, ...(role === "sender" ? { keyRef: senderKeyRef } : {}) },
    ]));
    const catalogEntry = {
      instanceId, scenario: "transfer", status: "unavailable", contracts,
      controllers: { eligibilityAdministrator: operator, policyProposer: operator }, accounts,
      expectedPolicy: { configHash: configHash(contracts.policyRegistry, policy), activationEpoch: "1" },
    };
    const host = hosts[instance.host];
    host.catalog.instances.push(catalogEntry);
    const targets = Object.fromEntries(targetRoles.map(role => [role, { address: contracts[role], codeHash: runtimes[role] }]));
    host.instances.push({
      instanceId, operator, deployerRef, nextNonce: nonce, operations, seed, allocations, targets,
      market: marketBinding, budget: budgets(operations, market, maxFee),
    });
  }
  validateRealPoolCatalog({ chainId, instances: Object.values(hosts).flatMap(({ catalog }) =>
    catalog.instances.map(entry => ({ ...entry, status: "ready" }))) });
  return hosts;
}

export function simulateAlternatives(maxFee, senderFunding, sellerFunding) {
  const locks = [
    ...Array.from({ length: 6 }, (_, i) => ({ functionName: "registerGroup", id: i === 4 ? "register:concentration-target" : "" })),
    ...Array.from({ length: 5 }, (_, i) => ({ functionName: "configureGroup", id: ["", "", "configure:not-approved", "", "configure:concentration-target"][i] })),
    ...Array.from({ length: 8 }, (_, i) => ({ functionName: "linkWallet", id: i === 5 || i === 6 ? "link:concentration" : "" })),
  ];
  const seed = cap.eligibilityRegistry + cap.policyRegistry + cap.EURf + cap.USDf +
    locks.reduce((sum, row) => sum + referenceGas(row), 0n);
  return [3n, 5n, 10n].map(instances => ({
    instances,
    hosts: { public: instances - 3n, qa: 1n, ensaio: 1n, banca: 1n },
    transferGas: instances * (seed + transferActionGas),
    marketIncrementGas: instances * (cap.market + marketActionGas),
    transferFundingValueWei: instances * senderFunding,
    marketIncrementFundingValueWei: instances * sellerFunding,
    transferFundingFeeWei: instances * cap.funding * maxFee,
    marketIncrementFundingFeeWei: instances * cap.funding * maxFee,
    transferTotalWei: instances * ((seed + transferActionGas + cap.funding) * maxFee + senderFunding),
    withMarketTotalWei: instances * ((seed + transferActionGas + cap.market + marketActionGas + 2n * cap.funding) * maxFee +
      senderFunding + sellerFunding),
  }));
}

export async function readPlanInputs(inventoryFile, artifactFile) {
  const load = async path => parseG1Json(await readFile(path));
  const inventory = await load(inventoryFile);
  const paths = await load(artifactFile);
  fields(paths, [...targetRoles.slice(0, 2), "token", "market"]);
  const artifacts = Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([role, path]) => [
    role, path === null && role === "market" ? null : await load(path),
  ])));
  return { hosts: planPool(inventory, artifacts, await load(fileURLToPath(fixture))), artifacts };
}

export async function writeHost(directory, role, files) {
  const host = join(directory, role);
  // Exclusive directory. Operator-private files must also be protected by the host's Windows ACL.
  await mkdir(host, { mode: 0o700 });
  for (const [name, data] of Object.entries(files)) {
    await writeFile(join(host, name), typeof data === "string" ? data : json(data), { flag: "wx", mode: 0o600 });
  }
}

if (import.meta.main) {
  try {
    const [mode, ...args] = process.argv.slice(2);
    if (mode === "simulate" && args.length === 3) {
      const [gas, sender, seller] = args.map(value => uint(value));
      need(gas > 0n, "Taxa de referência deve ser positiva.");
      process.stdout.write(json(simulateAlternatives(gas, sender, seller)));
    } else if (mode === "plan" && args.length === 3) {
      const [inventory, artifacts, directory] = args;
      const { hosts } = await readPlanInputs(inventory, artifacts);
      await mkdir(directory, { mode: 0o700 });
      for (const [role, host] of Object.entries(hosts)) {
        const { catalog, ...plan } = host;
        await writeHost(directory, role, { "plan.json": plan, "catalog.draft.json": catalog });
      }
    } else {
      throw new Error("Uso: pool-planner.mjs plan <inventory.json> <artifacts.json> <new-output-dir> | simulate <maxFeeWei> <senderWei> <sellerWei>");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

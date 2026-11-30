import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { encodeFunctionData, getAddress, isAddress, keccak256, toHex } from "viem";

const groups = [
  { role: "sender", approved: true, jurisdiction: 1, wallets: ["sender"] },
  { role: "approved", approved: true, jurisdiction: 2, wallets: ["approved", "approved-aux"] },
  { role: "not-approved", approved: false, jurisdiction: 1, wallets: ["not-approved"] },
  { role: "blocked-jurisdiction", approved: true, jurisdiction: 3, wallets: ["blocked-jurisdiction"] },
  { role: "concentration-target", approved: true, jurisdiction: 1, wallets: ["concentration-target", "concentration-aux"] },
  { role: "reserve", wallets: ["reserve"] },
];
const groupRoles = groups.map(({ role }) => role);
const walletRoles = groups.flatMap(({ wallets }) => wallets);
const registryRoles = ["eligibilityRegistry", "policyRegistry"];
const maxUint64 = (1n << 64n) - 1n;
const registryArtifact = new URL("../../contracts/out/EligibilityRegistry.sol/EligibilityRegistry.json", import.meta.url);

function requireFields(value, fields, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
    Object.keys(value).length !== fields.length || !fields.every((field) => Object.hasOwn(value, field))) {
    throw new Error(`${label}: campos esperados: ${fields.join(", ")}`);
  }
}

function address(value, label) {
  if (typeof value !== "string" || !isAddress(value) || /^0x0{40}$/.test(value)) {
    throw new Error(`${label}: endereço inválido ou zero`);
  }
  return getAddress(value);
}

function bytes32(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(value) || /^0x0{64}$/.test(value)) {
    throw new Error(`${label}: bytes32 inválido ou zero`);
  }
  return value.toLowerCase();
}

function uint64(value, label) {
  if (typeof value !== "string" || value.length > 20 || !/^(0|[1-9][0-9]*)$/.test(value) || BigInt(value) > maxUint64) {
    throw new Error(`${label}: use uma string decimal canônica no intervalo uint64`);
  }
  return value;
}

function receipt(value, label) {
  requireFields(value, ["transactionHash", "blockHash", "blockNumber"], label);
  return {
    transactionHash: bytes32(value.transactionHash, `${label}.transactionHash`),
    blockHash: bytes32(value.blockHash, `${label}.blockHash`),
    blockNumber: uint64(value.blockNumber, `${label}.blockNumber`),
  };
}

function registry(value, role, control) {
  requireFields(value, ["address", control, "receipt"], role);
  return {
    address: address(value.address, `${role}.address`),
    [control]: address(value[control], `${role}.${control}`),
    receipt: receipt(value.receipt, `${role}.receipt`),
  };
}

function requireUnique(values, label) {
  if (new Set(values).size !== values.length) throw new Error(`${label}: valor duplicado`);
}

function normalizeInput(input) {
  requireFields(input, ["chainId", "deploymentSigner", "eligibilityRegistry", "policyRegistry", "validUntil", "groups", "wallets"], "entrada");
  if (input.chainId !== "31337" && input.chainId !== "11155111") {
    throw new Error('chainId: use "31337" para a fixture sintética ou "11155111" para Sepolia');
  }
  const eligibilityRegistry = registry(input.eligibilityRegistry, "eligibilityRegistry", "administrator");
  const policyRegistry = registry(input.policyRegistry, "policyRegistry", "proposer");
  const deploymentSigner = address(input.deploymentSigner, "deploymentSigner");
  const privileged = new Set([deploymentSigner, eligibilityRegistry.administrator, policyRegistry.proposer]);
  const registries = [eligibilityRegistry.address, policyRegistry.address];
  requireUnique(registries, "registries");
  if (registries.some((value) => privileged.has(value))) {
    throw new Error("registries: endereço coincide com um papel privilegiado");
  }
  const first = eligibilityRegistry.receipt;
  const second = policyRegistry.receipt;
  requireUnique([first.transactionHash, second.transactionHash], "recibos");
  if (BigInt(first.blockNumber) > BigInt(second.blockNumber) ||
    (first.blockNumber === second.blockNumber) !== (first.blockHash === second.blockHash)) {
    throw new Error("recibos: blocos incompatíveis com a ordem de criação dos registries");
  }

  requireFields(input.groups, groupRoles, "groups");
  const groupInputs = Object.fromEntries(groupRoles.map((role) => {
    const group = input.groups[role];
    const label = `groups.${role}`;
    requireFields(group, ["groupId", "eurBaseAt", "usdBaseAt"], label);
    return [role, {
      groupId: bytes32(group.groupId, `${label}.groupId`),
      eurBaseAt: uint64(group.eurBaseAt, `${label}.eurBaseAt`),
      usdBaseAt: uint64(group.usdBaseAt, `${label}.usdBaseAt`),
    }];
  }));
  requireUnique(Object.values(groupInputs).map(({ groupId }) => groupId), "groups.groupId");

  requireFields(input.wallets, walletRoles, "wallets");
  const wallets = Object.fromEntries(walletRoles.map((role) => [role, address(input.wallets[role], `wallets.${role}`)]));
  const walletAddresses = Object.values(wallets);
  requireUnique(walletAddresses, "wallets");
  if (walletAddresses.some((wallet) => privileged.has(wallet) || registries.includes(wallet))) {
    throw new Error("wallets: endereço privilegiado ou de registry no pool");
  }
  return {
    chainId: input.chainId, deploymentSigner, eligibilityRegistry, policyRegistry,
    validUntil: uint64(input.validUntil, "validUntil"), groupInputs, wallets,
  };
}

export async function readRegistryAbi() {
  let artifact;
  try {
    artifact = JSON.parse(await readFile(registryArtifact, "utf8"));
  } catch {
    throw new Error("Artefato Foundry de EligibilityRegistry ausente ou inválido em contracts/out");
  }
  if (!Array.isArray(artifact?.abi)) throw new Error("Artefato Foundry sem ABI de EligibilityRegistry");
  return artifact.abi;
}

export function encodeSeedSteps(abi, groupInputs, wallets, validUntil) {
  const steps = [];
  function add(id, functionName, args, dependsOn, verify) {
    const calldata = encodeFunctionData({ abi, functionName, args });
    steps.push({
      order: steps.length + 1, id, functionName, dependsOn, calldata, calldataKeccak256: keccak256(calldata), verify,
    });
  }

  for (const { role } of groups) {
    const { groupId, eurBaseAt, usdBaseAt } = groupInputs[role];
    add(`register:${role}`, "registerGroup", [groupId, BigInt(eurBaseAt), BigInt(usdBaseAt)], registryRoles, {
      event: "GroupConfigured",
      groupId,
      groupState: { approved: false, jurisdiction: 0, validUntil: "0", epoch: "1" },
      baseAt: { EUR: eurBaseAt, USD: usdBaseAt },
    });
  }
  for (const { role, approved, jurisdiction } of groups.filter(({ role }) => role !== "reserve")) {
    const { groupId } = groupInputs[role];
    add(`configure:${role}`, "configureGroup", [groupId, approved, jurisdiction, BigInt(validUntil)], [`register:${role}`], {
      event: "GroupConfigured",
      groupId,
      groupState: { approved, jurisdiction, validUntil, epoch: "2" },
    });
  }
  for (const { role, wallets: groupWallets } of groups) {
    const { groupId } = groupInputs[role];
    const dependsOn = [`register:${role}`];
    if (role !== "reserve") dependsOn.push(`configure:${role}`);
    for (const walletRole of groupWallets) {
      const wallet = wallets[walletRole];
      add(`link:${walletRole}`, "linkWallet", [wallet, groupId], dependsOn, {
        event: "WalletLinked",
        wallet,
        walletState: { groupId, suspended: false, epoch: "1" },
      });
    }
  }

  return steps;
}

export function createSeedPlan(input, abi) {
  const { chainId, deploymentSigner, eligibilityRegistry, policyRegistry, validUntil, groupInputs, wallets } = normalizeInput(input);
  const plan = {
    chainId,
    scenario: chainId === "31337" ? "synthetic" : "sepolia-review",
    deploymentSigner,
    prerequisites: { eligibilityRegistry, policyRegistry },
    abiSha256: createHash("sha256").update(JSON.stringify(abi)).digest("hex"),
    steps: encodeSeedSteps(abi, groupInputs, wallets, validUntil),
  };
  return { ...plan, planKeccak256: keccak256(toHex(JSON.stringify(plan))) };
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 3) throw new Error("Uso: node infra/s02/g1-seed-plan.mjs <entrada.json>");
    const json = await readFile(process.argv[2], "utf8").catch(() => { throw new Error("Entrada JSON indisponível"); });
    let input;
    try {
      input = JSON.parse(json);
    } catch {
      throw new Error("Entrada JSON inválida");
    }
    console.log(JSON.stringify(createSeedPlan(input, await readRegistryAbi()), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

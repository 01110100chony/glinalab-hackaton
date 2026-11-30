import { versions } from "node:process";
import { ASSETS, DEMO_SCENARIOS, RECIPIENT_ROLES, SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { Address, PolicyRefJson, RecipientRole } from "@lapllace/contracts-api";

if (!versions.node || typeof window !== "undefined") {
  throw new Error("Real scenario catalogs are server-only");
}

const contractRoles = [...ASSETS, "eligibilityRegistry", "policyRegistry"] as const;
const controllerRoles = ["eligibilityAdministrator", "policyProposer"] as const;
const accountRoles = ["sender", ...RECIPIENT_ROLES] as const;
const maxUint64 = (1n << 64n) - 1n;

function invalid(): never {
  throw new Error("Invalid real scenario catalog");
}

function fields(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Object.getPrototypeOf(input) !== Object.prototype ||
      Reflect.ownKeys(input).length !== keys.length || !keys.every((key) => Object.hasOwn(input, key))) {
    invalid();
  }
  return input as Record<string, unknown>;
}

function unique(value: string, seen: Set<string>) {
  if (seen.has(value)) throw new Error("Duplicate resource in real scenario catalog");
  seen.add(value);
}

export function normalizeScenarioAddress(input: unknown): Address {
  if (typeof input !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(input) || /^0x0+$/.test(input)) invalid();
  return `0x${input.slice(2).toLowerCase()}`;
}

function hash32(input: unknown): `0x${string}` {
  if (typeof input !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(input) || /^0x0+$/.test(input)) invalid();
  return `0x${input.slice(2).toLowerCase()}`;
}

function expectedPolicy(input: unknown): Readonly<PolicyRefJson> {
  const { configHash, activationEpoch } = fields(input, ["configHash", "activationEpoch"]);
  if (typeof activationEpoch !== "string" || !/^[1-9][0-9]{0,19}$/.test(activationEpoch) ||
      BigInt(activationEpoch) > maxUint64) invalid();
  return Object.freeze({ configHash: hash32(configHash), activationEpoch });
}

function account(value: Record<string, unknown>, addresses: Set<string>) {
  const wallet = normalizeScenarioAddress(value.address);
  unique(wallet, addresses);
  // A group ID is scoped to its eligibility registry. Distinct wallets can belong to the same group.
  return { address: wallet, groupId: hash32(value.groupId) };
}

function keyReference(input: unknown, keyRefs: Set<string>) {
  if (typeof input !== "string" ||
      !/^key:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input)) invalid();
  unique(input, keyRefs);
  return input;
}

// Validates local metadata only. A declared-ready instance still needs on-chain
// verification and a durable, single-use reservation before it can serve a lease.
export function validateRealPoolCatalog(input: unknown) {
  const catalog = fields(input, ["chainId", "instances"]);
  if (catalog.chainId !== SEPOLIA_CHAIN_ID || !Array.isArray(catalog.instances)) invalid();

  const ids = new Set<string>();
  const addresses = new Set<string>();
  const keyRefs = new Set<string>();
  const policyHashes = new Set<string>();
  const privilegedAddresses = new Set<string>();
  const instances = Array.from(catalog.instances, (entry: unknown) => {
    const value = fields(entry, ["instanceId", "scenario", "status", "contracts", "controllers", "accounts", "expectedPolicy"]);
    const { instanceId, status } = value;
    const scenario = DEMO_SCENARIOS.find((name) => name === value.scenario);
    if (typeof instanceId !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(instanceId) ||
        !scenario || (status !== "ready" && status !== "unavailable")) invalid();
    unique(instanceId, ids);

    const contracts = fields(value.contracts, contractRoles);
    const targets = Object.fromEntries(contractRoles.map((role) => {
      const target = normalizeScenarioAddress(contracts[role]);
      unique(target, addresses);
      return [role, target];
    })) as Record<(typeof contractRoles)[number], Address>;

    const admins = fields(value.controllers, controllerRoles);
    const controllers = Object.fromEntries(controllerRoles.map((role) => {
      const controller = normalizeScenarioAddress(admins[role]);
      privilegedAddresses.add(controller);
      return [role, controller];
    })) as Record<(typeof controllerRoles)[number], Address>;

    const roles = fields(value.accounts, accountRoles);
    const senderConfig = fields(roles.sender, ["address", "groupId", "keyRef"]);
    const sender = Object.freeze({
      ...account(senderConfig, addresses),
      keyRef: keyReference(senderConfig.keyRef, keyRefs),
    });
    const recipients = Object.fromEntries(RECIPIENT_ROLES.map((role) => [
      role, Object.freeze(account(fields(roles[role], ["address", "groupId"]), addresses)),
    ])) as Record<RecipientRole, Readonly<ReturnType<typeof account>>>;

    const policy = expectedPolicy(value.expectedPolicy);
    // The v1 policy hash includes the chain and the policy registry address.
    unique(policy.configHash, policyHashes);
    return Object.freeze({
      instanceId,
      scenario,
      status,
      contracts: Object.freeze(targets),
      controllers: Object.freeze(controllers),
      accounts: Object.freeze({ sender, recipients: Object.freeze(recipients) }),
      expectedPolicy: policy,
    });
  });
  // Operator accounts may manage multiple deployments, but can never double as
  // a public participant or a scenario contract target anywhere in the catalog.
  for (const controller of privilegedAddresses) {
    if (addresses.has(controller)) throw new Error("Privileged address overlaps a scenario resource");
  }

  const readyInstances = instances.filter((instance) => instance.status === "ready");
  if (!readyInstances.length) throw new Error("No declared-ready instances in real scenario catalog");
  return Object.freeze({ chainId: SEPOLIA_CHAIN_ID, readyInstances: Object.freeze(readyInstances) });
}

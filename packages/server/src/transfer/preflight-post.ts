import { randomUUID } from "node:crypto";
import { ASSETS, RECIPIENT_ROLES, RULE_FAILURE, SCHEMA_VERSION, SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { ApiError } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import { createTransferPreflight } from "../../../chain/src/transfer-preflight.ts";
import { resolveActiveLease } from "../session/leases.ts";
import { validateRealPoolCatalog } from "../session/real-pool.ts";

type Deployment = Parameters<typeof createTransferPreflight>[2];
type Lease = NonNullable<ReturnType<typeof resolveActiveLease>>;
type Observed = Extract<Awaited<ReturnType<ReturnType<typeof createTransferPreflight>>>, { ok: true }>;
type Verification = {
  chainId: typeof SEPOLIA_CHAIN_ID;
  manifestHash: Deployment["manifestHash"];
  instances: readonly ({ instanceId: string } & Omit<Deployment, "manifestHash">)[];
};

// Only server bootstrap may supply this config after authenticating the
// manifest and verifying its seed, roles, controllers and policy at a pinned block.
type VerifiedConfig = Readonly<{
  databasePath: string;
  transport: Parameters<typeof createTransferPreflight>[0];
  privateCatalog: unknown;
  verifiedManifest: Verification;
}>;

const targetRoles = [...ASSETS, "eligibilityRegistry", "policyRegistry"] as const;
const nonZeroHash = /^0x(?!0{64}$)[0-9a-fA-F]{64}$/;
const materialReasons = [
  ["origin_not_approved", "ORIGIN_NOT_APPROVED"],
  ["recipient_not_approved", "RECIPIENT_NOT_APPROVED"],
  ["approval_expired", "APPROVAL_EXPIRED"],
  ["wallet_suspended_or_unlinked", "WALLET_SUSPENDED_OR_UNLINKED"],
  ["jurisdiction", "JURISDICTION_BLOCKED"],
  ["lockup", "LOCKUP_ACTIVE"],
  ["concentration", "CONCENTRATION_LIMIT"],
] as const;
const knownFailureMask = Object.values(RULE_FAILURE).reduce((mask, bit) => mask | BigInt(bit), 0n);
const noStore = { "Cache-Control": "no-store" };
const errors = {
  invalid: [400, "INVALID_INPUT", "Ação de transferência inválida.", false],
  missing: [401, "NOT_AUTHORIZED", "Inicie uma sessão de demonstração válida.", false],
  forbidden: [403, "NOT_AUTHORIZED", "Esta sessão não pode consultar a transferência.", false],
  snapshot: [503, "SNAPSHOT_UNAVAILABLE", "Estado da demonstração indisponível.", true],
  rpc: [503, "RPC_UNAVAILABLE", "Consulta à rede indisponível.", true],
} as const satisfies Record<string, readonly [number, ApiError["code"], string, boolean]>;

function leaseToken(request: Request) {
  const matches = (request.headers.get("cookie") ?? "").split(";")
    .map((part) => part.trim()).filter((part) => part.startsWith("lapllace_demo="));
  if (matches.length !== 1) return null;
  const token = matches[0].slice("lapllace_demo=".length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function configure(config: VerifiedConfig) {
  const { transport } = config;
  const catalog = validateRealPoolCatalog(config.privateCatalog);
  const manifest = config.verifiedManifest;
  if (manifest.chainId !== SEPOLIA_CHAIN_ID || !nonZeroHash.test(manifest.manifestHash) || !manifest.instances.length) {
    throw new Error("Invalid verified transfer manifest");
  }
  const instances = new Map(catalog.readyInstances.map((instance) => [instance.instanceId, instance]));
  const bindings = new Map(manifest.instances.map(({ instanceId, targets, sender, recipients }) => {
    const instance = instances.get(instanceId);
    const verified = instance?.scenario === "transfer" && instance.status === "ready" &&
      sender.toLowerCase() === instance.accounts.sender.address &&
      RECIPIENT_ROLES.every((role) => recipients[role].toLowerCase() === instance.accounts.recipients[role].address) &&
      targetRoles.every((role) => targets[role].address.toLowerCase() === instance.contracts[role] &&
        nonZeroHash.test(targets[role].codeHash));
    if (!verified) throw new Error("Transfer manifest does not match the private catalog");

    const addresses = [...targetRoles.map((role) => instance.contracts[role]), instance.accounts.sender.address,
      ...RECIPIENT_ROLES.map((role) => instance.accounts.recipients[role].address)].sort();
    const deployment = {
      manifestHash: manifest.manifestHash,
      targets: {
        EURf: { ...targets.EURf }, USDf: { ...targets.USDf },
        eligibilityRegistry: { ...targets.eligibilityRegistry }, policyRegistry: { ...targets.policyRegistry },
      },
      sender,
      recipients: { ...recipients },
    };
    return [instanceId, {
      addresses,
      senderGroup: instance.accounts.sender.groupId,
      recipientGroups: instance.accounts.recipients,
      preflight: (input: unknown) =>
        createTransferPreflight(transport, { kind: "sepolia", authorized: true }, deployment)(input),
    }] as const;
  }));
  if (bindings.size !== manifest.instances.length) throw new Error("Duplicate transfer manifest instance");
  return bindings;
}

function matchesReservation(lease: Lease, expected: readonly string[]) {
  return lease.kind === "real" && lease.addresses.length === expected.length &&
    lease.addresses.every((address, index) => address === expected[index]);
}

function responseData(result: Observed) {
  const { materialResult, execution } = result;
  const mask = BigInt(materialResult.failureMask);
  const reasons = materialReasons.filter(([key]) => (mask & BigInt(RULE_FAILURE[key])) !== 0n).map(([, code]) => code);
  if ((mask & ~knownFailureMask) !== 0n || materialResult.allowed !== (mask === 0n) ||
      (materialResult.primaryReason === null ? mask !== 0n : !reasons.includes(materialResult.primaryReason)) ||
      (!materialResult.allowed && (execution.allowed || execution.code !== "TRANSFER_RESTRICTED")) ||
      (materialResult.allowed && !execution.allowed && execution.code !== "BALANCE_TOO_LOW")) return null;

  return {
    schemaVersion: SCHEMA_VERSION,
    action: "TRANSFER",
    origin: result.origin,
    chainId: result.chainId,
    snapshot: result.snapshot,
    policyRef: result.policyRef,
    materialResult: { ...materialResult, reasons },
    administrativeResult: { allowed: execution.allowed, code: execution.allowed ? null : execution.code },
    asset: result.asset,
    recipientRole: result.recipientRole,
    amountAtoms: result.amountAtoms,
    sender: result.sender,
    recipient: result.recipient,
    supplyAtoms: result.supplyAtoms,
  };
}

export function createPreflightPost(config?: VerifiedConfig) {
  // A malformed catalogue or manifest disables the handler without leaking its content.
  const databasePath = config?.databasePath;
  let bindings: ReturnType<typeof configure> | undefined;
  if (config) {
    try {
      bindings = configure(config);
    } catch {
      bindings = undefined;
    }
  }

  return async (request: Request): Promise<Response> => {
    const requestId = randomUUID();
    function failure(reason: keyof typeof errors) {
      const [status, code, message, retryable] = errors[reason];
      const body: ApiError = { code, message, action: "TRANSFER", details: {}, requestId, retryable };
      return Response.json(body, { status, headers: noStore });
    }

    const input: unknown = await request.json().catch(() => null);
    if (new URL(request.url).search || !isDemoAction(input) || input.action !== "TRANSFER") return failure("invalid");
    const token = leaseToken(request);
    if (!token) return failure("missing");
    if (!databasePath || !bindings) return failure("snapshot");

    try {
      const lease = resolveActiveLease(databasePath, token);
      if (!lease) return failure("missing");
      if (lease.kind !== "real") return failure("forbidden");
      const binding = bindings.get(lease.instanceId);
      if (!binding || !matchesReservation(lease, binding.addresses)) return failure("forbidden");

      const result = await binding.preflight(input);
      if (!result.ok) return failure(result.code === "RPC_UNAVAILABLE" ? "rpc" : "snapshot");
      if (result.chainId !== SEPOLIA_CHAIN_ID || result.sender.groupId.toLowerCase() !== binding.senderGroup ||
          result.recipient.groupId.toLowerCase() !== binding.recipientGroups[input.args.recipientRole].groupId) {
        return failure("snapshot");
      }
      const data = responseData(result);
      return data ? Response.json({ ...data, requestId }, { headers: noStore }) : failure("snapshot");
    } catch {
      return failure("snapshot");
    }
  };
}

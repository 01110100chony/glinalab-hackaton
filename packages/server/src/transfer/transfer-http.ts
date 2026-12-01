import { randomUUID } from "node:crypto";
import { versions } from "node:process";
import { ASSETS, RECIPIENT_ROLES, SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { ApiError, Hash32 } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import { resolveActiveLease } from "../session/leases.ts";
import { normalizeScenarioAddress } from "../session/real-pool.ts";
import type { verifyG1Manifest } from "../session/verify-g1-manifest.ts";
import { openTransferActionStore, readTransferAction } from "./action-store.ts";
import { createTransferExecutor } from "./execute-transfer.ts";
import { leaseToken, matchesReservation } from "./lease-http.ts";
import { createTransferReconciler } from "./reconcile-transfer.ts";
import { isRecoveryRequest, recoveryOriginMatches } from "./recovery-http.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Transfer HTTP handlers are server-only");

type Manifest = Extract<Awaited<ReturnType<typeof verifyG1Manifest>>, { ok: true }>["verifiedManifest"];
type Binding = Parameters<typeof createTransferExecutor>[1];
type Dependencies = Parameters<typeof createTransferExecutor>[2];
type Outcome = Awaited<ReturnType<ReturnType<typeof createTransferExecutor>>>;
type Denial = Extract<Outcome, { kind: "denied" }>["observation"];
type ExecutorError = Extract<Outcome, { kind: "error" }>["code"];
type Action = NonNullable<ReturnType<ReturnType<typeof openTransferActionStore>["findByHash"]>>;
type Config = Readonly<{
  databasePath: string;
  verifiedManifest: Manifest;
  executionFor: (binding: Binding) => Dependencies;
  receiptTransport?: Parameters<typeof createTransferReconciler>[1];
  assertStorage?: () => void;
  recoveryOrigin?: string;
  rehearsal?: boolean;
}>;

const targetRoles = [...ASSETS, "eligibilityRegistry", "policyRegistry"] as const;
const hashPattern = /^0x(?!0{64}$)[0-9a-fA-F]{64}$/;
const noStore = { "Cache-Control": "no-store" };
const errors = {
  invalid: [400, "INVALID_INPUT", "Requisição de transferência inválida.", false],
  missing: [401, "NOT_AUTHORIZED", "Inicie uma sessão de demonstração válida.", false],
  forbidden: [403, "NOT_AUTHORIZED", "Esta sessão não pode acessar a transferência.", false],
  notFound: [404, "NOT_AUTHORIZED", "Transferência indisponível para esta sessão.", false],
  conflict: [409, "IDEMPOTENCY_CONFLICT", "A chave já está vinculada a outra transferência.", false],
  occupied: [409, "TX_STATUS_UNKNOWN", "Esta sessão já tem uma transferência pendente.", true],
  snapshot: [503, "SNAPSHOT_UNAVAILABLE", "Estado da demonstração indisponível.", true],
  rpc: [503, "RPC_UNAVAILABLE", "Consulta à rede indisponível.", true],
} as const;
const executorErrors = {
  INVALID_INPUT: "invalid",
  NOT_AUTHORIZED: "forbidden",
  SNAPSHOT_UNAVAILABLE: "snapshot",
  RPC_UNAVAILABLE: "rpc",
  IDEMPOTENCY_CONFLICT: "conflict",
  TX_STATUS_UNKNOWN: "occupied",
} as const satisfies Record<ExecutorError, keyof typeof errors>;

const materialCodes = {
  WALLET_SUSPENDED_OR_UNLINKED: "PARTY_NOT_APPROVED",
  ORIGIN_NOT_APPROVED: "PARTY_NOT_APPROVED",
  RECIPIENT_NOT_APPROVED: "PARTY_NOT_APPROVED",
  APPROVAL_EXPIRED: "APPROVAL_EXPIRED",
  JURISDICTION_BLOCKED: "JURISDICTION_BLOCKED",
  LOCKUP_ACTIVE: "LOCKUP_ACTIVE",
  CONCENTRATION_LIMIT: "CONCENTRATION_LIMIT",
} as const satisfies Record<NonNullable<Denial["materialResult"]["primaryReason"]>, ApiError["code"]>;

function error(
  status: number, code: ApiError["code"], message: string, retryable: boolean,
  requestId: string = randomUUID(), details: ApiError["details"] = {},
) {
  const body: ApiError = { requestId, code, message, retryable, action: "TRANSFER", details };
  return Response.json(body, { status, headers: noStore });
}

function denied(observation: Denial) {
  const { materialResult, execution, origin, snapshot, policyRef } = observation;
  const reason = materialResult.primaryReason;
  const code = !materialResult.allowed && reason ? materialCodes[reason] :
    !execution.allowed && execution.code === "BALANCE_TOO_LOW" ? execution.code : null;
  if (!code) return error(...errors.snapshot);
  return error(422, code, "A transferência foi negada na consulta.", false, undefined, {
    origin, blockNumber: snapshot.blockNumber, blockHash: snapshot.blockHash, manifestHash: snapshot.manifestHash,
    configHash: policyRef.configHash, activationEpoch: policyRef.activationEpoch,
    failureMask: materialResult.failureMask, primaryReason: reason,
    availableAt: materialResult.availableAt, maxIncomingAtoms: materialResult.maxIncomingAtoms,
  });
}

function unknown(requestId: string, txHash?: Hash32) {
  return error(202, "TX_STATUS_UNKNOWN", "A transferência aguarda reconciliação.", true, requestId, {
    status: "UNKNOWN", ...(txHash ? { txHash } : {}),
  });
}

function statusOf(action: Action) {
  return { requestId: action.requestId, status: action.state, ...(action.txHash ? { txHash: action.txHash } : {}) };
}

function configuredBindings(manifest: Manifest) {
  const { chainId, manifestHash, instances } = structuredClone(manifest);
  if (chainId !== SEPOLIA_CHAIN_ID || !hashPattern.test(manifestHash) || !instances.length) {
    throw new Error("Verified G1 manifest required");
  }
  const bindings = new Map(instances.map(({ instanceId, targets, sender, recipients }) => {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(instanceId) ||
        targetRoles.some((role) => !hashPattern.test(targets[role].codeHash))) throw new Error("Invalid transfer binding");
    const addresses = [sender, ...targetRoles.map((role) => targets[role].address),
      ...RECIPIENT_ROLES.map((role) => recipients[role])].map(normalizeScenarioAddress).sort();
    if (new Set(addresses).size !== addresses.length) throw new Error("Overlapping transfer binding");
    const binding = Object.freeze({
      chainId, manifestHash, instanceId, sender,
      targets: Object.freeze({
        EURf: Object.freeze(targets.EURf), USDf: Object.freeze(targets.USDf),
        eligibilityRegistry: Object.freeze(targets.eligibilityRegistry), policyRegistry: Object.freeze(targets.policyRegistry),
      }),
      recipients: Object.freeze(recipients),
    });
    return [instanceId, { addresses, binding }] as const;
  }));
  if (bindings.size !== instances.length) throw new Error("Duplicate transfer binding");
  return bindings;
}

/** Only trusted server composition may inject a verified manifest and execution dependencies. */
export function createTransferHttp(config?: Config) {
  let bindings: ReturnType<typeof configuredBindings> | undefined;
  const databasePath = config?.databasePath;
  const executionFor = config?.executionFor;
  const receiptTransport = config?.receiptTransport;
  const assertStorage = config?.assertStorage;
  if (config) {
    try {
      bindings = configuredBindings(config.verifiedManifest);
    } catch {
      // Malformed configuration disables both handlers.
    }
  }

  async function withReservation(
    request: Request,
    handle: (path: string, token: string, binding: Binding, executeFor: Config["executionFor"]) => Response | Promise<Response>,
  ) {
    const token = leaseToken(request);
    if (!token) return error(...errors.missing);
    if (!databasePath || !bindings || !executionFor) return error(...errors.snapshot);
    try {
      assertStorage?.();
      const lease = resolveActiveLease(databasePath, token);
      if (!lease) return error(...errors.missing);
      if (lease.kind !== "real") return error(...errors.forbidden);
      const scope = bindings.get(lease.instanceId);
      if (!scope || !matchesReservation(lease, scope.addresses)) return error(...errors.forbidden);

      return await handle(databasePath, token, scope.binding, executionFor);
    } catch {
      return error(...errors.snapshot);
    }
  }

  return {
    /** Internal operator pass. Resume at nextAfter, then start from zero on the next sweep. */
    async reconcilePending(after = 0, limit = 10) {
      if (!databasePath || !bindings || !executionFor || !receiptTransport) throw new Error("Reconciliation unavailable");
      if (!Number.isSafeInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1 || limit > 25) {
        throw new Error("Invalid reconciliation bounds");
      }
      assertStorage?.();
      const store = openTransferActionStore(databasePath);
      try {
        const reconcile = createTransferReconciler(store, receiptTransport);
        const page = store.pendingPage(after, limit);
        const results = [];
        for (const pending of page) {
          const scope = bindings.get(pending.instanceId);
          if (!scope || executionFor(scope.binding).admission?.bindingHash !== pending.bindingHash ||
              !matchesReservation({ kind: "real", instanceId: pending.instanceId,
                addresses: store.reservedAddresses(pending.instanceId) }, scope.addresses)) {
            results.push({ requestId: pending.requestId, kind: "pending", reason: "INVALID_BINDING" });
            continue;
          }
          const { binding } = scope;
          const result = await reconcile(pending, {
            ...binding, tokens: { EURf: binding.targets.EURf.address, USDf: binding.targets.USDf.address },
          });
          results.push({ requestId: pending.requestId, ...result });
        }
        return { results, nextAfter: page.length === limit ? page.at(-1)?.position ?? null : null };
      } finally {
        store.close();
      }
    },

    async postAction(request: Request) {
      const recover = isRecoveryRequest(request);
      const browserWrite = config?.recoveryOrigin !== undefined &&
        (request.headers.has("origin") || request.headers.has("sec-fetch-site"));
      if ((browserWrite || recover || config?.rehearsal) && !recoveryOriginMatches(request, config?.recoveryOrigin)) {
        return error(...errors.forbidden);
      }
      const input: unknown = await request.json().catch(() => null);
      const idempotencyKey = request.headers.get("Idempotency-Key");
      if (!idempotencyKey?.trim() || idempotencyKey.length > 256 || new URL(request.url).search || !isDemoAction(input) || input.action !== "TRANSFER") {
        return error(...errors.invalid);
      }
      return withReservation(request, async (path, token, binding, executeFor) => {
        const store = openTransferActionStore(path);
        let result: Outcome;
        try {
          result = await createTransferExecutor(store, binding, executeFor(binding))({
            token, instanceId: binding.instanceId, idempotencyKey, input, recover,
          });
        } finally {
          store.close();
        }
        if (result.kind === "denied") return denied(result.observation);
        if (result.kind === "error") {
          const requestId = "requestId" in result ? result.requestId : undefined;
          if (result.code === "TX_STATUS_UNKNOWN" && requestId) return unknown(requestId);
          const [status, code, message, retryable] = errors[executorErrors[result.code]];
          return error(status, code, message, retryable, requestId);
        }
        const { action } = result;
        if (action.state === "UNKNOWN") return unknown(action.requestId, action.txHash ?? undefined);
        const status = action.state === "MINED_SUCCESS" || action.state === "MINED_REVERT" ? 200 : 202;
        return Response.json(statusOf(action), { status, headers: noStore });
      });
    },

    async getAttempt(request: Request) {
      const key = request.headers.get("Idempotency-Key");
      if (!key?.trim() || key.length > 256 || new URL(request.url).search) return error(...errors.invalid);
      return withReservation(request, (path, token, binding) => {
        const action = readTransferAction(path, { token, instanceId: binding.instanceId, key });
        return action ? Response.json({ ...statusOf(action), receipt: action.receipt }, { headers: noStore }) :
          error(...errors.notFound);
      });
    },

    async getTransaction(request: Request, hash: string) {
      if (!hashPattern.test(hash) || new URL(request.url).search) return error(...errors.invalid);
      return withReservation(request, (path, token, binding) => {
        const action = readTransferAction(path, { token, instanceId: binding.instanceId, txHash: hash as Hash32 });
        if (!action) return error(...errors.notFound);
        return Response.json({ ...statusOf(action), receipt: action.receipt }, { headers: noStore });
      });
    },
  };
}

// Default web routes stay offline until a verified bootstrap and a dedicated
// signer are authorized. No runtime environment flag enables execution here.
export const offlineTransferHttp = createTransferHttp();

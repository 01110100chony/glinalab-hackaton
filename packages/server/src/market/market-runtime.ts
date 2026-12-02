import { versions } from "node:process";
import type { Hash32, PolicyConfigJson } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import { BaseError, createPublicClient, HttpRequestError, SocketClosedError, TimeoutError } from "viem";
import type { Transport } from "viem";
import { createLocalMarketAdapter } from "../../../chain/src/market-local.ts";
import type { MarketBinding, MarketActor, MarketCursor } from "../../../chain/src/market-local.ts";
import type { LensTarget, PolicyCase } from "../../../chain/src/policy-comparison.ts";
import { verifySignedCall } from "../../../chain/src/transfer-envelope.ts";
import type { TransferDraft, TransferFeeLimits } from "../../../chain/src/transfer-envelope.ts";
import { createCallReceiptReader } from "../../../chain/src/transfer-receipt.ts";
import { openLocalMarketStore } from "./market-store.ts";
import type { MarketLimits } from "./market-store.ts";
import type { PublicAcquisition } from "../session/g1-admission.ts";
import { evaluationMarketGas, evaluationMarketStep } from "../session/evaluation-profile.ts";
import type { EvaluationProfile } from "../session/evaluation-profile.ts";
import { assertRehearsalDraft, checkRehearsalBinding, confirmRehearsalNonce, rehearsalLimits, rehearsalStep } from "../session/rehearsal.ts";
import type { Rehearsal } from "../session/rehearsal.ts";
import { verifyMarketRehearsal } from "./rehearsal-evidence.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Local Market runtime is server-only");

type Serialized = Parameters<typeof verifySignedCall>[0];
type Config = Readonly<{
  databasePath: string;
  binding: MarketBinding;
  transport: Transport;
  // A controller supplies preparation and submission as distinct operations.
  prepare: (role: MarketActor, draft: TransferDraft, limits: TransferFeeLimits, beforeSign?: () => void) => Promise<Serialized>;
  submit: (bytes: Serialized) => Promise<string>;
  limits: TransferFeeLimits;
  capacity?: MarketLimits;
  assertStorage?: () => void;
  lens?: LensTarget;
  rehearsal?: Rehearsal;
  evaluation?: EvaluationProfile;
  extendedLogWindows?: boolean;
  executionReady?: () => boolean;
}>;

function unavailable(error: unknown) {
  const disconnected = error instanceof BaseError && error.walk((cause) =>
    cause instanceof HttpRequestError || cause instanceof SocketClosedError || cause instanceof TimeoutError);
  return disconnected ? "RPC_UNAVAILABLE" as const : "SNAPSHOT_UNAVAILABLE" as const;
}

/** Role is derived from an issued capability, never from DemoAction or a request parameter.
 */
export function createLocalMarketRuntime({
  databasePath, binding: input, transport, prepare, submit, limits, capacity, assertStorage, lens, rehearsal, evaluation,
  executionReady = () => true, extendedLogWindows = false,
}: Config) {
  if (!databasePath.trim() || databasePath === ":memory:") throw new Error("Persistent fixture database required");
  const binding = structuredClone(input);
  const comparisonLens = lens && Object.freeze({ ...lens });
  if (evaluation && (binding.chainId !== "11155111" || rehearsal)) throw new Error("Invalid Market evaluation binding");
  const writeOpen = () => !evaluation || Date.now() < evaluation.deadline;
  if (binding.chainId === "11155111" && (!capacity || !assertStorage)) throw new Error("Verified Market capacity required");
  const openStore = (readOnly = false) => {
    assertStorage?.();
    return openLocalMarketStore(databasePath, binding, capacity, readOnly, rehearsal, evaluation);
  };
  const fees = Object.freeze({ ...limits });
  const adapter = createLocalMarketAdapter(transport, binding, extendedLogWindows ? 512n : 32n);
  const observe = createCallReceiptReader(transport, binding.chainId);
  const client = createPublicClient({ transport, cacheTime: 0, ccipRead: false });
  if (rehearsal) {
    if (rehearsal.kind !== "g2") throw new Error("Market rehearsal binding required");
    checkRehearsalBinding(rehearsal, binding, (step) => {
      if (step.role === "sender") return null;
      const call = adapter.plan(step.action, step.role);
      return call.ok ? call : null;
    });
  }

  return {
    chainId: binding.chainId,
    cursorScope: `${binding.instanceId}:${binding.manifestHash}`,
    checkStorage() {
      const store = openStore();
      try {
        store.assertWritable();
        if (rehearsal) store.installRehearsal(rehearsal);
      } finally {
        store.close();
      }
    },

    remainingRehearsalBudget() {
      if (!rehearsal) throw new Error("Market rehearsal required");
      const store = openStore(true);
      try {
        const remaining = { seller: 0n, buyer: 0n };
        for (const step of rehearsal.steps) {
          if (step.role !== "sender" && !store.rehearsalEvidence(step.number)) {
            remaining[step.role] += rehearsalLimits(step, fees).maxCostWei;
          }
        }
        return remaining;
      } finally {
        store.close();
      }
    },

    authorize(token: string) {
      const store = openStore(true);
      try {
        return store.authorize(token);
      } finally {
        store.close();
      }
    },

    async preflight(token: string, input: unknown) {
      const store = openStore(true);
      try {
        const actor = store.authorize(token);
        if (!actor) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        if (!isDemoAction(input) || input.action === "TRANSFER") return { ok: false as const, code: "INVALID_INPUT" as const };
        if (rehearsal && (!rehearsal.open() || !rehearsalStep(rehearsal, actor, input))) {
          return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        }
        return await adapter.preflight(input, actor, capacity?.maxAmountAtoms, Boolean(evaluation));
      } catch (error) {
        return { ok: false as const, code: unavailable(error) };
      } finally {
        store.close();
      }
    },

    async policyImpact(token: string, candidate: PolicyConfigJson, cases: readonly PolicyCase[]) {
      if (!comparisonLens) return { ok: false as const, code: "SNAPSHOT_UNAVAILABLE" as const };
      const store = openStore(true);
      try {
        if (!store.authorize(token)) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        const impact = await adapter.policyImpact(comparisonLens, candidate, cases);
        if (!store.authorize(token)) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        return { ok: true as const, ...impact };
      } catch (error) {
        return { ok: false as const, code: unavailable(error) };
      } finally {
        store.close();
      }
    },

    async readPolicyReference(token: string | null) {
      const store = openStore(true);
      try {
        if (token !== null && !store.authorize(token)) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        const active = await adapter.readPolicyReference();
        if (token !== null && !store.authorize(token)) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        assertStorage?.();
        return { ok: true as const, ...active };
      } catch (error) {
        return { ok: false as const, code: unavailable(error) };
      } finally {
        store.close();
      }
    },

    canIssueRehearsal() {
      if (!executionReady() || !rehearsal?.open()) return false;
      const store = openStore(true);
      try {
        return store.canIssue();
      } finally {
        store.close();
      }
    },

    async acquirePublic(instanceId: string, role: MarketActor, acquisition: PublicAcquisition, activeToken: string | null) {
      if (instanceId !== binding.instanceId || binding.chainId !== "11155111" || !executionReady() || !writeOpen() ||
          rehearsal && !rehearsal.open()) {
        return { kind: "unavailable" as const };
      }
      await adapter.verify();
      const store = openStore();
      try {
        return store.acquirePublic(role, acquisition, activeToken);
      } finally {
        store.close();
      }
    },

    async issue(ttlMs = 300_000) {
      if (evaluation || !executionReady() || rehearsal && !rehearsal.open()) return null;
      await adapter.verify();
      const store = openStore();
      try {
        return store.issue(ttlMs);
      } finally {
        store.close();
      }
    },

    async read(token: string, cursor?: MarketCursor, at?: { from: bigint; to: bigint }) {
      const store = openStore(true);
      try {
        const role = store.authorize(token);
        if (!role) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        const book = await adapter.readBook(cursor, at);
        if (store.authorize(token) !== role) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        const open = rehearsal?.open();
        const creation = open && rehearsal?.steps.find((step) => step.role === role &&
          (step.action.action === "CREATE_OFFER" || step.action.action === "CREATE_PROPOSAL"))?.action;
        const evaluationExpiresAt = store.evaluationExpiresAt(token);
        const session = {
          role,
          ...(evaluationExpiresAt && { evaluationExpiresAt }),
          ...(rehearsal && { rehearsal: {
            state: open ? "open" as const : "closed" as const,
            ...(creation && creation.action === "CREATE_OFFER" && { offerExpiresAt: creation.args.expiresAt }),
            ...(creation && creation.action === "CREATE_PROPOSAL" &&
              { proposalRequestedExpiresAt: creation.args.requestedExpiresAt }),
          } }),
        };
        return { ok: true as const, ...book, session };
      } catch (error) {
        return { ok: false as const, code: unavailable(error) };
      } finally {
        store.close();
      }
    },

    async execute(token: string, key: string, input: unknown, recover = false) {
      if (!isDemoAction(input) || input.action === "TRANSFER") return { ok: false as const, code: "INVALID_INPUT" as const };
      const action = structuredClone(input);
      const store = openStore();
      let requestId: string | undefined;
      let claimId: string | undefined;
      let crossedSigningFence = false;
      try {
        const actor = store.authorize(token);
        if (!actor) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        const replay = store.lookup(token, key, action);
        const evaluationStep = evaluation ? evaluationMarketStep(action) : null;
        if (evaluation && !evaluationStep) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        const step = rehearsalStep(rehearsal, actor, action);
        const authorized = () => {
          if (!writeOpen() || rehearsal && (!step || !rehearsal.open()) ||
              evaluation && store.authorize(token) !== actor) throw new Error("Market execution window closed");
        };
        if (replay) {
          if (!replay.ok || !recover || replay.action.status !== "CREATED") return replay;
          if (!writeOpen() || rehearsal && (!step || !rehearsal.open())) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
          if (!executionReady()) return { ok: false as const, code: "SNAPSHOT_UNAVAILABLE" as const };
          const acquired = store.reserve(token, key, action, true);
          if (!acquired?.ok || !("claimId" in acquired) || !acquired.claimId) return acquired;
          requestId = acquired.action.requestId;
          claimId = acquired.claimId;
        }
        if (!writeOpen() || rehearsal && (!step || !rehearsal.open())) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        if (!executionReady()) return { ok: false as const, code: "SNAPSHOT_UNAVAILABLE" as const };
        const call = adapter.plan(action, actor);
        if (!call.ok) return call;
        const observation = await adapter.preflight(action, actor, capacity?.maxAmountAtoms, Boolean(evaluation));
        if (!observation.ok) {
          // A concurrent submission may have changed the state observed by preflight.
          // A recovery that already owns a claim must still honor its own denial.
          return requestId ? observation : store.lookup(token, key, action) ?? observation;
        }

        assertStorage?.();
        if (!requestId) {
          const reservation = store.reserve(token, key, action);
          if (!reservation?.ok || !reservation.created) return reservation;
          requestId = reservation.action.requestId;
          claimId = "claimId" in reservation ? reservation.claimId : undefined;
        }
        const witness = rehearsal && step ? () => verifyMarketRehearsal(client, rehearsal, step, action,
          binding.market.address, store.rehearsalEvidence) : undefined;
        if (witness) await witness();
        const nonce = step ? await confirmRehearsalNonce(client, step) :
          await client.getTransactionCount({ address: call.sender, blockTag: "pending" });
        if (!Number.isSafeInteger(nonce) || nonce < 0) throw new Error("Invalid fixture nonce");
        const draft = Object.freeze<TransferDraft>({
          chainId: Number(binding.chainId), from: call.sender, to: call.target, data: call.data, value: 0n, nonce,
        });
        if (step) assertRehearsalDraft(step, draft, call.data);
        const limits = rehearsalLimits(step, fees);
        const approvedGas = evaluationStep ? evaluationMarketGas[evaluationStep] : limits.maxGas;
        const maxGas = approvedGas < limits.maxGas ? approvedGas : limits.maxGas;
        const actionCost = maxGas * limits.maxFeePerGas;
        const approvedLimits = evaluationStep ?
          { ...limits, maxGas, maxCostWei: actionCost < limits.maxCostWei ? actionCost : limits.maxCostWei } : limits;
        assertStorage?.();
        store.assertClaim(requestId, claimId);
        authorized();
        const bytes = await prepare(actor, draft, approvedLimits, rehearsal || evaluation ? () => {
          assertStorage?.();
          store.assertClaim(requestId!, claimId);
          authorized();
        } : undefined);
        const txHash = await verifySignedCall(bytes, draft, approvedLimits);
        const metadata = { requestId, nonce: String(nonce), txHash };
        assertStorage?.();
        const signed = store.record({ ...metadata, state: "SIGNED" }, token, claimId);
        if (!signed.applied) return { ok: true as const, created: false, action: signed.action };
        crossedSigningFence = true;
        let state: "BROADCAST" | "UNKNOWN" = "UNKNOWN";
        try {
          if (step && witness) {
            await witness();
            await confirmRehearsalNonce(client, step);
          }
          authorized();
          assertStorage?.();
          const returned = await submit(bytes);
          if (typeof returned === "string" && returned.toLowerCase() === txHash) state = "BROADCAST";
        } catch {
          // The attempt crossed the transport boundary. Keep it fenced.
        }
        try {
          return {
            ok: true as const, created: true,
            action: store.record({ ...metadata, state }).action,
          };
        } catch {
          const recorded = store.find(token, txHash);
          if (recorded?.receipt) return { ok: true as const, created: true, action: recorded };
          return { ok: false as const, code: "TX_STATUS_UNKNOWN" as const, requestId };
        }
      } catch (error) {
        return { ok: false as const, code: unavailable(error), ...(requestId ? { requestId } : {}) };
      } finally {
        if (requestId && claimId && !crossedSigningFence) {
          try {
            store.releaseClaim(requestId, claimId);
          } catch {
            // The reusable CREATED action is fenced until the claim expires.
          }
        }
        store.close();
      }
    },

    authorizeReceipt(token: string) {
      const store = openStore(true);
      try {
        return store.authorizeReceipt(token);
      } finally {
        store.close();
      }
    },

    getTransaction(token: string, hash: Hash32, receiptOnly = false) {
      const store = openStore(true);
      try {
        return store.find(token, hash, receiptOnly);
      } finally {
        store.close();
      }
    },

    getAttempt(token: string, key: string, receiptOnly = false) {
      const store = openStore(true);
      try {
        return store.findByKey(token, key, receiptOnly);
      } finally {
        store.close();
      }
    },

    async reconcile() {
      const store = openStore();
      try {
        const pending = store.pending();
        if (!pending) return { kind: "idle" as const };
        const { actor, input, requestId, txHash, nonce } = pending;
        if (!txHash || nonce === null) return { kind: "pending" as const, reason: "AWAITING_SIGNED_METADATA" as const };
        const call = adapter.plan(input, actor);
        if (!call.ok) return { kind: "pending" as const, reason: "INVALID_BINDING" as const };
        await adapter.checkBoundSeed();
        const result = await observe({ sender: call.sender, target: call.target, calldata: call.data, txHash, nonce });
        if (result.kind === "pending") return result;
        assertStorage?.();
        const { receipt } = result;
        const recorded = store.record({
          requestId, nonce, txHash, receipt, state: receipt.status === "success" ? "MINED_SUCCESS" : "MINED_REVERT",
        });
        return { kind: "recorded" as const, ...recorded };
      } finally {
        store.close();
      }
    },
  };
}

import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { DemoAction } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import { transferDraft, verifySignedTransfer } from "../../../chain/src/transfer-envelope.ts";
import type { TransferDraft, TransferFeeLimits } from "../../../chain/src/transfer-envelope.ts";
import type { createTransferPreflight } from "../../../chain/src/transfer-preflight.ts";
import type { openTransferActionStore, TransferAdmission } from "./action-store.ts";
import { assertRehearsalDraft, rehearsalLimits, rehearsalStep } from "../session/rehearsal.ts";
import type { RehearsalStep } from "../session/rehearsal.ts";

type Store = ReturnType<typeof openTransferActionStore>;
type Deployment = Parameters<typeof createTransferPreflight>[2];
type Serialized = Parameters<typeof verifySignedTransfer>[0];
type Transfer = Extract<DemoAction, { action: "TRANSFER" }>;
type ExecutionDependencies = Readonly<{
  // The controller binds this reader to the same verified deployment.
  preflight: ReturnType<typeof createTransferPreflight>;
  nonce: (sender: Deployment["sender"], step?: RehearsalStep) => Promise<number>;
  prepare: (draft: TransferDraft, limits: TransferFeeLimits, beforeSign?: () => void) => Promise<Serialized>;
  submit: (serialized: Serialized) => Promise<string>;
  limits: TransferFeeLimits;
  admission?: TransferAdmission;
  executionEnabled?: boolean;
  writeDeadline?: number;
}>;

const failure = (
  code: "INVALID_INPUT" | "NOT_AUTHORIZED" | "SNAPSHOT_UNAVAILABLE" | "RPC_UNAVAILABLE" | "TX_STATUS_UNKNOWN",
  requestId?: string,
) => ({ kind: "error" as const, code, ...(requestId ? { requestId } : {}) });

/** Internal service. Only a controller may pass an authenticated lease, a
 * verified deployment, and the injected preparation/transport dependencies.
 */
export function createTransferExecutor(
  store: Pick<Store, "lookupReservation" | "reserve" | "record" | "findByHash" | "assertClaim" | "releaseClaim">,
  binding: Readonly<Deployment & { chainId: typeof SEPOLIA_CHAIN_ID; instanceId: string }>,
  dependencies: ExecutionDependencies,
) {
  const { chainId, instanceId, manifestHash, sender } = binding;
  const targets = { EURf: binding.targets.EURf.address, USDf: binding.targets.USDf.address };
  const recipients = { ...binding.recipients };
  const limits = Object.freeze({ ...dependencies.limits });
  const { preflight, nonce, prepare, submit, admission, executionEnabled = true, writeDeadline } = dependencies;

  return async (request: { token: string; instanceId: string; idempotencyKey: string; input: unknown; recover?: boolean }) => {
    if (!isDemoAction(request.input) || request.input.action !== "TRANSFER") return failure("INVALID_INPUT");
    if (chainId !== SEPOLIA_CHAIN_ID || request.instanceId !== instanceId) return failure("NOT_AUTHORIZED");

    const { asset, recipientRole, amountAtoms } = request.input.args;
    if (writeDeadline !== undefined && (asset !== "EURf" || recipientRole !== "approved")) return failure("NOT_AUTHORIZED");
    const input: Transfer = Object.freeze({ action: "TRANSFER", args: Object.freeze({ asset, recipientRole, amountAtoms }) });
    const profile = admission?.rehearsal;
    const step = rehearsalStep(profile, "sender", input);
    const writeOpen = () => writeDeadline === undefined || Date.now() < writeDeadline;
    const reservation = { token: request.token, instanceId, idempotencyKey: request.idempotencyKey, input };
    const authorized = () => {
      if (!writeOpen() || profile && (!step || !profile.open()) ||
          writeDeadline !== undefined && !store.lookupReservation(reservation)?.ok) throw new Error("Transfer execution window closed");
    };
    let requestId: string | undefined;
    let claimId: string | undefined;
    let signed: { requestId: string; nonce: string; txHash: Awaited<ReturnType<typeof verifySignedTransfer>> } | undefined;
    try {
      const replay = store.lookupReservation(reservation);
      if (replay && !replay.ok) return { kind: "error" as const, code: replay.code };
      if (replay) {
        if (!request.recover || replay.action.state !== "CREATED") return { kind: "existing" as const, action: replay.action };
        if (!writeOpen() || profile && (!step || !profile.open())) return failure("NOT_AUTHORIZED");
        if (!executionEnabled) return failure("SNAPSHOT_UNAVAILABLE");
        const recovered = store.reserve(reservation, admission, { recover: true });
        if (!recovered.ok) return { kind: "error" as const, code: recovered.code };
        if (!recovered.claimId) return { kind: "existing" as const, action: recovered.action };
        claimId = recovered.claimId;
        requestId = recovered.action.requestId;
      }

      if (!writeOpen() || profile && (!step || !profile.open())) return failure("NOT_AUTHORIZED");
      if (!executionEnabled) return failure("SNAPSHOT_UNAVAILABLE");
      const observation = await preflight(input);
      if (!observation.ok) return failure(observation.code);
      if (observation.chainId !== chainId || observation.origin !== "eth_call" ||
          observation.snapshot.manifestHash.toLowerCase() !== manifestHash.toLowerCase() ||
          observation.asset !== asset || observation.recipientRole !== recipientRole ||
          observation.amountAtoms !== amountAtoms ||
          observation.materialResult.allowed !== (observation.materialResult.failureMask === "0") ||
          (!observation.materialResult.allowed && (observation.execution.allowed || observation.execution.code !== "TRANSFER_RESTRICTED")) ||
          (observation.materialResult.allowed && !observation.execution.allowed && observation.execution.code !== "BALANCE_TOO_LOW")) {
        return failure("SNAPSHOT_UNAVAILABLE");
      }
      if (!observation.materialResult.allowed || !observation.execution.allowed) {
        return { kind: "denied" as const, observation };
      }

      if (!requestId) {
        const result = store.reserve(reservation, admission, { recover: false });
        if (!result.ok) return { kind: "error" as const, code: result.code };
        if (!result.created) return { kind: "existing" as const, action: result.action };
        requestId = result.action.requestId;
        claimId = result.claimId;
      }
      const draft = transferDraft(sender, targets[asset], recipients[recipientRole], amountAtoms, await nonce(sender, step));
      if (step) assertRehearsalDraft(step, draft, draft.data);
      const approvedLimits = rehearsalLimits(step, limits);
      store.assertClaim(requestId, claimId);
      authorized();
      const serialized = await prepare(draft, approvedLimits, profile || writeDeadline !== undefined ? () => {
        store.assertClaim(requestId!, claimId);
        authorized();
      } : undefined);
      const txHash = await verifySignedTransfer(serialized, draft, approvedLimits);
      const metadata = { requestId, nonce: String(draft.nonce), txHash };
      const recorded = store.record({ ...metadata, state: "SIGNED" }, reservation, claimId, profile);
      if (!recorded.applied) return { kind: "existing" as const, action: recorded.action };
      signed = metadata;

      // Durable SIGNED is the one-time gate. Never call submit on a replay.
      if (step) {
        await nonce(sender, step);
      }
      authorized();
      const returnedHash = await submit(serialized);
      const state = typeof returnedHash === "string" && returnedHash.toLowerCase() === txHash ? "BROADCAST" : "UNKNOWN";
      return { kind: "attempted" as const, action: store.record({ ...metadata, state }).action };
    } catch {
      if (!signed) return failure("SNAPSHOT_UNAVAILABLE", requestId);

      // An exception after crossing the transport boundary must retain the fence.
      try {
        return { kind: "attempted" as const, action: store.record({ ...signed, state: "UNKNOWN" }).action };
      } catch {
        // A concurrent reconciler may already have recorded a terminal receipt.
        try {
          const action = store.findByHash({ token: reservation.token, instanceId, txHash: signed.txHash });
          if (action?.receipt) return { kind: "attempted" as const, action };
        } catch {
          // Storage is unavailable. SIGNED is durable and still reconciliable.
        }
        return failure("TX_STATUS_UNKNOWN", signed.requestId);
      }
    } finally {
      if (requestId && claimId && !signed) {
        try {
          store.releaseClaim(requestId, claimId);
        } catch {
          // A crashed or unavailable executor is fenced by the claim deadline.
        }
      }
    }
  };
}

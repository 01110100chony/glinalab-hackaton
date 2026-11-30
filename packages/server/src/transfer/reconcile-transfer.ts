import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { Address, Asset, RecipientRole } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import { createTransferReceiptReader } from "../../../chain/src/transfer-receipt.ts";
import type { openTransferActionStore } from "./action-store.ts";

type ActionStore = ReturnType<typeof openTransferActionStore>;
type PendingAction = ReturnType<ActionStore["listPending"]>[number];
type VerifiedTransferBinding = Readonly<{
  chainId: typeof SEPOLIA_CHAIN_ID;
  instanceId: string;
  sender: Address;
  tokens: Readonly<Record<Asset, Address>>;
  recipients: Readonly<Record<RecipientRole, Address>>;
}>;

/** Supply a trusted controller binding after checking the deployment manifest.
 * The pending action comes from store.listPending(), independently of lease expiry.
 */
export function createTransferReconciler(store: Pick<ActionStore, "record">, transport: Parameters<typeof createTransferReceiptReader>[0]) {
  const observe = createTransferReceiptReader(transport);
  return async (pending: PendingAction, binding: VerifiedTransferBinding) => {
    const { chainId, instanceId, state, txHash, nonce, requestId, input } = pending;
    if (chainId !== SEPOLIA_CHAIN_ID || binding.chainId !== SEPOLIA_CHAIN_ID || binding.instanceId !== instanceId ||
        !isDemoAction(input) || input.action !== "TRANSFER") {
      return { kind: "pending" as const, reason: "INVALID_BINDING" as const };
    }
    if (state === "CREATED" && txHash === null && nonce === null) {
      return { kind: "pending" as const, reason: "AWAITING_SIGNED_METADATA" as const };
    }
    if ((state !== "SIGNED" && state !== "BROADCAST" && state !== "UNKNOWN") || !txHash || nonce === null) {
      return { kind: "pending" as const, reason: "INVALID_BINDING" as const };
    }

    const { asset, recipientRole, amountAtoms } = input.args;
    const observation = await observe({
      txHash, nonce, amountAtoms,
      sender: binding.sender,
      target: binding.tokens[asset],
      recipient: binding.recipients[recipientRole],
    });
    if (observation.kind === "pending") return observation;

    // No RPC, timeout or lease check between final canonicality read and record().
    const { receipt } = observation;
    const result = store.record({
      requestId, nonce, txHash, receipt,
      state: receipt.status === "success" ? "MINED_SUCCESS" : "MINED_REVERT",
    });
    return { kind: "recorded" as const, ...result };
  };
}

import { versions } from "node:process";
import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { Address, Asset, Hash32, RecipientRole, SnapshotRefJson } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import {
  BaseError, BlockNotFoundError, ContractFunctionRevertedError, ContractFunctionZeroDataError, createPublicClient, keccak256,
} from "viem";
import type { Transport } from "viem";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "./abi/transfer.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Transfer preflight is server-only");

type Target = Asset | "eligibilityRegistry" | "policyRegistry";
type Deployment = Readonly<{
  manifestHash: Hash32;
  targets: Readonly<Record<Target, Readonly<{ address: Address; codeHash: Hash32 }>>>;
  sender: Address;
  recipients: Readonly<Record<RecipientRole, Address>>;
}>;
type Environment = { kind: "anvil" } | { kind: "sepolia"; authorized: true };

type FailureCode = "INVALID_INPUT" | "NOT_AUTHORIZED" | "SNAPSHOT_UNAVAILABLE" | "RPC_UNAVAILABLE";
class PreflightError extends Error {
  readonly code: FailureCode;
  constructor(code: FailureCode) {
    super(code);
    this.code = code;
  }
}

const primaryReasons = [
  null, "WALLET_SUSPENDED_OR_UNLINKED", "ORIGIN_NOT_APPROVED", "RECIPIENT_NOT_APPROVED",
  "APPROVAL_EXPIRED", "JURISDICTION_BLOCKED", "LOCKUP_ACTIVE", "CONCENTRATION_LIMIT",
] as const;

const equalHex = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
const unavailable = () => new PreflightError("SNAPSHOT_UNAVAILABLE");

function classifyReadError(error: unknown): FailureCode {
  if (error instanceof PreflightError) return error.code;
  const snapshotFailure = error instanceof BaseError && error.walk((cause) =>
    cause instanceof BlockNotFoundError || cause instanceof ContractFunctionZeroDataError ||
    (cause instanceof ContractFunctionRevertedError && Boolean(cause.data || /execution reverted/i.test(cause.shortMessage))) ||
    /header not found|unknown block|block (?:not found|.*not canonical)|missing trie node|historical state|state is not available/i
      .test(cause instanceof BaseError ? `${cause.shortMessage} ${cause.details}` : cause instanceof Error ? cause.message : ""),
  );
  return snapshotFailure ? "SNAPSHOT_UNAVAILABLE" : "RPC_UNAVAILABLE";
}

/** The controller supplies an isolated deployment from the trusted manifest.
 * Anvil is for loopback harnesses. Sepolia authorization belongs to the server
 * controller after S02. No request field selects a network, address or transport.
 */
export function createTransferPreflight(transport: Transport, environment: Environment, deployment: Deployment) {
  const chainId = environment.kind === "anvil" ? 31337 : Number(SEPOLIA_CHAIN_ID);
  const authorized = environment.kind === "anvil" || (environment.kind === "sepolia" && environment.authorized === true);
  const client = createPublicClient({ transport, cacheTime: 0, ccipRead: false });

  async function read(input: unknown, blockNumber?: bigint) {
    try {
      if (!isDemoAction(input) || input.action !== "TRANSFER") throw new PreflightError("INVALID_INPUT");
      if (!authorized || await client.getChainId() !== chainId) throw new PreflightError("NOT_AUTHORIZED");

      const block = await client.getBlock(blockNumber === undefined ? { blockTag: "latest" } : { blockNumber });
      if (block.number === null || !block.hash || typeof block.timestamp !== "bigint" ||
          (blockNumber !== undefined && block.number !== blockNumber)) {
        throw unavailable();
      }
      const at = { blockHash: block.hash, requireCanonical: true } as const;
      const { targets, sender, recipients } = deployment;
      const { asset, recipientRole, amountAtoms } = input.args;
      const recipient = recipients[recipientRole];
      const amount = BigInt(amountAtoms);

      const expectedTargets = [targets.EURf, targets.USDf, targets.eligibilityRegistry, targets.policyRegistry];
      await Promise.all(expectedTargets.map(async ({ address, codeHash }) => {
        const code = await client.getCode({ address, ...at });
        if (!code || !equalHex(keccak256(code), codeHash)) throw unavailable();
      }));

      const token = { address: targets[asset].address, abi: restrictedCurrencyAbi, ...at };
      const registry = { address: targets.eligibilityRegistry.address, abi: eligibilityRegistryAbi, ...at };
      const policies = { address: targets.policyRegistry.address, abi: policyRegistryAbi, ...at };
      const [
        eligibilityAddress, policyAddress, currency, active, senderWallet, recipientWallet,
        senderBalance, recipientBalance, supply, preview,
      ] = await Promise.all([
        client.readContract({ ...token, functionName: "eligibilityRegistry" }),
        client.readContract({ ...token, functionName: "policyRegistry" }),
        client.readContract({ ...token, functionName: "asset" }),
        client.readContract({ ...policies, functionName: "activePolicy" }),
        client.readContract({ ...registry, functionName: "walletState", args: [sender] }),
        client.readContract({ ...registry, functionName: "walletState", args: [recipient] }),
        client.readContract({ ...token, functionName: "balanceOf", args: [sender] }),
        client.readContract({ ...token, functionName: "balanceOf", args: [recipient] }),
        client.readContract({ ...token, functionName: "fixedSupply" }),
        client.readContract({ ...token, functionName: "previewTransfer", args: [sender, recipient, amount] }),
      ]);
      if (!equalHex(eligibilityAddress, registry.address) || !equalHex(policyAddress, policies.address) ||
          currency !== (asset === "EURf" ? 0 : 1) ||
          !equalHex(preview.configHash, active.configHash) ||
          preview.activationEpoch !== active.activationEpoch || primaryReasons[preview.primaryFailure] === undefined) {
        throw unavailable();
      }

      const [senderGroupBalance, recipientGroupBalance, execution] = await Promise.all([
        client.readContract({ ...token, functionName: "groupBalance", args: [senderWallet.groupId] }),
        client.readContract({ ...token, functionName: "groupBalance", args: [recipientWallet.groupId] }),
        simulateTransfer(client, token, sender, recipient, amount),
      ]);
      const canonical = await client.getBlock({ blockNumber: block.number });
      if (canonical.number !== block.number || canonical.hash !== block.hash || canonical.timestamp !== block.timestamp) {
        throw unavailable();
      }

      const snapshot: SnapshotRefJson = {
        manifestHash: deployment.manifestHash,
        blockNumber: String(block.number),
        blockHash: block.hash,
        blockTimestamp: String(block.timestamp),
      };
      return {
        ok: true as const,
        origin: "eth_call" as const,
        chainId: String(chainId),
        snapshot,
        policyRef: { configHash: active.configHash, activationEpoch: String(active.activationEpoch) },
        materialResult: {
          allowed: preview.failureMask === 0n,
          failureMask: String(preview.failureMask),
          primaryReason: primaryReasons[preview.primaryFailure],
          availableAt: String(preview.availableAt),
          maxIncomingAtoms: String(preview.maxIncomingAtoms),
        },
        execution,
        asset,
        recipientRole,
        amountAtoms,
        sender: { groupId: senderWallet.groupId, balanceAtoms: String(senderBalance), groupBalanceAtoms: String(senderGroupBalance) },
        recipient: { groupId: recipientWallet.groupId, balanceAtoms: String(recipientBalance), groupBalanceAtoms: String(recipientGroupBalance) },
        supplyAtoms: String(supply),
      };
    } catch (error) {
      return { ok: false as const, code: classifyReadError(error) };
    }
  }

  return async (input: unknown, blockNumber?: bigint) => {
    const result = await read(input, blockNumber);
    if (!result.ok && result.code === "RPC_UNAVAILABLE" && environment.kind === "sepolia" && blockNumber === undefined) {
      return read(input);
    }
    return result;
  };
}

async function simulateTransfer(
  client: ReturnType<typeof createPublicClient>,
  token: { address: Address; abi: typeof restrictedCurrencyAbi; blockHash: Hash32; requireCanonical: true },
  sender: Address,
  recipient: Address,
  amount: bigint,
) {
  try {
    const { result } = await client.simulateContract({
      ...token, account: sender, functionName: "transfer", args: [recipient, amount],
    });
    if (!result) throw unavailable();
    return { allowed: true as const };
  } catch (error) {
    const revert = error instanceof BaseError && error.walk((cause) => cause instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      switch (revert.data?.errorName) {
        case "TransferRestricted": return { allowed: false as const, code: "TRANSFER_RESTRICTED" as const };
        case "ERC20InsufficientBalance": return { allowed: false as const, code: "BALANCE_TOO_LOW" as const };
        case "ERC20InsufficientAllowance": return { allowed: false as const, code: "ALLOWANCE_TOO_LOW" as const };
      }
    }
    throw error;
  }
}

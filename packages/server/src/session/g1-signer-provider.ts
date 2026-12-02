import { versions } from "node:process";
import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import { BaseError, createPublicClient, HttpRequestError } from "viem";
import type { Address, Hex, TransactionSerializedEIP1559, Transport } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { G1SignerProvider } from "./g1-host.ts";
import { readOperatorFile } from "./operator-file.ts";
import { parseG1Json } from "./verify-g1-manifest.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("G1 signer provider is server-only");

const refPattern = /^key:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const chainId = Number(SEPOLIA_CHAIN_ID);
const invalid = () => new Error("Dedicated G1 signer unavailable");
const isEnvelope = (value: Hex): value is TransactionSerializedEIP1559 => /^0x02(?:[a-f0-9]{2})+$/i.test(value);

function loadAccounts(secretPath: string) {
  const bytes = readOperatorFile(secretPath, 65536, { privateFile: true });
  try {
    const value: unknown = parseG1Json(bytes);
    if (!value || typeof value !== "object" || !("schemaVersion" in value) || value.schemaVersion !== "1" ||
        !("signers" in value) || !value.signers || typeof value.signers !== "object" ||
        Array.isArray(value.signers) || Object.keys(value).length !== 2) throw invalid();

    const entries = Object.entries(value.signers);
    if (!entries.length || entries.length > 256) throw invalid();
    const accounts = new Map<string, ReturnType<typeof privateKeyToAccount>>();
    const used = new Set<string>();
    for (const [ref, key] of entries) {
      if (!refPattern.test(ref) || typeof key !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw invalid();
      const account = privateKeyToAccount(key as Hex);
      const address = account.address.toLowerCase();
      if (used.has(address)) throw invalid();
      used.add(address);
      accounts.set(ref, account);
    }
    return accounts;
  } finally {
    bytes.fill(0);
  }
}

/** Only a verified catalog keyRef can resolve an account. The first
 * provisioning pass reads the local mount and keeps the derived signers in memory.
 */
export function createLocalG1SignerProvider(
  secretPath: string, transport: Transport, minimumBalance: bigint | ((address: Address) => bigint),
  { retryProvisioningBalance = false } = {},
): G1SignerProvider {
  const client = createPublicClient({ transport, cacheTime: 0, ccipRead: false });
  let accounts: ReturnType<typeof loadAccounts> | undefined;
  return {
    async resolveSigner(binding, signal) {
      try {
        if (binding.chainId !== SEPOLIA_CHAIN_ID || signal.aborted) return null;
        const account = (accounts ??= loadAccounts(secretPath)).get(binding.keyRef);
        if (!account || account.address.toLowerCase() !== binding.address.toLowerCase()) return null;
        const query = { address: account.address, blockTag: "pending" } as const;
        const balance = await client.getBalance(query).catch((error: unknown) => {
          const httpError = error instanceof BaseError ? error.walk((cause) => cause instanceof HttpRequestError) : undefined;
          if (!retryProvisioningBalance || signal.aborted || !(httpError instanceof HttpRequestError) ||
              ![502, 503, 504].includes(httpError.status ?? 0)) throw error;
          // Retry this read once within the same single-flight provisioning attempt.
          return client.getBalance(query);
        });
        const required = typeof minimumBalance === "bigint" ? minimumBalance : minimumBalance(account.address);
        if (signal.aborted || balance < required) return null;
        return {
          address: account.address,
          async prepare(draft, limits, beforeSign) {
            try {
              if (draft.chainId !== chainId || draft.from.toLowerCase() !== account.address.toLowerCase() || draft.value !== 0n ||
                  await client.getChainId() !== chainId) throw invalid();
              const [estimate, block, balance] = await Promise.all([
                client.estimateGas({ account: account.address, to: draft.to, data: draft.data, value: draft.value }),
                client.getBlock({ blockTag: "latest" }),
                client.getBalance({ address: account.address, blockTag: "pending" }),
              ]);
              const base = block.baseFeePerGas;
              if (estimate <= 0n || estimate > limits.maxGas || base == null || base < 0n || base > limits.maxFeePerGas) {
                throw invalid();
              }
              // Respect both the gas cap and the worst-case cost of the signed envelope.
              const padded = (estimate * 120n + 99n) / 100n;
              const gas = padded < limits.maxGas ? padded : limits.maxGas;
              const budget = limits.maxCostWei < balance ? limits.maxCostWei : balance;
              const feeBudget = budget / gas;
              const feeCeiling = feeBudget < limits.maxFeePerGas ? feeBudget : limits.maxFeePerGas;
              const desiredFee = base * 2n + limits.maxPriorityFeePerGas;
              const maxFeePerGas = desiredFee < feeCeiling ? desiredFee : feeCeiling;
              if (maxFeePerGas < base || maxFeePerGas <= 0n) throw invalid();
              const room = maxFeePerGas - base;
              const maxPriorityFeePerGas = room < limits.maxPriorityFeePerGas ? room : limits.maxPriorityFeePerGas;
              beforeSign?.();
              const bytes = await account.signTransaction({
                type: "eip1559", chainId, to: draft.to, data: draft.data, nonce: draft.nonce, value: 0n,
                gas, maxFeePerGas, maxPriorityFeePerGas,
              });
              if (!isEnvelope(bytes)) throw invalid();
              return bytes;
            } catch {
              throw invalid();
            }
          },
        };
      } catch {
        return null;
      }
    },
    async submit(bytes) {
      try {
        return await client.request({ method: "eth_sendRawTransaction", params: [bytes] }, { retryCount: 0 });
      } catch {
        throw new Error("G1 submission outcome unavailable");
      }
    },
  };
}

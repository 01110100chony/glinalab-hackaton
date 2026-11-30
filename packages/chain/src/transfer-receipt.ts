import { versions } from "node:process";
import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { Address, Hash32 } from "@lapllace/contracts-api";
import { createPublicClient, encodeFunctionData } from "viem";
import type { Transport } from "viem";
import { restrictedCurrencyAbi } from "./abi/transfer.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Transfer receipt reader is server-only");

const nonZeroHash = /^0x(?!0{64}$)[0-9a-fA-F]{64}$/;
const nonZeroAddress = /^0x(?!0{40}$)[0-9a-fA-F]{40}$/;
const maxUint64 = (1n << 64n) - 1n;

type ExpectedTransfer = Readonly<{
  txHash: Hash32;
  nonce: string;
  sender: Address;
  target: Address;
  recipient: Address;
  amountAtoms: string;
}>;

const isHash = (value: unknown): value is Hash32 => typeof value === "string" && nonZeroHash.test(value);
const equalHex = (value: unknown, expected: string) =>
  typeof value === "string" && value.toLowerCase() === expected.toLowerCase();
const quantity = (value: unknown) =>
  typeof value === "string" && /^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(value) ? BigInt(value) : null;
const hexNumber = (value: bigint): `0x${string}` => `0x${value.toString(16)}`;

function pending(reason: "INVALID_BINDING" | "WRONG_CHAIN" | "RPC_UNAVAILABLE" |
  "RECEIPT_UNAVAILABLE" | "NONCE_ADVANCED_WITHOUT_RECEIPT" | "TRANSACTION_UNAVAILABLE" |
  "METADATA_MISMATCH" | "INSUFFICIENT_CONFIRMATIONS" | "CANONICALITY_CHANGED") {
  return { kind: "pending" as const, reason };
}

export function createTransferReceiptReader(transport: Transport) {
  const observe = createCallReceiptReader(transport, SEPOLIA_CHAIN_ID);
  return (expected: ExpectedTransfer) => {
    if (!nonZeroAddress.test(expected.recipient)) return Promise.resolve(pending("INVALID_BINDING"));
    try {
      const calldata = encodeFunctionData({
        abi: restrictedCurrencyAbi, functionName: "transfer",
        args: [expected.recipient, BigInt(expected.amountAtoms)],
      });
      return observe({ ...expected, calldata });
    } catch {
      return Promise.resolve(pending("INVALID_BINDING"));
    }
  };
}

/** The controller supplies calldata reconstructed from the persisted action and trusted ABI. */
export function createCallReceiptReader(transport: Transport, chainId: "31337" | typeof SEPOLIA_CHAIN_ID) {
  const client = createPublicClient({ transport, cacheTime: 0, ccipRead: false });

  // Caller supplies a persisted action and verified binding. All RPC
  // calls below are read-only and address the predicted hash or bound sender.
  return async (expected: Omit<ExpectedTransfer, "recipient" | "amountAtoms"> & { calldata: `0x${string}` }) => {
    if (!isHash(expected.txHash) || !/^(0|[1-9][0-9]{0,19})$/.test(expected.nonce) ||
        ![expected.sender, expected.target].every((value) => nonZeroAddress.test(value)) ||
        !/^0x(?:[0-9a-f]{2}){4,}$/i.test(expected.calldata)) {
      return pending("INVALID_BINDING");
    }
    const nonce = BigInt(expected.nonce);
    if (nonce > maxUint64) return pending("INVALID_BINDING");
    try {
      const chain = await client.request({ method: "eth_chainId" });
      if (quantity(chain) !== BigInt(chainId)) return pending("WRONG_CHAIN");

      const receipt = await client.request({ method: "eth_getTransactionReceipt", params: [expected.txHash] });
      if (!receipt || receipt.blockHash == null || receipt.blockNumber == null || receipt.transactionIndex == null) {
        const count = quantity(await client.request({
          method: "eth_getTransactionCount", params: [expected.sender, "latest"],
        }));
        return pending(count !== null && count > nonce ? "NONCE_ADVANCED_WITHOUT_RECEIPT" : "RECEIPT_UNAVAILABLE");
      }

      const blockNumber = quantity(receipt.blockNumber);
      const txIndex = quantity(receipt.transactionIndex);
      if (!equalHex(receipt.transactionHash, expected.txHash) || !equalHex(receipt.from, expected.sender) ||
          !equalHex(receipt.to, expected.target) || !isHash(receipt.blockHash) ||
          blockNumber === null || blockNumber > maxUint64 || txIndex === null ||
          (receipt.status !== "0x1" && receipt.status !== "0x0")) {
        return pending("METADATA_MISMATCH");
      }
      const { blockHash } = receipt;
      const transaction = await client.request({ method: "eth_getTransactionByHash", params: [expected.txHash] });
      if (!transaction) return pending("TRANSACTION_UNAVAILABLE");

      if (!equalHex(transaction.hash, expected.txHash) || !equalHex(transaction.from, expected.sender) ||
          !equalHex(transaction.to, expected.target) || quantity(transaction.nonce) !== nonce ||
          quantity(transaction.value) !== 0n || !equalHex(transaction.input, expected.calldata) ||
          !equalHex(transaction.blockHash, blockHash) || quantity(transaction.blockNumber) !== blockNumber ||
          quantity(transaction.transactionIndex) !== txIndex ||
          ("chainId" in transaction && transaction.chainId !== undefined && quantity(transaction.chainId) !== BigInt(chainId))) {
        return pending("METADATA_MISMATCH");
      }

      const canonicalInclusion = async () => {
        const block = await client.request({ method: "eth_getBlockByNumber", params: [hexNumber(blockNumber), false] });
        return block && equalHex(block.hash, blockHash) && quantity(block.number) === blockNumber &&
          Array.isArray(block.transactions) && txIndex < BigInt(block.transactions.length) &&
          equalHex(block.transactions[Number(txIndex)], expected.txHash);
      };
      if (!await canonicalInclusion()) return pending("CANONICALITY_CHANGED");

      // Inclusion counts as the first confirmation. A canonical child provides the second.
      const child = await client.request({ method: "eth_getBlockByNumber", params: [hexNumber(blockNumber + 1n), false] });
      if (!child) return pending("INSUFFICIENT_CONFIRMATIONS");
      if (!isHash(child.hash) || equalHex(child.hash, blockHash) || quantity(child.number) !== blockNumber + 1n ||
          !equalHex(child.parentHash, blockHash) || !await canonicalInclusion()) {
        return pending("CANONICALITY_CHANGED");
      }

      return {
        kind: "confirmed" as const,
        receipt: {
          transactionHash: expected.txHash,
          blockHash,
          blockNumber: String(blockNumber),
          status: receipt.status === "0x1" ? "success" as const : "reverted" as const,
        },
      };
    } catch {
      return pending("RPC_UNAVAILABLE");
    }
  };
}

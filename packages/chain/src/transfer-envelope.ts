import { versions } from "node:process";
import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { Address } from "@lapllace/contracts-api";
import { encodeFunctionData, keccak256, parseTransaction, recoverTransactionAddress } from "viem";
import type { TransactionSerialized } from "viem";
import { restrictedCurrencyAbi } from "./abi/transfer.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Transfer envelope validation is server-only");

const addressPattern = /^0x(?!0{40}$)[0-9a-fA-F]{40}$/;
const equalHex = (value: string | null | undefined, expected: string) => value?.toLowerCase() === expected.toLowerCase();

export type TransferFeeLimits = Readonly<{
  maxGas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  maxCostWei: bigint;
}>;

export type TransferDraft = Readonly<{
  chainId: number;
  from: Address;
  to: Address;
  nonce: number;
  data: `0x${string}`;
  value: 0n;
}>;

export function transferDraft(from: Address, to: Address, recipient: Address, amountAtoms: string, nonce: number): TransferDraft {
  if (![from, to, recipient].every((address) => addressPattern.test(address)) ||
      !Number.isSafeInteger(nonce) || nonce < 0) throw new Error("Invalid transfer binding");
  return Object.freeze({
    chainId: Number(SEPOLIA_CHAIN_ID), from, to, nonce, value: 0n,
    data: encodeFunctionData({
      abi: restrictedCurrencyAbi, functionName: "transfer", args: [recipient, BigInt(amountAtoms)],
    }),
  });
}

export async function verifySignedCall(serialized: TransactionSerialized, draft: TransferDraft, limits: TransferFeeLimits) {
  const { maxGas, maxFeePerGas: feeCap, maxPriorityFeePerGas: priorityCap, maxCostWei } = limits;
  if (typeof maxGas !== "bigint" || maxGas <= 0n || typeof feeCap !== "bigint" || feeCap <= 0n ||
      typeof priorityCap !== "bigint" || priorityCap < 0n || typeof maxCostWei !== "bigint" || maxCostWei <= 0n) {
    throw new Error("Invalid transfer fee limits");
  }
  const transaction = parseTransaction(serialized);
  if (transaction.type !== "eip1559" || transaction.chainId !== draft.chainId || transaction.nonce !== draft.nonce ||
      !equalHex(transaction.to, draft.to) || !equalHex(transaction.data, draft.data) ||
      (transaction.value ?? 0n) !== draft.value || transaction.accessList?.length ||
      transaction.r === undefined || transaction.s === undefined || transaction.yParity === undefined) {
    throw new Error("Signed transaction differs from the transfer draft");
  }

  const { gas, maxFeePerGas, maxPriorityFeePerGas } = transaction;
  const priority = maxPriorityFeePerGas ?? 0n;
  if (gas === undefined || gas <= 0n || gas > maxGas ||
      maxFeePerGas === undefined || maxFeePerGas <= 0n || maxFeePerGas > feeCap ||
      priority < 0n || priority > priorityCap || priority > maxFeePerGas ||
      gas * maxFeePerGas > maxCostWei) {
    throw new Error("Signed transaction exceeds the transfer fee limits");
  }
  const signer = await recoverTransactionAddress({ serializedTransaction: serialized });
  if (!equalHex(signer, draft.from)) throw new Error("Signed transaction has an unexpected signer");
  return keccak256(serialized);
}

export const verifySignedTransfer = verifySignedCall;

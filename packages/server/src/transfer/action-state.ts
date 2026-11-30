import type { DatabaseSync } from "node:sqlite";
import type { Hash32, TransactionState } from "@lapllace/contracts-api";

export const transactionHashPattern = /^0x(?!0{64}$)[0-9a-fA-F]{64}$/;
const maxUint64 = (1n << 64n) - 1n;

export type ObservedReceipt = {
  transactionHash: Hash32;
  blockHash: Hash32;
  blockNumber: string;
  status: "success" | "reverted";
};
export type ActionUpdate = { requestId: string; nonce: string; txHash: Hash32 } & (
  | { state: "SIGNED" | "BROADCAST" | "UNKNOWN" }
  | { state: "MINED_SUCCESS" | "MINED_REVERT"; receipt: ObservedReceipt }
);

export const transitionSources: Record<ActionUpdate["state"], readonly TransactionState[]> = {
  SIGNED: ["CREATED"],
  BROADCAST: ["SIGNED"],
  UNKNOWN: ["SIGNED", "BROADCAST"],
  MINED_SUCCESS: ["SIGNED", "BROADCAST", "UNKNOWN"],
  MINED_REVERT: ["SIGNED", "BROADCAST", "UNKNOWN"],
};

export function checkedHash(value: Hash32): Hash32 {
  if (typeof value !== "string" || !transactionHashPattern.test(value)) throw new Error("Invalid transaction metadata hash");
  return `0x${value.slice(2).toLowerCase()}`;
}

export function checkedUint64(value: string) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,19})$/.test(value) || BigInt(value) > maxUint64) {
    throw new Error("Invalid transaction metadata integer");
  }
  return value;
}

export function checkedActionUpdate(update: ActionUpdate) {
  const nonce = checkedUint64(update.nonce);
  const txHash = checkedHash(update.txHash);
  if (update.state !== "MINED_SUCCESS" && update.state !== "MINED_REVERT") {
    return { nonce, txHash, blockHash: null, blockNumber: null };
  }
  const { receipt } = update;
  const expected = update.state === "MINED_SUCCESS" ? "success" : "reverted";
  if (checkedHash(receipt.transactionHash) !== txHash || receipt.status !== expected) {
    throw new Error("Receipt does not match the action update");
  }
  return { nonce, txHash, blockHash: checkedHash(receipt.blockHash), blockNumber: checkedUint64(receipt.blockNumber) };
}

export function atomic<T>(database: DatabaseSync, apply: () => T): T {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = apply();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    if (database.isTransaction) database.exec("ROLLBACK");
    throw error;
  }
}

export function expectChange(changes: number | bigint) {
  if (changes !== 1) throw new Error("Incomplete action transition");
}

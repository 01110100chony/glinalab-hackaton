import type { PassportModel, MinedReceipt, Hex } from "./passportModel.ts";
import { sameHex } from "./passportModel.ts";

export const PASSPORT_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
type Method = "eth_chainId" | "eth_getTransactionReceipt" | "eth_getBlockByNumber" | "eth_getTransactionByHash";
type Result = { state: "matched" | "mismatch" | "unavailable"; observedAt: string };

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function sameQuantity(value: unknown, decimal: string) {
  return typeof value === "string" && /^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(value) &&
    BigInt(value) === BigInt(decimal);
}

export function receiptMatches(value: unknown, expected: MinedReceipt) {
  const receipt = object(value);
  if (!sameHex(receipt.transactionHash, expected.transactionHash) ||
      !sameHex(receipt.blockHash, expected.blockHash) ||
      !sameQuantity(receipt.blockNumber, expected.blockNumber) ||
      !sameQuantity(receipt.transactionIndex, expected.transactionIndex) ||
      !sameQuantity(receipt.gasUsed, expected.gasUsed) ||
      !sameHex(receipt.status, expected.status) ||
      !sameHex(receipt.to, expected.to) || !sameHex(receipt.from, expected.from) ||
      !Array.isArray(receipt.logs) || receipt.logs.length !== expected.logs.length) {
    return false;
  }
  const logs: unknown[] = receipt.logs;
  return expected.logs.every((expectedLog, index) => {
    const log = object(logs[index]);
    const topics: unknown[] = Array.isArray(log.topics) ? log.topics : [];
    return log.removed === false &&
      sameHex(log.transactionHash, expected.transactionHash) &&
      sameHex(log.blockHash, expected.blockHash) &&
      sameQuantity(log.blockNumber, expected.blockNumber) &&
      sameQuantity(log.transactionIndex, expected.transactionIndex) &&
      sameQuantity(log.logIndex, expectedLog.logIndex) &&
      sameHex(log.address, expectedLog.address) && sameHex(log.data, expectedLog.data) &&
      topics.length === expectedLog.topics.length &&
      expectedLog.topics.every((topic, topicIndex) => sameHex(topics[topicIndex], topic));
  });
}

function blockMatches(value: unknown, receipt: MinedReceipt) {
  const block = object(value);
  const index = Number(receipt.transactionIndex);
  return sameHex(block.hash, receipt.blockHash) && sameHex(block.parentHash, receipt.parentBlockHash) &&
    sameQuantity(block.number, receipt.blockNumber) &&
    sameQuantity(block.timestamp, String(Date.parse(receipt.minedAt) / 1000)) &&
    Array.isArray(block.transactions) && sameHex(block.transactions[index], receipt.transactionHash);
}

function transactionMatches(value: unknown, receipt: MinedReceipt) {
  const tx = object(value);
  return sameHex(tx.hash, receipt.transactionHash) && sameHex(tx.blockHash, receipt.blockHash) &&
    sameQuantity(tx.blockNumber, receipt.blockNumber) &&
    sameQuantity(tx.transactionIndex, receipt.transactionIndex) &&
    sameHex(tx.to, receipt.to) && sameHex(tx.from, receipt.from) && sameHex(tx.input, receipt.input);
}

async function read(method: Method, params: readonly (Hex | boolean)[], signal: AbortSignal): Promise<unknown> {
  const response = await fetch(PASSPORT_RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!response.ok) throw new Error("RPC unavailable");
  const body = object(await response.json());
  if (body.jsonrpc !== "2.0" || body.id !== 1 || body.error || body.result == null) {
    throw new Error("RPC result unavailable");
  }
  return body.result;
}

export async function revalidatePassport(
  passport: PassportModel,
  cancellation: AbortSignal,
): Promise<Result> {
  let state: Result["state"] = "unavailable";
  if (passport.receipt) {
    const expected = passport.receipt;
    const signal = AbortSignal.any([cancellation, AbortSignal.timeout(8000)]);
    const block: Hex = `0x${BigInt(expected.blockNumber).toString(16)}`;
    try {
      const [chainId, receipt, canonicalBlock, tx] = await Promise.all([
        read("eth_chainId", [], signal),
        read("eth_getTransactionReceipt", [expected.transactionHash], signal),
        read("eth_getBlockByNumber", [block, false], signal),
        read("eth_getTransactionByHash", [expected.transactionHash], signal),
      ]);
      state = sameQuantity(chainId, passport.chainId) && receiptMatches(receipt, expected) &&
        blockMatches(canonicalBlock, expected) && transactionMatches(tx, expected) ? "matched" : "mismatch";
    } catch {
      // The historical snapshot remains usable when the public provider is unavailable.
    }
  }
  return { state, observedAt: new Date().toISOString() };
}

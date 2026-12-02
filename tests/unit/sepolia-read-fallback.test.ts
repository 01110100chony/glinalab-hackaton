import assert from "node:assert/strict";
import test from "node:test";
import { HttpRequestError, RpcRequestError } from "viem";
import { withSepoliaReadFallback } from "../../packages/server/src/session/sepolia-read-fallback.ts";

const url = "https://example.invalid";
const rateLimited = new HttpRequestError({ url, status: 429 });
const stale = new RpcRequestError({ url, body: {}, error: { code: -32000, message: "header not found" } });

test("a failed read uses the verified Sepolia contingency with the same pinned parameters", async () => {
  const block = { blockHash: "0x" + "ab".repeat(32), requireCanonical: true };
  const args = { method: "eth_getCode", params: ["0x" + "b0".repeat(20), block] };
  const backup: unknown[] = [];
  const read = withSepoliaReadFallback(async () => { throw stale; }, async (request) => {
    backup.push(request);
    return request.method === "eth_chainId" ? "0xaa36a7" : "0xfeed";
  });
  assert.equal(await read(args), "0xfeed");
  assert.equal(await read(args), "0xfeed");
  assert.deepEqual(backup, [{ method: "eth_chainId" }, args, args]);
});

test("writes, deterministic reverts and fallbacks on a different chain fail closed", async () => {
  let reads = 0;
  const read = withSepoliaReadFallback(async () => { throw rateLimited; }, async () => {
    reads++;
    return "0x1";
  });
  await assert.rejects(read({ method: "eth_sendRawTransaction", params: ["0xf1"] }), (error) => error === rateLimited);
  assert.equal(reads, 0);
  await assert.rejects(read({ method: "eth_call" }), /fora da Sepolia/);
  assert.equal(reads, 1);

  const revert = new RpcRequestError({ url, body: {}, error: { code: 3, message: "execution reverted: rate limit" } });
  const preflight = withSepoliaReadFallback(async () => { throw revert; }, async () => { throw new Error("retried revert"); });
  await assert.rejects(preflight({ method: "eth_estimateGas" }), (error) => error === revert);
});

test("JSON-RPC rate limits use the read-only contingency", async () => {
  const error = new RpcRequestError({ url, body: {}, error: { code: -32005, message: "compute units per second exceeded" } });
  const read = withSepoliaReadFallback(async () => { throw error; }, async ({ method }) =>
    method === "eth_chainId" ? "0xaa36a7" : "0x0");
  assert.equal(await read({ method: "eth_getTransactionCount" }), "0x0");
});

test("Alchemy Free range rejection moves subsequent book logs to the read-only contingency", async () => {
  const message = "Under the Free tier plan, you can make eth_getLogs requests with up to a 10 block range.";
  const limit = new HttpRequestError({ url, status: 400, details: JSON.stringify({ error: { code: -32600, message } }) });
  let calls = 0;
  const args = { method: "eth_getLogs", params: [{ fromBlock: "0x1", toBlock: "0x20" }] };
  const contingency: unknown[] = [];
  const read = withSepoliaReadFallback(async () => { calls++; throw limit; }, async (request) => {
    contingency.push(request);
    return request.method === "eth_chainId" ? "0xaa36a7" : [];
  });
  assert.deepEqual(await read(args), []);
  assert.deepEqual(await read(args), []);
  assert.equal(calls, 1);
  assert.deepEqual(contingency, [{ method: "eth_chainId" }, args, args]);
  await assert.rejects(read({ method: "eth_call" }), (error) => error === limit);
});

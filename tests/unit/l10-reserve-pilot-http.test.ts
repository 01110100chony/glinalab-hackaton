import assert from "node:assert/strict";
import { test } from "node:test";
import { custom, decodeFunctionData, encodeFunctionResult, keccak256 } from "viem";
import type { Address, Hex } from "viem";
import { backedPilotTokenAbi } from "../../packages/chain/src/abi/backed-pilot.ts";
import { createReservePilotGet } from "../../packages/server/src/reserve/pilot-http.ts";

const target = "0x0000000000000000000000000000000000000001";
const custodian = "0x0000000000000000000000000000000000000002";
const minter = "0x0000000000000000000000000000000000000003";
const env = {
  LAPLACE_RESERVE_PILOT_CHAIN_ID: "31337",
  LAPLACE_RESERVE_PILOT_RPC_URL: "https://reserve-rpc.invalid/private-test-path",
  LAPLACE_RESERVE_PILOT_ADDRESS: target,
  LAPLACE_RESERVE_PILOT_RUNTIME_HASH: keccak256("0x6061"),
  LAPLACE_RESERVE_PILOT_CUSTODIAN: custodian,
  LAPLACE_RESERVE_PILOT_MINTER: minter,
};
const blockHash = `0x${"aa".repeat(32)}` as Hex;
const endpoint = (query = "") => new Request("https://fixture.invalid/api/reserve-pilot" + query);

function rpc(chain = "0x7a69") {
  const methods: string[] = [];
  const current = { chain, code: "0x6061", custodian: custodian as Address, minter: minter as Address, failure: false, reorg: false };
  const observed = { number: "0x2a", hash: blockHash, timestamp: "0x14" };
  const transport = custom({ request: async ({ method, params }) => {
    methods.push(method);
    if (current.failure) throw new Error("private-test-path canary");
    if (method === "eth_chainId") return current.chain;
    if (method === "eth_getBlockByNumber") {
      assert.ok(params[0] === "latest" || params[0] === observed.number);
      return current.reorg && params[0] === observed.number ? { ...observed, hash: `0x${"bb".repeat(32)}` } : observed;
    }
    assert.deepEqual(params[1], { blockHash, requireCanonical: true });
    if (method === "eth_getCode") {
      assert.equal(params[0], target);
      return current.code;
    }
    assert.equal(method, "eth_call");
    assert.equal(params[0].to, target);
    const abi = backedPilotTokenAbi;
    const { functionName } = decodeFunctionData({ abi, data: params[0].data });
    switch (functionName) {
      case "attestation": return encodeFunctionResult({ abi, functionName, result: [125n, 10n, 30n, 1n] });
      case "totalSupply": return encodeFunctionResult({ abi, functionName, result: 100n });
      case "mintPaused": return encodeFunctionResult({ abi, functionName, result: false });
      case "custodian": return encodeFunctionResult({ abi, functionName, result: current.custodian });
      case "minter": return encodeFunctionResult({ abi, functionName, result: current.minter });
      default: return assert.fail(`Unexpected view ${functionName}`);
    }
  } }, { retryCount: 0 });
  return { transport, methods, current };
}

test("Reserve Pilot GET serves the fixed canonical snapshot on either approved chain", async () => {
  for (const [chain, rpcId] of [["31337", "0x7a69"], ["11155111", "0xaa36a7"]]) {
    const { transport, methods } = rpc(rpcId);
    const get = createReservePilotGet({ ...env, LAPLACE_RESERVE_PILOT_CHAIN_ID: chain }, transport);
    const response = await get(endpoint());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("set-cookie"), null);
    assert.deepEqual(await response.json(), {
      origin: "eth_call", chainId: chain, target, snapshot: { blockNumber: "42", blockHash, blockTimestamp: "20" },
      custodian, minter, attestation: { coverageAtoms: "125", observedAt: "10", validUntil: "30", nonce: "1" },
      totalSupplyAtoms: "100", coverageAtoms: "125", headroomAtoms: "25", mintCapacityAtoms: "25",
      manualPause: false, automaticGuard: "CLEAR",
    });
    assert.deepEqual(methods.sort(), ["eth_chainId", "eth_getBlockByNumber", "eth_getBlockByNumber", "eth_getCode",
      ...Array.from({ length: 5 }, () => "eth_call")].sort());
  }
});

test("Reserve Pilot GET rejects inputs and unavailable or divergent deployments", async () => {
  const { transport, methods, current } = rpc();
  const get = createReservePilotGet(env, transport);
  const invalid = await get(endpoint("?address=" + target));
  assert.equal(invalid.status, 400);
  assert.equal(invalid.headers.get("cache-control"), "no-store");
  assert.deepEqual(await invalid.json(), { code: "INVALID_INPUT" });
  async function unavailable(getSnapshot: typeof get) {
    const response = await getSnapshot(endpoint());
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { code: "SNAPSHOT_UNAVAILABLE" });
  }
  for (const config of [{}, { ...env, LAPLACE_RESERVE_PILOT_CHAIN_ID: "1" },
    { ...env, LAPLACE_RESERVE_PILOT_RPC_URL: "http://127.0.0.1:8545" }, { ...env, LAPLACE_RESERVE_PILOT_ADDRESS: "0x00" },
    { ...env, LAPLACE_RESERVE_PILOT_MINTER: custodian }, { ...env, LAPLACE_RESERVE_PILOT_RUNTIME_HASH: "0x00" }]) {
    await unavailable(createReservePilotGet(config, transport));
  }
  assert.deepEqual(methods, []);
  for (const patch of [{ chain: "0xaa36a7" }, { code: "0x00" }, { custodian: minter }, { minter: custodian }, { reorg: true }, { failure: true }]) {
    const original = { ...current };
    Object.assign(current, patch);
    await unavailable(get);
    Object.assign(current, original);
  }
});

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { custom, decodeFunctionData, encodeFunctionData, encodeFunctionResult, keccak256, recoverTransactionAddress, serializeTransaction } from "viem";
import type { Abi, Address, Hex } from "viem";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { createG1Runtime } from "../../packages/server/src/session/g1-runtime.ts";
import { createDemoHttp } from "../../packages/server/src/session/demo-http.ts";


const address = (n: number): Address => `0x${n.toString(16).padStart(40, "0")}`;
const hash = (n: number): Hex => `0x${n.toString(16).padStart(64, "0")}`;
const supply = 1_000_000_000n;
const runtimeCode = "0x6001";
const seedHash = hash(42);
const latestHash = hash(44);
const requestBody = { scenario: "transfer" };
const transfer = { action: "TRANSFER", args: { asset: "EURf", recipientRole: "approved", amountAtoms: "1" } };

function seed(index: number) {
  const base = index * 100;
  const account = (n: number) => ({ address: address(base + n), groupId: hash(base + n) });
  const contracts = {
    EURf: address(base + 1), USDf: address(base + 2),
    eligibilityRegistry: address(base + 3), policyRegistry: address(base + 4),
  };
  const instance = {
    instanceId: `transfer-${index}`, scenario: "transfer", status: "ready", contracts,
    controllers: { eligibilityAdministrator: address(90), policyProposer: address(91) },
    accounts: {
      sender: { ...account(5), keyRef: `key:00000000-0000-4000-8000-${String(index).padStart(12, "0")}` },
      approved: account(6), "not-approved": account(7), "blocked-jurisdiction": account(8), "concentration-target": account(9),
    },
    expectedPolicy: { configHash: hash(index), activationEpoch: "1" },
  };
  const targets = Object.fromEntries(Object.entries(contracts).map(([role, address]) => [
    role, { address, codeHash: keccak256(runtimeCode) },
  ]));
  return { instance, manifestEntry: { instanceId: instance.instanceId, targets } };
}

const first = seed(1);
const second = seed(2);
const unverified = seed(3);
const data = encodeFunctionData({
  abi: restrictedCurrencyAbi, functionName: "transfer", args: [first.instance.accounts.approved.address, 1n],
});
const signed = serializeTransaction({
  type: "eip1559", chainId: 11155111, nonce: 0, to: first.instance.contracts.EURf, data, value: 0n,
  gas: 30_000n, maxFeePerGas: 9n, maxPriorityFeePerGas: 1n,
}, { r: hash(1), s: hash(1), yParity: 0 });
const txHash = keccak256(signed);
first.instance.accounts.sender.address = (await recoverTransactionAddress({ serializedTransaction: signed })).toLowerCase() as Address;

function setup(t: TestContext, rpcChainId = "0xaa36a7") {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-g1-runtime-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const databasePath = join(directory, "sessions.sqlite");
  const instances = [first.instance, second.instance, unverified.instance];
  const privateCatalog = { chainId: "11155111", instances };
  const manifest = {
    schemaVersion: "1", chainId: "11155111", blockNumber: "42", blockHash: seedHash,
    instances: [first.manifestEntry, second.manifestEntry],
  };
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const expectedSha256 = createHash("sha256").update(manifestBytes).digest("hex");
  const calls: string[] = [];
  let seedConfirmationReads = 0;
  let included = false;
  let sends = 0;
  let preparations = 0;
  const transport = custom({
    async request({ method, params }) {
      calls.push(method);
      if (method === "eth_chainId") return rpcChainId;
      if (method === "eth_getTransactionCount") return "0x0";
      if (method === "eth_getTransactionReceipt" || method === "eth_getTransactionByHash") {
        assert.deepEqual(params, [txHash]);
        if (!included) return null;
        return {
          hash: txHash, transactionHash: txHash, status: "0x1", nonce: "0x0", input: data, value: "0x0",
          from: first.instance.accounts.sender.address, to: first.instance.contracts.EURf,
          transactionIndex: "0x0", blockNumber: "0x2d", blockHash: hash(45),
        };
      }
      if (method === "eth_getBlockByNumber") {
        switch (params?.[0]) {
          case "0x2a": return { number: "0x2a", hash: seedHash, timestamp: "0x100" };
          case "0x2b": {
            seedConfirmationReads++;
            return { number: "0x2b", hash: hash(43), parentHash: seedHash, timestamp: "0x110" };
          }
          case "latest":
          case "0x2c": return { number: "0x2c", hash: latestHash, timestamp: "0x120" };
          case "0x2d": return { number: "0x2d", hash: hash(45), transactions: [txHash] };
          case "0x2e": return { number: "0x2e", hash: hash(46), parentHash: hash(45) };
          default: assert.fail("Unexpected fixture height");
        }
      }

      const block = params?.[1] as { blockHash: string; requireCanonical?: boolean };
      assert.ok(block.blockHash === seedHash || block.blockHash === latestHash);
      assert.equal(block.requireCanonical, true);
      if (method === "eth_getCode") return runtimeCode;
      assert.equal(method, "eth_call");
      const call = params?.[0] as { to: Address; from?: Address; data: Hex };
      const instance = instances.find(({ contracts }) => Object.values(contracts).includes(call.to));
      assert.ok(instance && instance !== unverified.instance);
      const { contracts, accounts, controllers, expectedPolicy } = instance;
      const asset = call.to === contracts.EURf ? "EURf" : call.to === contracts.USDf ? "USDf" : undefined;
      const abi: Abi = asset ? restrictedCurrencyAbi :
        call.to === contracts.eligibilityRegistry ? eligibilityRegistryAbi : policyRegistryAbi;
      const { functionName, args } = decodeFunctionData({ abi, data: call.data });
      const arg = typeof args?.[0] === "string" ? args[0].toLowerCase() : args?.[0];
      let result: unknown;
      switch (functionName) {
        case "asset": result = asset === "EURf" ? 0 : 1; break;
        case "symbol": result = asset; break;
        case "decimals": result = 6; break;
        case "fixedSupply":
        case "totalSupply": result = supply; break;
        case "eligibilityRegistry": result = contracts.eligibilityRegistry; break;
        case "policyRegistry": result = contracts.policyRegistry; break;
        case "administrator": result = controllers.eligibilityAdministrator; break;
        case "proposer": result = controllers.policyProposer; break;
        case "activePolicy": result = { configHash: expectedPolicy.configHash, activationEpoch: 1n }; break;
        case "walletState": {
          const wallet = Object.values(accounts).find(({ address }) => address === arg);
          assert.ok(wallet);
          result = { groupId: wallet.groupId, epoch: 1n, suspended: false };
          break;
        }
        case "balanceOf": result = arg === accounts.sender.address ? 100n : 0n; break;
        case "groupBalance": result = arg === accounts.sender.groupId ? 100n : 0n; break;
        case "previewTransfer":
          assert.equal(arg, accounts.sender.address);
          assert.equal(String(args?.[1]).toLowerCase(), accounts.approved.address);
          assert.equal(typeof args?.[2], "bigint");
          result = {
            failureMask: 0n, availableAt: 0n, maxIncomingAtoms: 500n,
            configHash: expectedPolicy.configHash, activationEpoch: 1n, primaryFailure: 0,
          };
          break;
        case "transfer":
          assert.equal(call.from?.toLowerCase(), accounts.sender.address);
          assert.equal(arg, accounts.approved.address);
          assert.equal(typeof args?.[1], "bigint");
          result = true;
          break;
        default: assert.fail(`Unexpected fixture call ${functionName}`);
      }
      return encodeFunctionResult({ abi, functionName, result });
    },
  }, { retryCount: 0 });
  return {
    config: {
      mode: "real" as const, databasePath, privateCatalog, manifestBytes, expectedSha256, transport,
      execution: {
        signers: [first, second].map(({ instance }) => ({
          instanceId: instance.instanceId, address: instance.accounts.sender.address, keyRef: instance.accounts.sender.keyRef,
          prepare: async () => { preparations++; return signed; },
        })),
        submit: async () => { sends++; throw new Error("transport timed out"); },
        fees: { maxGas: 50_000n, maxFeePerGas: 10n, maxPriorityFeePerGas: 2n, maxCostWei: 400_000n },
        maxAmountAtoms: 1n, maxActions: 1, windowMs: 60_000,
      },
    },
    include: () => { included = true; },
    counters: () => ({ sends, preparations }),
    calls,
    seedConfirmationReads: () => seedConfirmationReads,
  };
}

function post(path: string, data: unknown, cookie?: string) {
  return new Request("https://demo.test/api/" + path, {
    method: "POST", body: JSON.stringify(data), headers: cookie ? { cookie } : {},
  });
}

async function session(response: Response, source: "real" | "synthetic" = "real") {
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie);
  assert.match(cookie, /^lapllace_demo=[\w-]{43}; Path=\/api;/);
  assert.match(cookie, /; HttpOnly; SameSite=strict; Secure$/);
  assert.doesNotMatch(cookie, /; Domain=/i);
  const body = await response.json();
  assert.deepEqual(body, { scenario: "transfer", source, expiresAt: body.expiresAt });
  assert.match(body.expiresAt, /^[1-9][0-9]+$/);
  assert.ok(Number(body.expiresAt) > Date.now() / 1000);
  assert.match(cookie, new RegExp("Expires=" + new Date(Number(body.expiresAt) * 1000).toUTCString()));
  return cookie.split(";")[0];
}


function action(cookie: string, key: string, body: unknown = transfer) {
  const request = post("demo-actions", body, cookie);
  request.headers.set("Idempotency-Key", key);
  return request;
}

test("shares verification and admission across the G1 routes and reconciles after expiry", async (t) => {
  const { config, include, counters, seedConfirmationReads } = setup(t);
  const runtime = createG1Runtime(config);
  const http = createDemoHttp({ g1: runtime });
  const cookie = await session(await http.createDemoSession(post("demo-sessions", requestBody)));
  const anotherCookie = await session(await http.createDemoSession(post("demo-sessions", requestBody)));
  assert.equal((await http.preflight(post("preflight", transfer, cookie))).status, 200);
  assert.equal((await runtime.postAction(action(cookie, "too-much", {
    ...transfer, args: { ...transfer.args, amountAtoms: "2" },
  }))).status, 403);
  const unknown = await http.postAction(action(cookie, "attempt"));
  const response = await unknown.json();
  assert.equal(unknown.status, 202);
  assert.equal(response.code, "TX_STATUS_UNKNOWN");
  assert.deepEqual(response.details, { status: "UNKNOWN", txHash });
  assert.equal((await runtime.postAction(action(cookie, "attempt"))).status, 202);
  assert.deepEqual(counters(), { sends: 1, preparations: 1 });
  assert.equal(seedConfirmationReads(), 1);

  const get = (sessionCookie: string) => new Request("https://demo.test/api/transactions/" + txHash, {
    headers: { cookie: sessionCookie },
  });
  assert.equal((await runtime.getTransaction(get(anotherCookie), txHash)).status, 404);
  const pending = await runtime.reconcilePending();
  assert.deepEqual(pending.results, [{ requestId: response.requestId, kind: "pending", reason: "RECEIPT_UNAVAILABLE" }]);
  include();
  const confirmed = await runtime.reconcilePending(0, 1);
  assert.ok(confirmed.nextAfter);
  assert.equal(confirmed.results[0].kind, "recorded");
  const observed = await http.getTransaction(get(cookie), txHash);
  assert.equal(observed.status, 200);
  assert.deepEqual((await observed.json()).receipt, {
    origin: "receipt", status: "success", blockNumber: "45", blockHash: hash(45),
  });
  const reopened = createG1Runtime(config);
  assert.equal((await reopened.postAction(action(cookie, "frequency"))).status, 403);
  assert.deepEqual(counters(), { sends: 1, preparations: 1 });

  // A pending action remains reconciliable after expiry even though its public lookup is closed.
  assert.equal((await runtime.postAction(action(anotherCookie, "interrupted"))).status, 503);
  {
    using db = openDatabase(config.databasePath);
    db.exec("UPDATE demo_leases SET expires_at = 0");
    assert.equal(db.prepare("SELECT count(*) AS total FROM demo_leases WHERE pending = 1").get()?.total, 1);
  }
  assert.equal((await runtime.getTransaction(get(cookie), txHash)).status, 401);
  const created = await reopened.reconcilePending(confirmed.nextAfter, 1);
  assert.equal(created.results.length, 1);
  assert.equal("reason" in created.results[0] && created.results[0].reason, "AWAITING_SIGNED_METADATA");
  assert.deepEqual(counters(), { sends: 1, preparations: 2 });
});

test("rejects an operator adapter and bad digest before issuing any real lease", async (t) => {
  const { config, calls } = setup(t);
  config.execution.signers[0] = {
    ...config.execution.signers[0], address: first.instance.controllers.policyProposer,
  };
  const invalidSigner = createG1Runtime(config);
  assert.equal((await invalidSigner.createDemoSession(post("demo-sessions", requestBody))).status, 503);
  assert.equal(existsSync(config.databasePath), false);
  const before = calls.length;
  const badDigest = createG1Runtime({ ...config, expectedSha256: "0".repeat(64) });
  assert.equal((await badDigest.createDemoSession(post("demo-sessions", requestBody))).status, 503);
  assert.equal(calls.length, before);
});

test("records an observed receipt after expiry and restart without resubmitting", async (t) => {
  const { config, include, counters } = setup(t);
  const runtime = createG1Runtime(config);
  const cookie = await session(await runtime.createDemoSession(post("demo-sessions", requestBody)));
  assert.equal((await runtime.postAction(action(cookie, "attempt"))).status, 202);
  {
    using db = openDatabase(config.databasePath);
    db.exec("UPDATE demo_leases SET expires_at = 0");
  }
  include();
  const { results } = await createG1Runtime(config).reconcilePending();
  assert.equal(results[0].kind, "recorded");
  using db = openDatabase(config.databasePath);
  assert.equal(db.prepare("SELECT state FROM demo_transfer_actions").get()?.state, "MINED_SUCCESS");
  assert.equal(db.prepare("SELECT pending FROM demo_leases").get()?.pending, 0);
  assert.deepEqual(counters(), { sends: 1, preparations: 1 });
});

import { fixtureAdmission, fixtureAdmissionHeaders, fixtureChallenge } from "../fixtures/g1-admission.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { custom, decodeFunctionData, encodeFunctionResult, keccak256 } from "viem";
import type { Abi, Address, Hex } from "viem";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { createG1Runtime } from "../../packages/server/src/session/g1-runtime.ts";
import { resolveActiveLease } from "../../packages/server/src/session/leases.ts";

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

const [first, second, unverified] = [seed(1), seed(2), seed(3)];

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
  const transport = custom({
    async request({ method, params }) {
      calls.push(method);
      if (method === "eth_chainId") return rpcChainId;
      if (method === "eth_getBlockByNumber") {
        switch (params?.[0]) {
          case "0x2a": return { number: "0x2a", hash: seedHash, timestamp: "0x100" };
          case "0x2b": {
            seedConfirmationReads++;
            return { number: "0x2b", hash: hash(43), parentHash: seedHash, timestamp: "0x110" };
          }
          case "latest":
          case "0x2c": return { number: "0x2c", hash: latestHash, timestamp: "0x120" };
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
          assert.equal(args?.[2], 1n);
          result = {
            failureMask: 0n, availableAt: 0n, maxIncomingAtoms: 500n,
            configHash: expectedPolicy.configHash, activationEpoch: 1n, primaryFailure: 0,
          };
          break;
        case "transfer":
          assert.equal(call.from?.toLowerCase(), accounts.sender.address);
          assert.equal(arg, accounts.approved.address);
          assert.equal(args?.[1], 1n);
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
      admission: fixtureAdmission([first.instance.instanceId, second.instance.instanceId]),
      execution: {
        signers: [first, second].map(({ instance }) => ({
          instanceId: instance.instanceId, address: instance.accounts.sender.address, keyRef: instance.accounts.sender.keyRef,
          prepare: async () => { assert.fail("Preflight must not prepare an envelope"); },
        })),
        submit: async () => { assert.fail("Preflight must not submit an envelope"); },
        fees: { maxGas: 50_000n, maxFeePerGas: 10n, maxPriorityFeePerGas: 2n, maxCostWei: 400_000n },
        maxAmountAtoms: 1n, maxActions: 1, windowMs: 60_000,
      },
    },
    calls,
    seedConfirmationReads: () => seedConfirmationReads,
  };
}

function post(path: string, data: unknown, cookie?: string) {
  return new Request("https://demo.test/api/" + path, {
    method: "POST", body: JSON.stringify(data),
    headers: path.startsWith("demo-sessions") ? fixtureAdmissionHeaders(cookie ?? fixtureChallenge()) : cookie ? { cookie } : {},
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

async function unavailable(response: Response, message: RegExp) {
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("set-cookie"), null);
  const body = await response.json();
  assert.equal(body.code, "SNAPSHOT_UNAVAILABLE");
  assert.match(body.message, message);
}

test("shares one verified bootstrap across issuance and preflight and selects each lease's instance", async (t) => {
  const { config, seedConfirmationReads } = setup(t);
  const runtime = createG1Runtime(config);
  const [responseA, unauthenticated, responseB] = await Promise.all([
    runtime.createDemoSession(post("demo-sessions", requestBody)),
    runtime.preflight(post("preflight", transfer)),
    runtime.createDemoSession(post("demo-sessions", requestBody)),
  ]);
  assert.equal(unauthenticated.status, 401);
  const [cookieA, cookieB] = await Promise.all([session(responseA), session(responseB)]);
  assert.notEqual(cookieA, cookieB);
  assert.equal(seedConfirmationReads(), 1);

  const observedIds = new Set<string>();
  for (const cookie of [cookieA, cookieB]) {
    const lease = resolveActiveLease(config.databasePath, cookie.slice("lapllace_demo=".length));
    assert.ok(lease?.kind === "real");
    observedIds.add(lease.instanceId);
    const instance = lease.instanceId === first.instance.instanceId ? first.instance : second.instance;
    const result = await runtime.preflight(post("preflight", transfer, cookie));
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("cache-control"), "no-store");
    const body = await result.json();
    assert.equal(body.chainId, "11155111");
    assert.equal(body.origin, "eth_call");
    assert.equal(body.snapshot.manifestHash, "0x" + config.expectedSha256);
    assert.equal(body.snapshot.blockHash, latestHash);
    assert.equal(body.sender.groupId, instance.accounts.sender.groupId);
    assert.equal(body.policyRef.configHash, instance.expectedPolicy.configHash);
    assert.equal(body.materialResult.allowed, true);
    assert.deepEqual(body.administrativeResult, { allowed: true, code: null });
  }
  assert.deepEqual(observedIds, new Set([first.instance.instanceId, second.instance.instanceId]));
  const override = await runtime.preflight(post("preflight", { ...transfer, instanceId: second.instance.instanceId }, cookieA));
  assert.equal(override.status, 400);
  assert.equal(seedConfirmationReads(), 1);
});

test("keeps the pool exhausted across expiry and SQLite reopening", async (t) => {
  const { config, seedConfirmationReads } = setup(t);
  const runtime = createG1Runtime(config);
  const cookie = await session(await runtime.createDemoSession(post("demo-sessions", requestBody)));
  await session(await runtime.createDemoSession(post("demo-sessions", requestBody)));
  await unavailable(await runtime.createDemoSession(post("demo-sessions", requestBody)), /ocupadas/);

  {
    using database = openDatabase(config.databasePath);
    database.exec("UPDATE demo_leases SET expires_at = 0");
  }
  const reopened = createG1Runtime(config);
  await unavailable(await reopened.createDemoSession(post("demo-sessions", requestBody)), /ocupadas/);
  assert.equal((await reopened.preflight(post("preflight", transfer, cookie))).status, 401);
  assert.equal(seedConfirmationReads(), 2);
  using database = openDatabase(config.databasePath);
  assert.equal(database.prepare("SELECT count(*) AS total FROM demo_real_instances").get()?.total, 2);
  assert.equal(database.prepare("SELECT count(*) AS total FROM demo_leases").get()?.total, 2);
});

test("locks an invalid digest or failed RPC bootstrap closed without creating a SQLite file or retrying", async (t) => {
  const wrongDigest = setup(t);
  const wrongChain = setup(t, "0x1");
  for (const { config, calls, expectedCalls } of [
    { config: { ...wrongDigest.config, expectedSha256: "0".repeat(64) }, calls: wrongDigest.calls, expectedCalls: [] },
    { ...wrongChain, expectedCalls: ["eth_chainId"] },
  ]) {
    const runtime = createG1Runtime(config);
    for (let attempt = 0; attempt < 2; attempt++) {
      await unavailable(await runtime.createDemoSession(post("demo-sessions", requestBody)), /indisponível/);
      await unavailable(await runtime.preflight(post("preflight", transfer, "lapllace_demo=" + "A".repeat(43))), /indisponível/);
    }
    assert.equal(existsSync(config.databasePath), false);
    assert.deepEqual(calls, expectedCalls);
  }
});

test("rejects client-selected configuration and keeps the offline mode synthetic", async (t) => {
  const { config, calls } = setup(t);
  const runtime = createG1Runtime(config);
  for (const field of ["chainId", "target", "instanceId", "manifest", "keyRef", "databasePath"]) {
    assert.equal((await runtime.createDemoSession(post("demo-sessions", { ...requestBody, [field]: "fixture" }))).status, 400);
  }
  assert.equal((await runtime.createDemoSession(post("demo-sessions?instanceId=fixture", requestBody))).status, 400);
  assert.equal((await runtime.preflight(post("preflight", transfer))).status, 401);
  using database = openDatabase(config.databasePath);
  assert.equal(database.prepare("SELECT count(*) AS total FROM demo_leases").get()?.total, 0);
  const before = calls.length;
  const offline = createG1Runtime({ mode: "offline", databasePath: config.databasePath });
  const cookie = await session(await offline.createDemoSession(post("demo-sessions", requestBody)), "synthetic");
  await unavailable(await offline.preflight(post("preflight", transfer, cookie)), /indisponível/);
  assert.equal(calls.length, before);
});

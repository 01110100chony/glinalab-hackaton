import { fixtureAdmission, fixtureAdmissionEnv, fixtureAdmissionHeaders, fixtureChallenge } from "../fixtures/g1-admission.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { custom, decodeFunctionData, encodeFunctionData, encodeFunctionResult, keccak256, recoverTransactionAddress, serializeTransaction } from "viem";
import type { Abi, Address, Hex } from "viem";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { createG1Runtime } from "../../packages/server/src/session/g1-runtime.ts";
import { createG1Host } from "../../packages/server/src/session/g1-host.ts";
import type { G1SignerBinding } from "../../packages/server/src/session/g1-runtime.ts";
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
      admission: fixtureAdmission([first.instance.instanceId, second.instance.instanceId]),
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
  const lookup = (owner: string) => http.getAttempt(new Request("https://demo.test/api/demo-actions", {
    headers: { cookie: owner, "Idempotency-Key": "attempt" },
  }));
  assert.equal((await (await lookup(cookie)).json()).txHash, txHash);
  assert.equal((await lookup(anotherCookie)).status, 404);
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

function setupHost(t: TestContext, rpcChainId?: string) {
  const fixture = setup(t, rpcChainId);
  const { config } = fixture;
  const root = dirname(config.databasePath);
  const privateDir = join(root, "private");
  const volumeRoot = join(root, "volume");
  mkdirSync(privateDir);
  mkdirSync(volumeRoot);
  const databasePath = join(volumeRoot, "g1.sqlite");
  const markerPath = join(volumeRoot, ".lapllace-g1-volume");
  const configPath = join(privateDir, "host.json");
  const catalogPath = join(privateDir, "catalog.json");
  const manifestPath = join(privateDir, "manifest.json");
  const volumeId = "fixture-volume-id-001";
  const privateUrl = "https://invalid.example/auth/fixture-credential";
  writeFileSync(databasePath, "");
  writeFileSync(markerPath, volumeId + "\n");
  writeFileSync(catalogPath, JSON.stringify(config.privateCatalog));
  writeFileSync(manifestPath, config.manifestBytes);
  const limits = {
    ...Object.fromEntries(Object.entries(config.execution.fees).map(([key, value]) => [key, String(value)])),
    maxAmountAtoms: "1", maxActions: 1, windowMs: 60_000,
  };
  const file = { schemaVersion: "1", catalogPath, manifestPath, manifestSha256: config.expectedSha256, volumeId, limits };
  writeFileSync(configPath, JSON.stringify(file));
  const env = { ...fixtureAdmissionEnv([first.instance.instanceId, second.instance.instanceId]), LAPLACE_G1_MODE: "real", LAPLACE_G1_CONFIG_PATH: configPath, LAPLACE_G1_RPC_URL: privateUrl, LAPLACE_SQLITE_PATH: databasePath };
  const provisioned: string[] = [];
  const signerProvider = {
    async resolveSigner(binding: G1SignerBinding) {
      assert.ok(Object.isFrozen(binding));
      assert.equal(binding.chainId, "11155111");
      const signer = config.execution.signers.find(({ instanceId }) => instanceId === binding.instanceId);
      assert.ok(signer);
      assert.equal(binding.address, signer.address);
      assert.equal(binding.keyRef, signer.keyRef);
      provisioned.push(binding.instanceId);
      return signer;
    },
    submit: config.execution.submit,
  };
  const deps = { volumeRoot, transport: config.transport, signerProvider, pageSize: 1 };
  return { ...fixture, env, deps, provisioned, file, configPath, databasePath, markerPath, volumeId, privateUrl };
}

async function closed(response: Response) {
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual({ ...await response.json(), requestId: null }, {
    requestId: null, action: "CREATE_DEMO_SESSION", code: "SNAPSHOT_UNAVAILABLE",
    message: "Serviço de demonstração indisponível.", retryable: true, details: {},
  });
}

test("host construction is inert and the default mode exposes only the synthetic lease", async (t) => {
  const { env, deps, provisioned, calls } = setupHost(t);
  const off = createG1Host({ LAPLACE_SQLITE_PATH: env.LAPLACE_SQLITE_PATH, LAPLACE_G1_CONFIG_PATH: "missing" }, deps);
  assert.equal(readFileSync(env.LAPLACE_SQLITE_PATH).length, 0);
  assert.deepEqual(await off.status(), { status: "offline" });
  const cookie = await session(await off.http.createDemoSession(post("demo-sessions", requestBody)), "synthetic");
  assert.equal((await off.http.preflight(post("preflight", transfer, cookie))).status, 503);
  assert.equal((await off.http.postAction(action(cookie, "off"))).status, 503);
  assert.deepEqual(await off.reconcileOnce(), { status: "offline" });
  assert.deepEqual(calls, []);
  assert.deepEqual(provisioned, []);
  const invalid = createG1Host({ ...env, LAPLACE_G1_MODE: "REAL" }, deps);
  assert.deepEqual(await invalid.status(), { status: "blocked", code: "INVALID_MODE" });
  await closed(await invalid.http.createDemoSession(post("demo-sessions", requestBody)));
});

test("host blocks verification, provisioning and volume failures before any lease or submission", async (t) => {
  const digest = setupHost(t);
  writeFileSync(digest.configPath, JSON.stringify({ ...digest.file, manifestSha256: "0".repeat(64) }));
  const chain = setupHost(t, "0x1");
  const missing = setupHost(t);
  const mismatch = setupHost(t);
  const unreadable = setupHost(t);
  const lostDatabase = setupHost(t);
  unlinkSync(lostDatabase.databasePath);
  const badVolume = setupHost(t);
  writeFileSync(badVolume.markerPath, "wrong-persistent-volume");
  const redirect = setupHost(t);
  redirect.env.LAPLACE_G1_RPC_URL = "http://unavailable.invalid/private";
  const badConfig = setupHost(t);
  writeFileSync(badConfig.configPath, JSON.stringify(badConfig.file).replace(
    '"maxActions":1', '"maxActions":2,"maxActions":1',
  ));
  const badDatabase = setupHost(t);
  writeFileSync(badDatabase.databasePath, "invalid sqlite bytes ".repeat(70));
  for (const { fixture, deps, code, untouched } of [
    { fixture: digest, deps: digest.deps, code: "DIGEST_MISMATCH", untouched: true },
    { fixture: chain, deps: chain.deps, code: "WRONG_CHAIN", untouched: true },
    { fixture: missing, deps: { ...missing.deps, signerProvider: undefined }, code: "PROVIDER_UNAVAILABLE", untouched: true },
    { fixture: unreadable, deps: { ...unreadable.deps, signerProvider: {
      ...unreadable.deps.signerProvider, async resolveSigner() { throw new Error(unreadable.privateUrl); },
    } }, code: "PROVIDER_UNAVAILABLE", untouched: true },
    { fixture: mismatch, deps: { ...mismatch.deps, signerProvider: {
      ...mismatch.deps.signerProvider, async resolveSigner(binding: G1SignerBinding) {
        return { ...await mismatch.deps.signerProvider.resolveSigner(binding), address: unverified.instance.accounts.sender.address };
      },
    } }, code: "SIGNER_MISMATCH", untouched: true },
    { fixture: badVolume, deps: badVolume.deps, code: "VOLUME_UNAVAILABLE", untouched: true },
    { fixture: redirect, deps: { ...redirect.deps, transport: undefined }, code: "TRANSPORT_UNAVAILABLE", untouched: true },
    { fixture: badConfig, deps: badConfig.deps, code: "CONFIG_UNAVAILABLE", untouched: true },
    { fixture: lostDatabase, deps: lostDatabase.deps, code: "VOLUME_UNAVAILABLE", untouched: false },
    { fixture: badDatabase, deps: badDatabase.deps, code: "SQLITE_UNAVAILABLE", untouched: false },
  ]) {
    const host = createG1Host(fixture.env, deps);
    await closed(await host.http.createDemoSession(post("demo-sessions", requestBody)));
    assert.deepEqual(await host.status(), { status: "blocked", code });
    assert.deepEqual(await host.reconcileOnce(), { status: "blocked", code });
    if (untouched) assert.equal(readFileSync(fixture.databasePath).length, 0);
    assert.deepEqual(fixture.counters(), { sends: 0, preparations: 0 });
  }
  assert.deepEqual(digest.calls, []);
  assert.deepEqual(digest.provisioned, []);
  assert.deepEqual(chain.calls, ["eth_chainId"]);
  assert.deepEqual(chain.provisioned, []);
  assert.deepEqual(missing.calls, []);
  assert.deepEqual(badVolume.calls, []);
  assert.equal(existsSync(lostDatabase.databasePath), false);
});

test("host binds the same persistent pool, guards volume loss and reconciles on restart without resending", async (t) => {
  const fixture = setupHost(t);
  const { env, deps, calls, provisioned, counters, include, databasePath, markerPath, volumeId } = fixture;
  const host = createG1Host(env, deps);
  assert.deepEqual(calls, []);
  assert.deepEqual(provisioned, []);
  const [response, status] = await Promise.all([host.http.createDemoSession(post("demo-sessions", requestBody)), host.status()]);
  assert.deepEqual(status, { status: "ready" });
  const body = await response.clone().text();
  const cookie = await session(response);
  assert.deepEqual(provisioned, [first.instance.instanceId, second.instance.instanceId]);
  for (const privateValue of [databasePath, first.instance.accounts.sender.keyRef, first.instance.accounts.sender.address, fixture.privateUrl, cookie.split("=")[1]]) {
    assert.equal(body.includes(privateValue), false);
  }
  const secondCookie = await session(await host.http.createDemoSession(post("demo-sessions", requestBody)));
  assert.equal((await host.http.preflight(post("preflight", transfer, cookie))).status, 200);
  assert.equal((await host.http.postAction(action(cookie, "attempt"))).status, 202);
  assert.equal((await host.http.postAction(action(cookie, "attempt"))).status, 202);
  assert.equal((await host.http.postAction(action(secondCookie, "pending"))).status, 503);
  assert.deepEqual(counters(), { sends: 1, preparations: 2 });

  const turn = host.reconcileOnce();
  assert.deepEqual(await host.reconcileOnce(), { status: "busy" });
  const page = await turn;
  assert.equal(page.status, "scanned");
  assert.ok("nextAfter" in page && page.nextAfter);
  assert.deepEqual(page.waiting, { RECEIPT_UNAVAILABLE: 1 });
  const next = await host.reconcileOnce();
  assert.ok("waiting" in next);
  assert.deepEqual(next.waiting, { AWAITING_SIGNED_METADATA: 1 });
  assert.deepEqual(await host.reconcileOnce(), { status: "scanned", scanned: 0, recorded: 0, waiting: {}, nextAfter: null });

  {
    using database = openDatabase(databasePath);
    database.exec("UPDATE demo_leases SET expires_at = 0");
    assert.equal(database.prepare("SELECT count(*) AS total FROM demo_leases WHERE pending = 1").get()?.total, 2);
  }
  unlinkSync(markerPath);
  await closed(await host.http.createDemoSession(post("demo-sessions", requestBody)));
  writeFileSync(markerPath, volumeId);
  assert.deepEqual(await host.status(), { status: "blocked", code: "VOLUME_UNAVAILABLE" });

  include();
  const reopened = createG1Host(env, deps);
  const observed = await reopened.reconcileOnce();
  assert.ok("recorded" in observed && observed.recorded === 1);
  const exhausted = await reopened.http.createDemoSession(post("demo-sessions", requestBody));
  assert.equal(exhausted.status, 503);
  assert.match((await exhausted.json()).message, /ocupadas/);
  assert.deepEqual(counters(), { sends: 1, preparations: 2 });
  assert.equal(fixture.seedConfirmationReads(), 2);
  assert.equal((await reopened.http.getTransaction(new Request("https://demo.test/api/transactions/" + txHash, {
    headers: { cookie },
  }), txHash)).status, 401);
  using database = openDatabase(databasePath);
  assert.equal(database.prepare("SELECT state FROM demo_transfer_actions WHERE tx_hash = ?").get(txHash)?.state, "MINED_SUCCESS");
  assert.equal(database.prepare("SELECT count(*) AS total FROM demo_leases WHERE pending = 1").get()?.total, 1);
  assert.equal(database.prepare("SELECT count(*) AS total FROM demo_real_instances").get()?.total, 2);
  assert.equal(database.prepare("SELECT count(*) AS total FROM demo_leases WHERE token_hash = ?").get(cookie.split("=")[1])?.total, 0);
});

test("host checks the volume again after a request body finishes", async (t) => {
  const { env, deps, databasePath, markerPath } = setupHost(t);
  const host = createG1Host(env, deps);
  assert.deepEqual(await host.status(), { status: "ready" });
  let start!: () => void;
  let release!: () => void;
  const started = new Promise<void>((resolve) => { start = resolve; });
  const bodyMayFinish = new Promise<void>((resolve) => { release = resolve; });
  const request = new Request("https://demo.test/api/demo-sessions", {
    method: "POST", headers: fixtureAdmissionHeaders(fixtureChallenge()), duplex: "half",
    body: new ReadableStream({
      async pull(controller) {
        start();
        await bodyMayFinish;
        controller.enqueue(new TextEncoder().encode(JSON.stringify(requestBody)));
        controller.close();
      },
    }, { highWaterMark: 0 }),
  } as RequestInit & { duplex: "half" });
  const response = host.http.createDemoSession(request);
  await started;
  unlinkSync(markerPath);
  release();
  await closed(await response);
  assert.deepEqual(await host.status(), { status: "blocked", code: "VOLUME_UNAVAILABLE" });
  using database = openDatabase(databasePath);
  assert.equal(database.prepare("SELECT count(*) AS total FROM demo_real_instances").get()?.total, 0);
});

const admissionUrl = "https://demo.test/api/demo-sessions";

function acquire(host: ReturnType<typeof createG1Host>, cookie: string, headers?: HeadersInit, body = JSON.stringify(requestBody)) {
  return host.http.createDemoSession(new Request(admissionUrl, {
    method: "POST", headers: headers ?? fixtureAdmissionHeaders(cookie), body,
  }));
}

function getChallenge(host: ReturnType<typeof createG1Host>, headers?: HeadersInit) {
  return host.http.getDemoAdmission(new Request(admissionUrl, { headers }));
}

function browser(host: ReturnType<typeof createG1Host>) {
  const challenge = getChallenge(host, { "sec-fetch-site": "same-origin" });
  assert.equal(challenge.status, 204);
  assert.equal(challenge.headers.get("cache-control"), "no-store");
  const cookie = challenge.headers.get("set-cookie");
  assert.match(cookie ?? "", /^lapllace_admission=v1\..*; Path=\/api\/demo-sessions; Max-Age=86400; HttpOnly; SameSite=Strict; Secure$/);
  return cookie!.split(";")[0];
}

test("automatic challenge is read-only and real acquisition requires intent, exact origin and bounded JSON", async (t) => {
  const { env, deps, databasePath, calls } = setupHost(t);
  const host = createG1Host(env, deps);
  assert.equal(getChallenge(host, { "sec-fetch-site": "cross-site" }).status, 403);
  const cap = browser(host);
  assert.equal(getChallenge(host, { cookie: cap }).headers.get("set-cookie"), null);
  assert.deepEqual(calls, []);
  assert.equal(readFileSync(databasePath).length, 0);
  for (const headers of [
    { ...fixtureAdmissionHeaders(cap), origin: "https://foreign.test" },
    { ...fixtureAdmissionHeaders(cap), origin: "https://demo.test.evil" },
    { ...fixtureAdmissionHeaders(cap), "sec-fetch-site": "same-site" },
    { ...fixtureAdmissionHeaders(cap), "x-lapllace-intent": "preview" },
    { ...fixtureAdmissionHeaders(cap), "content-type": "text/plain" },
  ]) assert.equal((await acquire(host, cap, headers)).status, 400);
  assert.equal((await acquire(host, cap, undefined, " ".repeat(1025) + JSON.stringify(requestBody))).status, 400);
  for (const invalid of ["", cap + "X", cap + "; " + cap]) assert.equal((await acquire(host, invalid)).status, 403);
  using db = openDatabase(databasePath);
  assert.equal(db.prepare("SELECT count(*) AS total FROM demo_real_instances").get()?.total, 0);
});

test("concurrent retry and restart reproduce the original HttpOnly lease without consuming another slot", async (t) => {
  const { env, deps, databasePath } = setupHost(t);
  const host = createG1Host(env, deps);
  const cap = browser(host);
  const [one, two] = await Promise.all([acquire(host, cap), acquire(host, cap)]);
  const original = await session(one);
  assert.equal(await session(two), original);
  const reopened = createG1Host(env, deps);
  // The browser kept only the pre-issued capability when the first POST was interrupted.
  assert.equal(await session(await acquire(reopened, cap)), original);
  assert.equal(await session(await acquire(reopened, cap + "; " + original)), original);
  const other = browser(reopened);
  const preflight = post("preflight", transfer, other);
  assert.equal((await reopened.http.preflight(preflight)).status, 401);
  assert.equal((await acquire(reopened, other + "; " + original)).status, 409);
  const foreign = await session(await acquire(reopened, other));
  assert.notEqual(foreign, original);
  using db = openDatabase(databasePath);
  assert.equal(db.prepare("SELECT count(*) AS total FROM demo_public_admissions").get()?.total, 2);
  const stored = JSON.stringify(db.prepare("SELECT * FROM demo_public_admissions").all());
  assert.equal(stored.includes(cap.split("=")[1]), false);
  assert.equal(stored.includes(original.split("=")[1]), false);
  db.exec("UPDATE demo_leases SET expires_at = 0");
  const expired = await acquire(createG1Host(env, deps), cap);
  assert.equal(expired.status, 409);
  assert.equal(expired.headers.get("set-cookie"), null);
  assert.equal(db.prepare("SELECT count(*) AS total FROM demo_real_instances").get()?.total, 2);
});

test("fresh identities share a durable rolling quota and cannot consume the reserved partition", async (t) => {
  const { env, deps, databasePath } = setupHost(t);
  const policy = {
    ...env, LAPLACE_G1_PUBLIC_INSTANCE_IDS: first.instance.instanceId,
    LAPLACE_G1_MAX_ACQUISITIONS: "1", LAPLACE_G1_ACQUISITION_WINDOW_MS: "60000",
  };
  const host = createG1Host(policy, deps);
  const [a, b] = [browser(host), browser(host)];
  const responses = await Promise.all([acquire(host, a), acquire(host, b)]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 429]);
  const reopened = createG1Host(policy, deps);
  assert.equal((await acquire(reopened, browser(reopened))).status, 429);
  using db = openDatabase(databasePath);
  db.exec("UPDATE demo_public_admissions SET acquired_at = 0");
  assert.equal((await acquire(reopened, browser(reopened))).status, 503);
  assert.equal(db.prepare("SELECT count(*) AS total FROM demo_public_admissions").get()?.total, 1);
  assert.deepEqual(db.prepare("SELECT instance_id FROM demo_real_instances").all().map((row) => row.instance_id), [first.instance.instanceId]);
});

test("G1 evaluation separates reserved admission, ignores challenge expiry for the lease and reconciles after cutoff", async (t) => {
  const { env, deps, databasePath, include, counters } = setupHost(t);
  const credential = Buffer.alloc(32, 18).toString("base64url");
  const deadline = Date.parse("2026-12-08T03:00:00Z");
  let now = deadline - 3_600_000;
  t.mock.method(Date, "now", () => now);
  const profile = JSON.stringify({ schemaVersion: "1", deadlineUtc: "2026-12-08T03:00:00Z",
    reservedInstanceIds: [second.instance.instanceId], credentialSha256: createHash("sha256").update(credential).digest("hex") });
  const profilePath = join(dirname(databasePath), "g1-evaluation.json");
  writeFileSync(profilePath, profile, { mode: 0o600 });
  const settings = { ...env, LAPLACE_G1_PUBLIC_INSTANCE_IDS: first.instance.instanceId, LAPLACE_G1_MAX_ACQUISITIONS: "1",
    LAPLACE_G1_EVALUATION_PROFILE_PATH: profilePath,
    LAPLACE_G1_EVALUATION_PROFILE_SHA256: createHash("sha256").update(profile).digest("hex") };
  const start = () => createG1Host(settings, deps);
  const host = start();
  now -= 86_399_000;
  const nearExpiry = browser(host);
  now += 86_399_000;
  const granted = await acquire(host, nearExpiry);
  assert.equal(granted.status, 201);
  const lease = granted.headers.get("set-cookie")!.split(";")[0];
  assert.equal((await granted.json()).expiresAt, String((now + 1_200_000) / 1000));
  now += 120_000;
  assert.equal((await host.http.preflight(post("preflight", transfer, lease))).status, 200);
  assert.equal((await acquire(start(), browser(host))).status, 429);
  const assessment = browser(host);
  const reserved = { ...fixtureAdmissionHeaders(assessment), "X-Lapllace-Assessment": credential };
  assert.equal((await acquire(host, assessment, { ...reserved, "X-Lapllace-Assessment": "x".repeat(43) })).status, 403);
  assert.equal((await acquire(host, assessment, reserved)).status, 201);
  assert.equal((await acquire(start(), assessment, reserved)).status, 201);
  using db = openDatabase(databasePath);
  assert.deepEqual(db.prepare("SELECT partition FROM demo_evaluation_admissions ORDER BY partition").all().map((row) => row.partition),
    ["public", "reserved"]);
  const sent = await host.http.postAction(action(lease, "evaluation-pending"));
  assert.equal(sent.status, 202);
  assert.equal(counters().sends, 1);
  now = deadline;
  assert.equal(getChallenge(host).status, 503);
  assert.equal((await acquire(start(), assessment, reserved)).status, 403);
  assert.equal((await start().http.postAction(action(lease, "late"))).status, 401);
  include();
  const closed = createG1Host(settings, { ...deps, signerProvider: undefined });
  const observed = await closed.reconcileOnce();
  assert.ok("recorded" in observed && observed.recorded === 1);
  assert.equal(counters().sends, 1);
});

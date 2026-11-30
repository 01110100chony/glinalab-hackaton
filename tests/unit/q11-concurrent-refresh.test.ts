import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { custom, encodeFunctionData, keccak256, recoverTransactionAddress, serializeTransaction } from "viem";
import { SEPOLIA_CHAIN_ID as chainId } from "@lapllace/contracts-api";
import { restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { openLeaseStore, resolveActiveLease } from "../../packages/server/src/session/leases.ts";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";
import { openTransferActionStore } from "../../packages/server/src/transfer/action-store.ts";
import { createTransferReconciler } from "../../packages/server/src/transfer/reconcile-transfer.ts";
import { createTransferHttp } from "../../packages/server/src/transfer/transfer-http.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { createG1Host } from "../../packages/server/src/session/g1-host.ts";
import { fixtureAdmission, fixtureAdmissionHeaders, fixtureChallenge } from "../fixtures/g1-admission.ts";

const addr = (n: number): `0x${string}` => `0x${n.toString(16).padStart(40, "0")}`;
const hash = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, "0")}`;
const input = { action: "TRANSFER", args: { asset: "EURf", recipientRole: "approved", amountAtoms: "5" } } as const;
const manifestHash = hash(500);
const limits = { maxGas: 30_000n, maxFeePerGas: 9n, maxPriorityFeePerGas: 1n, maxCostWei: 270_000n };
const block = { blockNumber: "40", blockHash: hash(40), blockTimestamp: "1700000000", manifestHash };

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

async function instance(offset: number) {
  const accounts = { approved: addr(offset + 6), "not-approved": addr(offset + 7),
    "blocked-jurisdiction": addr(offset + 8), "concentration-target": addr(offset + 9) };
  const contracts = { EURf: addr(offset + 1), USDf: addr(offset + 2),
    eligibilityRegistry: addr(offset + 3), policyRegistry: addr(offset + 4) };
  const targets = {
    EURf: { address: contracts.EURf, codeHash: hash(offset + 1) },
    USDf: { address: contracts.USDf, codeHash: hash(offset + 2) },
    eligibilityRegistry: { address: contracts.eligibilityRegistry, codeHash: hash(offset + 3) },
    policyRegistry: { address: contracts.policyRegistry, codeHash: hash(offset + 4) },
  };
  const data = encodeFunctionData({ abi: restrictedCurrencyAbi, functionName: "transfer", args: [accounts.approved, 5n] });
  // Public fixture scalars only. The mock transport never sends this envelope.
  const raw = serializeTransaction({
    type: "eip1559", chainId: Number(chainId), nonce: 0, to: contracts.EURf, value: 0n, data,
    gas: limits.maxGas, maxFeePerGas: limits.maxFeePerGas, maxPriorityFeePerGas: limits.maxPriorityFeePerGas,
  }, { r: hash(1), s: hash(1), yParity: 0 });
  const sender = await recoverTransactionAddress({ serializedTransaction: raw });
  const policyRef = { configHash: hash(offset + 50), activationEpoch: "1" };
  const instanceId = `transfer-${offset}`;
  return {
    raw, data, txHash: keccak256(raw), sender, contracts, accounts, policyRef, instanceId,
    manifest: { instanceId, targets, sender, recipients: accounts },
    catalog: {
      instanceId, scenario: "transfer", status: "ready", contracts,
      controllers: { eligibilityAdministrator: addr(1), policyProposer: addr(2) },
      accounts: {
        sender: { address: sender, groupId: hash(offset + 5), keyRef: `key:00000000-0000-4000-8000-${String(offset).padStart(12, "0")}` },
        approved: { address: accounts.approved, groupId: hash(offset + 6) },
        "not-approved": { address: accounts["not-approved"], groupId: hash(offset + 7) },
        "blocked-jurisdiction": { address: accounts["blocked-jurisdiction"], groupId: hash(offset + 8) },
        "concentration-target": { address: accounts["concentration-target"], groupId: hash(offset + 9) },
      },
      expectedPolicy: policyRef,
    },
  };
}

function request(token: string, method: "POST" | "GET", keyOrHash: string) {
  const headers = new Headers({ cookie: "lapllace_demo=" + token });
  if (method === "POST") headers.set("Idempotency-Key", keyOrHash);
  const path = method === "POST" ? "/api/demo-actions" : "/api/transactions/" + keyOrHash;
  return new Request("https://q11.test" + path, { method, headers, body: method === "POST" ? JSON.stringify(input) : undefined });
}

test("Q11: an RPC timeout leaves one wallet UNKNOWN across refresh and restart while the other wallet proceeds", { timeout: 10_000 }, async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-q11-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const databasePath = join(directory, "leases.sqlite");
  const entries = await Promise.all([instance(100), instance(200)]);
  const [first, second] = entries;
  const catalog = validateRealPoolCatalog({ chainId, instances: entries.map(({ catalog }) => catalog) });
  const admission = fixtureAdmission(entries.map(({ instanceId }) => instanceId));
  const acquire = async (entry: typeof first, challenge: string) => {
    const intent = new Request("https://demo.test/api/demo-sessions", {
      method: "POST", headers: fixtureAdmissionHeaders(challenge), body: JSON.stringify({ scenario: "transfer" }),
    });
    assert.ok(admission.acceptPost(intent));
    const acquisition = admission.authorize(intent);
    assert.ok(acquisition);
    await intent.json();
    const leases = openLeaseStore(databasePath);
    try {
      const ready = catalog.readyInstances.find(({ instanceId }) => instanceId === entry.instanceId);
      assert.ok(ready);
      const lease = leases.acquirePublicReal([{ chainId, instance: ready }], acquisition, 60_000, null);
      assert.equal(lease.kind, "granted");
      return lease;
    } finally {
      leases.close();
    }
  };
  const challengeA = fixtureChallenge();
  const challengeB = fixtureChallenge();
  const [leaseA, duplicateA, leaseB] = await Promise.all([
    acquire(first, challengeA), acquire(first, challengeA), acquire(second, challengeB),
  ]);
  assert.deepEqual(duplicateA, leaseA);
  const alice = leaseA.token;
  const bob = leaseB.token;
  assert.notEqual(alice, bob);
  assert.notEqual(first.sender, second.sender);
  const waiting = deferred();
  const elapsed = deferred();
  const sent: string[] = [];
  type Config = NonNullable<Parameters<typeof createTransferHttp>[0]>;
  const config: Config = {
    databasePath, verifiedManifest: { chainId, manifestHash, instances: entries.map(({ manifest }) => manifest) },
    executionFor(binding) {
      const entry = entries.find((candidate) => candidate.instanceId === binding.instanceId);
      assert.ok(entry);
      const observation = {
        ok: true as const, origin: "eth_call" as const, chainId, snapshot: block, policyRef: entry.policyRef,
        materialResult: { allowed: true, failureMask: "0", primaryReason: null, availableAt: "0", maxIncomingAtoms: "25" },
        execution: { allowed: true as const }, ...input.args, supplyAtoms: "1000",
        sender: { groupId: entry.catalog.accounts.sender.groupId, balanceAtoms: "30", groupBalanceAtoms: "30" },
        recipient: { groupId: entry.catalog.accounts.approved.groupId, balanceAtoms: "0", groupBalanceAtoms: "0" },
      };
      return {
        preflight: async () => observation,
        nonce: async (sender) => { assert.equal(sender, entry.sender); return 0; },
        prepare: async (draft) => {
          assert.equal(draft.from, entry.sender);
          assert.equal(draft.to, entry.contracts.EURf);
          assert.equal(draft.data, entry.data);
          return entry.raw;
        },
        submit: async (raw) => {
          assert.equal(keccak256(raw), entry.txHash);
          sent.push(entry.instanceId);
          if (entry === first) {
            waiting.resolve();
            await elapsed.promise;
            throw new Error("mock submit timed out after accepting bytes");
          }
          return entry.txHash;
        },
        limits,
      };
    },
  };
  const handlers = createTransferHttp(config);
  const pending = handlers.postAction(request(alice, "POST", "same-key"));
  await waiting.promise;
  const read = async (token: string, txHash: `0x${string}`) =>
    createTransferHttp(config).getTransaction(request(token, "GET", txHash), txHash);

  try {
    const inFlight = await read(alice, first.txHash);
    assert.equal(inFlight.status, 200);
    assert.equal(inFlight.headers.get("cache-control"), "no-store");
    assert.equal((await inFlight.json()).status, "SIGNED");
    assert.equal((await read(bob, first.txHash)).status, 404);
    const independent = await handlers.postAction(request(bob, "POST", "same-key"));
    assert.equal(independent.status, 202);
    assert.deepEqual(await independent.json().then(({ status, txHash }) => ({ status, txHash })),
      { status: "BROADCAST", txHash: second.txHash });
    assert.equal((await read(alice, second.txHash)).status, 404);
  } finally {
    elapsed.resolve();
  }

  const unknown = await pending;
  assert.equal(unknown.status, 202);
  const body = await unknown.json();
  assert.equal(body.code, "TX_STATUS_UNKNOWN");
  assert.deepEqual(body.details, { status: "UNKNOWN", txHash: first.txHash });
  const restarted = createTransferHttp(config);
  assert.deepEqual(await acquire(first, challengeA), leaseA, "lost acquisition response must recover the same lease");
  const refreshed = await read(alice, first.txHash);
  assert.deepEqual(await refreshed.json(), { requestId: body.requestId, status: "UNKNOWN", txHash: first.txHash, receipt: null });
  const getAttempt = (token: string) => restarted.getAttempt(new Request("https://q11.test/api/demo-actions", {
    headers: { cookie: "lapllace_demo=" + token, "Idempotency-Key": "same-key" },
  }));
  assert.deepEqual(await (await getAttempt(alice)).json(), { requestId: body.requestId, status: "UNKNOWN", txHash: first.txHash, receipt: null });
  assert.equal(await (await getAttempt(bob)).json().then(({ txHash }) => txHash), second.txHash);
  const replay = await restarted.postAction(request(alice, "POST", "same-key"));
  assert.equal(replay.status, 202);
  assert.deepEqual(await replay.json(), body);
  assert.equal((await restarted.postAction(request(alice, "POST", "different-key"))).status, 409);

  const store = openTransferActionStore(databasePath);
  try {
    const action = store.listPending().find(({ instanceId }) => instanceId === first.instanceId);
    assert.ok(action);
    const calls: string[] = [];
    const receiptStarted = deferred();
    const receiptElapsed = deferred();
    const reconcile = createTransferReconciler(store, custom({
      async request({ method, params }) {
        calls.push(method);
        if (method === "eth_chainId") return "0xaa36a7";
        if (method === "eth_getTransactionReceipt") {
          assert.deepEqual(params, [first.txHash]);
          receiptStarted.resolve();
          await receiptElapsed.promise;
          return null;
        }
        assert.equal(method, "eth_getTransactionCount");
        assert.deepEqual(params, [first.sender, "latest"]);
        return "0x1";
      },
    }, { retryCount: 0 }));
    const binding = { chainId, instanceId: first.instanceId, sender: first.sender, tokens: first.contracts, recipients: first.accounts } as const;
    const poll = reconcile(action, binding);
    await receiptStarted.promise;
    try {
      assert.equal(await read(alice, first.txHash).then((res) => res.json()).then(({ status }) => status), "UNKNOWN");
      assert.equal(await read(bob, second.txHash).then((res) => res.json()).then(({ status }) => status), "BROADCAST");
    } finally {
      receiptElapsed.resolve();
      await poll;
    }
    assert.deepEqual(await poll, { kind: "pending", reason: "NONCE_ADVANCED_WITHOUT_RECEIPT" });
    assert.equal(store.listPending().find(({ instanceId }) => instanceId === first.instanceId)?.state, "UNKNOWN");
    assert.deepEqual(calls, ["eth_chainId", "eth_getTransactionReceipt", "eth_getTransactionCount"]);
  } finally {
    store.close();
  }
  assert.equal(resolveActiveLease(databasePath, alice)?.instanceId, first.instanceId);
  assert.equal(resolveActiveLease(databasePath, bob)?.instanceId, second.instanceId);
  assert.deepEqual(sent, [first.instanceId, second.instanceId]);
  using database = openDatabase(databasePath);
  for (const table of ["demo_public_admissions", "demo_real_instances", "demo_leases"]) {
    assert.equal(database.prepare("SELECT count(*) AS total FROM " + table).get()?.total, 2);
  }
});

test("Q10 smoke contract: offline challenge is read-only and explicit lease survives host restart", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-q10-offline-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const databasePath = join(directory, "leases.sqlite");
  const environment = { LAPLACE_G1_MODE: "offline", LAPLACE_SQLITE_PATH: databasePath };
  const url = "http://127.0.0.1/api/demo-sessions";
  const postLease = (host: ReturnType<typeof createG1Host>) => host.http.createDemoSession(new Request(url, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scenario: "transfer" }),
  }));

  const first = createG1Host(environment);
  const challenge = first.http.getDemoAdmission(new Request(url));
  assert.equal(challenge.status, 204);
  assert.equal(challenge.headers.get("set-cookie"), null);
  assert.equal(existsSync(databasePath), false);

  const granted = await postLease(first);
  assert.equal(granted.status, 201);
  assert.equal((await granted.json()).source, "synthetic");
  const restarted = createG1Host(environment);
  assert.equal(restarted.http.getDemoAdmission(new Request(url)).status, 204);
  const exhausted = await postLease(restarted);
  assert.equal(exhausted.status, 503);
  assert.equal((await exhausted.json()).code, "SNAPSHOT_UNAVAILABLE");
});

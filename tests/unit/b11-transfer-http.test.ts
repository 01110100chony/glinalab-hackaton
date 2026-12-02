import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { encodeFunctionData, keccak256, recoverTransactionAddress, serializeTransaction } from "viem";
import { restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { openLeaseStore } from "../../packages/server/src/session/leases.ts";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";
import { openTransferActionStore } from "../../packages/server/src/transfer/action-store.ts";
import { createTransferHttp } from "../../packages/server/src/transfer/transfer-http.ts";

const address = (n: number): `0x${string}` => `0x${n.toString(16).padStart(40, "0")}`;
const hash = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, "0")}`;
const input = { action: "TRANSFER", args: { asset: "EURf", recipientRole: "approved", amountAtoms: "5" } } as const;
const manifestHash = hash(20);
const raw = serializeTransaction({
  type: "eip1559", chainId: 11155111, nonce: 0, to: address(101), value: 0n,
  data: encodeFunctionData({ abi: restrictedCurrencyAbi, functionName: "transfer", args: [address(106), 5n] }),
  gas: 30_000n, maxFeePerGas: 9n, maxPriorityFeePerGas: 1n,
}, { r: hash(1), s: hash(1), yParity: 0 }); // Public deterministic scalars, without a signer or real key.
const sender = await recoverTransactionAddress({ serializedTransaction: raw });
const txHash = keccak256(raw);

type Config = NonNullable<Parameters<typeof createTransferHttp>[0]>;
type Dependencies = ReturnType<Config["executionFor"]>;
type Success = Extract<Awaited<ReturnType<Dependencies["preflight"]>>, { ok: true }>;
const observation: Success = {
  ok: true, origin: "eth_call", chainId: "11155111",
  snapshot: { manifestHash, blockNumber: "40", blockHash: hash(21), blockTimestamp: "10" },
  policyRef: { configHash: hash(22), activationEpoch: "1" },
  materialResult: { allowed: true, failureMask: "0", primaryReason: null, availableAt: "0", maxIncomingAtoms: "20" },
  execution: { allowed: true }, ...input.args,
  sender: { groupId: hash(105), balanceAtoms: "30", groupBalanceAtoms: "30" },
  recipient: { groupId: hash(106), balanceAtoms: "0", groupBalanceAtoms: "0" },
  supplyAtoms: "1000000000",
};

function entry(index: number) {
  const base = index * 100;
  const account = (n: number) => ({ address: address(base + n), groupId: hash(base + n) });
  const contracts = {
    EURf: address(base + 1), USDf: address(base + 2),
    eligibilityRegistry: address(base + 3), policyRegistry: address(base + 4),
  };
  const instanceId = `transfer-${index}`;
  const accounts = {
    sender: { ...account(5), address: index === 1 ? sender : address(base + 5),
      keyRef: `key:00000000-0000-4000-8000-${String(index).padStart(12, "0")}` },
    approved: account(6), "not-approved": account(7), "blocked-jurisdiction": account(8), "concentration-target": account(9),
  };
  const targets = {
    EURf: { address: contracts.EURf, codeHash: hash(1) }, USDf: { address: contracts.USDf, codeHash: hash(2) },
    eligibilityRegistry: { address: contracts.eligibilityRegistry, codeHash: hash(3) },
    policyRegistry: { address: contracts.policyRegistry, codeHash: hash(4) },
  };
  return {
    catalog: { instanceId, scenario: "transfer", status: "ready", contracts, accounts,
      controllers: { eligibilityAdministrator: address(90), policyProposer: address(91) },
      expectedPolicy: { configHash: hash(index), activationEpoch: "1" } },
    manifest: { instanceId, targets, sender: accounts.sender.address, recipients: {
      approved: accounts.approved.address, "not-approved": accounts["not-approved"].address,
      "blocked-jurisdiction": accounts["blocked-jurisdiction"].address, "concentration-target": accounts["concentration-target"].address,
    } },
  };
}

function setup(t: TestContext, override: Partial<Dependencies> = {}) {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-transfer-http-"));
  const databasePath = join(directory, "leases.sqlite");
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const entries = [entry(1), entry(2), entry(3)];
  const catalog = validateRealPoolCatalog({ chainId: "11155111", instances: entries.map(({ catalog }) => catalog) });
  const leases = openLeaseStore(databasePath);
  let tokens: string[];
  let synthetic: string;
  try {
    tokens = catalog.readyInstances.map((instance, i) => {
      const lease = leases.acquireReal({ chainId: catalog.chainId, instance }, 60_000, i === 2 ? 0 : undefined);
      assert.ok(lease);
      return lease.token;
    });
    const lease = leases.acquire(() => [{ id: "synthetic-transfer-1", scenario: "transfer" }], "transfer", 60_000);
    assert.ok(lease);
    synthetic = lease.token;
  } finally {
    leases.close();
  }
  const calls: string[] = [];
  const config: Config = {
    databasePath,
    verifiedManifest: { chainId: catalog.chainId, manifestHash, instances: entries.map(({ manifest }) => manifest) },
    executionFor: (binding) => {
      calls.push("binding:" + binding.instanceId);
      return {
        preflight: async () => { calls.push("preflight"); return observation; },
        nonce: async () => { calls.push("nonce"); return 0; },
        prepare: async () => { calls.push("prepare"); return raw; },
        submit: async () => { calls.push("submit"); return txHash; },
        limits: { maxGas: 30_000n, maxFeePerGas: 9n, maxPriorityFeePerGas: 1n, maxCostWei: 270_000n },
        ...override,
      };
    },
  };
  return { config, calls, tokens, synthetic, handlers: createTransferHttp(config) };
}

function post(token?: string, body: unknown = input, key: string | null = "once") {
  const headers = new Headers();
  if (token) headers.set("cookie", "lapllace_demo=" + token);
  if (key !== null) headers.set("Idempotency-Key", key);
  return new Request("https://demo.test/api/demo-actions", { method: "POST", body: JSON.stringify(body), headers });
}

function get(token?: string, value = txHash) {
  return new Request("https://demo.test/api/transactions/" + value, {
    headers: token ? { cookie: "lapllace_demo=" + token } : {},
  });
}

async function body(response: Response, status: number) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("set-cookie"), null);
  const result = await response.json();
  assert.match(result.requestId, /^[a-f0-9-]{36}$/);
  return result;
}

test("posts one transfer, replays status, rejects key conflict and reads persisted confirmations within the lease", async (t) => {
  const { config, handlers, tokens: [alice, bob], calls } = setup(t);
  const first = await body(await handlers.postAction(post(alice)), 202);
  assert.deepEqual(first, { requestId: first.requestId, status: "BROADCAST", txHash });
  assert.deepEqual(await body(await handlers.postAction(post(alice)), 202), first);
  const conflict = await body(await handlers.postAction(post(alice, { ...input, args: { ...input.args, amountAtoms: "6" } })), 409);
  assert.equal(conflict.code, "IDEMPOTENCY_CONFLICT");
  assert.deepEqual(calls.filter((call) => !call.startsWith("binding:")), ["preflight", "nonce", "prepare", "submit"]);

  assert.deepEqual(await body(await handlers.getTransaction(get(alice), txHash), 200), { ...first, receipt: null });
  const foreign = await body(await handlers.getTransaction(get(bob), txHash), 404);
  const missing = await body(await handlers.getTransaction(get(alice, hash(50)), hash(50)), 404);
  assert.deepEqual(foreign, { ...missing, requestId: foreign.requestId });

  const store = openTransferActionStore(config.databasePath);
  try {
    const pending = store.listPending()[0];
    assert.equal(pending.requestId, first.requestId);
    // Stand-in for the internal reconciler after a canonical receipt observation.
    store.record({
      requestId: pending.requestId, state: "MINED_SUCCESS", nonce: "0", txHash,
      receipt: { transactionHash: txHash, status: "success", blockNumber: "45", blockHash: hash(45) },
    });
  } finally {
    store.close();
  }
  const mined = { ...first, status: "MINED_SUCCESS" };
  assert.deepEqual(await body(await handlers.getTransaction(get(alice), txHash), 200), {
    ...mined, receipt: { origin: "receipt", status: "success", blockNumber: "45", blockHash: hash(45) },
  });
  assert.deepEqual(await body(await handlers.postAction(post(alice)), 200), mined);
  assert.equal(calls.filter((call) => call === "submit").length, 1);
  assert.equal((await handlers.getTransaction(get(bob), txHash)).status, 404);
});

test("validates request, active lease and verified reservation before resolving execution dependencies", async (t) => {
  const { config, handlers, tokens: [alice, bob, expired], synthetic, calls } = setup(t);
  for (const token of [undefined, "A".repeat(43), expired]) {
    assert.equal((await body(await handlers.postAction(post(token)), 401)).code, "NOT_AUTHORIZED");
    assert.equal((await body(await handlers.getTransaction(get(token), txHash), 401)).code, "NOT_AUTHORIZED");
  }
  assert.equal((await body(await handlers.postAction(post(synthetic)), 403)).code, "NOT_AUTHORIZED");
  assert.equal((await body(await handlers.getTransaction(get(synthetic), txHash), 403)).code, "NOT_AUTHORIZED");
  const scoped = createTransferHttp({ ...config, verifiedManifest: { ...config.verifiedManifest,
    instances: config.verifiedManifest.instances.slice(0, 1) } });
  assert.equal((await body(await scoped.postAction(post(bob)), 403)).code, "NOT_AUTHORIZED");

  const first = config.verifiedManifest.instances[0];
  const swapped = createTransferHttp({ ...config, verifiedManifest: { ...config.verifiedManifest,
    instances: [{ ...first, sender: address(777) }] } });
  assert.equal((await body(await swapped.postAction(post(alice)), 403)).code, "NOT_AUTHORIZED");
  assert.equal((await body(await swapped.getTransaction(get(alice), txHash), 403)).code, "NOT_AUTHORIZED");

  for (const request of [
    post(alice, input, null), post(alice, { action: "APPROVE_SPEND", args: { asset: "EURf", amountAtoms: "1" } }),
    post(alice, { ...input, args: { ...input.args, target: address(777) } }),
  ]) assert.equal((await body(await handlers.postAction(request), 400)).code, "INVALID_INPUT");
  assert.equal((await body(await handlers.getTransaction(get(alice, hash(0)), hash(0)), 400)).code, "INVALID_INPUT");
  assert.deepEqual(calls, []);
});

test("reports policy denial with eth_call evidence and separates RPC unavailability", async (t) => {
  const denied = setup(t, { preflight: async () => ({
    ...observation, materialResult: { ...observation.materialResult, allowed: false, failureMask: "2",
      primaryReason: "RECIPIENT_NOT_APPROVED" }, execution: { allowed: false, code: "TRANSFER_RESTRICTED" },
  }) });
  const decision = await body(await denied.handlers.postAction(post(denied.tokens[0])), 422);
  assert.equal(decision.code, "PARTY_NOT_APPROVED");
  assert.equal(decision.details.origin, "eth_call");
  assert.equal(decision.details.primaryReason, "RECIPIENT_NOT_APPROVED");
  assert.equal(decision.details.failureMask, "2");
  assert.equal(decision.details.blockHash, observation.snapshot.blockHash);
  assert.equal(decision.details.txHash, undefined);
  const rpc = setup(t, { preflight: async () => ({ ok: false, code: "RPC_UNAVAILABLE" }) });
  const failed = await body(await rpc.handlers.postAction(post(rpc.tokens[0])), 503);
  assert.equal(failed.code, "RPC_UNAVAILABLE");
  assert.equal(failed.retryable, true);
  for (const item of [denied, rpc]) {
    const store = openTransferActionStore(item.config.databasePath);
    try { assert.deepEqual(store.listPending(), []); } finally { store.close(); }
  }
});

test("returns UNKNOWN as a v1 envelope after an ambiguous attempt and preserves lease-scoped lookup", async (t) => {
  let submits = 0;
  const { handlers, tokens: [alice] } = setup(t, { submit: async () => {
    submits++;
    throw new Error("Simulated timeout");
  } });
  const uncertain = await body(await handlers.postAction(post(alice)), 202);
  assert.equal(uncertain.code, "TX_STATUS_UNKNOWN");
  assert.equal(uncertain.retryable, true);
  assert.deepEqual(uncertain.details, { status: "UNKNOWN", txHash });
  assert.deepEqual(await body(await handlers.postAction(post(alice)), 202), uncertain);
  assert.deepEqual(await body(await handlers.getTransaction(get(alice), txHash), 200),
    { requestId: uncertain.requestId, status: "UNKNOWN", txHash, receipt: null });
  const busy = await body(await handlers.postAction(post(alice, input, "second")), 409);
  assert.equal(busy.code, "TX_STATUS_UNKNOWN");
  assert.deepEqual(busy.details, {});
  assert.equal(submits, 1);
});

test("does not expose a hash for a failure before durable signing", async (t) => {
  const { handlers, tokens: [alice], calls } = setup(t, { prepare: async () => { throw new Error("fixture preparation"); } });
  const failure = await body(await handlers.postAction(post(alice)), 503);
  assert.equal(failure.code, "SNAPSHOT_UNAVAILABLE");
  const replay = await body(await handlers.postAction(post(alice)), 202);
  assert.deepEqual(replay, { requestId: failure.requestId, status: "CREATED" });
  assert.equal(calls.filter((call) => call === "submit").length, 0);
  assert.doesNotMatch(JSON.stringify(failure), /fixture preparation/);
});

test("fails closed when the lease expires between requests", async (t) => {
  const { handlers, config, tokens: [alice] } = setup(t);
  assert.equal((await handlers.postAction(post(alice))).status, 202);
  using database = openDatabase(config.databasePath);
  database.prepare("UPDATE demo_leases SET expires_at = 0 WHERE instance_id = ?").run("real:11155111:transfer-1");
  assert.equal((await handlers.getTransaction(get(alice), txHash)).status, 401);
  assert.equal((await handlers.postAction(post(alice))).status, 401);
});

test("GET is read-only and explicit recovery requires the configured Origin, CSRF intent and same lease", async (t) => {
  const { config, tokens: [alice, bob], calls } = setup(t);
  const handlers = createTransferHttp({ ...config, recoveryOrigin: "https://demo.test" });
  const probe = (token: string) => new Request("https://demo.test/api/demo-actions", {
    headers: { Cookie: "lapllace_demo=" + token, "Idempotency-Key": "once" },
  });
  assert.equal((await handlers.getAttempt(probe(alice))).status, 404);
  assert.equal(calls.length, 0);
  const retry = (origin: string) => {
    const request = post(alice);
    request.headers.set("X-Lapllace-Intent", "recover-action");
    request.headers.set("Origin", origin);
    request.headers.set("Content-Type", "application/json");
    return request;
  };
  assert.equal((await handlers.postAction(retry("https://other.test"))).status, 403);
  assert.equal(calls.length, 0);
  const sent = await body(await handlers.postAction(retry("https://demo.test")), 202);
  assert.equal(sent.txHash, txHash);
  assert.equal((await handlers.getAttempt(probe(bob))).status, 404);
  assert.deepEqual(await body(await handlers.getAttempt(probe(alice)), 200), { ...sent, receipt: null });
  assert.deepEqual(await body(await handlers.postAction(retry("https://demo.test")), 202), sent);
  assert.equal(calls.filter((call) => call === "submit").length, 1);
});

test("G1 browser submission rejects a sibling origin before reserving or contacting the signer", async (t) => {
  const { config, tokens: [alice], calls } = setup(t);
  const handlers = createTransferHttp({ ...config, recoveryOrigin: "https://demo.test" });
  const send = (origin: string, site: string) => {
    const request = post(alice);
    request.headers.set("Origin", origin);
    request.headers.set("Sec-Fetch-Site", site);
    return handlers.postAction(request);
  };
  assert.equal((await send("https://other.demo.test", "same-site")).status, 403);
  assert.equal((await send("https://demo.test", "cross-site")).status, 403);
  assert.deepEqual(calls, []);
  using database = openDatabase(config.databasePath);
  assert.equal(database.prepare("SELECT 1 FROM sqlite_master WHERE name = 'demo_transfer_actions'").get(), undefined);
  const legitimate = post(alice);
  legitimate.headers.set("Origin", "https://demo.test");
  legitimate.headers.set("Sec-Fetch-Site", "same-origin");
  legitimate.headers.set("Content-Type", "application/json");
  assert.equal((await handlers.postAction(legitimate)).status, 202);
});

import { execFile } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { encodeFunctionData, keccak256, recoverTransactionAddress, serializeTransaction } from "viem";
import type { TransactionSerializableEIP1559 } from "viem";
import { restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import type { TransferFeeLimits } from "../../packages/chain/src/transfer-envelope.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { openLeaseStore } from "../../packages/server/src/session/leases.ts";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";
import { openTransferActionStore } from "../../packages/server/src/transfer/action-store.ts";
import { createTransferExecutor } from "../../packages/server/src/transfer/execute-transfer.ts";

const address = (n: number): `0x${string}` => `0x${n.toString(16).padStart(40, "0")}`;
const hash = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, "0")}`;
const input = { action: "TRANSFER", args: { asset: "EURf", recipientRole: "approved", amountAtoms: "5" } } as const;
const limits: TransferFeeLimits = { maxGas: 50_000n, maxFeePerGas: 10n, maxPriorityFeePerGas: 2n, maxCostWei: 400_000n };
const manifestHash = hash(20);
const calldata = (recipient = address(5), amount = 5n) => encodeFunctionData({
  abi: restrictedCurrencyAbi, functionName: "transfer", args: [recipient, amount],
});
const transaction = {
  type: "eip1559", chainId: 11155111, nonce: 0, to: address(1), data: calldata(), value: 0n,
  gas: 30_000n, maxFeePerGas: 9n, maxPriorityFeePerGas: 1n,
} as const;
function serialize(patch: Partial<TransactionSerializableEIP1559> = {}, otherSigner = false) {
  // Public signature scalars produce a deterministic envelope and recovered
  // address for assertions. No wallet, secret, signing key or RPC is used.
  return serializeTransaction({ ...transaction, ...patch }, { r: hash(1), s: hash(1), yParity: otherSigner ? 1 : 0 });
}
const signed = serialize();
const sender = await recoverTransactionAddress({ serializedTransaction: signed });
const expectedHash = keccak256(signed);

type Dependencies = Parameters<typeof createTransferExecutor>[2];
type Success = Extract<Awaited<ReturnType<Dependencies["preflight"]>>, { ok: true }>;
const observation: Success = {
  ok: true, origin: "eth_call", chainId: "11155111",
  snapshot: { manifestHash, blockNumber: "40", blockHash: hash(21), blockTimestamp: "10" },
  policyRef: { configHash: hash(22), activationEpoch: "1" },
  materialResult: { allowed: true, failureMask: "0", primaryReason: null, availableAt: "0", maxIncomingAtoms: "20" },
  execution: { allowed: true }, ...input.args,
  sender: { groupId: hash(31), balanceAtoms: "30", groupBalanceAtoms: "30" },
  recipient: { groupId: hash(32), balanceAtoms: "0", groupBalanceAtoms: "0" },
  supplyAtoms: "1000000000",
};

function setup(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-execution-"));
  const path = join(directory, "leases.sqlite");
  const store = openTransferActionStore(path);
  t.after(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const contracts = { EURf: address(1), USDf: address(2), eligibilityRegistry: address(3), policyRegistry: address(4) };
  const recipients = { approved: address(5), "not-approved": address(6), "blocked-jurisdiction": address(7),
    "concentration-target": address(8) };
  const instanceId = "transfer-1";
  const catalog = validateRealPoolCatalog({ chainId: "11155111", instances: [{
    instanceId, scenario: "transfer", status: "ready", contracts,
    controllers: { eligibilityAdministrator: address(9), policyProposer: address(10) },
    accounts: {
      sender: { address: sender, groupId: hash(31), keyRef: "key:00000000-0000-4000-8000-000000000001" },
      approved: { address: recipients.approved, groupId: hash(32) },
      "not-approved": { address: recipients["not-approved"], groupId: hash(33) },
      "blocked-jurisdiction": { address: recipients["blocked-jurisdiction"], groupId: hash(34) },
      "concentration-target": { address: recipients["concentration-target"], groupId: hash(35) },
    },
    expectedPolicy: observation.policyRef,
  }] });
  const targets = {
    EURf: { address: contracts.EURf, codeHash: hash(23) }, USDf: { address: contracts.USDf, codeHash: hash(24) },
    eligibilityRegistry: { address: contracts.eligibilityRegistry, codeHash: hash(25) },
    policyRegistry: { address: contracts.policyRegistry, codeHash: hash(26) },
  };
  const binding = { chainId: catalog.chainId, instanceId, manifestHash, sender, recipients, targets };
  const leases = openLeaseStore(path);
  let token: string;
  try {
    const lease = leases.acquireReal({ chainId: catalog.chainId, instance: catalog.readyInstances[0] }, 60_000);
    assert.ok(lease);
    token = lease.token;
  } finally {
    leases.close();
  }

  const calls: string[] = [];
  const dependencies: Dependencies = {
    preflight: async (action) => {
      calls.push("preflight");
      assert.deepEqual(action, input);
      return observation;
    },
    nonce: async (from) => {
      calls.push("nonce");
      assert.equal(from, sender);
      return 0;
    },
    prepare: async (draft, budget) => {
      calls.push("prepare");
      assert.deepEqual(draft, {
        chainId: transaction.chainId, from: sender, to: transaction.to, nonce: 0, value: 0n, data: transaction.data,
      });
      assert.deepEqual(budget, limits);
      return signed;
    },
    submit: async (candidate) => {
      calls.push("submit");
      assert.equal(keccak256(candidate), expectedHash);
      assert.equal(store.listPending()[0].state, "SIGNED");
      assert.equal(store.listPending()[0].txHash, expectedHash);
      return expectedHash;
    },
    limits,
  };
  return { path, binding, store, dependencies, calls, request: { token, instanceId, idempotencyKey: "once", input } };
}

test("persists SIGNED before one transport call and replays without preflight or preparation", async (t) => {
  const { store, binding, request, dependencies, calls } = setup(t);
  const execute = createTransferExecutor(store, binding, dependencies);
  const result = await execute(request);
  assert.ok(result.kind === "attempted");
  assert.equal(result.action.state, "BROADCAST");
  assert.equal(result.action.receipt, null);
  assert.deepEqual(await execute(request), { kind: "existing", action: result.action });
  assert.deepEqual(await execute({ ...request, input: { ...input, args: { ...input.args, amountAtoms: "6" } } }),
    { kind: "error", code: "IDEMPOTENCY_CONFLICT" });
  assert.deepEqual(calls, ["preflight", "nonce", "prepare", "submit"]);
});

test("rejects lease, input and preflight denials before creating a reservation", async (t) => {
  const { store, binding, request, dependencies, calls } = setup(t);
  const execute = createTransferExecutor(store, binding, dependencies);
  assert.deepEqual(await execute({ ...request, token: "invalid" }), { kind: "error", code: "NOT_AUTHORIZED" });
  assert.deepEqual(await execute({ ...request, instanceId: "other" }), { kind: "error", code: "NOT_AUTHORIZED" });
  assert.deepEqual(await execute({ ...request, input: { ...input, args: { ...input.args, to: address(44) } } }),
    { kind: "error", code: "INVALID_INPUT" });
  assert.deepEqual(calls, []);

  for (const denied of [
    { ...observation, materialResult: { ...observation.materialResult, allowed: false, failureMask: "2",
      primaryReason: "RECIPIENT_NOT_APPROVED" as const }, execution: { allowed: false as const, code: "TRANSFER_RESTRICTED" as const } },
    { ...observation, execution: { allowed: false as const, code: "BALANCE_TOO_LOW" as const } },
  ]) {
    const deniedExecutor = createTransferExecutor(store, binding, { ...dependencies, preflight: async () => denied });
    assert.deepEqual(await deniedExecutor(request), { kind: "denied", observation: denied });
  }
  const inconsistent = createTransferExecutor(store, binding, {
    ...dependencies, preflight: async () => ({ ...observation, snapshot: { ...observation.snapshot, manifestHash: hash(29) } }),
  });
  assert.deepEqual(await inconsistent(request), { kind: "error", code: "SNAPSHOT_UNAVAILABLE" });
  assert.deepEqual(store.listPending(), []);
  assert.deepEqual(calls, []);
});

test("bad signed envelopes preserve CREATED and never cross the transport boundary", async (t) => {
  for (const fixture of [
    serialize({ chainId: 1 }), serialize({}, true), serialize({ to: address(2) }),
    serialize({ data: calldata(address(6)) }), serialize({ data: calldata(address(5), 6n) }),
    serialize({ nonce: 1 }), serialize({ value: 1n }), serialize({ gas: 50_001n }),
    serialize({ maxFeePerGas: 11n }), serialize({ maxPriorityFeePerGas: 3n }),
    serialize({ gas: 50_000n }), // within gas and fee limits, above the total cost limit
  ]) {
    const { store, binding, request, dependencies, calls } = setup(t);
    const execute = createTransferExecutor(store, binding, { ...dependencies, prepare: async () => fixture });
    const result = await execute(request);
    assert.ok(result.kind === "error");
    assert.equal(result.code, "SNAPSHOT_UNAVAILABLE");
    assert.ok(result.requestId);
    assert.equal(store.listPending()[0].state, "CREATED");
    assert.equal(store.listPending()[0].txHash, null);
    assert.equal((await execute(request)).kind, "existing");
    assert.deepEqual(calls, ["preflight", "nonce"]);
  }
});

test("preparation failure or lease expiry before SIGNED cannot submit", async (t) => {
  for (const expire of [false, true]) {
    const { path, store, binding, request, dependencies, calls } = setup(t);
    const execute = createTransferExecutor(store, binding, { ...dependencies, prepare: async () => {
      if (!expire) throw new Error("Fixture preparation fault");
      using database = openDatabase(path);
      database.exec("UPDATE demo_leases SET expires_at = 0");
      return signed;
    } });
    const result = await execute(request);
    assert.ok(result.kind === "error");
    assert.equal(result.code, "SNAPSHOT_UNAVAILABLE");
    assert.ok(result.requestId);
    assert.equal(store.listPending()[0].state, "CREATED");
    assert.deepEqual(calls, ["preflight", "nonce"]);
  }
});

test("timeout and mismatched transport hashes persist UNKNOWN and never reissue", async (t) => {
  for (const timeout of [false, true]) {
    const { store, binding, request, dependencies, calls } = setup(t);
    const execute = createTransferExecutor(store, binding, { ...dependencies, submit: async () => {
      calls.push("submit");
      if (timeout) throw new Error("Fixture timeout");
      return hash(42);
    } });
    const result = await execute(request);
    assert.ok(result.kind === "attempted");
    assert.deepEqual(result.action, {
      requestId: result.action.requestId, txHash: expectedHash, state: "UNKNOWN", receipt: null,
    });
    assert.equal(store.listPending()[0].state, "UNKNOWN");
    assert.deepEqual(await execute(request), { kind: "existing", action: result.action });
    assert.deepEqual(await execute({ ...request, idempotencyKey: "another" }), { kind: "error", code: "TX_STATUS_UNKNOWN" });
    assert.equal(calls.filter((call) => call === "submit").length, 1);
  }
});

test("concurrent executors share the reservation across SQLite connections", async (t) => {
  const { path, store, binding, request, dependencies, calls } = setup(t);
  const concurrentStore = openTransferActionStore(path);
  try {
    const executions = [
      createTransferExecutor(store, binding, dependencies)(request),
      createTransferExecutor(concurrentStore, binding, dependencies)(request),
      createTransferExecutor(concurrentStore, binding, dependencies)({ ...request, idempotencyKey: "other" }),
    ];
    const [first, second, competing] = await Promise.all(executions);
    assert.ok(first.kind === "attempted");
    assert.ok(second.kind === "existing");
    assert.equal(second.action.requestId, first.action.requestId);
    assert.deepEqual(competing, { kind: "error", code: "TX_STATUS_UNKNOWN" });
    assert.equal(calls.filter((call) => call === "prepare").length, 1);
    assert.equal(calls.filter((call) => call === "submit").length, 1);
  } finally {
    concurrentStore.close();
  }
});

test("an expired CREATED claim survives reopen and fences the delayed executor before SIGNED", async (t) => {
  const { path, store, binding, request, dependencies, calls } = setup(t);
  let enter!: () => void;
  let resume!: () => void;
  const entered = new Promise<void>((resolve) => { enter = resolve; });
  const released = new Promise<void>((resolve) => { resume = resolve; });
  const delayed = createTransferExecutor(store, binding, { ...dependencies, async prepare() {
    enter();
    await released;
    return signed;
  } });
  const previous = delayed(request);
  await entered;
  const recovery = { ...request, recover: true };
  const reopened = openTransferActionStore(path);
  try {
    const recover = createTransferExecutor(reopened, binding, dependencies);
    assert.equal((await recover(recovery)).kind, "existing");
    using db = openDatabase(path);
    db.exec("UPDATE demo_execution_claims SET expires_at = 0");
    const [winner, other] = await Promise.all([recover(recovery), recover(recovery)]);
    assert.equal(winner.kind, "attempted");
    assert.equal(other.kind, "existing");
    resume();
    assert.equal((await previous).kind, "error");
    assert.equal(calls.filter((call) => call === "submit").length, 1);
    assert.equal((await recover(recovery)).kind, "existing");
  } finally {
    resume();
    reopened.close();
  }
});

test("explicit recovery revalidates a CREATED attempt and can create a missing attempt", async (t) => {
  const { path, store, binding, request, dependencies, calls } = setup(t);
  const interrupted = createTransferExecutor(store, binding, {
    ...dependencies, preflight: async () => ({ ok: false, code: "RPC_UNAVAILABLE" }),
  });
  assert.equal((await interrupted(request)).kind, "error");
  assert.equal(store.findByKey({ ...request, key: request.idempotencyKey }), null);
  const failed = createTransferExecutor(store, binding, { ...dependencies, prepare: async () => { throw new Error("Interrupted"); } });
  assert.equal((await failed({ ...request, recover: true })).kind, "error");
  const id = store.listPending()[0].requestId;
  const reopened = openTransferActionStore(path);
  try {
    const denied = createTransferExecutor(reopened, binding, {
      ...dependencies, preflight: async () => ({ ...observation, execution: { allowed: false, code: "BALANCE_TOO_LOW" } }),
    });
    assert.equal((await denied({ ...request, recover: true })).kind, "denied");
    assert.equal(calls.includes("submit"), false);
    assert.equal(reopened.listPending()[0].requestId, id);
    const executed = await createTransferExecutor(reopened, binding, dependencies)({ ...request, recover: true });
    assert.ok(executed.kind === "attempted");
    assert.equal(executed.action.requestId, id);
    assert.equal(calls.filter((call) => call === "submit").length, 1);
  } finally {
    reopened.close();
  }
});

test("two independent Node processes cannot both claim the same CREATED action", { timeout: 30000 }, async (t) => {
  const { path, store, request } = setup(t);
  const initial = store.reserve(request);
  assert.ok(initial.ok && initial.created);
  const url = new URL("../../packages/server/src/transfer/action-store.ts", import.meta.url).href;
  const source = `
    const { url, path, request } = JSON.parse(process.argv[1]);
    const { openTransferActionStore } = await import(url);
    const store = openTransferActionStore(path);
    try {
      const result = store.reserve(request, undefined, { recover: true });
      process.stdout.write(result.ok && result.claimId ? "CLAIM" : "WAIT");
    } finally {
      store.close();
    }
  `;
  const contenders = Array.from({ length: 2 }, () => new Promise<string>((resolve, reject) => {
    execFile(process.execPath, ["--input-type=module", "--eval", source, JSON.stringify({ url, path, request })],
      { timeout: 15000, windowsHide: true }, (error, stdout) => error ? reject(error) : resolve(stdout));
  }));
  assert.deepEqual((await Promise.all(contenders)).sort(), ["CLAIM", "WAIT"]);
  assert.equal(store.listPending()[0].requestId, initial.action.requestId);
});

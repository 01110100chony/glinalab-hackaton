import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { Worker } from "node:worker_threads";
import { openDatabase } from "../../packages/server/src/database.ts";
import { openLeaseStore } from "../../packages/server/src/session/leases.ts";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";
import { openTransferActionStore } from "../../packages/server/src/transfer/action-store.ts";

const hex32 = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, "0")}`;
const address = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
const pending = (database: ReturnType<typeof openDatabase>, token: string) =>
  database.prepare("SELECT pending FROM demo_leases WHERE token_hash = ?")
    .get(createHash("sha256").update(token).digest("hex"))?.pending;
const transfer = {
  action: "TRANSFER",
  args: { asset: "EURf", recipientRole: "approved", amountAtoms: "5" },
};

function instance(index: number) {
  const base = index * 100;
  const wallet = (offset: number) => ({ address: address(base + offset), groupId: hex32(offset) });
  return {
    instanceId: `transfer-${index}`,
    status: "ready",
    scenario: "transfer",
    contracts: {
      EURf: address(base + 1), USDf: address(base + 2),
      eligibilityRegistry: address(base + 3), policyRegistry: address(base + 4),
    },
    controllers: { eligibilityAdministrator: address(1), policyProposer: address(2) },
    accounts: {
      sender: { ...wallet(5), keyRef: `key:00000000-0000-4000-8000-${String(index).padStart(12, "0")}` },
      approved: wallet(6), "not-approved": wallet(7), "blocked-jurisdiction": wallet(8), "concentration-target": wallet(9),
    },
    expectedPolicy: { configHash: hex32(index), activationEpoch: "1" },
  };
}

function setup(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-actions-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "leases.sqlite");
  const { chainId, readyInstances } = validateRealPoolCatalog({
    chainId: "11155111", instances: [instance(1), instance(2), instance(3)],
  });
  const leases = openLeaseStore(path);
  try {
    const real = readyInstances.map((instance, index) => {
      const lease = leases.acquireReal({ chainId, instance }, 60_000, index === 2 ? 1000 : undefined);
      assert.ok(lease);
      return { token: lease.token, instanceId: instance.instanceId };
    });
    const synthetic = leases.acquire(() => [{ id: "synthetic", scenario: "transfer" }], "transfer", 60_000);
    assert.ok(synthetic);
    return { path, alice: real[0], bob: real[1], expired: real[2], synthetic: { token: synthetic.token, instanceId: "synthetic" } };
  } finally {
    leases.close();
  }
}

test("reserves once, hashes canonical v1 fields, reports conflict and isolates keys by lease", (t) => {
  const { path, alice, bob } = setup(t);
  const store = openTransferActionStore(path);
  try {
    const reservation = { ...alice, idempotencyKey: "same-key", input: transfer };
    const created = store.reserve(reservation);
    assert.ok(created.ok && created.created);
    assert.equal(created.action.state, "CREATED");
    assert.equal(created.action.txHash, null);

    const replay = store.reserve({
      ...reservation, input: { args: { amountAtoms: "5", recipientRole: "approved", asset: "EURf" }, action: "TRANSFER" },
    });
    assert.deepEqual(replay, { ok: true, created: false, action: created.action });
    assert.deepEqual(store.reserve({ ...reservation, input: { ...transfer, args: { ...transfer.args, amountAtoms: "6" } } }),
      { ok: false, code: "IDEMPOTENCY_CONFLICT" });
    assert.deepEqual(store.reserve({ ...reservation, idempotencyKey: "new-key" }), { ok: false, code: "TX_STATUS_UNKNOWN" });
    const independent = store.reserve({ ...reservation, ...bob });
    assert.ok(independent.ok && independent.created && independent.action.requestId !== created.action.requestId);

    using database = openDatabase(path);
    const { body_hash, key_hash, lease_token_hash, payload } = database.prepare(
      "SELECT body_hash, key_hash, lease_token_hash, payload FROM demo_transfer_actions WHERE request_id = ?",
    ).get(created.action.requestId)!;
    assert.equal(body_hash, createHash("sha256").update(JSON.stringify(transfer)).digest("hex"));
    assert.notEqual(lease_token_hash, alice.token);
    assert.notEqual(key_hash, reservation.idempotencyKey);
    assert.equal(payload, JSON.stringify(transfer));
    assert.equal(pending(database, alice.token), 1);
    assert.equal(pending(database, bob.token), 1);
  } finally {
    store.close();
  }
});

test("requires the active real lease and its instance and leaves preexisting lease data intact", (t) => {
  const { path, alice, bob, expired, synthetic } = setup(t);
  const store = openTransferActionStore(path);
  const legacy = openLeaseStore(path);
  try {
    for (const lease of [expired, synthetic, { ...alice, instanceId: bob.instanceId }, { ...alice, token: "not-a-token" }]) {
      assert.deepEqual(store.reserve({ ...lease, idempotencyKey: "test", input: transfer }),
        { ok: false, code: "NOT_AUTHORIZED" });
    }
    assert.deepEqual(store.reserve({
      ...alice, idempotencyKey: "test", input: { ...transfer, args: { ...transfer.args, to: address(18) } },
    }), { ok: false, code: "INVALID_INPUT" });
    assert.deepEqual(store.reserve({ ...alice, idempotencyKey: "", input: transfer }), { ok: false, code: "INVALID_INPUT" });
    assert.deepEqual(store.listPending(), []);
    using database = openDatabase(path);
    assert.equal(database.prepare("SELECT count(*) AS total FROM demo_leases").get()?.total, 4);
    assert.equal(database.prepare("SELECT count(*) AS total FROM demo_real_instances").get()?.total, 3);
    assert.equal(legacy.beginPending(synthetic.token), true);
    legacy.finishPending(synthetic.token);
    assert.equal(pending(database, synthetic.token), 0);
    assert.equal(legacy.beginPending(alice.token), true);
    assert.deepEqual(store.reserve({ ...alice, idempotencyKey: "test", input: transfer }),
      { ok: false, code: "TX_STATUS_UNKNOWN" });
    legacy.finishPending(alice.token);
    assert.equal(pending(database, alice.token), 0);
  } finally {
    legacy.close();
    store.close();
  }
});

test("reopens SIGNED/UNKNOWN state, authorizes reads by hash and reconciles after expiry", (t) => {
  const { path, alice, bob } = setup(t);
  const reservation = { ...alice, idempotencyKey: "once", input: transfer };
  const original = openTransferActionStore(path);
  let identity: { requestId: string; nonce: string; txHash: `0x${string}` };
  const txHash = hex32(10);
  try {
    const created = original.reserve(reservation);
    assert.ok(created.ok && created.created);
    identity = { requestId: created.action.requestId, nonce: "2", txHash };
    assert.throws(() => original.record({ ...identity, state: "BROADCAST" }), /state transition/);
    assert.throws(() => original.record({ ...identity, nonce: "18446744073709551616", state: "SIGNED" }), /integer/);
    assert.throws(() => original.record({ ...identity, txHash: hex32(0), state: "SIGNED" }), /hash/);
    assert.equal(original.record({ ...identity, state: "SIGNED" }).applied, true);
    assert.equal(original.record({ ...identity, state: "SIGNED" }).applied, false);
    assert.equal(original.record({ ...identity, state: "BROADCAST" }).action.receipt, null);
    assert.throws(() => original.record({ ...identity, nonce: "3", state: "UNKNOWN" }), /metadata/);
    assert.throws(() => original.record({ ...identity, txHash: hex32(11), state: "UNKNOWN" }), /metadata/);
    assert.equal(original.record({ ...identity, state: "UNKNOWN" }).action.state, "UNKNOWN");
  } finally {
    original.close();
  }

  const reopened = openTransferActionStore(path);
  const legacy = openLeaseStore(path);
  try {
    assert.deepEqual(reopened.listPending(), [{
      requestId: identity.requestId, state: "UNKNOWN", receipt: null, txHash, instanceId: alice.instanceId,
      chainId: "11155111", nonce: "2", input: transfer,
    }]);
    assert.equal(reopened.findByHash({ ...alice, txHash: hex32(10).replace("a", "A") as `0x${string}` })?.state, "UNKNOWN");
    assert.equal(reopened.findByHash({ ...bob, txHash }), null);
    assert.equal(reopened.findByHash({ ...alice, instanceId: bob.instanceId, txHash }), null);
    assert.throws(() => legacy.finishPending(alice.token), /is pending/);
    assert.throws(() => reopened.record({ ...identity, state: "BROADCAST" }), /state transition/);
    using database = openDatabase(path);
    database.prepare("UPDATE demo_leases SET expires_at = 0 WHERE instance_id = ?")
      .run(`real:11155111:${alice.instanceId}`);
    assert.equal(pending(database, alice.token), 1);
    assert.equal(reopened.findByHash({ ...alice, txHash }), null);
    assert.deepEqual(reopened.reserve(reservation), { ok: false, code: "NOT_AUTHORIZED" });

    const receipt = { transactionHash: txHash, blockHash: hex32(20), blockNumber: "42", status: "success" as const };
    assert.throws(() => reopened.record({ ...identity, state: "MINED_REVERT", receipt }), /Receipt does not match/);
    assert.throws(() => reopened.record({ ...identity, state: "MINED_SUCCESS", receipt: { ...receipt, transactionHash: hex32(20) } }),
      /Receipt does not match/);
    assert.equal(pending(database, alice.token), 1);
    const mined = reopened.record({ ...identity, state: "MINED_SUCCESS", receipt });
    assert.equal(mined.applied, true);
    assert.deepEqual(mined.action.receipt, { origin: "receipt", blockHash: hex32(20), blockNumber: "42", status: "success" });
    assert.equal(reopened.record({ ...identity, state: "MINED_SUCCESS", receipt }).applied, false);
    assert.throws(() => reopened.record({ ...identity, state: "MINED_SUCCESS", receipt: { ...receipt, blockHash: hex32(21) } }),
      /differs/);
    assert.equal(pending(database, alice.token), 0);
    assert.deepEqual(reopened.listPending(), []);
    const catalog = validateRealPoolCatalog({ chainId: "11155111", instances: [instance(1)] });
    assert.equal(legacy.acquireReal({ chainId: catalog.chainId, instance: catalog.readyInstances[0] }, 1000), null);
  } finally {
    legacy.close();
    reopened.close();
  }
});

test("rolls back incomplete reservation and receipt writes and returns a mined revert on replay", (t) => {
  const { path, alice } = setup(t);
  const store = openTransferActionStore(path);
  try {
    using database = openDatabase(path);
    const reservation = { ...alice, idempotencyKey: "rollback", input: transfer };
    database.exec(`CREATE TRIGGER test_reserve BEFORE UPDATE OF pending ON demo_leases WHEN NEW.pending = 1
      BEGIN SELECT RAISE(IGNORE); END;`);
    assert.throws(() => store.reserve(reservation), /Incomplete action/);
    assert.equal(pending(database, alice.token), 0);
    assert.deepEqual(store.listPending(), []);
    database.exec("DROP TRIGGER test_reserve");

    const created = store.reserve(reservation);
    assert.ok(created.ok && created.created);
    const identity = { requestId: created.action.requestId, nonce: "0", txHash: hex32(1) };
    const receipt = { transactionHash: identity.txHash, blockHash: hex32(2), blockNumber: "0", status: "reverted" as const };
    store.record({ ...identity, state: "SIGNED" });
    database.exec(`CREATE TRIGGER test_receipt BEFORE UPDATE OF pending ON demo_leases WHEN NEW.pending = 0
      BEGIN SELECT RAISE(ABORT, 'fixture write failure'); END;`);
    assert.throws(() => store.record({ ...identity, state: "MINED_REVERT", receipt }), /fixture write failure/);
    assert.equal(store.listPending()[0].state, "SIGNED");
    assert.equal(pending(database, alice.token), 1);
    database.exec("DROP TRIGGER test_receipt");

    const terminal = store.record({ ...identity, state: "MINED_REVERT", receipt });
    assert.deepEqual(store.reserve(reservation), { ok: true, created: false, action: terminal.action });
    assert.deepEqual(store.findByHash({ ...alice, txHash: identity.txHash }), terminal.action);
    assert.equal(terminal.action.receipt?.status, "reverted");
    assert.equal(pending(database, alice.token), 0);
    assert.ok(store.reserve({ ...reservation, idempotencyKey: "next" }).ok);
  } finally {
    store.close();
  }
});

test("concurrent SQLite connections allow one creation and one replay under contention", { timeout: 15000 }, async (t) => {
  const { path, alice } = setup(t);
  openTransferActionStore(path).close();
  const storeUrl = new URL("../../packages/server/src/transfer/action-store.ts", import.meta.url).href;
  const gate = new Int32Array(new SharedArrayBuffer(4));
  const script = `
    const { parentPort, workerData } = require("node:worker_threads");
    async function reserve() {
      const { openTransferActionStore } = await import(workerData.storeUrl);
      const store = openTransferActionStore(workerData.path);
      try {
        parentPort.postMessage("ready");
        if (Atomics.wait(workerData.gate, 0, 0, 8000) === "timed-out") throw new Error("Action test barrier timed out");
        parentPort.postMessage(store.reserve(workerData.reservation));
      } finally {
        store.close();
      }
    }
    reserve();
  `;

  const workers: Worker[] = [];
  let ready = 0;
  try {
    const results = await Promise.all([1, 2, 3].map((index) => new Promise<ReturnType<ReturnType<typeof openTransferActionStore>["reserve"]>>((resolve, reject) => {
      const reservation = { ...alice, idempotencyKey: index === 3 ? "contender" : "same", input: transfer };
      const worker = new Worker(script, { eval: true, workerData: { storeUrl, path, gate, reservation } });
      workers.push(worker);
      worker.on("message", (message) => {
        if (message !== "ready") {
          resolve(message);
        } else if (++ready === 3) {
          Atomics.store(gate, 0, 1);
          Atomics.notify(gate, 0);
        }
      });
      worker.once("error", reject);
      worker.once("exit", (code) => reject(new Error(`Action test worker exited before result with code ${code}`)));
    })));
    const created = results.filter((result) => result.ok && result.created);
    assert.equal(created.length, 1);
    if (results[2].ok) {
      assert.deepEqual(results.slice(0, 2), Array(2).fill({ ok: false, code: "TX_STATUS_UNKNOWN" }));
    } else {
      assert.deepEqual(results[2], { ok: false, code: "TX_STATUS_UNKNOWN" });
      assert.ok(results[0].ok && results[1].ok);
      assert.deepEqual(results[0].action, results[1].action);
    }
    using database = openDatabase(path);
    assert.equal(database.prepare("SELECT count(*) AS total FROM demo_transfer_actions").get()?.total, 1);
    assert.equal(pending(database, alice.token), 1);
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
});

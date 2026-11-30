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
import { fixtureAdmission, fixtureChallenge } from "../fixtures/g1-admission.ts";

function databasePath(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-real-lease-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return join(directory, "leases.sqlite");
}

function scenario(index: number) {
  const address = (offset: number) => `0x${(index * 100 + offset).toString(16).padStart(40, "a")}`;
  const groupId = "0x" + "1".repeat(64);
  return {
    instanceId: `transfer-${index}`,
    scenario: "transfer",
    status: "ready",
    contracts: {
      EURf: address(1), USDf: address(2), eligibilityRegistry: address(3), policyRegistry: address(4),
    },
    controllers: {
      eligibilityAdministrator: "0x" + "2".repeat(40),
      policyProposer: "0x" + "3".repeat(40),
    },
    accounts: {
      sender: { address: address(5), groupId, keyRef: "key:00000000-0000-4000-8000-" + String(index).padStart(12, "0") },
      approved: { address: address(6), groupId },
      "not-approved": { address: address(7), groupId },
      "blocked-jurisdiction": { address: address(8), groupId },
      "concentration-target": { address: address(9), groupId },
    },
    expectedPolicy: { configHash: "0x" + index.toString(16).padStart(64, "b"), activationEpoch: "1" },
  };
}

function candidate(config: ReturnType<typeof scenario>) {
  const { chainId, readyInstances } = validateRealPoolCatalog({ chainId: "11155111", instances: [config] });
  return { chainId, instance: readyInstances[0] };
}

const uppercase = (address: string): `0x${string}` => `0x${address.slice(2).toUpperCase()}`;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

test("a real reservation survives expiry, restart and aliases across replacement catalogs", (t) => {
  const path = databasePath(t);
  const original = candidate(scenario(1));
  const store = openLeaseStore(path);
  let token: string;
  try {
    const lease = store.acquireReal(original, 100, 1000);
    assert.ok(lease);
    assert.equal(lease.expiresAt, 1100);
    token = lease.token;
    assert.equal(store.beginPending(token, 1099), true);
  } finally {
    store.close();
  }

  const reopened = openLeaseStore(path);
  try {
    assert.equal(reopened.acquireReal(original, 100, 1100), null);
    assert.equal(reopened.beginPending(token, 1100), false);
    using database = openDatabase(path);
    const leaseRow = database.prepare("SELECT * FROM demo_leases").get();
    assert.equal(leaseRow?.token_hash, digest(token));
    assert.equal(leaseRow?.pending, 1);
    assert.equal(database.prepare("SELECT count(*) AS total FROM demo_real_addresses").get()?.total, 11);
    reopened.finishPending(token);
    assert.equal(database.prepare("SELECT pending FROM demo_leases").get()?.pending, 0);
    assert.equal(reopened.acquireReal(original, 100, 1200), null);
    assert.equal(reopened.acquireReal(candidate({ ...scenario(1), instanceId: "renamed" }), 100, 1200), null);
    assert.equal(reopened.acquireReal(candidate({ ...scenario(2), instanceId: original.instance.instanceId }), 100, 1200), null);

    const different = scenario(2);
    const changedWalletRole = candidate(different);
    assert.equal(reopened.acquireReal({
      ...changedWalletRole,
      instance: {
        ...changedWalletRole.instance,
        contracts: { ...changedWalletRole.instance.contracts, USDf: uppercase(original.instance.accounts.sender.address) },
      },
    }, 100, 1200), null);
    different.accounts.approved.address = original.instance.controllers.policyProposer;
    different.controllers.policyProposer = "0x" + "4".repeat(40);
    assert.equal(reopened.acquireReal(candidate(different), 100, 1200), null);

    const changedController = scenario(2);
    changedController.controllers.policyProposer = original.instance.accounts.sender.address;
    assert.equal(reopened.acquireReal(candidate(changedController), 100, 1200), null);
    assert.ok(reopened.acquireReal(candidate(scenario(2)), 100, 1200));
  } finally {
    reopened.close();
  }
});

test("rolls back resource claims when the lease insert fails or is suppressed", (t) => {
  const path = databasePath(t);
  const store = openLeaseStore(path);
  try {
    using database = openDatabase(path);
    const verified = candidate(scenario(3));
    for (const [raise, expected] of [
      ["ABORT, 'fixture write failure'", /fixture write failure/],
      ["IGNORE", /Incomplete real lease reservation/],
    ] as const) {
      database.exec(`CREATE TRIGGER fixture_failure BEFORE INSERT ON demo_leases
        BEGIN SELECT RAISE(${raise}); END;`);
      assert.throws(() => store.acquireReal(verified, 100, 1000), expected);
      for (const table of ["demo_leases", "demo_real_instances", "demo_real_addresses"]) {
        assert.equal(database.prepare(`SELECT count(*) AS total FROM ${table}`).get()?.total, 0);
      }
      database.exec("DROP TRIGGER fixture_failure");
    }
    assert.ok(store.acquireReal(verified, 100, 1000));
  } finally {
    store.close();
  }
});

test("preserves legacy lease data and synthetic reuse when adding real reservation tables", (t) => {
  const path = databasePath(t);
  const legacyToken = "legacy-fixture";
  {
    using database = openDatabase(path);
    database.exec(`CREATE TABLE demo_leases (
      token_hash TEXT PRIMARY KEY,
      instance_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0, 1))
    ) STRICT;`);
    database.prepare("INSERT INTO demo_leases VALUES (?, ?, ?, ?)").run(digest(legacyToken), "transfer-4", 1000, 1);
  }

  const store = openLeaseStore(path);
  try {
    const pool = () => [{ id: "transfer-4", scenario: "transfer" as const }];
    assert.equal(store.acquire(pool, "transfer", 100, 1000), null);
    assert.ok(store.acquireReal(candidate(scenario(4)), 100, 1000));
    store.finishPending(legacyToken);
    assert.ok(store.acquire(pool, "transfer", 100, 1000));
    assert.equal(store.acquire(pool, "transfer", 100, 1099), null);
    assert.ok(store.acquire(pool, "transfer", 100, 1100));
  } finally {
    store.close();
  }
});

test("concurrent connections grant only one lease for overlapping resources", { timeout: 15000 }, async (t) => {
  const path = databasePath(t);
  openLeaseStore(path).close();
  const first = scenario(5);
  const second = scenario(6);
  second.contracts.USDf = uppercase(first.contracts.USDf);
  const storeUrl = new URL("../../packages/server/src/session/leases.ts", import.meta.url).href;
  const gate = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  const script = `
    const { parentPort, workerData } = require("node:worker_threads");
    async function reserve() {
      const { openLeaseStore } = await import(workerData.storeUrl);
      const store = openLeaseStore(workerData.path);
      try {
        parentPort.postMessage("ready");
        if (Atomics.wait(workerData.gate, 0, 0, 8000) === "timed-out") throw new Error("Lease test barrier timed out");
        return Boolean(store.acquireReal(workerData.entry, 100, 1000));
      } finally {
        store.close();
      }
    }
    reserve().then((granted) => parentPort.postMessage(granted));
  `;

  const workers: Worker[] = [];
  let ready = 0;
  try {
    const results = [first, second].map((config) => new Promise<boolean>((resolve, reject) => {
      const worker = new Worker(script, { eval: true, workerData: { storeUrl, path, gate, entry: candidate(config) } });
      workers.push(worker);
      worker.on("message", (message: "ready" | boolean) => {
        if (message === "ready") {
          if (++ready === 2) {
            Atomics.store(gate, 0, 1);
            Atomics.notify(gate, 0);
          }
        } else {
          resolve(message);
        }
      });
      worker.once("error", reject);
      worker.once("exit", (code) => reject(new Error(`Lease worker exited before its result with code ${code}`)));
    }));
    assert.deepEqual((await Promise.all(results)).sort(), [false, true]);
    using database = openDatabase(path);
    assert.equal(database.prepare("SELECT count(*) AS total FROM demo_leases").get()?.total, 1);
    assert.equal(database.prepare("SELECT count(*) AS total FROM demo_real_instances").get()?.total, 1);
    assert.equal(database.prepare("SELECT count(*) AS total FROM demo_real_addresses").get()?.total, 11);
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
});

test("concurrent public admissions serialize duplicates and fresh identities in the same writer quota", { timeout: 20000 }, async (t) => {
  const path = databasePath(t);
  openLeaseStore(path).close();
  const pool = [candidate(scenario(10)), candidate(scenario(11))];
  const controller = fixtureAdmission(pool.map(({ instance }) => instance.instanceId));
  function makeAdmission() {
    const acquisition = controller.authorize(new Request("https://demo.test/api/demo-sessions", {
      headers: { cookie: fixtureChallenge() },
    }));
    assert.ok(acquisition);
    return { ...acquisition, maxAcquisitions: 1 };
  }
  const first = makeAdmission();
  const second = makeAdmission();
  const storeUrl = new URL("../../packages/server/src/session/leases.ts", import.meta.url).href;
  const gate = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  const script = `
    const { parentPort, workerData: input } = require("node:worker_threads");
    async function reserve() {
      const { openLeaseStore } = await import(input.storeUrl);
      const store = openLeaseStore(input.path);
      try {
        parentPort.postMessage("ready");
        if (Atomics.wait(input.gate, 0, 0, 10000) === "timed-out") throw new Error("Admission barrier timed out");
        return store.acquirePublicReal(input.pool, input.admission, 5000, null);
      } finally {
        store.close();
      }
    }
    reserve().then((result) => parentPort.postMessage(result));
  `;
  const workers: Worker[] = [];
  type Result = ReturnType<ReturnType<typeof openLeaseStore>["acquirePublicReal"]>;
  let ready = 0;
  try {
    const admissions = [first, first, second];
    const results = await Promise.all(admissions.map((admission) => new Promise<Result>((resolve, reject) => {
      const worker = new Worker(script, { eval: true, workerData: { storeUrl, path, gate, pool, admission } });
      workers.push(worker);
      worker.on("message", (message: "ready" | Result) => {
        if (message === "ready") {
          if (++ready === admissions.length) {
            Atomics.store(gate, 0, 1);
            Atomics.notify(gate, 0);
          }
        } else resolve(message);
      });
      worker.once("error", reject);
      worker.once("exit", (code) => reject(new Error(`Admission worker exited with code ${code}`)));
    })));
    assert.deepEqual(results[0], results[1]);
    const granted = results.filter((result) => result.kind === "granted");
    assert.equal(new Set(granted.map(({ token }) => token)).size, 1);
    assert.ok(results.some(({ kind }) => kind === "limited"));
    using db = openDatabase(path);
    assert.equal(db.prepare("SELECT count(*) AS total FROM demo_public_admissions").get()?.total, 1);
    assert.equal(db.prepare("SELECT count(*) AS total FROM demo_real_instances").get()?.total, 1);
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
});

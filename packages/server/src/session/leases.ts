import { createHash, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { DemoSessionRequest } from "@lapllace/contracts-api";
import { openDatabase } from "../database.ts";
import { atomic } from "../transfer/action-state.ts";
import type { PublicAcquisition } from "./g1-admission.ts";
import { evaluationLeaseMs } from "./evaluation-profile.ts";
import { ensureRehearsalSchema, lockedRehearsal, rehearsalJournal } from "./rehearsal-journal.ts";
import type { Rehearsal } from "./rehearsal.ts";
import { normalizeScenarioAddress } from "./real-pool.ts";
import type { validateRealPoolCatalog } from "./real-pool.ts";

export interface ScenarioInstance {
  id: string;
  scenario: DemoSessionRequest["scenario"];
}

// Supply only ready and disjoint instances. The synthetic pool can reuse an
// expired instance. A real pool must provide freshly provisioned instances.
export type ScenarioPool = (scenario: ScenarioInstance["scenario"]) => readonly ScenarioInstance[];

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

type RealCatalog = ReturnType<typeof validateRealPoolCatalog>;
type VerifiedRealInstance = Readonly<{
  chainId: RealCatalog["chainId"];
  instance: RealCatalog["readyInstances"][number];
}>;

function exclusiveAddresses(instance: VerifiedRealInstance["instance"]) {
  return [
    ...Object.values(instance.contracts),
    instance.accounts.sender.address,
    ...Object.values(instance.accounts.recipients).map((account) => account.address),
  ].map(normalizeScenarioAddress);
}

function requireInsert(changes: number | bigint) {
  if (changes !== 1) throw new Error("Incomplete real lease reservation");
}

/** Use the caller's connection and transaction when composing a lease with a mutation. */
export function lookupActiveRealLease(database: DatabaseSync, token: string, now: number) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const tokenHash = digest(token);
  const row = database.prepare(`
    SELECT r.instance_id AS real_id, l.pending
    FROM demo_leases l
    LEFT JOIN demo_real_instances r
      ON r.chain_id = ? AND l.instance_id = 'real:' || r.chain_id || ':' || r.instance_id
    WHERE l.token_hash = ? AND l.expires_at > ?
  `).get(SEPOLIA_CHAIN_ID, tokenHash, now);
  if (!row) return null;
  if (typeof row.real_id !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(row.real_id)) {
    return { kind: "unsupported" as const };
  }
  return { kind: "real" as const, instanceId: row.real_id, tokenHash, pending: row.pending === 1 };
}

/** Read only. A missing or incompatible store is an operational failure. */
export function resolveActiveLease(path: string, token: string, now = Date.now()) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  using database = new DatabaseSync(path, { readOnly: true });
  const lease = lookupActiveRealLease(database, token, now);
  if (lease?.kind !== "real") return lease;
  const addresses = database.prepare(`
    SELECT address FROM demo_real_addresses
    WHERE chain_id = ? AND instance_id = ? AND is_controller = 0
    ORDER BY address
  `).all(SEPOLIA_CHAIN_ID, lease.instanceId).map(({ address }) => String(address));
  return { kind: "real" as const, instanceId: lease.instanceId, addresses };
}

export function ensureLeaseSchema(database: DatabaseSync) {
  database.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS demo_leases (
      token_hash TEXT PRIMARY KEY,
      instance_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0, 1))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS demo_leases_instance ON demo_leases(instance_id, expires_at);
    CREATE TABLE IF NOT EXISTS demo_real_instances (
      chain_id TEXT NOT NULL,
      instance_id TEXT NOT NULL,
      PRIMARY KEY (chain_id, instance_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS demo_real_addresses (
      chain_id TEXT NOT NULL,
      address TEXT NOT NULL,
      instance_id TEXT NOT NULL,
      is_controller INTEGER NOT NULL CHECK (is_controller IN (0, 1)),
      PRIMARY KEY (chain_id, address),
      FOREIGN KEY (chain_id, instance_id) REFERENCES demo_real_instances (chain_id, instance_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS demo_public_admissions (
      visitor_hash TEXT PRIMARY KEY,
      lease_token_hash TEXT NOT NULL UNIQUE REFERENCES demo_leases (token_hash),
      acquired_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS demo_public_admissions_window ON demo_public_admissions(acquired_at);
    CREATE TABLE IF NOT EXISTS demo_evaluation_admissions (
      lease_token_hash TEXT PRIMARY KEY REFERENCES demo_public_admissions(lease_token_hash),
      partition TEXT NOT NULL CHECK(partition IN ('public', 'reserved')),
      deadline INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS demo_public_recoveries (
      instance_id TEXT PRIMARY KEY,
      scope TEXT NOT NULL CHECK(scope IN ('g1', 'g2')),
      prior_lease_hash TEXT UNIQUE,
      proof_hash TEXT NOT NULL,
      archived TEXT NOT NULL,
      recovered_at INTEGER NOT NULL,
      used_at INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS demo_recovered_market_visitors (
      visitor_hash TEXT PRIMARY KEY,
      instance_id TEXT NOT NULL REFERENCES demo_public_recoveries(instance_id)
    ) STRICT;
  `);
  ensureRehearsalSchema(database);
}

export function openLeaseStore(path: string) {
  const database = openDatabase(path);
  try {
    ensureLeaseSchema(database);
  } catch (error) {
    database.close();
    throw error;
  }

  function reserveReal({ chainId, instance }: VerifiedRealInstance, ttlMs: number, now: number, token: string, rehearsal?: Rehearsal,
    recoverPublic = false) {
    const expiresAt = now + ttlMs;
    if (chainId !== SEPOLIA_CHAIN_ID || instance.status !== "ready" ||
        !Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(ttlMs) || ttlMs <= 0 ||
        !Number.isSafeInteger(expiresAt)) {
      throw new Error("Invalid real lease request");
    }

    const { instanceId } = instance;
    if (!rehearsalJournal(database, "g1", instanceId, rehearsal).open()) return null;
    const exclusive = exclusiveAddresses(instance);
    const controllers = new Set(Object.values(instance.controllers).map(normalizeScenarioAddress));
    if (exclusive.some((address) => controllers.has(address)) || new Set(exclusive).size !== exclusive.length) {
      throw new Error("Overlapping real lease resources");
    }

    const findInstance = database.prepare("SELECT 1 FROM demo_real_instances WHERE chain_id = ? AND instance_id = ?");
    const findAddress = database.prepare("SELECT is_controller FROM demo_real_addresses WHERE chain_id = ? AND address = ?");
    const insertInstance = database.prepare("INSERT INTO demo_real_instances (chain_id, instance_id) VALUES (?, ?)");
    const insertAddress = database.prepare(
      "INSERT INTO demo_real_addresses (chain_id, address, instance_id, is_controller) VALUES (?, ?, ?, ?)",
    );
    const insertLease = database.prepare("INSERT INTO demo_leases (token_hash, instance_id, expires_at) VALUES (?, ?, ?)");

    const usedInstance = findInstance.get(chainId, instanceId);
    const usedAddress = exclusive.some((address) => findAddress.get(chainId, address));
    const usedController = [...controllers].some((address) => findAddress.get(chainId, address)?.is_controller === 0);
    const hasMarkets = database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'demo_market_real_addresses'").get();
    const findMarket = hasMarkets && database.prepare("SELECT is_controller FROM demo_market_real_addresses WHERE chain_id = ? AND address = ?");
    const usedByMarket = findMarket && (exclusive.some((address) => findMarket.get(chainId, address)) ||
      [...controllers].some((address) => findMarket.get(chainId, address)?.is_controller === 0));
    const recovery = usedInstance && recoverPublic && database.prepare(`
      SELECT 1 FROM demo_public_recoveries r JOIN demo_leases l ON l.token_hash = r.prior_lease_hash
      WHERE r.instance_id = ? AND r.scope = 'g1' AND r.used_at IS NULL AND l.expires_at <= ? AND l.pending = 0
    `).get(instanceId, now);
    const reusable = Boolean(recovery && exclusive.every(address => database.prepare(`
      SELECT 1 FROM demo_real_addresses WHERE chain_id = ? AND address = ? AND instance_id = ? AND is_controller = 0
    `).get(chainId, address, instanceId)));
    if ((!reusable && (usedInstance || usedAddress)) || usedController || usedByMarket) {
      return null;
    }

    if (reusable) {
      requireInsert(database.prepare("UPDATE demo_public_recoveries SET used_at = ? WHERE scope = 'g1' AND instance_id = ? AND used_at IS NULL")
        .run(now, instanceId).changes);
    } else {
      requireInsert(insertInstance.run(chainId, instanceId).changes);
      for (const address of exclusive) {
        requireInsert(insertAddress.run(chainId, address, instanceId, 0).changes);
      }
    }
    for (const address of controllers) {
      if (!findAddress.get(chainId, address)) {
        requireInsert(insertAddress.run(chainId, address, instanceId, 1).changes);
      }
    }
    const realLeaseId = `real:${chainId}:${instanceId}`;
    requireInsert(insertLease.run(digest(token), realLeaseId, expiresAt).changes);
    return { token, expiresAt };
  }

  return {
    close: () => database.close(),
    acquire(pool: ScenarioPool, scenario: ScenarioInstance["scenario"], ttlMs: number, now = Date.now()) {
      const token = randomBytes(32).toString("base64url");
      const tokenHash = digest(token);
      const expiresAt = now + ttlMs;
      const reserve = database.prepare(`
        INSERT INTO demo_leases (token_hash, instance_id, expires_at)
        SELECT ?, ?, ?
        WHERE NOT EXISTS (
          SELECT 1 FROM demo_leases WHERE instance_id = ? AND (expires_at > ? OR pending = 1)
        )
      `);
      for (const instance of pool(scenario)) {
        if (instance.scenario !== scenario) continue;
        if (reserve.run(tokenHash, instance.id, expiresAt, instance.id, now).changes === 1) {
          return { token, expiresAt };
        }
      }
      return null;
    },
    /**
     * Use the same persistent lease database for all callers. B11 must verify
     * this catalog entry against the trusted manifest and a pinned chain block
     * before calling. A conflict returns null; storage failures throw.
     * Once committed, the instance and its on-chain resources are consumed
     * even after expiry or reconciliation. The caller may try another entry.
     */
    acquireReal(binding: VerifiedRealInstance, ttlMs: number, now = Date.now(), rehearsal?: Rehearsal) {
      return atomic(database, () => reserveReal(binding, ttlMs, now, randomBytes(32).toString("base64url"), rehearsal));
    },

    /** Admission, rolling quota and the one-use reservation share one SQLite writer transaction. */
    acquirePublicReal(pool: readonly VerifiedRealInstance[], acquisition: PublicAcquisition, ttlMs: number, activeToken: string | null) {
      const { visitorHash, token, maxAcquisitions, windowMs } = acquisition;
      const tokenHash = digest(token);
      return atomic(database, () => {
        const now = Date.now();
        const deadline = acquisition.evaluationDeadline;
        const partition = acquisition.partition;
        const ttl = deadline === undefined ? Math.min(ttlMs, acquisition.expiresAt - now) :
          Math.min(evaluationLeaseMs, deadline - now);
        if (acquisition.expiresAt <= now || ttl <= 0 || deadline !== undefined && !partition) return { kind: "forbidden" as const };
        const prior = database.prepare(`
          SELECT a.lease_token_hash, l.expires_at
          FROM demo_public_admissions a JOIN demo_leases l ON l.token_hash = a.lease_token_hash
          WHERE a.visitor_hash = ?
        `).get(visitorHash);
        const active = activeToken && activeToken !== token ? lookupActiveRealLease(database, activeToken, now) : null;
        if (active?.kind === "real") return { kind: "consumed" as const };
        if (prior) {
          const evaluation = database.prepare("SELECT partition, deadline FROM demo_evaluation_admissions WHERE lease_token_hash = ?")
            .get(tokenHash);
          if (deadline === undefined ? evaluation : evaluation?.deadline !== deadline || evaluation.partition !== partition) {
            return { kind: "consumed" as const };
          }
          const lease = lookupActiveRealLease(database, token, now);
          const binding = lease?.kind === "real" && pool.find(({ instance }) => instance.instanceId === lease.instanceId);
          if (prior.lease_token_hash !== tokenHash || typeof prior.expires_at !== "number" || prior.expires_at <= now ||
              !binding || lockedRehearsal(database, "g1", binding.instance.instanceId) !== undefined) {
            return { kind: "consumed" as const };
          }
          const addresses = database.prepare(`
            SELECT address FROM demo_real_addresses WHERE chain_id = ? AND instance_id = ? AND is_controller = 0 ORDER BY address
          `).all(binding.chainId, binding.instance.instanceId);
          const expected = exclusiveAddresses(binding.instance).sort();
          if (addresses.length !== expected.length || addresses.some(({ address }, index) => address !== expected[index])) {
            return { kind: "consumed" as const };
          }
          return { kind: "granted" as const, token, expiresAt: prior.expires_at };
        }

        const { total } = (deadline === undefined ?
          database.prepare("SELECT count(*) AS total FROM demo_public_admissions WHERE acquired_at > ?").get(now - windowMs) :
          database.prepare(`
            SELECT count(*) AS total FROM demo_evaluation_admissions d WHERE partition = ?
            AND NOT EXISTS (SELECT 1 FROM demo_public_recoveries r WHERE r.scope = 'g1' AND r.prior_lease_hash = d.lease_token_hash)
          `).get(partition!)) ?? {};
        if (typeof total !== "number") throw new Error("Admission quota unavailable");
        if (total >= maxAcquisitions) return { kind: "limited" as const };

        for (const candidate of pool) {
          const lease = reserveReal(candidate, ttl, now, token, undefined, deadline !== undefined && partition === "public");
          if (!lease) continue;
          requireInsert(database.prepare(`
            INSERT INTO demo_public_admissions (visitor_hash, lease_token_hash, acquired_at) VALUES (?, ?, ?)
          `).run(visitorHash, tokenHash, now).changes);
          if (deadline !== undefined) requireInsert(database.prepare("INSERT INTO demo_evaluation_admissions VALUES (?, ?, ?)")
            .run(tokenHash, partition!, deadline).changes);
          return { kind: "granted" as const, ...lease };
        }
        return { kind: "occupied" as const };
      });
    },

    // Reserve the lease before starting work that may broadcast. A later
    // timeout keeps this fence set until the operation is reconciled.
    beginPending(token: string, now = Date.now()) {
      return database.prepare(`
        UPDATE demo_leases SET pending = 1
        WHERE token_hash = ? AND expires_at > ? AND pending = 0
      `).run(digest(token), now).changes === 1;
    },
    finishPending(token: string) {
      database.prepare("UPDATE demo_leases SET pending = 0 WHERE token_hash = ?").run(digest(token));
    },
  };
}

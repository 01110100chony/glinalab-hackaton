import { createHash, randomBytes } from "node:crypto";
import type { DemoSessionRequest } from "@lapllace/contracts-api";
import { openDatabase } from "../database.ts";

export interface ScenarioInstance {
  id: string;
  scenario: DemoSessionRequest["scenario"];
}

// Supply only ready and disjoint instances. The synthetic pool can reuse an
// expired instance. A real pool must provide freshly provisioned instances.
export type ScenarioPool = (scenario: ScenarioInstance["scenario"]) => readonly ScenarioInstance[];

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export function openLeaseStore(path: string) {
  const database = openDatabase(path);
  try {
    database.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS demo_leases (
        token_hash TEXT PRIMARY KEY,
        instance_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0, 1))
      ) STRICT;
      CREATE INDEX IF NOT EXISTS demo_leases_instance ON demo_leases(instance_id, expires_at);
    `);
  } catch (error) {
    database.close();
    throw error;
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

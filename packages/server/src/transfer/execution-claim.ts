import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

const claimLifetimeMs = 30_000;

export function executionClaims(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS demo_execution_claims (
      request_id TEXT PRIMARY KEY,
      claim_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    ) STRICT
  `);
  const claim = db.prepare(`
    INSERT INTO demo_execution_claims VALUES (?, ?, ?)
    ON CONFLICT(request_id) DO UPDATE SET claim_id = excluded.claim_id, expires_at = excluded.expires_at
    WHERE demo_execution_claims.expires_at <= ?
  `);
  const byId = db.prepare("SELECT claim_id, expires_at FROM demo_execution_claims WHERE request_id = ?");
  const release = db.prepare("UPDATE demo_execution_claims SET expires_at = 0 WHERE request_id = ? AND claim_id = ?");

  return {
    claim(requestId: string, now: number) {
      const id = randomUUID();
      return claim.run(requestId, id, now + claimLifetimeMs, now).changes === 1 ? id : null;
    },
    assertCurrent(requestId: string, id: string | undefined) {
      const row = byId.get(requestId);
      if (!row && !id) return; // Internal reservations from before this migration.
      if (!id || row?.claim_id !== id || typeof row.expires_at !== "number" || row.expires_at <= Date.now()) {
        throw new Error("Execution claim is no longer current");
      }
    },
    release(requestId: string, id: string) {
      release.run(requestId, id);
    },
  };
}

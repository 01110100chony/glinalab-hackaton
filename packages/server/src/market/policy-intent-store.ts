import { randomUUID } from "node:crypto";
import type { createPolicyIntentAnalyzer, reviewPolicyIntent } from "../../../decision/policy-review.ts";
import type { createLocalMarketAdapter } from "../../../chain/src/market-local.ts";
import { openDatabase } from "../database.ts";
import { atomic } from "../transfer/action-state.ts";

export type PolicyStudy = Awaited<ReturnType<ReturnType<typeof createPolicyIntentAnalyzer>>> | ReturnType<typeof reviewPolicyIntent>;
export type PolicyReference = Awaited<ReturnType<ReturnType<typeof createLocalMarketAdapter>["readPolicyReference"]>>["reference"];
export type PolicyGrant = Readonly<{ ref: string; profileSha256: string; until: number; analyses: number;
  maxCostMicros: number; costPerAnalysisMicros: number }>;

export function openPolicyIntentStore(path: string) {
  const db = openDatabase(path);
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS policy_intent_grants (
        ref TEXT PRIMARY KEY, limits TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0,
        claim TEXT, claim_until INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE TABLE IF NOT EXISTS policy_intent_studies (
        id TEXT PRIMARY KEY, scope TEXT NOT NULL, revision INTEGER NOT NULL,
        reference TEXT NOT NULL, study TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS policy_intent_studies_scope ON policy_intent_studies(scope);
    `);
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    close: () => db.close(),

    reserve(grant: PolicyGrant, now: number) {
      if (now >= grant.until) return { kind: "expired" as const };
      const limits = JSON.stringify([grant.profileSha256, grant.until, grant.analyses, grant.maxCostMicros, grant.costPerAnalysisMicros]);
      return atomic(db, () => {
        db.prepare("INSERT OR IGNORE INTO policy_intent_grants (ref, limits) VALUES (?, ?)").run(grant.ref, limits);
        const row = db.prepare("SELECT limits, used FROM policy_intent_grants WHERE ref = ?").get(grant.ref);
        if (!row || row.limits !== limits || typeof row.used !== "number") return { kind: "invalid" as const };
        const limit = Math.min(grant.analyses, Math.floor(grant.maxCostMicros / grant.costPerAnalysisMicros));
        if (row.used >= limit) return { kind: "limited" as const };
        if (db.prepare("SELECT 1 FROM policy_intent_grants WHERE claim_until > ? LIMIT 1").get(now)) return { kind: "busy" as const };
        const claim = randomUUID();
        db.prepare("UPDATE policy_intent_grants SET used = used + 1, claim = ?, claim_until = ? WHERE ref = ?")
          .run(claim, now + 12_000, grant.ref);
        return { kind: "reserved" as const, claim };
      });
    },

    release(ref: string, claim: string) {
      db.prepare("UPDATE policy_intent_grants SET claim = NULL, claim_until = 0 WHERE ref = ? AND claim = ?").run(ref, claim);
    },

    insert(scope: string, reference: PolicyReference, study: PolicyStudy) {
      db.prepare("INSERT INTO policy_intent_studies VALUES (?, ?, ?, ?, ?)").run(
        study.analysisId, scope, study.revision, JSON.stringify(reference), JSON.stringify(study),
      );
    },

    read(scope: string, id: string) {
      const row = db.prepare("SELECT reference, study FROM policy_intent_studies WHERE id = ? AND scope = ?").get(id, scope);
      return row ? { reference: JSON.parse(String(row.reference)) as PolicyReference,
        study: JSON.parse(String(row.study)) as PolicyStudy } : null;
    },

    history(scope: string) {
      return db.prepare("SELECT reference, study FROM policy_intent_studies WHERE scope = ? ORDER BY rowid DESC LIMIT 20")
        .all(scope).map((row) => ({ reference: JSON.parse(String(row.reference)) as PolicyReference,
          intent: JSON.parse(String(row.study)) as PolicyStudy }));
    },

    update(scope: string, study: PolicyStudy) {
      return db.prepare(`
        UPDATE policy_intent_studies SET revision = ?, study = ?
        WHERE id = ? AND scope = ? AND revision = ?
      `).run(study.revision, JSON.stringify(study), study.analysisId, scope, study.revision - 1).changes === 1;
    },
  };
}

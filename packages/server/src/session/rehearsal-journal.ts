import type { DatabaseSync } from "node:sqlite";
import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import { atomic, expectChange } from "../transfer/action-state.ts";
import type { Rehearsal } from "./rehearsal.ts";

type Kind = Rehearsal["kind"];

export function ensureRehearsalSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS demo_rehearsal_profiles (
      kind TEXT NOT NULL CHECK (kind IN ('g1', 'g2')),
      instance_id TEXT NOT NULL,
      digest TEXT NOT NULL UNIQUE,
      PRIMARY KEY (kind, instance_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS demo_rehearsal_steps (
      digest TEXT NOT NULL REFERENCES demo_rehearsal_profiles(digest),
      step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 5),
      request_id TEXT NOT NULL UNIQUE,
      PRIMARY KEY (digest, step)
    ) STRICT;
  `);
}

export function lockedRehearsal(db: DatabaseSync, kind: Kind, instanceId: string) {
  return db.prepare("SELECT digest FROM demo_rehearsal_profiles WHERE kind = ? AND instance_id = ?")
    .get(kind, instanceId)?.digest;
}

export function installRehearsal(db: DatabaseSync, profile: Rehearsal) {
  return atomic(db, () => {
    const previous = lockedRehearsal(db, profile.kind, profile.instanceId);
    if (previous === profile.digest) return;
    const used = profile.kind === "g1" ? db.prepare("SELECT 1 FROM demo_real_instances WHERE chain_id = ? AND instance_id = ?")
      .get(SEPOLIA_CHAIN_ID, profile.instanceId) :
      db.prepare("SELECT 1 FROM local_market_instances WHERE instance_id = ?").get(profile.instanceId);
    if (previous !== undefined || used) throw new Error("Rehearsal requires a dedicated unused instance");
    expectChange(db.prepare("INSERT INTO demo_rehearsal_profiles VALUES (?, ?, ?)")
      .run(profile.kind, profile.instanceId, profile.digest).changes);
  });
}

/** Transactions reuse the action journal for idempotency, terminal state and receipts. */
export function rehearsalJournal(db: DatabaseSync, kind: Kind, instanceId: string, profile?: Rehearsal) {
  const lookup = (step: number) => profile && db.prepare("SELECT request_id FROM demo_rehearsal_steps WHERE digest = ? AND step = ?")
    .get(profile.digest, step)?.request_id;
  const open = () => {
    const locked = lockedRehearsal(db, kind, instanceId);
    return profile ? locked === profile.digest && profile.kind === kind && profile.instanceId === instanceId && profile.open() :
      locked === undefined;
  };
  const action = (step: number) => {
    const requestId = lookup(step);
    if (typeof requestId !== "string") return null;
    return kind === "g1" ? db.prepare(`
      SELECT state, tx_hash, receipt_block_hash AS block_hash, receipt_block_number AS block_number
      FROM demo_transfer_actions WHERE request_id = ? AND instance_id = ?
    `).get(requestId, instanceId) : db.prepare(`
      SELECT state, tx_hash, block_hash, block_number FROM local_market_actions WHERE request_id = ? AND instance_id = ?
    `).get(requestId, instanceId);
  };
  return {
    open,
    canReserve(step: number | undefined, existing?: string) {
      if (!open()) return false;
      if (!profile) return step === undefined;
      if (!step || !profile.steps[step - 1]) return false;
      return (existing ? lookup(step) === existing : lookup(step) === undefined) &&
        (step === 1 || action(step - 1)?.state === "MINED_SUCCESS");
    },
    bind(step: number | undefined, requestId: string) {
      if (step === undefined) return;
      if (!profile) throw new Error("Rehearsal profile is required");
      expectChange(db.prepare("INSERT INTO demo_rehearsal_steps VALUES (?, ?, ?)").run(profile.digest, step, requestId).changes);
    },
    matches(step: number | undefined, requestId: string) {
      return open() && (profile ? step !== undefined && lookup(step) === requestId : step === undefined);
    },
    evidence(step: number) {
      const row = action(step);
      return row?.state === "MINED_SUCCESS" && typeof row.tx_hash === "string" &&
        typeof row.block_hash === "string" && typeof row.block_number === "string" ?
        { hash: row.tx_hash as `0x${string}`, blockHash: row.block_hash as `0x${string}`, blockNumber: BigInt(row.block_number) } : null;
    },
  };
}

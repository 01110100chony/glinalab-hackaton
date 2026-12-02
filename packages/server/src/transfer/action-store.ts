import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { DemoAction, Hash32, TransactionState } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import { openDatabase } from "../database.ts";
import { ensureLeaseSchema, lookupActiveRealLease } from "../session/leases.ts";
import { installRehearsal, rehearsalJournal } from "../session/rehearsal-journal.ts";
import { rehearsalStep } from "../session/rehearsal.ts";
import type { Rehearsal } from "../session/rehearsal.ts";
import { atomic, checkedActionUpdate, checkedHash, expectChange, transactionHashPattern, transitionSources } from "./action-state.ts";
import type { ActionUpdate } from "./action-state.ts";
import { executionClaims } from "./execution-claim.ts";

const route = "/api/demo-actions";

type Transfer = Extract<DemoAction, { action: "TRANSFER" }>;
type Lease = { token: string; instanceId: string };
export type TransferAdmission = Readonly<{
  maxAmountAtoms: bigint;
  maxActions: number;
  windowMs: number;
  bindingHash: string;
  rehearsal?: Rehearsal;
  evaluationDeadline?: number;
}>;
type ActionRow = {
  request_id: string;
  lease_token_hash: string;
  instance_id: string;
  body_hash: string;
  payload: string;
  state: TransactionState;
  nonce: string | null;
  tx_hash: Hash32 | null;
  receipt_block_hash: Hash32 | null;
  receipt_block_number: string | null;
};
type Reservation =
  | { ok: true; created: boolean; action: ReturnType<typeof snapshot>; claimId?: string }
  | { ok: false; code: "INVALID_INPUT" | "NOT_AUTHORIZED" | "IDEMPOTENCY_CONFLICT" | "TX_STATUS_UNKNOWN" };

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalTransfer({ action, args }: Transfer): Transfer {
  return { action, args: { asset: args.asset, recipientRole: args.recipientRole, amountAtoms: args.amountAtoms } };
}

function snapshot(row: ActionRow) {
  const { state } = row;
  return {
    requestId: row.request_id,
    state,
    txHash: row.tx_hash,
    receipt: row.receipt_block_hash ? {
      origin: "receipt" as const,
      blockHash: row.receipt_block_hash,
      blockNumber: row.receipt_block_number,
      status: state === "MINED_SUCCESS" ? "success" as const : "reverted" as const,
    } : null,
  };
}

function pendingAction(row: ActionRow) {
  return {
    ...snapshot(row),
    instanceId: row.instance_id,
    chainId: SEPOLIA_CHAIN_ID,
    nonce: row.nonce,
    input: JSON.parse(row.payload) as Transfer,
  };
}

/** Look up an attempt without opening a writer or migrating an empty journal. */
export function readTransferAction(path: string, scope: Lease & ({ key: string } | { txHash: Hash32 })) {
  using database = new DatabaseSync(path, { readOnly: true });
  const lease = lookupActiveRealLease(database, scope.token, Date.now());
  if (lease?.kind !== "real" || lease.instanceId !== scope.instanceId ||
      !database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'demo_transfer_actions'").get()) return null;
  const match = "key" in scope ? "key_hash" : "tx_hash";
  const value = "key" in scope ? hash(scope.key) : checkedHash(scope.txHash);
  const row = database.prepare(`
    SELECT * FROM demo_transfer_actions WHERE lease_token_hash = ? AND route = ? AND instance_id = ? AND ${match} = ?
  `).get(lease.tokenHash, route, scope.instanceId, value) as ActionRow | undefined;
  return row ? snapshot(row) : null;
}

export function openTransferActionStore(path: string) {
  const database = openDatabase(path);
  let claims: ReturnType<typeof executionClaims>;
  try {
    ensureLeaseSchema(database);
    database.exec(`
      CREATE TABLE IF NOT EXISTS demo_transfer_actions (
        request_id TEXT PRIMARY KEY,
        lease_token_hash TEXT NOT NULL REFERENCES demo_leases (token_hash),
        chain_id TEXT NOT NULL,
        instance_id TEXT NOT NULL,
        route TEXT NOT NULL CHECK (route = '/api/demo-actions'),
        key_hash TEXT NOT NULL,
        body_hash TEXT NOT NULL,
        payload TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('CREATED', 'SIGNED', 'BROADCAST', 'UNKNOWN', 'MINED_SUCCESS', 'MINED_REVERT')),
        nonce TEXT,
        tx_hash TEXT,
        receipt_block_hash TEXT,
        receipt_block_number TEXT,
        UNIQUE (lease_token_hash, route, key_hash),
        UNIQUE (chain_id, tx_hash),
        UNIQUE (chain_id, instance_id, nonce),
        FOREIGN KEY (chain_id, instance_id) REFERENCES demo_real_instances (chain_id, instance_id),
        CHECK ((state = 'CREATED' AND nonce IS NULL AND tx_hash IS NULL)
            OR (state <> 'CREATED' AND nonce IS NOT NULL AND tx_hash IS NOT NULL)),
        CHECK ((state IN ('MINED_SUCCESS', 'MINED_REVERT') AND receipt_block_hash IS NOT NULL AND receipt_block_number IS NOT NULL)
            OR (state NOT IN ('MINED_SUCCESS', 'MINED_REVERT') AND receipt_block_hash IS NULL AND receipt_block_number IS NULL))
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS demo_transfer_pending_instance
        ON demo_transfer_actions (chain_id, instance_id)
        WHERE state NOT IN ('MINED_SUCCESS', 'MINED_REVERT');
      CREATE TABLE IF NOT EXISTS demo_transfer_admissions (
        request_id TEXT PRIMARY KEY REFERENCES demo_transfer_actions (request_id),
        instance_id TEXT NOT NULL,
        admitted_at INTEGER NOT NULL,
        binding_hash TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS demo_transfer_admission_window
        ON demo_transfer_admissions (instance_id, admitted_at);
      CREATE TRIGGER IF NOT EXISTS demo_transfer_protect_pending
        BEFORE UPDATE OF pending ON demo_leases
        WHEN NEW.pending = 0 AND OLD.pending = 1 AND EXISTS (
          SELECT 1 FROM demo_transfer_actions
          WHERE lease_token_hash = OLD.token_hash AND state NOT IN ('MINED_SUCCESS', 'MINED_REVERT')
        )
        BEGIN SELECT RAISE(ABORT, 'Transfer action is pending'); END;
    `);
    claims = executionClaims(database);
  } catch (error) {
    database.close();
    throw error;
  }

  const byRequestId = database.prepare("SELECT * FROM demo_transfer_actions WHERE request_id = ?");
  const byKey = database.prepare(`
    SELECT * FROM demo_transfer_actions WHERE lease_token_hash = ? AND route = ? AND key_hash = ?
  `);
  const byHash = database.prepare(`
    SELECT * FROM demo_transfer_actions WHERE lease_token_hash = ? AND chain_id = ? AND instance_id = ? AND tx_hash = ?
  `);
  const pendingForInstance = database.prepare(`
    SELECT 1 FROM demo_transfer_actions
    WHERE chain_id = ? AND instance_id = ? AND state NOT IN ('MINED_SUCCESS', 'MINED_REVERT')
  `);
  const insert = database.prepare(`
    INSERT INTO demo_transfer_actions
      (request_id, lease_token_hash, chain_id, instance_id, route, key_hash, body_hash, payload, state)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CREATED')
  `);
  const setPending = database.prepare("UPDATE demo_leases SET pending = ? WHERE token_hash = ?");

  function persistedReservation(tokenHash: string, keyHash: string, bodyHash: string) {
    const existing = byKey.get(tokenHash, route, keyHash) as ActionRow | undefined;
    if (!existing) return null;
    if (existing.body_hash !== bodyHash) return { ok: false as const, code: "IDEMPOTENCY_CONFLICT" as const };
    return { ok: true as const, created: false, action: snapshot(existing) };
  }

  return {
    close: () => database.close(),
    // BEGIN IMMEDIATE checks that SQLite can begin a writer transaction.
    assertWritable: () => atomic(database, () => undefined),
    installRehearsal: (profile: Rehearsal) => installRehearsal(database, profile),

    /** Reads a scoped idempotency result before the executor calls preflight. */
    lookupReservation({ token, instanceId, idempotencyKey, input }: Lease & { idempotencyKey: string; input: unknown }) {
      if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length === 0 ||
          !isDemoAction(input) || input.action !== "TRANSFER") {
        return { ok: false as const, code: "INVALID_INPUT" as const };
      }
      const lease = lookupActiveRealLease(database, token, Date.now());
      if (lease?.kind !== "real" || lease.instanceId !== instanceId) {
        return { ok: false as const, code: "NOT_AUTHORIZED" as const };
      }
      return persistedReservation(lease.tokenHash, hash(idempotencyKey), hash(JSON.stringify(canonicalTransfer(input))));
    },

    /** New or explicitly recovered CREATED reservations can claim execution. */
    reserve({ token, instanceId, idempotencyKey, input }: Lease & { idempotencyKey: string; input: unknown },
      admission?: TransferAdmission, execution?: { recover: boolean }): Reservation {
      if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length === 0 ||
          !isDemoAction(input) || input.action !== "TRANSFER") {
        return { ok: false as const, code: "INVALID_INPUT" as const };
      }
      const payload = JSON.stringify(canonicalTransfer(input));
      const bodyHash = hash(payload);
      const keyHash = hash(idempotencyKey);
      return atomic(database, () => {
        const now = Date.now();
        const lease = lookupActiveRealLease(database, token, now);
        if (lease?.kind !== "real" || lease.instanceId !== instanceId) {
          return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        }
        const evaluation = database.prepare("SELECT deadline FROM demo_evaluation_admissions WHERE lease_token_hash = ?").get(lease.tokenHash);
        if (evaluation?.deadline !== admission?.evaluationDeadline) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        const policy = admission?.rehearsal;
        const journal = rehearsalJournal(database, "g1", instanceId, policy);
        const step = rehearsalStep(policy, "sender", input)?.number;
        const existing = persistedReservation(lease.tokenHash, keyHash, bodyHash);
        if (existing) {
          if (!execution?.recover || !existing.ok || existing.action.state !== "CREATED") return existing;
          const binding = database.prepare("SELECT binding_hash FROM demo_transfer_admissions WHERE request_id = ?")
            .get(existing.action.requestId)?.binding_hash;
          if (!journal.canReserve(step, existing.action.requestId) || !lease.pending ||
              binding !== admission?.bindingHash || (admission && BigInt(input.args.amountAtoms) > admission.maxAmountAtoms)) {
            return { ok: false as const, code: "NOT_AUTHORIZED" as const };
          }
          const claimId = claims.claim(existing.action.requestId, now);
          return claimId ? { ...existing, claimId } : existing;
        }
        if (!journal.canReserve(step)) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        if (lease.pending || pendingForInstance.get(SEPOLIA_CHAIN_ID, instanceId)) {
          return { ok: false as const, code: "TX_STATUS_UNKNOWN" as const };
        }
        if (admission) {
          const count = database.prepare(`
            SELECT count(*) AS total FROM demo_transfer_admissions WHERE instance_id = ? AND admitted_at > ?
          `).get(instanceId, admission.evaluationDeadline === undefined ? now - admission.windowMs : -1)?.total;
          if (typeof count !== "number" || count >= admission.maxActions || BigInt(input.args.amountAtoms) > admission.maxAmountAtoms) {
            return { ok: false as const, code: "NOT_AUTHORIZED" as const };
          }
        }
        const requestId = randomUUID();
        expectChange(insert.run(requestId, lease.tokenHash, SEPOLIA_CHAIN_ID, instanceId, route, keyHash, bodyHash, payload).changes);
        journal.bind(step, requestId);
        if (admission) {
          expectChange(database.prepare("INSERT INTO demo_transfer_admissions VALUES (?, ?, ?, ?)")
            .run(requestId, instanceId, now, admission.bindingHash).changes);
        }
        expectChange(setPending.run(1, lease.tokenHash).changes);
        const action = snapshot(byRequestId.get(requestId) as ActionRow);
        if (!execution) return { ok: true as const, created: true, action };
        const claimId = claims.claim(requestId, now);
        if (!claimId) throw new Error("Initial execution claim unavailable");
        return { ok: true as const, created: true, action, claimId };
      });
    },

    findByKey({ token, instanceId, key }: Lease & { key: string }) {
      const lease = lookupActiveRealLease(database, token, Date.now());
      if (lease?.kind !== "real" || lease.instanceId !== instanceId) return null;
      const row = byKey.get(lease.tokenHash, route, hash(key)) as ActionRow | undefined;
      return row?.instance_id === instanceId ? snapshot(row) : null;
    },

    findByHash({ token, instanceId, txHash }: Lease & { txHash: Hash32 }) {
      if (typeof txHash !== "string" || !transactionHashPattern.test(txHash)) return null;
      const lease = lookupActiveRealLease(database, token, Date.now());
      if (lease?.kind !== "real" || lease.instanceId !== instanceId) return null;
      const row = byHash.get(lease.tokenHash, SEPOLIA_CHAIN_ID, instanceId, checkedHash(txHash)) as ActionRow | undefined;
      return row ? snapshot(row) : null;
    },

    /** Internal reconciliation queue. Includes expired leases and interrupted CREATED rows. */
    listPending() {
      const rows = database.prepare(`
        SELECT * FROM demo_transfer_actions
        WHERE state NOT IN ('MINED_SUCCESS', 'MINED_REVERT')
        ORDER BY rowid
      `).all() as ActionRow[];
      return rows.map(pendingAction);
    },

    /** Bound each pass, including rows that are still pending after their lease expires. */
    pendingPage(after: number, limit: number) {
      const rows = database.prepare(`
        SELECT a.rowid AS position, a.*, d.binding_hash
        FROM demo_transfer_actions a LEFT JOIN demo_transfer_admissions d USING (request_id)
        WHERE a.rowid > ? AND state NOT IN ('MINED_SUCCESS', 'MINED_REVERT')
        ORDER BY a.rowid LIMIT ?
      `).all(after, limit) as (ActionRow & { position: number; binding_hash: string | null })[];
      return rows.map((row) => ({
        ...pendingAction(row), position: row.position, bindingHash: row.binding_hash,
      }));
    },

    reservedAddresses(instanceId: string) {
      return database.prepare(`
        SELECT address FROM demo_real_addresses WHERE chain_id = ? AND instance_id = ? AND is_controller = 0
        ORDER BY address
      `).all(SEPOLIA_CHAIN_ID, instanceId).map(({ address }) => String(address));
    },

    /** Trusted metadata only. Receipt observations must already be verified by the caller. */
    releaseClaim: claims.release,
    assertClaim: claims.assertCurrent,

    record(update: ActionUpdate, activeLease?: Lease, claimId?: string, rehearsal?: Rehearsal) {
      const { requestId, state } = update;
      const { nonce, txHash, blockHash, blockNumber } = checkedActionUpdate(update);
      return atomic(database, () => {
        const row = byRequestId.get(requestId) as ActionRow | undefined;
        if (!row) throw new Error("Unknown action request");
        if (state === "SIGNED") {
          claims.assertCurrent(requestId, claimId);
          const step = rehearsalStep(rehearsal, "sender", JSON.parse(row.payload));
          if (step && nonce !== String(step.nonce) ||
              !rehearsalJournal(database, "g1", row.instance_id, rehearsal).matches(step?.number, requestId)) {
            throw new Error("Transfer rehearsal is closed or unbound");
          }
        }
        if (activeLease) {
          const lease = lookupActiveRealLease(database, activeLease.token, Date.now());
          if (state !== "SIGNED" || lease?.kind !== "real" || !lease.pending ||
              lease.tokenHash !== row.lease_token_hash || lease.instanceId !== row.instance_id ||
              activeLease.instanceId !== row.instance_id) throw new Error("Active transfer lease required");
        }
        if (row.state !== "CREATED" && (row.nonce !== nonce || row.tx_hash !== txHash)) {
          throw new Error("Transaction metadata does not match the reserved action");
        }
        if (row.state === state) {
          if (row.receipt_block_hash !== blockHash || row.receipt_block_number !== blockNumber) {
            throw new Error("Receipt differs from the persisted observation");
          }
          return { applied: false, action: snapshot(row) };
        }
        if (!transitionSources[state].includes(row.state)) throw new Error("Invalid action state transition");

        expectChange(database.prepare(`
          UPDATE demo_transfer_actions SET state = ?, nonce = ?, tx_hash = ?, receipt_block_hash = ?, receipt_block_number = ?
          WHERE request_id = ?
        `).run(state, nonce, txHash, blockHash, blockNumber, requestId).changes);
        if (blockHash) expectChange(setPending.run(0, row.lease_token_hash).changes);
        return { applied: true, action: snapshot(byRequestId.get(requestId) as ActionRow) };
      });
    },
  };
}

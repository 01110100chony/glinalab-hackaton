import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { DemoAction, Hash32, TransactionState } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import { openDatabase } from "../database.ts";
import { ensureLeaseSchema, lookupActiveRealLease } from "../session/leases.ts";

const route = "/api/demo-actions";
const hashPattern = /^0x(?!0{64}$)[0-9a-fA-F]{64}$/;
const maxUint64 = (1n << 64n) - 1n;

type Transfer = Extract<DemoAction, { action: "TRANSFER" }>;
type ReceiptStatus = "success" | "reverted";
type Receipt = {
  transactionHash: Hash32;
  blockHash: Hash32;
  blockNumber: string;
  status: ReceiptStatus;
};
type Signing = { requestId: string; nonce: string; txHash: Hash32 };
type Update = Signing & (
  | { state: "SIGNED" | "BROADCAST" | "UNKNOWN" }
  | { state: "MINED_SUCCESS" | "MINED_REVERT"; receipt: Receipt }
);
type Lease = { token: string; instanceId: string };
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

const transitionSources: Record<Update["state"], readonly TransactionState[]> = {
  SIGNED: ["CREATED"],
  BROADCAST: ["SIGNED"],
  UNKNOWN: ["SIGNED", "BROADCAST"],
  MINED_SUCCESS: ["SIGNED", "BROADCAST", "UNKNOWN"],
  MINED_REVERT: ["SIGNED", "BROADCAST", "UNKNOWN"],
};

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalTransfer({ action, args }: Transfer): Transfer {
  return { action, args: { asset: args.asset, recipientRole: args.recipientRole, amountAtoms: args.amountAtoms } };
}

function checkedHash(value: Hash32): Hash32 {
  if (typeof value !== "string" || !hashPattern.test(value)) throw new Error("Invalid transaction metadata hash");
  return `0x${value.slice(2).toLowerCase()}`;
}

function checkedUint64(value: string) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,19})$/.test(value) || BigInt(value) > maxUint64) {
    throw new Error("Invalid transaction metadata integer");
  }
  return value;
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

function atomic<T>(database: DatabaseSync, apply: () => T): T {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = apply();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    if (database.isTransaction) database.exec("ROLLBACK");
    throw error;
  }
}

function expectChange(changes: number | bigint) {
  if (changes !== 1) throw new Error("Incomplete action transition");
}

export function openTransferActionStore(path: string) {
  const database = openDatabase(path);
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
      CREATE TRIGGER IF NOT EXISTS demo_transfer_protect_pending
        BEFORE UPDATE OF pending ON demo_leases
        WHEN NEW.pending = 0 AND OLD.pending = 1 AND EXISTS (
          SELECT 1 FROM demo_transfer_actions
          WHERE lease_token_hash = OLD.token_hash AND state NOT IN ('MINED_SUCCESS', 'MINED_REVERT')
        )
        BEGIN SELECT RAISE(ABORT, 'Transfer action is pending'); END;
    `);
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

    /** Only a newly created reservation may initiate the future submission path. */
    reserve({ token, instanceId, idempotencyKey, input }: Lease & { idempotencyKey: string; input: unknown }) {
      if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length === 0 ||
          !isDemoAction(input) || input.action !== "TRANSFER") {
        return { ok: false as const, code: "INVALID_INPUT" as const };
      }
      const payload = JSON.stringify(canonicalTransfer(input));
      const bodyHash = hash(payload);
      const keyHash = hash(idempotencyKey);
      return atomic(database, () => {
        const lease = lookupActiveRealLease(database, token, Date.now());
        if (lease?.kind !== "real" || lease.instanceId !== instanceId) {
          return { ok: false as const, code: "NOT_AUTHORIZED" as const };
        }
        const existing = persistedReservation(lease.tokenHash, keyHash, bodyHash);
        if (existing) return existing;
        if (lease.pending || pendingForInstance.get(SEPOLIA_CHAIN_ID, instanceId)) {
          return { ok: false as const, code: "TX_STATUS_UNKNOWN" as const };
        }
        const requestId = randomUUID();
        expectChange(insert.run(requestId, lease.tokenHash, SEPOLIA_CHAIN_ID, instanceId, route, keyHash, bodyHash, payload).changes);
        expectChange(setPending.run(1, lease.tokenHash).changes);
        return { ok: true as const, created: true, action: snapshot(byRequestId.get(requestId) as ActionRow) };
      });
    },

    findByHash({ token, instanceId, txHash }: Lease & { txHash: Hash32 }) {
      if (typeof txHash !== "string" || !hashPattern.test(txHash)) return null;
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
      return rows.map((row) => ({
        ...snapshot(row),
        instanceId: row.instance_id,
        chainId: SEPOLIA_CHAIN_ID,
        nonce: row.nonce,
        input: JSON.parse(row.payload) as Transfer,
      }));
    },

    /** Trusted metadata only. Receipt observations must already be verified by the caller. */
    record(update: Update, activeLease?: Lease) {
      const { requestId, state } = update;
      const nonce = checkedUint64(update.nonce);
      const txHash = checkedHash(update.txHash);
      let blockHash: Hash32 | null = null;
      let blockNumber: string | null = null;
      if (state === "MINED_SUCCESS" || state === "MINED_REVERT") {
        const { receipt } = update;
        const expectedStatus = state === "MINED_SUCCESS" ? "success" : "reverted";
        if (checkedHash(receipt.transactionHash) !== txHash || receipt.status !== expectedStatus) {
          throw new Error("Receipt does not match the transfer update");
        }
        blockHash = checkedHash(receipt.blockHash);
        blockNumber = checkedUint64(receipt.blockNumber);
      }

      return atomic(database, () => {
        const row = byRequestId.get(requestId) as ActionRow | undefined;
        if (!row) throw new Error("Unknown action request");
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

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Hash32, TransactionState } from "@lapllace/contracts-api";
import type { LocalMarketBinding, MarketAction, MarketActor } from "../../../chain/src/market-local.ts";
import { openDatabase } from "../database.ts";
import { atomic, checkedActionUpdate, checkedHash, expectChange, transactionHashPattern, transitionSources } from "../transfer/action-state.ts";
import type { ActionUpdate } from "../transfer/action-state.ts";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const roles = ["seller", "buyer"] as const;
const notTerminal = "state NOT IN ('MINED_SUCCESS', 'MINED_REVERT')";

type PendingRow = {
  request_id: string;
  instance_id: string;
  actor: MarketActor;
  token_hash: string;
  body_hash: string;
  payload: string;
  state: TransactionState;
  nonce: string | null;
  tx_hash: Hash32 | null;
  block_hash: Hash32 | null;
  block_number: string | null;
};

function projection(row: PendingRow) {
  return {
    requestId: row.request_id, status: row.state, txHash: row.tx_hash,
    receipt: row.block_hash && {
      origin: "receipt" as const, blockHash: row.block_hash, blockNumber: row.block_number,
      status: row.state === "MINED_SUCCESS" ? "success" as const : "reverted" as const,
    },
  };
}

// Canonicalize using the validated v1 payload only.
type CanonicalArgs = { [key: string]: string | CanonicalArgs };
function canonical(value: MarketAction["args"] | { configHash: string; activationEpoch: string }): CanonicalArgs {
  const sorted = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(sorted.map(([key, field]) => [
    key, typeof field === "string" ? (key === "expectedTermsHash" || key === "configHash" ? field.toLowerCase() : field) : canonical(field),
  ]));
}

// Local-only SQLite schema. Its capability tokens and action rows are distinct
// from B10 transfer leases, even if a caller supplies the same database path.
export function openLocalMarketStore(path: string, binding: LocalMarketBinding) {
  const db = openDatabase(path);
  const { instanceId, manifestHash, market, policyRegistry, tokens, treasury, actors, deploymentBlock } = binding;
  const target = (item: typeof market) => [item.address.toLowerCase(), item.codeHash.toLowerCase()];
  const exclusive = [market.address, policyRegistry.address, tokens.EURf.address, tokens.USDf.address, treasury, actors.seller, actors.buyer]
    .map((address) => address.toLowerCase());
  const revision = hash(JSON.stringify([manifestHash.toLowerCase(), String(deploymentBlock),
    target(market), target(policyRegistry), target(tokens.EURf), target(tokens.USDf), ...exclusive]));
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS local_market_instances (
        instance_id TEXT PRIMARY KEY,
        revision TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS local_market_resources (
        address TEXT PRIMARY KEY,
        instance_id TEXT NOT NULL REFERENCES local_market_instances(instance_id)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS local_market_actors (
        token_hash TEXT PRIMARY KEY,
        instance_id TEXT NOT NULL REFERENCES local_market_instances(instance_id),
        actor TEXT NOT NULL CHECK(actor IN ('seller', 'buyer')),
        UNIQUE(instance_id, actor)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS local_market_actions (
        request_id TEXT PRIMARY KEY,
        instance_id TEXT NOT NULL REFERENCES local_market_instances(instance_id),
        token_hash TEXT NOT NULL REFERENCES local_market_actors(token_hash),
        actor TEXT NOT NULL CHECK(actor IN ('seller', 'buyer')),
        key_hash TEXT NOT NULL,
        body_hash TEXT NOT NULL,
        payload TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('CREATED','SIGNED','BROADCAST','UNKNOWN','MINED_SUCCESS','MINED_REVERT')),
        nonce TEXT,
        tx_hash TEXT UNIQUE,
        block_hash TEXT,
        block_number TEXT,
        UNIQUE(token_hash, key_hash),
        UNIQUE(instance_id, actor, nonce),
        CHECK ((state = 'CREATED' AND nonce IS NULL AND tx_hash IS NULL)
            OR (state <> 'CREATED' AND nonce IS NOT NULL AND tx_hash IS NOT NULL)),
        CHECK ((state IN ('MINED_SUCCESS', 'MINED_REVERT') AND block_hash IS NOT NULL AND block_number IS NOT NULL)
            OR (state NOT IN ('MINED_SUCCESS', 'MINED_REVERT') AND block_hash IS NULL AND block_number IS NULL))
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS local_market_pending
        ON local_market_actions(instance_id) WHERE ${notTerminal};
    `);
  } catch (error) {
    db.close();
    throw error;
  }
  const active = db.prepare(`
    SELECT a.actor FROM local_market_actors a JOIN local_market_instances i USING(instance_id)
    WHERE a.token_hash = ? AND i.instance_id = ? AND i.revision = ? AND i.expires_at > ?
  `);
  const byId = db.prepare("SELECT * FROM local_market_actions WHERE request_id = ? AND instance_id = ?");
  const byKey = db.prepare("SELECT * FROM local_market_actions WHERE token_hash = ? AND key_hash = ?");
  const matches = db.prepare("SELECT 1 FROM local_market_instances WHERE instance_id = ? AND revision = ?");
  const pending = db.prepare(`SELECT 1 FROM local_market_actions WHERE instance_id = ? AND ${notTerminal}`);

  function authorize(token: string) {
    if (!tokenPattern.test(token)) return null;
    const actor = active.get(hash(token), instanceId, revision, Date.now())?.actor;
    return actor === "buyer" || actor === "seller" ? actor : null;
  }

  function reservation(token: string, key: string, input: MarketAction, reserveNew: boolean) {
    const actor = authorize(token);
    if (!actor) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
    if (!key.trim() || key.length > 256) return { ok: false as const, code: "INVALID_INPUT" as const };
    const tokenHash = hash(token);
    const keyHash = hash("/api/demo-actions\n" + key);
    const payload = JSON.stringify({ action: input.action, args: canonical(input.args) });
    const bodyHash = hash(payload);
    const row = byKey.get(tokenHash, keyHash) as PendingRow | undefined;
    if (row) return row.body_hash === bodyHash
      ? { ok: true as const, created: false, action: projection(row) }
      : { ok: false as const, code: "IDEMPOTENCY_CONFLICT" as const };
    if (!reserveNew) return null;
    if (pending.get(instanceId)) return { ok: false as const, code: "TX_STATUS_UNKNOWN" as const };
    const requestId = randomUUID();
    expectChange(db.prepare(`
      INSERT INTO local_market_actions(request_id, instance_id, token_hash, actor, key_hash, body_hash, payload, state)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'CREATED')
    `).run(requestId, instanceId, tokenHash, actor, keyHash, bodyHash, payload).changes);
    return { ok: true as const, created: true, action: projection(byId.get(requestId, instanceId) as PendingRow) };
  }

  return {
    close: () => db.close(),
    authorize,
    issue(ttlMs: number) {
      if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > 300_000) throw new Error("Invalid local lease lifetime");
      return atomic(db, () => {
        if (db.prepare("SELECT 1 FROM local_market_instances WHERE instance_id = ?").get(instanceId) ||
            exclusive.some((address) => db.prepare("SELECT 1 FROM local_market_resources WHERE address = ?").get(address))) return null;
        const expiresAt = Date.now() + ttlMs;
        expectChange(db.prepare("INSERT INTO local_market_instances VALUES (?, ?, ?)").run(instanceId, revision, expiresAt).changes);
        for (const address of exclusive) {
          expectChange(db.prepare("INSERT INTO local_market_resources VALUES (?, ?)").run(address, instanceId).changes);
        }
        const capabilities = roles.map((role) => {
          const token = randomBytes(32).toString("base64url");
          expectChange(db.prepare("INSERT INTO local_market_actors VALUES (?, ?, ?)").run(hash(token), instanceId, role).changes);
          return [role, token] as const;
        });
        return { expiresAt, tokens: Object.fromEntries(capabilities) as Record<MarketActor, string> };
      });
    },
    lookup: (token: string, key: string, input: MarketAction) => reservation(token, key, input, false),
    reserve: (token: string, key: string, input: MarketAction) => atomic(db, () => reservation(token, key, input, true)),
    find(token: string, txHash: Hash32) {
      if (!authorize(token) || !transactionHashPattern.test(txHash)) return null;
      const row = db.prepare(`SELECT * FROM local_market_actions WHERE instance_id = ? AND token_hash = ? AND tx_hash = ?`)
        .get(instanceId, hash(token), checkedHash(txHash)) as PendingRow | undefined;
      return row ? projection(row) : null;
    },
    pending() {
      if (!matches.get(instanceId, revision)) return null;
      // The partial unique index bounds each instance to one pending operation.
      const row = db.prepare(`SELECT * FROM local_market_actions WHERE instance_id = ? AND ${notTerminal}`).get(instanceId) as PendingRow | undefined;
      return row ? { ...projection(row), nonce: row.nonce, actor: row.actor, input: JSON.parse(row.payload) as MarketAction } : null;
    },
    record(update: ActionUpdate, token?: string) {
      const { state, requestId } = update;
      const { nonce, txHash, blockHash, blockNumber } = checkedActionUpdate(update);
      return atomic(db, () => {
        if (!matches.get(instanceId, revision)) throw new Error("Market binding differs");
        const row = byId.get(requestId, instanceId) as PendingRow | undefined;
        if (!row) throw new Error("Unknown market action");
        if (state === "SIGNED" && (!token || authorize(token) !== row.actor || hash(token) !== row.token_hash)) throw new Error("Active actor required");
        if (row.state !== "CREATED" && (row.tx_hash !== txHash || row.nonce !== nonce)) throw new Error("Action metadata differs");
        if (state === row.state) {
          if (row.block_hash !== blockHash || row.block_number !== blockNumber) throw new Error("Receipt differs");
          return { applied: false, action: projection(row) };
        }
        if (!transitionSources[state].includes(row.state)) throw new Error("Invalid action transition");
        expectChange(db.prepare(`
          UPDATE local_market_actions SET state = ?, nonce = ?, tx_hash = ?, block_hash = ?, block_number = ?
          WHERE request_id = ?
        `).run(state, nonce, txHash, blockHash, blockNumber, requestId).changes);
        return { applied: true, action: projection(byId.get(requestId, instanceId) as PendingRow) };
      });
    },
  };
}

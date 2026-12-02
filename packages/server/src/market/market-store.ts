import { createHash, randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { Hash32, TransactionState } from "@lapllace/contracts-api";
import type { MarketBinding, MarketAction, MarketActor } from "../../../chain/src/market-local.ts";
import { openDatabase } from "../database.ts";
import { ensureLeaseSchema } from "../session/leases.ts";
import type { PublicAcquisition } from "../session/g1-admission.ts";
import { evaluationLeaseMs, evaluationMarketStep, evaluationMarketSteps } from "../session/evaluation-profile.ts";
import type { EvaluationProfile } from "../session/evaluation-profile.ts";
import { installRehearsal, rehearsalJournal } from "../session/rehearsal-journal.ts";
import { rehearsalStep } from "../session/rehearsal.ts";
import type { Rehearsal } from "../session/rehearsal.ts";
import { atomic, checkedActionUpdate, checkedHash, expectChange, transactionHashPattern, transitionSources } from "../transfer/action-state.ts";
import type { ActionUpdate } from "../transfer/action-state.ts";
import { executionClaims } from "../transfer/execution-claim.ts";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const roles = ["seller", "buyer"] as const;
const notTerminal = "state NOT IN ('MINED_SUCCESS', 'MINED_REVERT')";
const receiptGraceMs = 300_000;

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

// Market capabilities and actions have a separate journal within the shared volume.
export type MarketLimits = Readonly<{ maxAmountAtoms: bigint; maxBidRateMicros: bigint; maxActions: number; windowMs: number }>;
export type MarketAcquisition = { kind: "granted"; token: string; expiresAt: number; receipt?: { token: string; expiresAt: number } } |
  { kind: "consumed" | "limited" | "unavailable" | "forbidden" | "occupied" } |
  { kind: "assigned"; instanceId: string };

function countPoolAcquisitions(db: DatabaseSync, partition: "public" | "reserved", deadline: number) {
  return db.prepare(`SELECT count(*) AS total FROM local_market_public_claims c
    JOIN local_market_evaluation_bindings b USING(instance_id) WHERE b.partition = ? AND b.deadline = ?`)
    .get(partition, deadline)?.total;
}

/** Resolve journal ownership without opening any binding, RPC or signer. */
export type MarketPoolAdmission = { role: MarketActor; partition: "public" | "reserved"; deadline: number; ids: readonly string[] };

export function readMarketPoolIndex(path: string, writeToken?: string | null, receiptToken?: string | null,
  admission?: MarketPoolAdmission) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 5000; BEGIN");
    const hasTable = (name: string) => db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(name);
    const owner = (token?: string | null) => token && tokenPattern.test(token) && hasTable("local_market_actors") ?
      db.prepare("SELECT instance_id, token_hash FROM local_market_actors WHERE token_hash = ?").get(hash(token)) : undefined;
    const write = owner(writeToken);
    const receipt = receiptToken && tokenPattern.test(receiptToken) && hasTable("local_market_receipt_access") ?
      db.prepare(`SELECT a.instance_id, a.token_hash FROM local_market_receipt_access r
        JOIN local_market_actors a ON a.token_hash = r.token_hash WHERE r.receipt_hash = ? AND r.expires_at > ?`)
        .get(hash(receiptToken), Date.now()) : undefined;
    const binding = write && receipt && write.token_hash !== receipt.token_hash ? undefined : (write ?? receipt)?.instance_id;
    const pending = (writeToken || receiptToken || !hasTable("local_market_actions")) ? [] :
      db.prepare(`SELECT DISTINCT instance_id FROM local_market_actions WHERE ${notTerminal} AND tx_hash IS NOT NULL`).all()
        .map((row) => String(row.instance_id));
    const admitted = admission && hasTable("local_market_evaluation_bindings") ?
      countPoolAcquisitions(db, admission.partition, admission.deadline) : 0;
    const actors = admission?.ids.length && hasTable("local_market_evaluation_leases") ?
      db.prepare(`SELECT a.instance_id, a.actor, l.expires_at FROM local_market_actors a
        LEFT JOIN local_market_evaluation_leases l USING (token_hash)
        WHERE a.instance_id IN (${admission.ids.map(() => "?").join(", ")})`).all(...admission.ids) : [];
    const canJoin = ({ actor, expires_at }: (typeof actors)[number]) =>
      actor !== admission?.role && typeof expires_at === "number" && expires_at > Date.now();
    const occupied = actors.filter((row) => !canJoin(row)).map((row) => String(row.instance_id));
    const counterpart = actors.filter(canJoin).map((row) => String(row.instance_id));
    return { instanceId: typeof binding === "string" ? binding : null, pending, admitted, occupied, counterpart };
  } finally {
    db.close();
  }
}

export function openLocalMarketStore(path: string, binding: MarketBinding, limits?: MarketLimits, readOnly = false,
  rehearsal?: Rehearsal, evaluation?: EvaluationProfile) {
  const db = readOnly ? new DatabaseSync(path, { readOnly: true }) : openDatabase(path);
  const { instanceId, manifestHash, market, policyRegistry, tokens, treasury, actors, deploymentBlock } = binding;
  const journal = binding.chainId === "11155111" ? rehearsalJournal(db, "g2", instanceId, rehearsal) : undefined;
  const target = (item: typeof market) => [item.address.toLowerCase(), item.codeHash.toLowerCase()];
  const exclusive = [market.address, policyRegistry.address, tokens.EURf.address, tokens.USDf.address, treasury, actors.seller, actors.buyer]
    .map((address) => address.toLowerCase());
  if (binding.chainId === "11155111") exclusive.push(binding.eligibilityRegistry.address.toLowerCase());
  const controllers = binding.chainId === "11155111" ?
    [...new Set(Object.values(binding.controllers).map((address) => address.toLowerCase()))] : [];
  const revision = hash(JSON.stringify([manifestHash.toLowerCase(), String(deploymentBlock),
    target(market), target(policyRegistry), target(tokens.EURf), target(tokens.USDf), ...exclusive]));
  function initialize() {
    if (binding.chainId === "11155111") ensureLeaseSchema(db);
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
      CREATE TABLE IF NOT EXISTS demo_market_real_addresses (
        chain_id TEXT NOT NULL,
        address TEXT NOT NULL,
        instance_id TEXT NOT NULL REFERENCES local_market_instances(instance_id),
        is_controller INTEGER NOT NULL CHECK (is_controller IN (0, 1)),
        PRIMARY KEY (chain_id, address)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS local_market_actors (
        token_hash TEXT PRIMARY KEY,
        instance_id TEXT NOT NULL REFERENCES local_market_instances(instance_id),
        actor TEXT NOT NULL CHECK(actor IN ('seller', 'buyer')),
        UNIQUE(instance_id, actor)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS local_market_public_claims (
        instance_id TEXT NOT NULL REFERENCES local_market_instances(instance_id),
        visitor_hash TEXT NOT NULL,
        actor TEXT NOT NULL CHECK(actor IN ('seller', 'buyer')),
        token_hash TEXT NOT NULL REFERENCES local_market_actors(token_hash),
        admitted_at INTEGER NOT NULL,
        PRIMARY KEY (instance_id, visitor_hash),
        UNIQUE(instance_id, actor)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS local_market_receipt_access (
        receipt_hash TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE REFERENCES local_market_actors(token_hash),
        expires_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS local_market_claim_visitor ON local_market_public_claims(visitor_hash);
      CREATE TABLE IF NOT EXISTS local_market_evaluation_bindings (
        instance_id TEXT PRIMARY KEY REFERENCES local_market_instances(instance_id),
        partition TEXT NOT NULL CHECK(partition IN ('public', 'reserved')),
        deadline INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS local_market_evaluation_leases (
        token_hash TEXT PRIMARY KEY REFERENCES local_market_actors(token_hash),
        expires_at INTEGER NOT NULL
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
      CREATE TABLE IF NOT EXISTS demo_market_admissions (
        request_id TEXT PRIMARY KEY REFERENCES local_market_actions(request_id),
        instance_id TEXT NOT NULL,
        admitted_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS demo_market_admissions_window ON demo_market_admissions(instance_id, admitted_at);
    `);
    return executionClaims(db);
  }
  let claims: ReturnType<typeof executionClaims> | undefined;
  function prepareStatements() {
    if (!readOnly) claims = initialize();
    const evaluationLeases = db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'local_market_evaluation_leases'").get();
    return {
      active: db.prepare(`
        SELECT a.actor FROM local_market_actors a JOIN local_market_instances i USING(instance_id)
        WHERE a.token_hash = ? AND i.instance_id = ? AND i.revision = ? AND i.expires_at > ?
        ${evaluationLeases ? "AND NOT EXISTS (SELECT 1 FROM local_market_evaluation_leases e WHERE e.token_hash = a.token_hash AND e.expires_at <= ?4)" : ""}
      `),
      byId: db.prepare("SELECT * FROM local_market_actions WHERE request_id = ? AND instance_id = ?"),
      byKey: db.prepare("SELECT * FROM local_market_actions WHERE token_hash = ? AND key_hash = ?"),
      matches: db.prepare("SELECT 1 FROM local_market_instances WHERE instance_id = ? AND revision = ?"),
      pending: db.prepare(`SELECT 1 FROM local_market_actions WHERE instance_id = ? AND ${notTerminal}`),
    };
  }
  let statements: ReturnType<typeof prepareStatements>;
  try {
    statements = prepareStatements();
  } catch (error) {
    db.close();
    throw error;
  }
  const { active, byId, byKey, matches, pending } = statements;
  function writer() {
    if (!claims) throw new Error("Market journal is read-only");
    return claims;
  }

  function authorize(token: string) {
    if (!tokenPattern.test(token)) return null;
    const actor = active.get(hash(token), instanceId, revision, Date.now())?.actor;
    return actor === "buyer" || actor === "seller" ? actor : null;
  }

  function receiptOwner(token: string) {
    if (!tokenPattern.test(token)) return null;
    // Journals created before private receipt issuance may not have the table.
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'local_market_receipt_access' AND type = 'table'").get()) return null;
    const owner = db.prepare(`
      SELECT a.token_hash FROM local_market_receipt_access r
      JOIN local_market_actors a ON a.token_hash = r.token_hash
      JOIN local_market_instances i USING(instance_id)
      WHERE r.receipt_hash = ? AND i.instance_id = ? AND i.revision = ? AND r.expires_at > ?
    `).get(hash(token), instanceId, revision, Date.now())?.token_hash;
    return typeof owner === "string" ? owner : null;
  }

  function canIssue() {
    if (journal && !journal.open()) return false;
    if (db.prepare("SELECT 1 FROM local_market_instances WHERE instance_id = ?").get(instanceId)) return false;
    if (binding.chainId === "11155111") {
      const used = (table: "demo_real_addresses" | "demo_market_real_addresses") => {
        const find = db.prepare(`SELECT is_controller FROM ${table} WHERE chain_id = ? AND address = ?`);
        return exclusive.some((address) => find.get(binding.chainId, address)) ||
          controllers.some((address) => find.get(binding.chainId, address)?.is_controller === 0);
      };
      return !used("demo_real_addresses") && !used("demo_market_real_addresses");
    }
    const find = db.prepare("SELECT 1 FROM local_market_resources WHERE address = ?");
    return !exclusive.some((address) => find.get(address));
  }

  function insertInstance(expiresAt: number) {
    expectChange(db.prepare("INSERT INTO local_market_instances VALUES (?, ?, ?)").run(instanceId, revision, expiresAt).changes);
    if (binding.chainId === "11155111") {
      const insert = db.prepare("INSERT OR IGNORE INTO demo_market_real_addresses VALUES (?, ?, ?, ?)");
      for (const address of exclusive) expectChange(insert.run(binding.chainId, address, instanceId, 0).changes);
      for (const address of controllers) insert.run(binding.chainId, address, instanceId, 1);
    } else {
      const insert = db.prepare("INSERT INTO local_market_resources VALUES (?, ?)");
      for (const address of exclusive) expectChange(insert.run(address, instanceId).changes);
    }
  }

  function insertActor(role: MarketActor, tokenHash: string) {
    expectChange(db.prepare("INSERT INTO local_market_actors VALUES (?, ?, ?)").run(tokenHash, instanceId, role).changes);
  }

  function reservation(token: string, key: string, input: MarketAction, reserveNew: boolean, recover = false) {
    const actor = authorize(token);
    if (!actor) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
    if (!key.trim() || key.length > 256) return { ok: false as const, code: "INVALID_INPUT" as const };
    if (reserveNew) {
      const assessed = db.prepare("SELECT deadline, partition FROM local_market_evaluation_bindings WHERE instance_id = ?").get(instanceId);
      const partition = evaluation?.reservedInstanceIds.includes(instanceId) ? "reserved" : "public";
      if (assessed?.deadline !== evaluation?.deadline || assessed && assessed.partition !== partition) {
        return { ok: false as const, code: "NOT_AUTHORIZED" as const };
      }
    }
    const tokenHash = hash(token);
    const keyHash = hash("/api/demo-actions\n" + key);
    const payload = JSON.stringify({ action: input.action, args: canonical(input.args) });
    const bodyHash = hash(payload);
    const withinLimits = !limits ||
      (!("amountAtoms" in input.args) || BigInt(input.args.amountAtoms) <= limits.maxAmountAtoms) &&
      (!("baseAmountAtoms" in input.args) || BigInt(input.args.baseAmountAtoms) <= limits.maxAmountAtoms) &&
      (!("bidRateMicros" in input.args) || BigInt(input.args.bidRateMicros) <= limits.maxBidRateMicros);
    const row = byKey.get(tokenHash, keyHash) as PendingRow | undefined;
    const step = rehearsalStep(rehearsal, actor, input)?.number;
    function evaluationAllows() {
      if (!evaluation) return true;
      const expiry = db.prepare("SELECT expires_at FROM local_market_evaluation_leases WHERE token_hash = ?").get(tokenHash)?.expires_at;
      if (typeof expiry !== "number" || expiry <= Date.now()) return false;
      const actionExpiry = input.action === "CREATE_OFFER" ? input.args.expiresAt :
        input.action === "CREATE_PROPOSAL" ? input.args.requestedExpiresAt : null;
      if (actionExpiry && BigInt(actionExpiry) * 1000n > BigInt(expiry)) return false;
      const previous = db.prepare(`SELECT state FROM local_market_actions
        WHERE instance_id = ? AND request_id <> ?`).all(instanceId, row?.request_id ?? "");
      return previous.every(({ state }) => state === "MINED_SUCCESS") &&
        evaluationMarketStep(input) === evaluationMarketSteps[previous.length];
    }
    if (row) {
      if (row.body_hash !== bodyHash) return { ok: false as const, code: "IDEMPOTENCY_CONFLICT" as const };
      if (recover && row.state === "CREATED" && (!withinLimits || !evaluationAllows() || journal && !journal.canReserve(step, row.request_id))) {
        return { ok: false as const, code: "NOT_AUTHORIZED" as const };
      }
      const reply = { ok: true as const, created: false, action: projection(row) };
      const claimId = recover && row.state === "CREATED" ? writer().claim(row.request_id, Date.now()) : null;
      return claimId ? { ...reply, claimId } : reply;
    }
    if (!reserveNew) return null;
    if (!evaluationAllows() || journal && !journal.canReserve(step)) return { ok: false as const, code: "NOT_AUTHORIZED" as const };
    if (pending.get(instanceId)) return { ok: false as const, code: "TX_STATUS_UNKNOWN" as const };
    const now = Date.now();
    if (limits) {
      const used = db.prepare("SELECT count(*) AS total FROM demo_market_admissions WHERE instance_id = ? AND admitted_at > ?")
        .get(instanceId, evaluation ? -1 : now - limits.windowMs)?.total;
      if (!withinLimits || typeof used !== "number" || used >= limits.maxActions) {
        return { ok: false as const, code: "NOT_AUTHORIZED" as const };
      }
    }
    const requestId = randomUUID();
    expectChange(db.prepare(`
      INSERT INTO local_market_actions(request_id, instance_id, token_hash, actor, key_hash, body_hash, payload, state)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'CREATED')
    `).run(requestId, instanceId, tokenHash, actor, keyHash, bodyHash, payload).changes);
    journal?.bind(step, requestId);
    if (limits) expectChange(db.prepare("INSERT INTO demo_market_admissions VALUES (?, ?, ?)").run(requestId, instanceId, now).changes);
    const claimId = writer().claim(requestId, now);
    if (!claimId) throw new Error("Initial market execution claim unavailable");
    return { ok: true as const, created: true, action: projection(byId.get(requestId, instanceId) as PendingRow), claimId };
  }

  return {
    close: () => db.close(),
    assertWritable: () => atomic(db, () => undefined),
    installRehearsal: (profile: Rehearsal) => installRehearsal(db, profile),
    rehearsalEvidence: (step: number) => journal?.evidence(step),
    authorize,
    evaluationExpiresAt(token: string) {
      if (!evaluation) return undefined;
      const row = db.prepare("SELECT expires_at FROM local_market_evaluation_leases WHERE token_hash = ?").get(hash(token));
      return typeof row?.expires_at === "number" ? Math.floor(row.expires_at / 1000).toString() : undefined;
    },
    canIssue,
    acquirePublic(role: MarketActor, acquisition: PublicAcquisition, activeToken: string | null): MarketAcquisition {
      return atomic(db, () => {
        const now = Date.now();
        const { visitorHash, token, maxAcquisitions, windowMs, marketPoolReceipt } = acquisition;
        if (acquisition.expiresAt <= now) return { kind: "forbidden" };
        const partition = evaluation?.reservedInstanceIds.includes(instanceId) ? "reserved" : "public";
        if (evaluation && (now >= evaluation.deadline || acquisition.evaluationDeadline !== evaluation.deadline ||
            acquisition.partition !== partition)) return { kind: "forbidden" };
        if (binding.chainId === "11155111" && db.prepare("SELECT 1 FROM demo_recovered_market_visitors WHERE visitor_hash = ?")
          .get(visitorHash)) return { kind: "consumed" };
        if (!journal?.open()) return { kind: "unavailable" };
        const instance = db.prepare("SELECT revision, expires_at FROM local_market_instances WHERE instance_id = ?").get(instanceId);
        if (instance) {
          const prior = db.prepare("SELECT deadline, partition FROM local_market_evaluation_bindings WHERE instance_id = ?").get(instanceId);
          if (evaluation ? prior?.deadline !== evaluation.deadline || prior.partition !== partition : prior !== undefined) {
            return { kind: "unavailable" };
          }
        }
        const claim = marketPoolReceipt ?
          db.prepare("SELECT instance_id, actor, token_hash FROM local_market_public_claims WHERE visitor_hash = ?").get(visitorHash) :
          db.prepare("SELECT instance_id, actor, token_hash FROM local_market_public_claims WHERE instance_id = ? AND visitor_hash = ?")
            .get(instanceId, visitorHash);
        const tokenHash = hash(token);
        const occupied = db.prepare("SELECT 1 FROM local_market_actors WHERE instance_id = ? AND actor = ?").get(instanceId, role);
        if (marketPoolReceipt && claim && claim.instance_id !== instanceId) {
          return claim.actor === role && claim.token_hash === tokenHash && typeof claim.instance_id === "string" ?
            { kind: "assigned", instanceId: claim.instance_id } : { kind: "consumed" };
        }
        const receipt = (ttl: number) => marketPoolReceipt ? { token: marketPoolReceipt, expiresAt: ttl + receiptGraceMs } : undefined;
        if (claim) {
          if (claim.actor !== role || claim.token_hash !== tokenHash || !instance || instance.revision !== revision ||
              typeof instance.expires_at !== "number" || instance.expires_at <= now ||
              marketPoolReceipt && activeToken && activeToken !== token) return { kind: "consumed" };
          const expiry = evaluation ? db.prepare("SELECT expires_at FROM local_market_evaluation_leases WHERE token_hash = ?")
            .get(tokenHash)?.expires_at : instance.expires_at;
          if (typeof expiry !== "number" || expiry <= now) return { kind: "consumed" };
          const access = receipt(expiry);
          if (access && !receiptOwner(access.token)) {
            db.prepare("INSERT OR IGNORE INTO local_market_receipt_access VALUES (?, ?, ?)")
              .run(hash(access.token), tokenHash, access.expiresAt);
            if (receiptOwner(access.token) !== tokenHash) return { kind: "consumed" };
          }
          return { kind: "granted", token, expiresAt: expiry, receipt: access };
        }
        if (activeToken && (marketPoolReceipt ?
          db.prepare("SELECT 1 FROM local_market_actors WHERE token_hash = ?").get(hash(activeToken)) : authorize(activeToken))) {
          return { kind: "consumed" };
        }
        let expiresAt = evaluation ? Math.min(now + evaluationLeaseMs, evaluation.deadline) : Math.min(now + 300_000, acquisition.expiresAt);
        let recovery = false;
        if (instance) {
          const hasPublicSeat = db.prepare("SELECT 1 FROM local_market_public_claims WHERE instance_id = ?").get(instanceId);
          recovery = Boolean(!hasPublicSeat && evaluation && partition === "public" && db.prepare(`
            SELECT 1 FROM demo_public_recoveries WHERE scope = 'g2' AND instance_id = ? AND used_at IS NULL
          `).get(instanceId));
          if ((!hasPublicSeat && !recovery) || instance.revision !== revision ||
              typeof instance.expires_at !== "number" || instance.expires_at <= now) return { kind: "unavailable" };
          if (occupied) return { kind: marketPoolReceipt ? "occupied" : "consumed" };
          if (marketPoolReceipt && db.prepare(`
            SELECT 1 FROM local_market_actors a JOIN local_market_evaluation_leases l USING (token_hash)
            WHERE a.instance_id = ? AND l.expires_at <= ?`).get(instanceId, now)) return { kind: "occupied" };
          if (!evaluation) expiresAt = instance.expires_at;
        } else if (!canIssue()) return { kind: "unavailable" };
        const used = marketPoolReceipt && evaluation ? countPoolAcquisitions(db, partition, evaluation.deadline) :
          db.prepare("SELECT count(*) AS total FROM local_market_public_claims WHERE instance_id = ? AND admitted_at > ?")
            .get(instanceId, evaluation ? -1 : now - windowMs)?.total;
        if (typeof used !== "number" || used >= maxAcquisitions) return { kind: "limited" };
        if (!instance) {
          insertInstance(evaluation?.deadline ?? expiresAt);
          if (evaluation) expectChange(db.prepare("INSERT INTO local_market_evaluation_bindings VALUES (?, ?, ?)")
            .run(instanceId, partition, evaluation.deadline).changes);
        }
        if (recovery) expectChange(db.prepare("UPDATE demo_public_recoveries SET used_at = ? WHERE scope = 'g2' AND instance_id = ? AND used_at IS NULL")
          .run(now, instanceId).changes);
        insertActor(role, tokenHash);
        if (evaluation) expectChange(db.prepare("INSERT INTO local_market_evaluation_leases VALUES (?, ?)")
          .run(tokenHash, expiresAt).changes);
        expectChange(db.prepare("INSERT INTO local_market_public_claims VALUES (?, ?, ?, ?, ?)")
          .run(instanceId, visitorHash, role, tokenHash, now).changes);
        const access = receipt(expiresAt);
        if (access) expectChange(db.prepare("INSERT INTO local_market_receipt_access VALUES (?, ?, ?)")
          .run(hash(access.token), tokenHash, access.expiresAt).changes);
        return { kind: "granted", token, expiresAt, receipt: access };
      });
    },
    issue(ttlMs: number) {
      if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > 300_000) throw new Error("Invalid local lease lifetime");
      return atomic(db, () => {
        if (!canIssue()) return null;
        const expiresAt = Date.now() + ttlMs;
        insertInstance(expiresAt);
        const receiptExpiresAt = expiresAt + receiptGraceMs;
        const insertReceipt = db.prepare("INSERT INTO local_market_receipt_access VALUES (?, ?, ?)");
        const capabilities = roles.map((role) => {
          const token = randomBytes(32).toString("base64url");
          const tokenHash = hash(token);
          insertActor(role, tokenHash);
          const receipt = randomBytes(32).toString("base64url");
          expectChange(insertReceipt.run(hash(receipt), tokenHash, receiptExpiresAt).changes);
          return { role, token, receipt };
        });
        return { expiresAt, receiptExpiresAt,
          tokens: Object.fromEntries(capabilities.map(({ role, token }) => [role, token])) as Record<MarketActor, string>,
          receiptTokens: Object.fromEntries(capabilities.map(({ role, receipt }) => [role, receipt])) as Record<MarketActor, string>,
        };
      });
    },
    lookup: (token: string, key: string, input: MarketAction) => reservation(token, key, input, false),
    reserve: (token: string, key: string, input: MarketAction, recover = false) =>
      atomic(db, () => reservation(token, key, input, true, recover)),
    assertClaim: (requestId: string, claimId: string | undefined) => writer().assertCurrent(requestId, claimId),
    releaseClaim: (requestId: string, claimId: string) => writer().release(requestId, claimId),
    authorizeReceipt: (token: string) => receiptOwner(token) !== null,
    findByKey(token: string, key: string, receiptOnly = false) {
      const owner = receiptOnly ? receiptOwner(token) : authorize(token) && hash(token);
      if (!owner) return null;
      const row = byKey.get(owner, hash("/api/demo-actions\n" + key)) as PendingRow | undefined;
      return row?.instance_id === instanceId && (!receiptOnly || row.state !== "CREATED") ? projection(row) : null;
    },
    find(token: string, txHash: Hash32, receiptOnly = false) {
      const owner = receiptOnly ? receiptOwner(token) : authorize(token) && hash(token);
      if (!owner || !transactionHashPattern.test(txHash)) return null;
      const row = db.prepare(`SELECT * FROM local_market_actions WHERE instance_id = ? AND token_hash = ? AND tx_hash = ?`)
        .get(instanceId, owner, checkedHash(txHash)) as PendingRow | undefined;
      return row ? projection(row) : null;
    },
    pending() {
      if (!matches.get(instanceId, revision)) return null;
      // The partial unique index bounds each instance to one pending operation.
      const row = db.prepare(`SELECT * FROM local_market_actions WHERE instance_id = ? AND ${notTerminal}`).get(instanceId) as PendingRow | undefined;
      return row ? { ...projection(row), nonce: row.nonce, actor: row.actor, input: JSON.parse(row.payload) as MarketAction } : null;
    },
    record(update: ActionUpdate, token?: string, claimId?: string) {
      const { state, requestId } = update;
      const { nonce, txHash, blockHash, blockNumber } = checkedActionUpdate(update);
      return atomic(db, () => {
        if (!matches.get(instanceId, revision)) throw new Error("Market binding differs");
        const row = byId.get(requestId, instanceId) as PendingRow | undefined;
        if (!row) throw new Error("Unknown market action");
        if (state === "SIGNED") {
          writer().assertCurrent(requestId, claimId);
          const step = rehearsalStep(rehearsal, row.actor, JSON.parse(row.payload));
          if (step && nonce !== String(step.nonce) || journal && !journal.matches(step?.number, requestId)) {
            throw new Error("Market rehearsal is closed or unbound");
          }
        }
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

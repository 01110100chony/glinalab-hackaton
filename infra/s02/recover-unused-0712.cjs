/* eslint-disable @typescript-eslint/no-require-imports -- Executed in the operator's Node CommonJS process over SSH. */
const { createHash } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

function need(condition, message) {
  if (!condition) throw new Error(message);
}

function recoverUnused0712(path, proofBytes, apply) {
  const proof = JSON.parse(proofBytes);
  const now = Date.now();
  const deadline = Date.parse("2026-12-08T03:00:00Z");
  const ids = ["g1-0712-publico-1", "g1-0712-publico-2", "g2-0712-publico-1", "g2-0712-publico-2"];
  need(proof.chainId === 11155111 && /^0x[0-9a-f]{64}$/.test(proof.snapshot?.hash) &&
    Number.isSafeInteger(proof.verifiedAt) && now - proof.verifiedAt >= -10_000 &&
    now - proof.verifiedAt <= 300_000 && now < deadline &&
    JSON.stringify(proof.instances.map(item => item.instanceId).sort()) === JSON.stringify(ids),
  "Prova canônica ausente, vencida ou fora do recorte 0712.");

  const hash = createHash("sha256").update(proofBytes).digest("hex");
  const db = new DatabaseSync(path);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const change = (sql, ...args) => need(db.prepare(sql).run(...args).changes === 1, "Operação divergente do diário.");
  function archive(instanceId, scope, priorLease, rows, witnessed) {
    change(`INSERT INTO demo_public_recoveries
      (instance_id, scope, prior_lease_hash, proof_hash, archived, recovered_at) VALUES (?, ?, ?, ?, ?, ?)`,
    instanceId, scope, priorLease, hash, JSON.stringify({ snapshot: proof.snapshot, witnessed, rows }), now);
  }

  try {
    db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE");
    for (const item of proof.instances) {
      const { instanceId, signers, balances, allowances, emptyMarket } = item;
      const isG1 = instanceId.startsWith("g1-");
      need(signers.length === (isG1 ? 1 : 2) && signers.every(s => s.nonce === 0 && BigInt(s.wei) > 0n) &&
        balances.length === (isG1 ? 10 : 6) && (isG1 ? Number(item.firstGas) > 0 && Number(item.firstGas) <= 149805 :
          emptyMarket === true && allowances.length === 6 && allowances.every(row => row.atoms === "0")),
      "Prova não demonstra estado intacto.");
      need(!get("SELECT 1 FROM demo_public_recoveries WHERE instance_id = ?", instanceId), "Recuperação anterior registrada.");
      if (isG1) {
        const rows = all(`SELECT l.*, e.partition, e.deadline, p.acquired_at
          FROM demo_leases l JOIN demo_evaluation_admissions e ON e.lease_token_hash=l.token_hash
          JOIN demo_public_admissions p ON p.lease_token_hash=l.token_hash WHERE l.instance_id = ?`,
        "real:11155111:" + instanceId);
        const [lease] = rows;
        need(rows.length === 1 && lease.partition === "public" && lease.deadline === deadline &&
          lease.expires_at <= now && lease.pending === 0 &&
          !get("SELECT 1 FROM demo_transfer_actions WHERE instance_id = ? OR lease_token_hash = ?", instanceId, lease.token_hash),
        "Transferência já usada, ativa, reservada ou pendente.");
        archive(instanceId, "g1", lease.token_hash, rows, item);
        continue;
      }
      const binding = get("SELECT partition, deadline FROM local_market_evaluation_bindings WHERE instance_id = ?", instanceId);
      const actors = all(`SELECT a.actor,a.token_hash,c.visitor_hash,c.admitted_at,e.expires_at,r.expires_at AS receipt_until,r.receipt_hash
        FROM local_market_actors a
        JOIN local_market_public_claims c ON a.token_hash=c.token_hash AND a.instance_id=c.instance_id AND a.actor=c.actor
        JOIN local_market_evaluation_leases e ON a.token_hash=e.token_hash
        JOIN local_market_receipt_access r ON a.token_hash=r.token_hash WHERE a.instance_id=?`, instanceId);
      need(binding?.partition === "public" && binding.deadline === deadline &&
        [1, 2].includes(actors.length) && get("SELECT count(*) AS n FROM local_market_actors WHERE instance_id = ?", instanceId).n === actors.length &&
        actors.every(actor => actor.expires_at <= now && actor.receipt_until <= now) &&
        !get("SELECT 1 FROM local_market_actions WHERE instance_id = ?", instanceId), "Mercado já usado, ativo, reservado ou pendente.");
      archive(instanceId, "g2", null, actors, item);
      for (const actor of actors) {
        change("INSERT INTO demo_recovered_market_visitors VALUES (?, ?)", actor.visitor_hash, instanceId);
        // Keep the immutable instance, partition and address bindings. Archive expired capabilities before removing their live indexes.
        change("DELETE FROM local_market_receipt_access WHERE receipt_hash = ? AND token_hash = ?", actor.receipt_hash, actor.token_hash);
        change("DELETE FROM local_market_evaluation_leases WHERE token_hash = ?", actor.token_hash);
        change("DELETE FROM local_market_public_claims WHERE instance_id = ? AND token_hash = ?", instanceId, actor.token_hash);
        change("DELETE FROM local_market_actors WHERE instance_id = ? AND token_hash = ?", instanceId, actor.token_hash);
      }
    }
    need(db.prepare("PRAGMA foreign_key_check").all().length === 0, "Violação de integridade referencial.");
    db.exec(apply ? "COMMIT" : "ROLLBACK");
    return { applied: apply, instances: ids, chainProof: hash, block: proof.snapshot.number };
  } finally {
    db.close();
  }
}

module.exports = { recoverUnused0712 };

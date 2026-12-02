import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { custom } from "viem";
import type { SepoliaMarketBinding } from "../../packages/chain/src/market-local.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { createMarketHttp, createMarketSessionHttp } from "../../packages/server/src/market/market-http.ts";
import { createLocalMarketRuntime } from "../../packages/server/src/market/market-runtime.ts";
import { openLocalMarketStore } from "../../packages/server/src/market/market-store.ts";
import { scopedActionRead } from "../../packages/server/src/session/action-read-scope.ts";
import { createG1Admission } from "../../packages/server/src/session/g1-admission.ts";

const origin = "https://market.example.invalid";
const sessions = origin + "/api/market-sessions";
const address = (n: number): `0x${string}` => `0x${n.toString(16).padStart(40, "0")}`;
const hash = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, "0")}`;
const target = (n: number) => ({ address: address(n), codeHash: hash(n) });
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const binding: SepoliaMarketBinding = {
  chainId: "11155111", instanceId: "public-g2-qa", manifestHash: hash(70), deploymentBlock: 1n, deploymentBlockHash: hash(1),
  market: target(21), policyRegistry: target(22), eligibilityRegistry: target(23),
  tokens: { EURf: target(24), USDf: target(25) },
  actors: { seller: address(26), buyer: address(27) }, treasury: address(28),
  groups: { seller: hash(26), buyer: hash(27), treasury: hash(28) },
  controllers: { administrator: address(10), proposer: address(11) },
  expectedPolicy: { configHash: hash(99), activationEpoch: "1" },
};
const cookie = (response: Response) => {
  const value = response.headers.get("set-cookie");
  assert.ok(value);
  return value.split(";")[0];
};

test("Q11, SQLite fixture: concurrent retry gives one public seat and both roles can read only their own attempts and receipts", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "q11-g2-public-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const databasePath = join(folder, "market.sqlite");
  const admission = createG1Admission({
    key: Buffer.alloc(32, 7).toString("base64url"), origin, publicInstanceIds: [binding.instanceId],
    maxAcquisitions: 2, windowMs: 60_000,
  }, "market");
  // Exercise the real admission handler and SQLite claim writer. The verified
  // host/RPC gate is covered by A3. This fixture never prepares or sends.
  const admissionHttp = createMarketSessionHttp(admission, async (instance, role, claim, token) => {
    assert.equal(instance, binding.instanceId);
    const store = openLocalMarketStore(databasePath, binding);
    try { return store.acquirePublic(role, claim, token); } finally { store.close(); }
  });
  const challenge = () => {
    const response = admissionHttp.get(new Request(sessions));
    assert.equal(response.status, 204);
    return cookie(response);
  };
  const a = challenge();
  const b = challenge();
  assert.notEqual(a, b);
  const acquire = (visitor: string, role: "seller" | "buyer") => admissionHttp.post(new Request(sessions, {
    method: "POST", headers: { origin, cookie: visitor, "content-type": "application/json", "x-lapllace-intent": "start-transaction" },
    body: JSON.stringify({ role }),
  }));
  const [first, retry] = await Promise.all([acquire(a, "seller"), acquire(a, "seller")]);
  assert.deepEqual([first.status, retry.status], [201, 201]);
  assert.equal(cookie(first), cookie(retry));
  assert.deepEqual(await first.json(), await retry.json());
  const opposite = await acquire(b, "buyer");
  assert.equal(opposite.status, 201);
  const actors = [cookie(first), cookie(opposite)];
  assert.notEqual(actors[0], actors[1]);

  // Seed mined observations with distinct keys and hashes, without calling a
  // signer. Positive owner reads keep each reciprocal 404 from being vacuous.
  {
    using db = openDatabase(databasePath);
    const claims = db.prepare("SELECT actor, instance_id FROM local_market_public_claims ORDER BY actor").all();
    assert.deepEqual(claims.map(({ actor, instance_id }) => [actor, instance_id]), [
      ["buyer", binding.instanceId], ["seller", binding.instanceId],
    ]);
    const seed = db.prepare("INSERT INTO local_market_actions VALUES (?, ?, ?, ?, ?, ?, ?, 'MINED_SUCCESS', '0', ?, ?, '44')");
    for (const [index, actor] of ["seller", "buyer"].entries()) {
      seed.run(`attempt-${index}`, binding.instanceId, digest(actors[index].split("=")[1]), actor,
        digest(`/api/demo-actions\nkey-${index}`), digest("{}"), "{}", hash(index + 101), hash(44));
    }
  }
  const runtime = createLocalMarketRuntime({
    databasePath, binding, transport: custom({ request: async () => assert.fail("unexpected RPC") }),
    prepare: async () => assert.fail("unexpected prepare"), submit: async () => assert.fail("unexpected submit"),
    capacity: { maxAmountAtoms: 100n, maxBidRateMicros: 100n, maxActions: 2, windowMs: 60_000 },
    limits: { maxGas: 30_000n, maxFeePerGas: 9n, maxPriorityFeePerGas: 1n, maxCostWei: 270_000n },
    assertStorage: () => undefined,
  });
  const http = createMarketHttp({ runtime, cursorKey: Buffer.alloc(32, 1) });
  for (const [owner, token] of actors.entries()) {
    for (const targetActor of [owner, 1 - owner]) {
      const txHash = hash(targetActor + 101);
      const headers = { cookie: token, "Idempotency-Key": `key-${targetActor}`, "X-Lapllace-Action-Scope": "market" };
      for (const kind of ["attempt", "receipt"] as const) {
        const request = new Request(origin + (kind === "attempt" ? "/api/demo-actions" : `/api/transactions/${txHash}`), { headers });
        const read = await scopedActionRead(request, {
          transfer: () => assert.fail("routed to G1"),
          market: () => kind === "attempt" ? http.getAttempt(request) : http.getTransaction(request, txHash),
        });
        assert.equal(read.status, targetActor === owner ? 200 : 404);
        const body = await read.json();
        if (targetActor === owner) assert.equal(body.txHash, txHash);
        else assert.equal("txHash" in body || "receipt" in body, false);
      }
    }
  }
});

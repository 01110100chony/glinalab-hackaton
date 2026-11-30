import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { SepoliaMarketBinding } from "../../packages/chain/src/market-local.ts";
import { openLocalMarketStore } from "../../packages/server/src/market/market-store.ts";
import { openLeaseStore, resolveActiveLease } from "../../packages/server/src/session/leases.ts";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";

const chainId = "11155111" as const;
const address = (n: number): `0x${string}` => `0x${n.toString(16).padStart(40, "0")}`;
const hash = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, "0")}`;
const target = (n: number) => ({ address: address(n), codeHash: hash(n) });
const policy = { configHash: hash(99), activationEpoch: "1" };

const { readyInstances: [instance] } = validateRealPoolCatalog({
  chainId,
  instances: [{
    instanceId: "g1-qa", scenario: "transfer", status: "ready",
    contracts: { EURf: address(1), USDf: address(2), eligibilityRegistry: address(3), policyRegistry: address(4) },
    accounts: {
      sender: { address: address(5), groupId: hash(5), keyRef: "key:00000000-0000-4000-8000-000000000005" },
      approved: { address: address(6), groupId: hash(6) },
      "not-approved": { address: address(7), groupId: hash(7) },
      "blocked-jurisdiction": { address: address(8), groupId: hash(8) },
      "concentration-target": { address: address(9), groupId: hash(9) },
    },
    controllers: { eligibilityAdministrator: address(10), policyProposer: address(11) },
    expectedPolicy: policy,
  }],
});
const market: SepoliaMarketBinding = {
  chainId, instanceId: "g2-qa", manifestHash: hash(70), deploymentBlock: 1n, deploymentBlockHash: hash(1),
  market: target(21), policyRegistry: target(22), eligibilityRegistry: target(23),
  tokens: { EURf: target(24), USDf: target(25) },
  actors: { seller: address(26), buyer: address(27) }, treasury: address(28),
  groups: { seller: hash(26), buyer: hash(27), treasury: hash(28) },
  controllers: { administrator: address(10), proposer: address(11) }, expectedPolicy: policy,
};

for (const first of ["g1", "g2", "disjoint"] as const) {
  test(`Q11 shared SQLite reserves wallets across G1/G2 (${first})`, (t) => {
    const path = mkdtempSync(join(tmpdir(), "q11-g1-g2-"));
    t.after(() => rmSync(path, { recursive: true, force: true }));
    const db = join(path, "leases.sqlite");
    const overlapping = { ...market, actors: { ...market.actors, seller: instance.accounts.sender.address } };
    const g1 = openLeaseStore(db);
    const g2 = openLocalMarketStore(db, first === "disjoint" ? market : overlapping);
    try {
      if (first === "g1") {
        assert.ok(g1.acquireReal({ chainId, instance }, 60_000));
        assert.equal(g2.issue(60_000), null);
      } else if (first === "g2") {
        assert.ok(g2.issue(60_000));
        assert.equal(g1.acquireReal({ chainId, instance }, 60_000), null);
      } else {
        const lease = g1.acquireReal({ chainId, instance }, 60_000);
        const issued = g2.issue(60_000);
        assert.ok(lease && issued);
        assert.equal(g2.authorize(issued.tokens.seller), "seller");
        assert.equal(g2.authorize(lease.token), null);
        assert.equal(resolveActiveLease(db, issued.tokens.seller), null);
        assert.equal(resolveActiveLease(db, lease.token)?.instanceId, instance.instanceId);
      }
    } finally {
      g2.close();
      g1.close();
    }
  });
}

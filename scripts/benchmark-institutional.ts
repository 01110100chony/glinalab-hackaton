import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, sign, verify } from "node:crypto";
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { decodeEventLog, type Hex } from "viem";
import { marketAbi } from "../packages/chain/src/abi/market.ts";

type Asset = "EURf" | "USDf";
type Party = "seller" | "buyer" | "treasury" | "other";
type Leg = { asset: Asset; from: Party; to: Party; atoms: bigint };
type SnapshotLog = { address: string; data: string; logIndex: string; topics: string[] };
type Receipt = {
  transactionHash: string; blockNumber: string; blockHash: string; status: string; gasUsed: string;
  to: string; logs: SnapshotLog[];
};

const source = "apps/web/src/components/passport/passport-0712.snapshot.json";
const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const legs: readonly Leg[] = [
  { asset: "EURf", from: "seller", to: "buyer", atoms: 30_000_000n },
  { asset: "USDf", from: "buyer", to: "seller", atoms: 31_693_200n },
  { asset: "USDf", from: "buyer", to: "treasury", atoms: 646_800n },
];
const cases = ["settled", "jurisdiction-blocked", "consent-stale", "rolled-back"] as const;
type Outcome = typeof cases[number];
const start: readonly [Party, Asset, bigint][] = [
  ["seller", "EURf", 60_000_000n], ["buyer", "EURf", 10_000_000n],
  ["treasury", "EURf", 0n], ["other", "EURf", 130_000_000n],
  ["seller", "USDf", 5_000_000n], ["buyer", "USDf", 100_000_000n],
  ["treasury", "USDf", 15_000_000n], ["other", "USDf", 80_000_000n],
];
const journalLegs = legs.map((leg) => ({ ...leg, atoms: leg.atoms.toString() }));
assert.equal(new Set(legs.map(({ asset, to }) => asset + ":" + to)).size, legs.length);
const limitBps = 2_500n;
const supply = 200_000_000n;
const warmups = 20;
const iterations = 200;
const contractTests = [
  "testCanonicalQuoteAndTermsHash",
  "testSettlesAllLegsAndInvalidatesCompetitor",
  "testJurisdictionDirectionIsTheSameForBothExecutionRoutes",
  "testTreasuryGroupRevocationAndRestorationRequireFreshConsent",
  "testRevertAfterAllThreeRealTransfersRestoresEntireSettlement",
] as const;

function replayReceipt() {
  const snapshot: { chainId: number | string; receipts: Record<string, Receipt> } =
    JSON.parse(readFileSync(new URL("../" + source, import.meta.url), "utf8"));
  const { g2, offer, proposal, approvalEur, approvalUsd } = snapshot.receipts;
  assert.equal(String(snapshot.chainId), "11155111");
  const sequence = [offer, proposal, approvalEur, approvalUsd, g2];
  assert.equal(new Set(sequence.map(({ transactionHash }) => transactionHash.toLowerCase())).size, sequence.length);
  for (const [index, receipt] of sequence.entries()) {
    assert.equal(receipt.status, "0x1");
    if (index > 0) assert(BigInt(receipt.blockNumber) > BigInt(sequence[index - 1].blockNumber));
  }
  assert.equal(offer.to.toLowerCase(), g2.to.toLowerCase());
  assert.equal(proposal.to.toLowerCase(), g2.to.toLowerCase());

  const transfers = g2.logs.filter(({ topics }) => topics[0]?.toLowerCase() === transferTopic);
  assert.equal(transfers.length, legs.length);
  const [base, sellerNet, treasury] = transfers;
  assert.equal(base.address.toLowerCase(), approvalEur.to.toLowerCase());
  assert.equal(sellerNet.address.toLowerCase(), approvalUsd.to.toLowerCase());
  assert.equal(treasury.address.toLowerCase(), approvalUsd.to.toLowerCase());
  assert.equal(base.topics[1].toLowerCase(), sellerNet.topics[2].toLowerCase());
  assert.equal(base.topics[2].toLowerCase(), sellerNet.topics[1].toLowerCase());
  assert.equal(treasury.topics[1].toLowerCase(), sellerNet.topics[1].toLowerCase());
  assert.equal(new Set([base.topics[1], base.topics[2], treasury.topics[2]].map((topic) => topic.toLowerCase())).size, 3);
  assert.deepEqual(transfers.map(({ data }) => BigInt(data)), legs.map(({ atoms }) => atoms));
  assert.deepEqual(transfers.map(({ logIndex }) => Number(logIndex)), [12, 13, 14]);
  const [settlement] = g2.logs.filter(({ address }) => address.toLowerCase() === g2.to.toLowerCase());
  assert(settlement);
  const event = decodeEventLog({
    abi: marketAbi, eventName: "TradeSettled", data: settlement.data as Hex,
    topics: settlement.topics as [Hex, ...Hex[]],
  });
  assert.deepEqual(
    [event.args.baseAmountAtoms, event.args.sellerNetAtoms, event.args.treasuryAtoms],
    legs.map(({ atoms }) => atoms),
  );

  return {
    origin: "archived-sepolia-receipt",
    source,
    chainId: String(snapshot.chainId),
    blockNumber: BigInt(g2.blockNumber).toString(),
    blockHash: g2.blockHash,
    transactionHash: g2.transactionHash,
    gasUsed: BigInt(g2.gasUsed).toString(),
    grossUsdAtoms: (BigInt(sellerNet.data) + BigInt(treasury.data)).toString(),
    receiptsInFlow: sequence.length,
    settlementLogIndex: Number(settlement.logIndex),
    movementsInAcceptance: transfers.map((log, index) => ({ ...journalLegs[index], logIndex: Number(log.logIndex) })),
  };
}

function verifyContracts() {
  const report = JSON.parse(execFileSync("forge", [
    "test", "--root", "contracts", "--offline", "--match-test", "^(" + contractTests.join("|") + ")\\(\\)$", "--json",
  ], { cwd: new URL("../", import.meta.url), encoding: "utf8", windowsHide: true })) as Record<string, {
    test_results: Record<string, { status: string }>;
  }>;
  const results = Object.values(report).flatMap(({ test_results }) => Object.entries(test_results));
  assert.equal(results.length, contractTests.length);
  for (const test of contractTests) {
    const result = results.find(([name]) => name === test + "()");
    assert.equal(result?.[1].status, "Success", "Foundry case did not pass: " + test);
  }
  return { origin: "foundry-local", passed: results.length, tests: contractTests };
}

function measure(samples: number[]) {
  const sorted = samples.toSorted((a, b) => a - b);
  const at = (p: number) => Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(3));
  return { samples: sorted.length, p50Ms: at(0.50), p95Ms: at(0.95) };
}

function benchmarkSqlite(directory: string) {
  const filename = join(directory, "reference.sqlite");
  const db = new DatabaseSync(filename);
  try {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE proposal (id INTEGER PRIMARY KEY, permit_route INTEGER NOT NULL,
        consent_epoch INTEGER NOT NULL, active_epoch INTEGER NOT NULL, settled INTEGER NOT NULL DEFAULT 0) STRICT;
      CREATE TABLE balance (proposal INTEGER NOT NULL, party TEXT NOT NULL, asset TEXT NOT NULL,
        atoms INTEGER NOT NULL CHECK(atoms >= 0), PRIMARY KEY (proposal, party, asset)) STRICT;
      CREATE TABLE audit (proposal INTEGER PRIMARY KEY, evidence TEXT NOT NULL, signature BLOB NOT NULL) STRICT;
    `);
    assert.equal(db.prepare("PRAGMA journal_mode").get()?.journal_mode, "wal");
    assert.equal(db.prepare("PRAGMA synchronous").get()?.synchronous, 2);
    const insertProposal = db.prepare("INSERT INTO proposal (id, permit_route, consent_epoch, active_epoch) VALUES (?, ?, 1, ?)");
    const insertBalance = db.prepare("INSERT INTO balance VALUES (?, ?, ?, ?)");
    const proposal = db.prepare("SELECT permit_route, consent_epoch, active_epoch, settled FROM proposal WHERE id = ?");
    const wallets = db.prepare("SELECT party, asset, atoms FROM balance WHERE proposal = ? ORDER BY party, asset");
    wallets.setReadBigInts(true);
    const adjust = db.prepare("UPDATE balance SET atoms = atoms + ? WHERE proposal = ? AND asset = ? AND party = ? AND atoms + ? >= 0");
    const close = db.prepare("UPDATE proposal SET settled = 1 WHERE id = ?");
    const writeAudit = db.prepare("INSERT INTO audit VALUES (?, ?, ?)");
    const fetchAudit = db.prepare("SELECT evidence, signature FROM audit WHERE proposal = ?");
    const snapshot = (id: number) => (wallets.all(id) as { party: Party; asset: Asset; atoms: bigint }[])
      .map(({ party, asset, atoms }) => ({ party, asset, atoms: atoms.toString() }));
    const credit = (id: number, asset: Asset, party: Party, amount: bigint) => {
      assert.equal(adjust.run(amount, id, asset, party, amount).changes, 1);
    };
    const failure = new Error("controlled-interruption-after-movements");

    function settle(id: number, interrupt: boolean) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const state = proposal.get(id)!;
        let outcome: Outcome | "already-settled" = "settled";
        if (state.settled) outcome = "already-settled";
        else if (state.consent_epoch !== state.active_epoch) outcome = "consent-stale";
        else if (!state.permit_route) outcome = "jurisdiction-blocked";
        if (outcome !== "settled") {
          db.exec("ROLLBACK");
          return outcome;
        }

        const before = snapshot(id);
        for (const leg of legs) {
          const receiving = before.find(({ asset, party }) => asset === leg.asset && party === leg.to)!;
          assert((BigInt(receiving.atoms) + leg.atoms) * 10_000n <= supply * limitBps);
          credit(id, leg.asset, leg.from, -leg.atoms);
          credit(id, leg.asset, leg.to, leg.atoms);
        }
        const evidence = JSON.stringify({
          id, routeAllowed: true, activeEpoch: state.active_epoch, concentrationLimitBps: limitBps.toString(),
          before, movements: journalLegs, after: snapshot(id),
        });
        writeAudit.run(id, evidence, sign(null, Buffer.from(evidence), privateKey));
        close.run(id);
        if (interrupt) throw failure;
        db.exec("COMMIT");
        return "settled";
      } catch (error) {
        db.exec("ROLLBACK");
        if (error === failure) return "rolled-back";
        throw error;
      }
    }

    const latency = new Map<Outcome, number[]>(cases.map((scenario) => [scenario, []]));
    db.exec("BEGIN IMMEDIATE");
    for (let pass = 0; pass < warmups + iterations; pass++) {
      cases.forEach((scenario, lane) => {
        const id = pass * cases.length + lane + 1;
        const changedRoute = scenario === "jurisdiction-blocked" || scenario === "consent-stale";
        insertProposal.run(id, changedRoute ? 0 : 1, scenario === "consent-stale" ? 2 : 1);
        for (const [party, asset, atoms] of start) insertBalance.run(id, party, asset, atoms);
      });
    }
    db.exec("COMMIT");

    for (let pass = 0; pass < warmups + iterations; pass++) {
      cases.forEach((scenario, lane) => {
        const id = pass * cases.length + lane + 1;
        const before = snapshot(id);
        const begin = performance.now();
        const result = settle(id, scenario === "rolled-back");
        const elapsed = performance.now() - begin;
        assert.equal(result, scenario);
        if (pass >= warmups) latency.get(scenario)!.push(elapsed);
        const after = snapshot(id);
        const artifact = fetchAudit.get(id) as { evidence: string; signature: Uint8Array } | undefined;
        if (scenario === "settled") {
          assert.equal(proposal.get(id)?.settled, 1);
          assert(artifact);
          assert(verify(null, Buffer.from(artifact.evidence), publicKey, artifact.signature));
          const changed = artifact.evidence.replace('"31693200"', '"31693201"');
          assert.notEqual(changed, artifact.evidence);
          assert(!verify(null, Buffer.from(changed), publicKey, artifact.signature));
          assert.deepEqual(after, before.map((row) => {
            const delta = legs.filter(({ asset }) => asset === row.asset).reduce((amount, leg) =>
              amount + (leg.from === row.party ? -leg.atoms : 0n) + (leg.to === row.party ? leg.atoms : 0n), 0n);
            return { ...row, atoms: (BigInt(row.atoms) + delta).toString() };
          }));
          assert.equal(settle(id, false), "already-settled");
          assert.deepEqual(snapshot(id), after);
        } else {
          assert.deepEqual(after, before);
          assert.equal(artifact, undefined);
          assert.equal(proposal.get(id)?.settled, 0);
        }
      });
    }

    return {
      origin: "controlled-local-experiment",
      journal: "SQLite WAL / synchronous FULL",
      audit: "Ed25519, generated operator key",
      warmupsPerCase: warmups,
      measuredPerCase: iterations,
      acceptancesPerSettlement: 1,
      movementsPerSettlement: legs.length,
      operationalInterventionsWithinTrial: 0,
      cases: Object.fromEntries(cases.map((scenario) => [scenario, { matched: iterations, latency: measure(latency.get(scenario)!) }])),
      duplicateSettlementPrevented: true,
      alteredSignedArtifactRejected: true,
    };
  } finally {
    db.close();
    for (const entry of [filename + "-wal", filename + "-shm", filename]) {
      try {
        unlinkSync(entry);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  }
}

const directory = mkdtempSync(join(tmpdir(), "lapllace-institutional-"));
try {
  console.log(JSON.stringify({
    schemaVersion: 1,
    environment: { observedAtUtc: new Date().toISOString(), node: process.version, os: process.platform, arch: process.arch },
    conventional: benchmarkSqlite(directory),
    lapllace: replayReceipt(),
    contractChecks: verifyContracts(),
  }, null, 2));
} finally {
  rmdirSync(directory);
}

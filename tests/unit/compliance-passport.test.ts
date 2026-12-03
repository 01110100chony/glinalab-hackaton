import assert from "node:assert/strict";
import { test } from "node:test";
import { loadPassport } from "../../apps/web/src/components/passport/passportData.ts";
import {
  PASSPORT_IDS, parsePassportId, passportHref,
} from "../../apps/web/src/components/passport/passportLinks.ts";
import {
  formatPassportAtoms, settlementTotal,
} from "../../apps/web/src/components/passport/passportModel.ts";
import { receiptMatches } from "../../apps/web/src/components/passport/revalidatePassport.ts";
import snapshot from "../../apps/web/src/components/passport/passport-0712.snapshot.json" with { type: "json" };

test("passport amounts preserve six-decimal precision without floats in both locales", () => {
  assert.equal(formatPassportAtoms("30000000", "pt-BR"), "30");
  assert.equal(formatPassportAtoms("32340000", "pt-BR"), "32,34");
  assert.equal(formatPassportAtoms("31693200", "en"), "31.6932");
  assert.equal(formatPassportAtoms("646800", "pt-BR"), "0,6468");
  assert.equal(formatPassportAtoms("1", "en"), "0.000001");
  assert.equal(formatPassportAtoms("900719925474099300001", "en"), "900,719,925,474,099.300001");
  assert.equal(settlementTotal("31693200", "646800"), "32340000");
});

test("G2 connects each leg to the same receipt and checks the proposal and accepted policy", () => {
  const p = loadPassport("g2-0712");
  assert.equal(p.kind, "settlement");
  assert.equal(p.chainId, "11155111");
  assert.equal(p.receipt.transactionHash, "0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd");
  assert.equal(p.receipt.blockNumber, "12258734");
  assert.equal(p.receipt.gasUsed, "664095");
  assert.deepEqual(p.movements.map(({ asset, from, to, atoms, log }) => [asset, from, to, atoms, log.logIndex]), [
    ["EURf", "seller", "buyer", "30000000", "12"],
    ["USDf", "buyer", "seller", "31693200", "13"],
    ["USDf", "buyer", "treasury", "646800", "14"],
  ]);
  assert.deepEqual(p.receipt.logs, [...p.movements.map(({ log }) => log), p.settlementLog]);
  assert.equal(p.settlementLog.logIndex, "15");
  assert.equal(p.totalQuoteAtoms, settlementTotal(p.movements[1].atoms, p.movements[2].atoms));
  assert.equal(p.movements[2].atoms, settlementTotal(p.spreadAtoms, p.penaltyAtoms));
  assert.equal(p.policy.binding, "acceptance-calldata");
  assert.equal(p.policy.ref.configHash, "0x3868ed96dd59c42671aabdf47d594a650894c19c735833e9a3db5e852316b2e7");
  assert.equal(p.policy.ref.activationEpoch, "1");
  assert.equal(p.policy.blockHash, p.receipt.blockHash);
  assert.equal(p.sequence.length, 5);
  assert.equal(p.sequence.at(-1)?.receipt, p.receipt);
  assert.equal(p.evidence.rules, "not-reconstructed");
});

test("G1 binds the independent transfer, supply and parent-block preview to their own snapshot", () => {
  const p = loadPassport("g1-0712");
  assert.equal(p.kind, "transfer");
  assert.equal(p.receipt.transactionHash, "0xae36dd0c56fa02af17ae2c0c2ea435b6e334bf2679fed52a7e3b323b56ba0c0d");
  assert.equal(p.receipt.blockNumber, "12259730");
  assert.equal(p.receipt.logs[0].logIndex, "73");
  assert.deepEqual(p.positions.map(({ before, after }) => [before, after]), [
    ["150000000", "120000000"], ["100000000", "130000000"], ["1000000000", "1000000000"],
  ]);
  assert.equal(p.parentPreview.failureMask, "0");
  assert.equal(p.policy.ref.configHash, "0x72ebf873d4705b0cf4543084166ef6477c3a3546be042b0db3eb3c211470c680");
  assert.equal(p.policy.binding, "block-boundaries");
  assert.equal(p.evidence.policy, "historical-read");
  assert.equal(p.evidence.rules, "not-reconstructed");
});

test("the negative case stays preventive even though the simulation has revert data", () => {
  const p = loadPassport("blocked-0712");
  assert.equal(p.kind, "preventive");
  assert.equal(p.receipt, null);
  assert.ok(!("movements" in p));
  assert.equal(p.simulation.failureMask, "2");
  assert.equal(p.simulation.logCount, "0");
  assert.equal(p.policy.binding, "simulation");
  assert.deepEqual(p.evidence, {
    receipt: "unavailable", economics: "unavailable", policy: "documented", rules: "simulated",
  });
});

test("each passport has pinned versioned sources and a deterministic, allowlisted deep link", () => {
  for (const id of PASSPORT_IDS) {
    const passport = loadPassport(id);
    assert.equal(parsePassportId(id), id);
    assert.equal(passportHref(id), "/?view=passport&operation=" + id);
    assert.match(passport.documentarySha, /^[0-9a-f]{40}$/);
    assert.ok(passport.sources.length > 0);
    for (const { href } of passport.sources) {
      const url = new URL(href);
      assert.equal(url.origin, "https://github.com");
      assert.ok(url.pathname.startsWith("/01110100chony/glinalab-hackaton/blob/" + passport.documentarySha + "/"));
    }
  }
  assert.equal(parsePassportId(["g1-0712", "g2-0712"]), undefined);
  assert.equal(parsePassportId("0xunsupported"), undefined);
});

test("receipt comparison rejects wrong identity, event values, emitters, order and removed logs", () => {
  const p = loadPassport("g2-0712");
  assert.equal(p.kind, "settlement");
  const recorded = snapshot.receipts.g2;
  const canonical = {
    ...recorded,
    logs: recorded.logs.map((log) => ({
      ...log, removed: false, transactionHash: recorded.transactionHash,
      transactionIndex: recorded.transactionIndex, blockHash: recorded.blockHash, blockNumber: recorded.blockNumber,
    })),
  };
  assert.ok(receiptMatches(canonical, p.receipt));
  assert.equal(receiptMatches(null, p.receipt), false);
  for (const change of [
    { transactionHash: snapshot.receipts.g1.transactionHash },
    { blockHash: snapshot.receipts.g1.blockHash },
    { status: "0x0" },
    { gasUsed: "0x0" },
    { logs: [...canonical.logs].reverse() },
    { logs: canonical.logs.slice(0, 3) },
  ]) assert.equal(receiptMatches({ ...canonical, ...change }, p.receipt), false);
  for (const change of [
    { removed: true }, { data: "0x01" }, { address: canonical.to },
    { topics: canonical.logs[0].topics.slice(0, 1) },
    { blockHash: snapshot.receipts.g1.blockHash },
  ]) {
    const [first, ...rest] = canonical.logs;
    assert.equal(receiptMatches({ ...canonical, logs: [{ ...first, ...change }, ...rest] }, p.receipt), false);
  }
});

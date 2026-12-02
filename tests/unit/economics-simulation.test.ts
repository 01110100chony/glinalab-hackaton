import assert from "node:assert/strict";
import { test } from "node:test";
import fixtures from "../../fixtures/economic_scenarios.json" with { type: "json" };
import { simulateEconomics } from "@lapllace/contracts-api/economics";

for (const { id, inputs, expected } of fixtures.scenarios) {
  test(`Economics Lab reproduces ${id}`, () => {
    const quote = simulateEconomics({
      baseAmountAtoms: BigInt(inputs.baseAmountAtoms),
      referenceRateMicros: BigInt(inputs.referenceRateMicros),
      discountBps: BigInt(inputs.discountBps),
      spreadBps: BigInt(inputs.spreadBps),
      earlyPenaltyBps: BigInt(inputs.earlyPenaltyBps),
      primarySpreadBps: BigInt(inputs.primarySpreadBps),
      redemptionSpreadBps: BigInt(inputs.redemptionSpreadBps),
      redemptionEarlyPenaltyBps: BigInt(inputs.redemptionEarlyPenaltyBps),
      beforeMaturity: BigInt(inputs.proposalCreatedAt) < BigInt(expected.economicWindowEnd),
    });
    assert.equal(quote.bidRateMicros, BigInt(inputs.bidRateMicros));
    for (const key of Object.keys(quote) as (keyof typeof quote)[]) {
      if (key !== "bidRateMicros") assert.equal(quote[key], BigInt(expected[key]), key);
    }
    assert.equal(quote.buyerTotalAtoms, quote.sellerNetAtoms + quote.treasuryAtoms);
  });
}

test("Economics Lab floors both charges separately and rejects invalid quotes", () => {
  const scenario = {
    baseAmountAtoms: 199n, referenceRateMicros: 1_000_000n, discountBps: 0n, spreadBps: 100n,
    earlyPenaltyBps: 100n, primarySpreadBps: 0n, redemptionSpreadBps: 0n,
    redemptionEarlyPenaltyBps: 0n, beforeMaturity: true,
  };
  const quote = simulateEconomics(scenario);
  assert.deepEqual([quote.spreadAtoms, quote.penaltyAtoms, quote.sellerNetAtoms], [1n, 1n, 197n]);
  assert.throws(() => simulateEconomics({ ...scenario, spreadBps: 9_900n }), RangeError);
  assert.throws(() => simulateEconomics({ ...scenario, discountBps: -1n }), RangeError);
  assert.throws(() => simulateEconomics({ ...scenario, baseAmountAtoms: 1n, discountBps: 1n }), RangeError);
});

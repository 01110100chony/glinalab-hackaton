import { ATOM_SCALE, BPS_SCALE } from "./index.ts";

export interface EconomicsScenario {
  baseAmountAtoms: bigint;
  referenceRateMicros: bigint;
  discountBps: bigint;
  spreadBps: bigint;
  earlyPenaltyBps: bigint;
  primarySpreadBps: bigint;
  redemptionSpreadBps: bigint;
  redemptionEarlyPenaltyBps: bigint;
  beforeMaturity: boolean;
}

const uint256Max = (1n << 256n) - 1n;

/** Synthetic comparison. The secondary leg uses the floors from MarketPricing. */
export function simulateEconomics(scenario: EconomicsScenario) {
  const {
    baseAmountAtoms, referenceRateMicros, discountBps, spreadBps, earlyPenaltyBps,
    primarySpreadBps, redemptionSpreadBps, redemptionEarlyPenaltyBps, beforeMaturity,
  } = scenario;
  const rates = [discountBps, spreadBps, earlyPenaltyBps, primarySpreadBps, redemptionSpreadBps, redemptionEarlyPenaltyBps];
  if (baseAmountAtoms <= 0n || baseAmountAtoms > uint256Max ||
      referenceRateMicros <= 0n || referenceRateMicros > uint256Max ||
      rates.some((rate) => rate < 0n || rate >= BPS_SCALE) ||
      spreadBps + earlyPenaltyBps >= BPS_SCALE ||
      redemptionSpreadBps + redemptionEarlyPenaltyBps >= BPS_SCALE) {
    throw new RangeError("Parâmetros econômicos fora dos limites.");
  }

  const bidRateMicros = referenceRateMicros * (BPS_SCALE - discountBps) / BPS_SCALE;
  const referenceQuoteAtoms = baseAmountAtoms * referenceRateMicros / ATOM_SCALE;
  const grossQuoteAtoms = baseAmountAtoms * bidRateMicros / ATOM_SCALE;
  if (grossQuoteAtoms === 0n || referenceQuoteAtoms > uint256Max) {
    throw new RangeError("Cotação fora dos limites.");
  }

  const portion = (amount: bigint, rate: bigint) => amount * rate / BPS_SCALE;
  const appliedPenaltyBps = beforeMaturity ? earlyPenaltyBps : 0n;
  const spreadAtoms = portion(grossQuoteAtoms, spreadBps);
  const penaltyAtoms = portion(grossQuoteAtoms, appliedPenaltyBps);
  const treasuryAtoms = spreadAtoms + penaltyAtoms;
  const sellerNetAtoms = grossQuoteAtoms - treasuryAtoms;

  const primaryQuoteAtoms = referenceQuoteAtoms + portion(referenceQuoteAtoms, primarySpreadBps);
  const redemptionPenalty = beforeMaturity ? redemptionEarlyPenaltyBps : 0n;
  const redemptionQuoteAtoms = referenceQuoteAtoms - portion(referenceQuoteAtoms, redemptionSpreadBps) -
    portion(referenceQuoteAtoms, redemptionPenalty);

  return {
    bidRateMicros, referenceQuoteAtoms, grossQuoteAtoms, spreadAtoms, penaltyAtoms, appliedPenaltyBps, treasuryAtoms,
    sellerNetAtoms, buyerTotalAtoms: grossQuoteAtoms, primaryQuoteAtoms, redemptionQuoteAtoms,
    buyerSavingsAgainstPrimaryAtoms: primaryQuoteAtoms - grossQuoteAtoms,
    sellerGainAgainstRedemptionAtoms: sellerNetAtoms - redemptionQuoteAtoms,
  };
}

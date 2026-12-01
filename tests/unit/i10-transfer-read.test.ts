import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatAtomsInput,
  formatAtomsParts,
  parseDecimalToAtoms,
} from "../../apps/web/src/components/integration/atoms.ts";
import {
  derivePublicConcentration,
  parseDemoSessionResponse,
  parseReceiptResponse,
  parseTransferReadResponse,
  PUBLIC_DEMO_AMOUNT_ATOMS,
} from "../../apps/web/src/components/integration/publicTransferClient.ts";
import {
  mergeOffersPages,
  parseOffersPage,
} from "../../apps/web/src/components/market/MarketGateway.ts";

const HASH_A = `0x${"aa".repeat(32)}`;
const HASH_B = `0x${"bb".repeat(32)}`;
const HASH_C = `0x${"cc".repeat(32)}`;
const ADDR_1 = `0x${"11".repeat(20)}`;
const ADDR_2 = `0x${"22".repeat(20)}`;

test("formatAtomsParts omite zeros finais mantendo 2 casas e preserva 6 casas exatas quando significativas", () => {
  const whole = formatAtomsParts("150000000");
  assert.equal(whole.compact, "150,00");
  assert.equal(whole.full, "150,000000");

  const micro = formatAtomsParts("20000001");
  assert.equal(micro.compact, "20,000001");
  assert.equal(micro.full, "20,000001");

  assert.equal(formatAtomsInput("20000000"), "20,00");
  assert.equal(formatAtomsInput("20000001"), "20,000001");

  const parsed = parseDecimalToAtoms("20,000001");
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.atoms, "20000001");
  }
});

test("parseTransferReadResponse valida contratos public-read e lease e rejeita campos incompatíveis", () => {
  const basePayload = {
    origin: "eth_call",
    chainId: "11155111",
    asset: "EURf",
    recipientRole: "approved",
    amountAtoms: PUBLIC_DEMO_AMOUNT_ATOMS,
    snapshot: { blockNumber: "42", blockHash: HASH_A, manifestHash: HASH_B },
    policyRef: { configHash: HASH_C, activationEpoch: "1" },
    materialResult: { allowed: true },
    administrativeResult: { allowed: true },
  };

  const publicParsed = parseTransferReadResponse(
    { ...basePayload, mode: "public-read" },
    { ownLease: false, asset: "EURf", recipientRole: "approved", amountAtoms: PUBLIC_DEMO_AMOUNT_ATOMS },
  );
  assert.ok(publicParsed);
  assert.equal(publicParsed.allowed, true);
  assert.equal(derivePublicConcentration(publicParsed, "Participante aprovado"), null);

  const leaseParsed = parseTransferReadResponse(
    {
      ...basePayload,
      requestId: "req-1",
      supplyAtoms: "1000000000",
      recipient: { groupId: "G-05", groupBalanceAtoms: "230000000" },
      materialResult: { allowed: false, primaryReason: "CONCENTRATION_LIMIT", maxIncomingAtoms: "20000000" },
    },
    { ownLease: true, asset: "EURf", recipientRole: "approved", amountAtoms: PUBLIC_DEMO_AMOUNT_ATOMS },
  );
  assert.ok(leaseParsed);
  assert.equal(leaseParsed.allowed, false);
  assert.equal(leaseParsed.primaryReason, "CONCENTRATION_LIMIT");
  const conc = derivePublicConcentration(leaseParsed, "Grupo próximo do limite");
  assert.ok(conc);
  assert.equal(conc.beforePercentBps, "2300");
  assert.equal(conc.afterPercentBps, "2600");
  assert.equal(conc.exceedsCap, true);

  // Reject missing requestId on lease or wrong chainId
  assert.equal(
    parseTransferReadResponse(basePayload, {
      ownLease: true,
      asset: "EURf",
      recipientRole: "approved",
      amountAtoms: PUBLIC_DEMO_AMOUNT_ATOMS,
    }),
    null,
  );
  assert.equal(
    parseTransferReadResponse(
      { ...basePayload, mode: "public-read", chainId: "1" },
      { ownLease: false, asset: "EURf", recipientRole: "approved", amountAtoms: PUBLIC_DEMO_AMOUNT_ATOMS },
    ),
    null,
  );
});

test("parseDemoSessionResponse aceita somente source=real e rejeita source=synthetic", () => {
  const real = parseDemoSessionResponse({ source: "real", scenario: "transfer", expiresAt: "9999999" });
  assert.equal(real.ok, true);

  const synthetic = parseDemoSessionResponse({ source: "synthetic", scenario: "transfer" });
  assert.equal(synthetic.ok, false);
  if (!synthetic.ok) {
    assert.equal(synthetic.reason, "synthetic");
  }
});

test("parseReceiptResponse distingue receipt terminal, pendência com hash descoberto e divergência", () => {
  const mined = parseReceiptResponse(
    {
      txHash: HASH_A,
      status: "MINED_SUCCESS",
      receipt: { origin: "receipt", status: "success", blockNumber: "44", blockHash: HASH_B },
    },
    HASH_A,
  );
  assert.equal(mined.state, "mined");
  if (mined.state === "mined") {
    assert.equal(mined.status, "success");
    assert.equal(mined.blockNumber, "44");
  }

  const pending = parseReceiptResponse({ txHash: HASH_A, status: "UNKNOWN", receipt: null }, null);
  assert.equal(pending.state, "pending");
  if (pending.state === "pending") {
    assert.equal(pending.txHash, HASH_A);
  }

  const mismatch = parseReceiptResponse({ txHash: HASH_B, status: "MINED_SUCCESS" }, HASH_A);
  assert.equal(mismatch.state, "invalid");
});

test("parseOffersPage e mergeOffersPages consolidam páginas do mesmo snapshot e deduplicam entidades e eventos", () => {
  const shared = {
    origin: "eth_call",
    chainId: "31337",
    snapshot: { blockNumber: "100", blockHash: HASH_A, blockTimestamp: "1796016000", manifestHash: HASH_B },
    policyRef: { configHash: HASH_C, activationEpoch: "1" },
    balances: {
      seller: {
        EURf: { balanceAtoms: "150000000", allowanceAtoms: "50000000" },
        USDf: { balanceAtoms: "200000000", allowanceAtoms: "0" },
      },
      buyer: {
        EURf: { balanceAtoms: "10000000", allowanceAtoms: "0" },
        USDf: { balanceAtoms: "500000000", allowanceAtoms: "100000000" },
      },
    },
  };

  const offer1 = {
    id: "1",
    state: "OPEN",
    data: { id: "1", seller: ADDR_1, baseAmountAtoms: "50000000", expiresAt: "1796102400" },
  };
  const prop1 = {
    id: "10",
    offerId: "1",
    state: "LIVE",
    data: {
      id: "10",
      offerId: "1",
      buyer: ADDR_2,
      bidRateMicros: "1085000",
      expiresAt: "1796102400",
      terms: {
        grossQuoteAtoms: "54250000",
        spreadAtoms: "542500",
        penaltyAtoms: "0",
        sellerNetAtoms: "53707500",
        totalBuyerAtoms: "54792500",
        termsHash: HASH_C,
      },
    },
  };

  const page1 = parseOffersPage({
    ...shared,
    offers: [offer1],
    proposals: [],
    history: [{ event: "OfferCreated", details: { offerId: "1" }, blockNumber: "98", blockHash: HASH_A, txHash: HASH_B, logIndex: "0" }],
    nextCursor: "cursor-page-2",
  });
  const page2 = parseOffersPage({
    ...shared,
    offers: [offer1],
    proposals: [prop1],
    history: [
      { event: "OfferCreated", details: { offerId: "1" }, blockNumber: "98", blockHash: HASH_A, txHash: HASH_B, logIndex: "0" },
      { event: "ProposalCreated", details: { offerId: "1", proposalId: "10" }, blockNumber: "99", blockHash: HASH_A, txHash: HASH_C, logIndex: "1" },
    ],
    nextCursor: null,
  });

  assert.ok(page1);
  assert.ok(page2);
  const merged = mergeOffersPages([page1, page2]);
  assert.ok(merged);
  assert.equal(merged.pagesLoaded, 2);
  assert.equal(merged.offers.length, 1);
  assert.equal(merged.proposals.length, 1);
  assert.equal(merged.history.length, 2);
  assert.equal(merged.proposals[0].terms.treasuryAtoms, "542500");

  // Snapshot mismatch across pages must fail closed
  const stalePage = parseOffersPage({
    ...shared,
    snapshot: { ...shared.snapshot, blockHash: HASH_B },
    offers: [],
    proposals: [],
    history: [],
    nextCursor: null,
  });
  assert.ok(stalePage);
  assert.equal(mergeOffersPages([page1, stalePage]), null);
});

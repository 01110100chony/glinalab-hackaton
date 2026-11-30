import { expect, test } from "@playwright/test";

const HASH_1 = `0x${"1a".repeat(32)}`;
const HASH_2 = `0x${"2b".repeat(32)}`;
const HASH_3 = `0x${"3c".repeat(32)}`;
const TERMS_HASH = `0x${"4d".repeat(32)}`;
const SELLER = `0x${"11".repeat(20)}`;
const BUYER = `0x${"22".repeat(20)}`;

function makeMarketSnapshot(settled = false) {
  return {
    schemaVersion: "1",
    origin: "eth_call",
    chainId: "31337",
    snapshot: {
      blockNumber: settled ? "125" : "120",
      blockHash: HASH_1,
      blockTimestamp: "1796016000",
      manifestHash: HASH_2,
    },
    policyRef: { configHash: HASH_3, activationEpoch: "1" },
    balances: {
      seller: {
        EURf: { balanceAtoms: settled ? "100000000" : "150000000", allowanceAtoms: "50000000" },
        USDf: { balanceAtoms: settled ? "253707500" : "200000000", allowanceAtoms: "0" },
      },
      buyer: {
        EURf: { balanceAtoms: settled ? "60000000" : "10000000", allowanceAtoms: "0" },
        USDf: { balanceAtoms: settled ? "445207500" : "500000000", allowanceAtoms: "100000000" },
      },
    },
  };
}

test.describe("LapLlace · Mercado secundário U11 (transporte HTTP interceptado)", () => {
  test("exibe indisponibilidade honesta em 503 sem inventar ofertas ou cotações", async ({ page }) => {
    await page.route("**/api/offers*", (route) =>
      route.fulfill({ status: 503, json: { code: "SNAPSHOT_UNAVAILABLE", message: "Snapshot de mercado indisponível." } }),
    );

    await page.goto("/mercado");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mercado.");
    await expect(page.getByTestId("market-unavailable")).toBeVisible();
    await expect(page.getByTestId("market-unavailable")).toContainText("Nenhuma oferta, cotação ou liquidação fictícia");
  });

  test("pagina /api/offers por cursor, exibe decomposição econômica do servidor e reconcilia UNKNOWN após refresh", async ({
    page,
  }) => {
    let settled = false;
    let submitCount = 0;

    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();

      if (url.pathname === "/api/offers") {
        const cursor = url.searchParams.get("cursor");
        const base = makeMarketSnapshot(settled);
        const offer = {
          id: "1",
          state: settled ? "SETTLED" : "OPEN",
          data: { id: "1", seller: SELLER, baseAmountAtoms: "50000000", expiresAt: "1796102400" },
        };
        const proposal = {
          id: "7",
          offerId: "1",
          state: settled ? "SETTLED" : "LIVE",
          data: {
            id: "7",
            offerId: "1",
            buyer: BUYER,
            bidRateMicros: "1085000",
            expiresAt: "1796102400",
            terms: {
              grossQuoteAtoms: "54250000",
              spreadAtoms: "542500",
              penaltyAtoms: "0",
              sellerNetAtoms: "53707500",
              totalBuyerAtoms: "54792500",
              termsHash: TERMS_HASH,
            },
          },
        };

        if (!cursor) {
          await route.fulfill({
            json: {
              ...base,
              offers: [offer],
              proposals: [],
              history: [
                { event: "OfferCreated", details: { offerId: "1" }, blockNumber: "118", blockHash: HASH_1, txHash: HASH_2, logIndex: "0" },
              ],
              nextCursor: "cursor-p2",
            },
          });
          return;
        }

        await route.fulfill({
          json: {
            ...base,
            offers: [offer],
            proposals: [proposal],
            history: [
              { event: "OfferCreated", details: { offerId: "1" }, blockNumber: "118", blockHash: HASH_1, txHash: HASH_2, logIndex: "0" },
              { event: "ProposalCreated", details: { offerId: "1", proposalId: "7" }, blockNumber: "119", blockHash: HASH_1, txHash: HASH_3, logIndex: "1" },
            ],
            nextCursor: null,
          },
        });
        return;
      }

      if (url.pathname === "/api/preflight" && method === "POST") {
        await route.fulfill({
          json: {
            schemaVersion: "1",
            requestId: "mkt-pre-1",
            action: "ACCEPT_PROPOSAL",
            origin: "eth_call",
            chainId: "31337",
            snapshot: makeMarketSnapshot(false).snapshot,
            policyRef: makeMarketSnapshot(false).policyRef,
            administrativeResult: { allowed: true, code: null },
          },
        });
        return;
      }

      if (url.pathname === "/api/demo-actions" && method === "POST") {
        submitCount += 1;
        await route.fulfill({
          status: 202,
          json: {
            code: "TX_STATUS_UNKNOWN",
            requestId: "mkt-act-1",
            details: { status: "UNKNOWN", txHash: HASH_2 },
          },
        });
        return;
      }

      if (url.pathname === `/api/transactions/${HASH_2}`) {
        settled = true;
        await route.fulfill({
          json: {
            txHash: HASH_2,
            status: "MINED_SUCCESS",
            receipt: { origin: "receipt", status: "success", blockNumber: "125", blockHash: HASH_3 },
          },
        });
        return;
      }

      await route.abort();
    });

    await page.goto("/mercado");

    await expect(page.getByTestId("market-offer-1")).toContainText("50,00 EURf");
    await expect(page.getByTestId("market-proposal-7")).toContainText("1,085000 USDf / EURf");
    await expect(page.getByTestId("market-proposal-7")).toContainText("54,250000 USDf");
    await expect(page.getByTestId("market-proposal-7")).toContainText("53,707500 USDf");
    await expect(page.getByTestId("market-proposal-7")).toContainText("54,792500 USDf");

    // Aceitar proposta -> preflight -> modal de revisão explícita -> 202 UNKNOWN
    await page.getByTestId("accept-proposal-7").click();
    const dialog = page.getByTestId("confirm-transfer-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByTestId("confirm-submit-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Confirmação pendente.");
    expect(submitCount).toBe(1);

    // Refresh preserva tentativa UNKNOWN sem reenviar
    await page.reload();
    await expect(page.getByTestId("market-reconcile-btn")).toBeVisible();
    await page.getByTestId("market-reconcile-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Operação confirmada.");
    await expect(page.getByTestId("market-offer-1")).toContainText("Liquidada");
    expect(submitCount).toBe(1);
  });
});

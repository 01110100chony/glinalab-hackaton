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
  test("retoma o papel do lease e consulta a proposta com o prazo autorizado", async ({ page }) => {
    const book = makeMarketSnapshot(false);
    const proposalDeadline = "1796019197";
    await page.route("**/api/offers", (route) => route.fulfill({
      json: {
        ...book,
        offers: [{ id: "2", state: "OPEN", data: { seller: SELLER, baseAmountAtoms: "30000000", expiresAt: "1796102400" } }],
        proposals: [], history: [], nextCursor: null,
        session: { role: "buyer", rehearsal: { state: "open", proposalRequestedExpiresAt: proposalDeadline } },
      },
    }));
    await page.route("**/api/preflight", (route) => {
      expect(route.request().postDataJSON()).toEqual({
        action: "CREATE_PROPOSAL",
        args: { offerId: "2", bidRateMicros: "1078000", requestedExpiresAt: proposalDeadline, expectedPolicy: book.policyRef },
      });
      return route.fulfill({ json: {
        schemaVersion: "1", requestId: "buyer-pre", action: "CREATE_PROPOSAL", origin: "eth_call",
        chainId: book.chainId, snapshot: book.snapshot, policyRef: book.policyRef,
        administrativeResult: { allowed: true, code: null },
      } });
    });
    await page.goto("/mercado");
    await page.reload();
    await expect(page.getByTestId("market-role-seller")).toBeDisabled();
    await expect(page.getByTestId("market-admission-active")).toContainText("Comprador");
    await page.getByLabel("Cotação proposta").fill("1,078000");
    await page.getByTestId("market-create-proposal-btn").click();
    await expect(page.getByTestId("confirm-transfer-dialog")).toBeVisible();
  });

  test("exibe indisponibilidade honesta em 503 sem inventar ofertas ou cotações", async ({ page }) => {
    let configured = false;
    let admissionRequests = 0;
    await page.route("**/api/offers*", (route) => configured
      ? route.fulfill({ status: 401, json: { code: "NOT_AUTHORIZED" } })
      : route.fulfill({ status: 503, json: { code: "SNAPSHOT_UNAVAILABLE", message: "Snapshot de mercado indisponível." } }));
    await page.route("**/api/market-sessions", (route) => {
      admissionRequests += 1;
      return route.fulfill({ status: 503, json: { code: "SNAPSHOT_UNAVAILABLE" } });
    });

    await page.goto("/mercado");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mercado.");
    await expect(page.getByTestId("market-unavailable")).toBeVisible();
    await expect(page.getByTestId("market-unavailable")).toContainText("Nenhuma oferta, cotação ou liquidação fictícia");
    const label = page.getByTestId("market-admission-label");
    const seller = page.getByTestId("market-admit-seller");
    const buyer = page.getByTestId("market-admit-buyer");
    await expect(label).toHaveText("Admissão indisponível");
    await expect(seller).toBeDisabled();
    await expect(buyer).toBeDisabled();
    expect(admissionRequests).toBe(0);

    configured = true;
    await page.getByTestId("market-retry-btn").click();
    await expect(label).toHaveText("Escolha um papel");
    await expect(seller).toBeEnabled();
    await expect(buyer).toBeEnabled();
    await seller.click();
    await expect(label).toHaveText("Admissão indisponível");
    await expect(seller).toBeDisabled();
    expect(admissionRequests).toBe(1);
  });

  test("recupera o papel após um 503 transitório na primeira leitura do livro", async ({ page }) => {
    let bookReads = 0;
    let admissionRequests = 0;
    await page.route("**/api/offers", (route) => {
      bookReads += 1;
      if (bookReads === 1) {
        return route.fulfill({ status: 503, json: { code: "SNAPSHOT_UNAVAILABLE" } });
      }
      return route.fulfill({ json: {
        ...makeMarketSnapshot(),
        offers: [], proposals: [], history: [], nextCursor: null,
        session: { role: "seller", rehearsal: { state: "open", offerExpiresAt: "1796102400" } },
      } });
    });
    await page.route("**/api/market-sessions", (route) => {
      admissionRequests += 1;
      return route.abort();
    });

    await page.goto("/mercado");
    await expect(page.getByTestId("market-admission-active")).toContainText("Vendedor");
    await expect(page.getByTestId("market-create-offer-btn")).toBeEnabled();
    expect(bookReads).toBe(2);
    expect(admissionRequests).toBe(0);
  });

  test("mostra o papel durante a leitura paginada e espera o livro completo para habilitar ações", async ({ page }) => {
    let finishSecondPage!: () => void;
    const waitForSecondPage = new Promise<void>((resolve) => { finishSecondPage = resolve; });
    const firstPage = {
      ...makeMarketSnapshot(),
      offers: [], proposals: [], history: [],
      session: { role: "seller", rehearsal: { state: "open", offerExpiresAt: "1796102400" } },
    };
    await page.route("**/api/offers*", async (route) => {
      const { searchParams } = new URL(route.request().url());
      if (!searchParams.has("cursor")) {
        await route.fulfill({ json: { ...firstPage, nextCursor: "second-page" } });
        return;
      }
      await waitForSecondPage;
      await route.fulfill({ json: { ...firstPage, nextCursor: null } });
    });

    try {
      await page.goto("/mercado");
      await expect(page.getByTestId("market-admission-active")).toContainText("Vendedor");
      await expect(page.getByText("Carregando livro de ofertas…", { exact: true })).toBeVisible();
      await expect(page.getByTestId("market-create-offer-btn")).toHaveCount(0);
    } finally {
      finishSecondPage();
    }
    await expect(page.getByTestId("market-create-offer-btn")).toBeEnabled();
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
        expect(route.request().headers()["x-lapllace-action-scope"]).toBe("market");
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
    await page.getByTestId("market-history").getByRole("button", { name: "Ver prova" }).first().click();
    await expect(page.getByText("Evento canônico do livro (log)", { exact: true })).toBeVisible();
    expect(submitCount).toBe(1);
  });

  test("mostra o próprio recibo após o lease sem reabrir a negociação", async ({ page }) => {
    await page.addInitScript(({ txHash }) => {
      sessionStorage.setItem("lapllace-u11-market-attempt-v1", JSON.stringify({
        idempotencyKey: "closed-market-lease", actionName: "ACCEPT_PROPOSAL",
        txHash, status: "UNKNOWN", recoverable: false,
      }));
    }, { txHash: HASH_2 });
    let receiptReads = 0;
    let submissions = 0;
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() === "POST") submissions++;
      if (path === "/api/offers") return route.fulfill({ status: 401, json: { code: "NOT_AUTHORIZED" } });
      if (path === `/api/transactions/${HASH_2}`) {
        receiptReads++;
        expect(request.method()).toBe("GET");
        expect(request.headers()["x-lapllace-action-scope"]).toBe("market");
        return route.fulfill({ json: {
          txHash: HASH_2, status: "MINED_SUCCESS",
          receipt: { origin: "receipt", status: "success", blockNumber: "125", blockHash: HASH_3 },
        } });
      }
      return route.fallback();
    });

    await page.goto("/mercado");
    await expect(page.getByTestId("market-unavailable")).toBeVisible();
    await page.getByTestId("market-reconcile-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Operação confirmada.");
    await expect(page.getByText("Recibo canônico no bloco 125.")).toBeVisible();
    await expect(page.getByTestId("market-unavailable")).toBeVisible();
    await expect(page.getByTestId("market-recover-btn")).toHaveCount(0);
    expect(receiptReads).toBe(1);
    expect(submissions).toBe(0);
  });

  test("executa admissão anônima em dois contextos independentes com 409/429, recuperação e isolamento", async ({
    browser,
  }) => {
    let sellerAdmitted = false;
    let sellerChallengeCount = 0;
    let sellerAdmissionAttempts = 0;
    let attemptKey: string | undefined;

    const sellerContext = await browser.newContext();
    const buyerContext = await browser.newContext();
    const sellerPage = await sellerContext.newPage();
    const buyerPage = await buyerContext.newPage();

    await sellerPage.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();

      if (url.pathname === "/api/offers") {
        if (!sellerAdmitted) {
          await route.fulfill({ status: 401, json: { code: "NOT_AUTHORIZED" } });
          return;
        }
        await route.fulfill({
          json: {
            ...makeMarketSnapshot(false),
            offers: [{ id: "2", state: "OPEN", data: { id: "2", seller: SELLER, baseAmountAtoms: "30000000", expiresAt: "1796102400" } }],
            proposals: [],
            history: [],
            nextCursor: null,
          },
        });
        return;
      }
      if (url.pathname === "/api/market-sessions" && method === "GET") {
        sellerChallengeCount += 1;
        await route.fulfill({ status: 204 });
        return;
      }
      if (url.pathname === "/api/market-sessions" && method === "POST") {
        expect(route.request().headers()["x-lapllace-intent"]).toBe("start-transaction");
        sellerAdmissionAttempts += 1;
        if (sellerAdmissionAttempts === 1) {
          await route.abort("connectionreset");
          return;
        }
        sellerAdmitted = true;
        await route.fulfill({ status: 201, json: { role: "seller", expiresAt: "1893456000", source: "real" } });
        return;
      }
      if (url.pathname === "/api/preflight" && method === "POST") {
        const { action } = route.request().postDataJSON() as { action: string };
        await route.fulfill({
          json: {
            schemaVersion: "1",
            requestId: "seller-pre-1",
            action,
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
        if (route.request().postDataJSON().action === "APPROVE_SPEND") {
          await route.fulfill({ json: { requestId: "seller-approve", status: "MINED_SUCCESS", txHash: HASH_3 } });
          return;
        }
        attemptKey = route.request().headers()["idempotency-key"];
        const intent = route.request().headers()["x-lapllace-intent"];
        if (!intent) {
          await route.abort("connectionreset");
          return;
        }
        expect(intent).toBe("recover-action");
        await route.fulfill({
          status: 200,
          json: { requestId: "seller-act-1", status: "MINED_SUCCESS", txHash: HASH_1 },
        });
        return;
      }
      if (url.pathname === "/api/demo-actions" && method === "GET") {
        expect(route.request().headers()["x-lapllace-action-scope"]).toBe("market");
        expect(route.request().headers()["idempotency-key"]).toBe(attemptKey);
        await route.fulfill({ status: 404, json: { code: "NOT_AUTHORIZED" } });
        return;
      }
      await route.abort();
    });

    await buyerPage.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      if (url.pathname === "/api/offers") {
        await route.fulfill({ status: 401, json: { code: "NOT_AUTHORIZED" } });
        return;
      }
      if (url.pathname === "/api/market-sessions" && method === "GET") {
        await route.fulfill({ status: 204 });
        return;
      }
      if (url.pathname === "/api/market-sessions" && method === "POST") {
        const body = route.request().postDataJSON() as { role: string };
        if (body.role === "seller") {
          await route.fulfill({ status: 409, json: { code: "NOT_AUTHORIZED" } });
          return;
        }
        await route.fulfill({ status: 429, json: { code: "SNAPSHOT_UNAVAILABLE" } });
        return;
      }
      await route.abort();
    });

    // Vendedor abre /mercado sem consumir vaga, tenta admissão (falha ambígua) e retoma sem novo GET
    await sellerPage.goto("/mercado");
    expect(sellerChallengeCount).toBe(0);
    await expect(sellerPage.getByTestId("market-admit-seller")).toBeVisible();
    await sellerPage.getByTestId("market-admit-seller").click();
    await expect(sellerPage.getByTestId("market-recover-admission-btn")).toBeVisible();
    expect(sellerChallengeCount).toBe(1);

    await sellerPage.getByTestId("market-recover-admission-btn").click();
    expect(sellerChallengeCount).toBe(1);
    await expect(sellerPage.getByTestId("market-admission-active")).toContainText("Vendedor");
    await expect(sellerPage.getByTestId("market-offer-2")).toBeVisible();

    // Contexto comprador independente observa 409 (papel ocupado) e 429 (quota atingida)
    await buyerPage.goto("/mercado");
    await buyerPage.getByTestId("market-admit-seller").click();
    await expect(buyerPage.getByTestId("market-admission-status")).toContainText("já está ocupado");
    await buyerPage.getByTestId("market-admit-buyer").click();
    await expect(buyerPage.getByTestId("market-admission-status")).toContainText("Quota de admissões atingida");

    // Vendedor cria oferta, sofre falha de rede, verifica via GET scoped=market e retoma explicitamente
    await sellerPage.getByTestId("market-create-offer-btn").click();
    await sellerPage.getByTestId("confirm-submit-btn").click();
    await sellerPage.getByTestId("market-reconcile-btn").click();
    await expect(sellerPage.getByTestId("market-recover-btn")).toBeVisible();
    await sellerPage.getByTestId("market-recover-btn").click();
    await expect(sellerPage.getByTestId("verdict-title")).toHaveText("Operação confirmada.");
    await sellerPage.getByTestId("market-approve-spend-btn").click();
    await sellerPage.getByTestId("confirm-submit-btn").click();
    await expect(sellerPage.getByText(/autorização de gasto.*Confirmação registrada no diário de operações/i)).toBeVisible();
    await expect(sellerPage.getByText(/liquidada atomicamente no livro/)).toHaveCount(0);

    await sellerContext.close();
    await buyerContext.close();
  });
});

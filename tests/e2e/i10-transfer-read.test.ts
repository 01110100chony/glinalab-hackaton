import { expect, test } from "@playwright/test";

const HASH_1 = `0x${"ab".repeat(32)}`;
const HASH_2 = `0x${"cd".repeat(32)}`;
const HASH_3 = `0x${"ef".repeat(32)}`;

function makeTransferRead(overrides: Record<string, unknown> = {}) {
  return {
    origin: "eth_call",
    chainId: "11155111",
    asset: "EURf",
    recipientRole: "approved",
    amountAtoms: "30000000",
    snapshot: { blockNumber: "42", blockHash: HASH_1, manifestHash: HASH_2, blockTimestamp: "1796016000" },
    policyRef: { configHash: HASH_3, activationEpoch: "1", capBps: "2500" },
    materialResult: { allowed: true },
    administrativeResult: { allowed: true },
    ...overrides,
  };
}

test.describe("LapLlace · Fluxo real I10 PublicTransfer (transporte HTTP interceptado)", () => {
  test("a consulta bloqueada leva aos comprovantes G1 e G2 e ao evento do vendedor sem alocar vaga", async ({ page, context }) => {
    const calls: string[] = [];
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      calls.push(route.request().method() + " " + path);
      if (path !== "/api/public/transfer") return route.abort();
      return route.fulfill({ json: makeTransferRead({
        mode: "public-read", recipientRole: "blocked-jurisdiction",
        materialResult: { allowed: false, primaryReason: "JURISDICTION_BLOCKED" },
      }) });
    });
    await page.goto("/?surface=public&view=transfer");
    await page.getByTestId("public-recipient-select").selectOption("blocked-jurisdiction");
    await page.getByTestId("public-consult-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Rota de jurisdição bloqueada.");
    await expect(page.getByTestId("verdict-description")).toContainText("A política vigente não autoriza transferências");
    const rules = page.getByTestId("rules-disclosure");
    await rules.locator("summary").click();
    for (const rule of ["Participantes", "Jurisdição", "Carência", "Concentração"]) {
      await expect(rules).toContainText(rule);
    }
    await page.getByRole("link", { name: "G1 · Comprovante de transferência" }).click();
    await expect(page.getByTestId("compliance-passport")).toHaveAttribute("data-passport", "g1-0712");
    await expect(page.getByRole("link", { name: "Recibo confirmado" })).toHaveAttribute("href", /0xae36dd0c56fa/);
    await page.getByRole("link", { name: "G2 · Liquidação", exact: true }).click();
    await expect(page.getByTestId("compliance-passport")).toHaveAttribute("data-passport", "g2-0712");
    const flow = page.getByRole("region", { name: "Mapa da liquidação" });
    await expect(flow).toContainText("31,6932 + 0,6468 USDf");
    await flow.getByRole("button", { name: "Pagamento ao vendedor" }).click();
    await flow.getByRole("link", { name: "Transfer #13" }).click();
    await expect(page.locator("#passport-log-13")).toBeFocused();
    expect(calls).toEqual(["GET /api/public/transfer"]);
    expect(await context.cookies()).toEqual([]);
  });

  test("montagem, refresh e replay do LapLaceAssembly não disparam chamadas HTTP nem criam cookies", async ({
    page,
    context,
  }) => {
    const apiCalls: string[] = [];
    await page.route("**/api/**", async (route) => {
      apiCalls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
      await route.abort();
    });

    await page.goto("/?surface=public");
    await page.reload();
    await expect(page.getByTestId("editorial-opening")).toBeVisible();
    await page.getByTestId("opening-replay-btn").click();
    await page.keyboard.press("Escape");
    await page.getByTestId("opening-enter-btn").click();

    await page.getByRole("button", { name: "Transferir", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Transferir.");
    await expect(page.getByTestId("public-demo-amount")).toContainText("30,00");
    await expect(page.getByRole("link", { name: "Ver implantação da política" })).toBeVisible();

    await page.getByTestId("replay-workspace-assembly-btn").click();
    await page.keyboard.press("Escape");

    await page.getByTestId("open-editorial-intro-btn").click();
    await expect(page.getByTestId("editorial-opening")).toBeVisible();
    await page.getByTestId("opening-enter-btn").click();

    expect(apiCalls).toEqual([]);
    expect((await context.cookies()).filter((c) => c.name.startsWith("lapllace"))).toEqual([]);
  });

  test("cobre leitura permitida, bloqueio de concentração, saldo insuficiente, sessão sintética e erro 503", async ({
    page,
  }) => {
    let mode: "allowed" | "concentration" | "balance" | "unavailable" = "allowed";
    let sessionSource: "synthetic" | "real" = "synthetic";

    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/public/transfer") {
        if (mode === "unavailable") {
          await route.fulfill({ status: 503, json: { code: "RPC_UNAVAILABLE" } });
          return;
        }
        if (mode === "concentration") {
          await route.fulfill({
            json: makeTransferRead({
              mode: "public-read",
              recipientRole: "concentration-target",
              supplyAtoms: "1000000000",
              recipient: { groupId: "G-05", groupBalanceAtoms: "230000000" },
              materialResult: {
                allowed: false,
                primaryReason: "CONCENTRATION_LIMIT",
                maxIncomingAtoms: "20000000",
              },
            }),
          });
          return;
        }
        if (mode === "balance") {
          await route.fulfill({
            json: makeTransferRead({
              mode: "public-read",
              materialResult: { allowed: false, primaryReason: "BALANCE_TOO_LOW" },
            }),
          });
          return;
        }
        await route.fulfill({
          json: makeTransferRead({
            mode: "public-read",
            supplyAtoms: "1000000000",
            sender: { groupId: "G-01", balanceAtoms: "150000000" },
            recipient: { groupId: "G-02", groupBalanceAtoms: "150000000" },
          }),
        });
        return;
      }

      if (url.pathname === "/api/demo-sessions" && route.request().method() === "GET") {
        await route.fulfill({ status: 204 });
        return;
      }
      if (url.pathname === "/api/demo-sessions" && route.request().method() === "POST") {
        await route.fulfill({
          status: 201,
          json: { source: sessionSource, scenario: "transfer", expiresAt: "9999999999" },
        });
        return;
      }
      await route.abort();
    });

    await page.goto("/?surface=public&view=transfer");

    // 1. Consulta pública permitida
    await page.getByTestId("public-consult-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Dentro das regras.");
    await expect(page.getByTestId("concentration-summary")).toContainText("15% → 18%");
    await page.getByTestId("open-evidence-btn").click();
    await expect(page.getByTestId("evidence-drawer")).toContainText(HASH_3);
    await page.getByTestId("close-evidence-btn").click();

    // 2. Bloqueio de concentração com maxIncomingAtoms real
    mode = "concentration";
    await page.getByTestId("public-recipient-select").selectOption("concentration-target");
    await expect(page.getByTestId("verdict-title")).toHaveText("Verifique novamente.");
    await page.getByTestId("public-consult-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Limite do grupo excedido.");
    await expect(page.getByTestId("verdict-description")).toContainText("20,00 EURf");

    // 3. Saldo insuficiente
    mode = "balance";
    await page.getByTestId("public-recipient-select").selectOption("approved");
    await page.getByTestId("public-consult-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Saldo insuficiente.");

    // 4. Serviço indisponível 503
    mode = "unavailable";
    await page.getByTestId("public-consult-btn").click();
    await expect(page.getByTestId("rule-verdict")).toHaveAttribute("data-verdict-kind", "unavailable");
    await expect(page.getByTestId("verdict-title")).toHaveText("Consulta pública indisponível.");

    // 5. Sessão synthetic rejeitada (nunca habilita envio)
    sessionSource = "synthetic";
    await page.getByTestId("start-session-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Sessão real indisponível.");
    await expect(page.getByRole("button", { name: /Confirmar envio/ })).toHaveCount(0);
  });

  test("cobre 422, 202 UNKNOWN sem hash, refresh sem duplicar POST, 404 preservando chave e recibo terminal", async ({
    page,
  }) => {
    let postActionCount = 0;
    let capturedKey: string | undefined;
    let actionPhase: "deny-422" | "unknown-202" = "deny-422";
    let receiptPhase: "404" | "pending-hash" | "mined" = "404";

    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();

      if (url.pathname === "/api/demo-sessions" && method === "GET") {
        await route.fulfill({ status: 204 });
        return;
      }
      if (url.pathname === "/api/demo-sessions" && method === "POST") {
        await route.fulfill({ status: 201, json: { source: "real", scenario: "transfer" } });
        return;
      }
      if (url.pathname === "/api/preflight") {
        await route.fulfill({ json: makeTransferRead({ requestId: "lease-req-1" }) });
        return;
      }
      if (url.pathname === "/api/demo-actions" && method === "POST") {
        postActionCount += 1;
        capturedKey = route.request().headers()["idempotency-key"];
        if (actionPhase === "deny-422") {
          await route.fulfill({ status: 422, json: { code: "POLICY_CHANGED" } });
          return;
        }
        await route.fulfill({
          status: 202,
          json: { code: "TX_STATUS_UNKNOWN", requestId: "act-1", details: { status: "UNKNOWN" } },
        });
        return;
      }
      if (url.pathname === "/api/demo-actions" && method === "GET") {
        expect(route.request().headers()["idempotency-key"]).toBe(capturedKey);
        expect(route.request().headers()["x-lapllace-action-scope"]).toBe("transfer");
        if (receiptPhase === "404") {
          await route.fulfill({ status: 404, json: { code: "NOT_AUTHORIZED" } });
          return;
        }
        if (receiptPhase === "pending-hash") {
          await route.fulfill({ json: { txHash: HASH_1, status: "UNKNOWN", receipt: null } });
          return;
        }
        await route.fulfill({
          json: {
            txHash: HASH_1,
            status: "MINED_SUCCESS",
            receipt: { origin: "receipt", status: "success", blockNumber: "55", blockHash: HASH_2 },
          },
        });
        return;
      }
      if (url.pathname === `/api/transactions/${HASH_1}`) {
        expect(route.request().headers()["x-lapllace-action-scope"]).toBe("transfer");
        await route.fulfill({
          json: {
            txHash: HASH_1,
            status: "MINED_SUCCESS",
            receipt: { origin: "receipt", status: "success", blockNumber: "55", blockHash: HASH_2 },
          },
        });
        return;
      }
      await route.abort();
    });

    await page.goto("/?surface=public&view=transfer");
    await page.getByTestId("start-session-btn").click();
    await expect(page.getByTestId("public-confirm-send-btn")).toBeVisible();

    // 1. 422 limpa tentativa e pede nova consulta
    await page.getByTestId("public-confirm-send-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Operação negada na revalidação.");
    expect(postActionCount).toBe(1);

    // 2. Nova consulta -> envio 202 UNKNOWN sem hash
    actionPhase = "unknown-202";
    await page.getByTestId("public-consult-btn").click();
    await page.getByTestId("public-confirm-send-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Confirmação pendente.");
    expect(postActionCount).toBe(2);

    // 3. Refresh preserva tentativa sem exibir Confirmar envio nem repetir POST
    await page.reload();
    await expect(page.getByRole("button", { name: /Confirmar envio/ })).toHaveCount(0);
    await expect(page.getByTestId("public-check-receipt-btn")).toBeVisible();

    // 4. 404 isolado preserva tentativa e chave
    await page.getByTestId("public-check-receipt-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Recibo indisponível.");
    await expect(page.getByTestId("public-check-receipt-btn")).toBeVisible();

    // 5. Descoberta do hash -> consulta /api/transactions/:hash -> recibo terminal confirmado
    receiptPhase = "pending-hash";
    await page.getByTestId("public-check-receipt-btn").click();
    await expect(page.getByRole("link", { name: "Ver tentativa na Sepolia" })).toBeVisible();

    receiptPhase = "mined";
    await page.getByTestId("public-check-receipt-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Transferência confirmada.");
    await expect(page.getByRole("status").first()).toContainText("transferência confirmada");
    expect(postActionCount).toBe(2);
  });

  test("retoma tentativa CREATED ou 404 sem hash com X-Lapllace-Intent recover-action e mesma chave", async ({
    page,
  }) => {
    let postKey: string | undefined;
    let recoveredWithIntent = false;
    let getPhase: "created-no-hash" | "mined" = "created-no-hash";

    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();

      if (url.pathname === "/api/demo-sessions" && method === "GET") {
        await route.fulfill({ status: 204 });
        return;
      }
      if (url.pathname === "/api/demo-sessions" && method === "POST") {
        await route.fulfill({ status: 201, json: { source: "real", scenario: "transfer" } });
        return;
      }
      if (url.pathname === "/api/preflight") {
        await route.fulfill({ json: makeTransferRead({ requestId: "lease-req-rec" }) });
        return;
      }
      if (url.pathname === "/api/demo-actions" && method === "POST") {
        const key = route.request().headers()["idempotency-key"];
        const intent = route.request().headers()["x-lapllace-intent"];
        const body = route.request().postDataJSON() as { action: string; args: { amountAtoms: string } };
        expect(body.action).toBe("TRANSFER");
        expect(body.args.amountAtoms).toBe("30000000");

        if (!intent) {
          postKey = key;
          await route.abort("connectionreset");
          return;
        }

        expect(intent).toBe("recover-action");
        expect(key).toBe(postKey);
        recoveredWithIntent = true;
        getPhase = "mined";
        await route.fulfill({
          status: 202,
          json: { requestId: "act-rec-1", status: "BROADCAST", txHash: HASH_1 },
        });
        return;
      }
      if (url.pathname === "/api/demo-actions" && method === "GET") {
        expect(route.request().headers()["idempotency-key"]).toBe(postKey);
        expect(route.request().headers()["x-lapllace-action-scope"]).toBe("transfer");
        if (getPhase === "created-no-hash") {
          await route.fulfill({ json: { requestId: "act-rec-1", status: "CREATED", receipt: null } });
          return;
        }
      }
      if (url.pathname === `/api/transactions/${HASH_1}`) {
        expect(route.request().headers()["x-lapllace-action-scope"]).toBe("transfer");
        await route.fulfill({
          json: {
            txHash: HASH_1,
            status: "MINED_SUCCESS",
            receipt: { origin: "receipt", status: "success", blockNumber: "77", blockHash: HASH_2 },
          },
        });
        return;
      }
      await route.abort();
    });

    await page.goto("/?surface=public&view=transfer");
    await page.getByTestId("start-session-btn").click();
    await page.getByTestId("public-confirm-send-btn").click();

    // Antes de consultar via GET, não exibe retomada
    await expect(page.getByTestId("public-recover-action-btn")).toHaveCount(0);

    // GET retorna CREATED sem hash -> libera botão explícito de retomada
    await page.getByTestId("public-check-receipt-btn").click();
    await expect(page.getByTestId("public-recover-action-btn")).toBeVisible();

    await page.getByTestId("public-recover-action-btn").click();
    expect(recoveredWithIntent).toBe(true);
    await expect(page.getByTestId("public-recover-action-btn")).toHaveCount(0);

    await page.getByTestId("public-check-receipt-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Transferência confirmada.");
  });
});

import { expect, test } from "@playwright/test";

test.describe("LapLlace · Jornada de transferência permissionada", () => {
  test("exibe ação principal na primeira dobra em 1440x900 sem jargão de backlog e executa transferência com evidências", async ({
    page,
    context,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    const res = await page.goto("/");
    expect(res?.status()).toBe(200);
    expect(await context.cookies()).toHaveLength(0);

    await expect(page.getByTestId("env-indicator")).toContainText("Simulação local · Ativos fictícios");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Transferências");
    await expect(page.getByTestId("balance-eur")).toContainText("150,000000 EURf");
    await expect(page.getByTestId("balance-usd")).toContainText("320,000000 USDf");
    await expect(page.getByTestId("policy-inspector")).toContainText("Operação permitida");

    const mainText = await page.getByRole("main").innerText();
    for (const token of ["U10", "U11", "S01", "P11", "G3", "I10"]) {
      expect(mainText).not.toContain(token);
    }

    const primaryBtn = page.getByRole("button", { name: "Revisar e transferir" });
    const btnBox = await primaryBtn.boundingBox();
    expect(btnBox).not.toBeNull();
    expect(btnBox!.y + btnBox!.height).toBeLessThanOrEqual(900);

    const inspectorBox = await page.getByTestId("policy-inspector").boundingBox();
    expect(inspectorBox).not.toBeNull();
    expect(inspectorBox!.y).toBeLessThan(700);

    await primaryBtn.click();
    const confirmDialog = page.locator("dialog[open]");
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText("30000000");

    await confirmDialog.getByRole("button", { name: "Confirmar transferência" }).click();
    await expect(confirmDialog).toHaveCount(0);

    await expect(page.getByTestId("balance-eur")).toContainText("120,000000 EURf");
    await expect(page.getByTestId("execution-outcome")).toContainText("MINED_SUCCESS");
    await expect(page.getByTestId("session-activity-section")).toContainText("Concluída (simulação)");

    await page.getByRole("button", { name: "Inspecionar evidências" }).click();
    const drawer = page.getByTestId("evidence-drawer");
    await expect(drawer).toBeVisible();

    await drawer.getByRole("tab", { name: "Regras e máscara" }).click();
    await expect(drawer).toContainText("failureMask");
    await expect(drawer).toContainText("NONE");

    await drawer.getByRole("tab", { name: "Proveniência" }).click();
    await expect(drawer).toContainText("development-fixture");
    await expect(drawer).toContainText("Indisponível em modo de simulação local");
    await expect(drawer.getByRole("link")).toHaveCount(0);

    await drawer.getByRole("tab", { name: "Payload canônico" }).click();
    await expect(drawer).toContainText('"amountAtoms": "30000000"');

    await drawer.getByRole("button", { name: "Fechar painel de evidências" }).click();
    await expect(drawer).not.toBeVisible();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("demonstra bloqueios acionáveis e corrige concentração exatamente no limite", async ({
    page,
  }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "Não aprovado" }).click();
    await expect(page.getByTestId("block-explanation")).toContainText("PARTY_NOT_APPROVED");
    await expect(page.getByTestId("rule-row-eligibility")).toContainText("Bloqueada");

    await page.getByRole("button", { name: "Jurisdição C" }).click();
    await expect(page.getByTestId("block-explanation")).toContainText("JURISDICTION_BLOCKED");
    await expect(page.getByTestId("rule-row-jurisdiction")).toContainText("Bloqueada");

    await page.getByRole("button", { name: "Concentração (>25%)" }).click();
    await expect(page.getByTestId("block-explanation")).toContainText("CONCENTRATION_LIMIT");
    await expect(page.getByTestId("rule-row-concentration")).toContainText("26,00%");

    await page.getByRole("button", { name: /Ajustar para máximo permitido \(20,000000 EURf\)/ }).click();
    await expect(page.getByTestId("policy-inspector")).toContainText("Operação permitida");
    await expect(page.getByTestId("rule-row-concentration")).toContainText("25,00%");
  });

  test("cobre condições de borda: carência, mudança de política, serviço indisponível, timeout e revert", async ({
    page,
  }) => {
    await page.goto("/");

    await page.getByRole("button", { name: /Simulador de borda e falhas/ }).click();
    const conditionSelect = page.getByLabel("Condição simulada");

    await conditionSelect.selectOption("lockup-active");
    await page.getByRole("button", { name: "Pré-verificar regras" }).click();
    await expect(page.getByTestId("block-explanation")).toContainText("LOCKUP_ACTIVE");
    await expect(page.getByTestId("rule-row-lockup")).toContainText("taxa comercial nunca libera");

    await conditionSelect.selectOption("policy-changed");
    await page.getByRole("button", { name: "Pré-verificar regras" }).click();
    await expect(page.getByTestId("block-explanation")).toContainText("POLICY_CHANGED");

    await conditionSelect.selectOption("rpc-unavailable");
    await page.getByRole("button", { name: "Pré-verificar regras" }).click();
    await expect(page.getByTestId("block-explanation")).toContainText("RPC_UNAVAILABLE");

    await conditionSelect.selectOption("tx-timeout-unknown");
    await page.getByLabel(/Quantidade/).fill("10");
    await page.getByRole("button", { name: "Verificar e revisar envio" }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Confirmar transferência" }).click();

    await expect(page.getByTestId("execution-outcome")).toContainText("TX_STATUS_UNKNOWN");
    await expect(page.getByTestId("balance-eur")).toContainText("150,000000 EURf");

    await page.getByRole("button", { name: "Reconciliar estado (sem reenviar)" }).click();
    await expect(page.getByTestId("execution-outcome")).toContainText("MINED_SUCCESS");
    await expect(page.getByTestId("balance-eur")).toContainText("140,000000 EURf");

    await conditionSelect.selectOption("tx-reverted");
    await page.getByRole("button", { name: "Verificar e revisar envio" }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Confirmar transferência" }).click();
    await expect(page.getByTestId("execution-outcome")).toContainText("MINED_REVERT");
    await expect(page.getByTestId("balance-eur")).toContainText("140,000000 EURf");
  });

  test("oferece páginas distintas para Políticas e Histórico, estado vazio acionável, temas e multi-resolução", async ({
    page,
    context,
  }) => {
    await page.goto("/");

    // Histórico vazio orienta próxima ação e não repete cards de saldo
    await page.getByRole("button", { name: "Histórico" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Histórico operacional");
    await expect(page.getByTestId("balance-eur")).toHaveCount(0);
    await expect(page.getByTestId("activity-empty")).toBeVisible();
    await page.getByRole("button", { name: "Iniciar primeira transferência" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Transferências");

    // Políticas vigentes sem repetir saldos e com parâmetros técnicos recolhíveis
    await page.getByRole("button", { name: "Políticas vigentes" }).click();
    const rulesView = page.getByTestId("active-policy-view");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Políticas vigentes");
    await expect(page.getByTestId("balance-eur")).toHaveCount(0);
    await expect(rulesView).toContainText("Jurisdição C");
    await page.getByRole("button", { name: /Parâmetros técnicos/ }).click();
    await expect(rulesView).toContainText("1632");

    // Seletor de temas discreto em Aparência + persistência sem cookies
    await page.getByRole("button", { name: /Preferências de aparência/ }).click();
    await page.getByRole("button", { name: /Tema Obsidian/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "obsidian-mono");
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "dark");

    await page.getByRole("button", { name: /Preferências de aparência/ }).click();
    await page.getByRole("button", { name: /Tema Alabaster/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "alabaster-mono");
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "light");

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "alabaster-mono");
    expect(await context.cookies()).toHaveLength(0);

    // Zero overflow horizontal em todos os breakpoints previstos
    for (const vp of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(vp);
      const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasHorizontalOverflow).toBe(false);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Abrir navegação" }).click();
    const mobileDrawer = page.locator("dialog[open]");
    await expect(mobileDrawer).toBeVisible();
    await mobileDrawer.getByRole("button", { name: "Transferências" }).click();
    await expect(mobileDrawer).toHaveCount(0);
  });
});

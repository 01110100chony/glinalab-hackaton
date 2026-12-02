import { expect, test } from "@playwright/test";

test.describe("LapLlace · Jornada editorial de transferência (simulação local)", () => {
  test("exibe composição, veredito e ação na primeira dobra em 1366x768 e 1440x900 e conclui envio com evidência", async ({
    page,
    context,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    const res = await page.goto("/");
    expect(res?.status()).toBe(200);
    expect(await context.cookies()).toHaveLength(0);

    // Página inicial abre diretamente na landing 3D interativa
    await expect(page.getByTestId("editorial-opening")).toBeVisible();
    await page.getByTestId("opening-enter-btn").click();
    await page.getByRole("button", { name: "Transferir", exact: true }).click();

    await expect(page.getByTestId("env-indicator")).toContainText("Simulação local · Ativos fictícios");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Transferir.");
    await expect(page.getByTestId("balance-eur")).toContainText("150,00");
    await expect(page.getByTestId("balance-usd")).toContainText("320,00");
    await expect(page.getByTestId("verdict-title")).toHaveText("Dentro das regras.");

    const mainText = await page.getByRole("main").innerText();
    for (const token of ["U10", "U11", "S01", "P11", "G3", "I10", "MINED_SUCCESS"]) {
      expect(mainText).not.toContain(token);
    }

    const reviewBtn = page.getByTestId("review-transfer-btn");
    const btnBox = await reviewBtn.boundingBox();
    expect(btnBox).not.toBeNull();
    expect(btnBox!.y + btnBox!.height).toBeLessThanOrEqual(768);

    const verdictBox = await page.getByTestId("rule-verdict").boundingBox();
    expect(verdictBox).not.toBeNull();
    expect(verdictBox!.y).toBeLessThan(650);

    await reviewBtn.click();
    const confirmDialog = page.getByTestId("confirm-transfer-dialog");
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText("30,000000 EURf");

    await confirmDialog.getByTestId("confirm-submit-btn").click();
    await expect(confirmDialog).not.toBeVisible();

    await expect(page.getByTestId("balance-eur")).toContainText("120,00");
    await expect(page.getByTestId("verdict-title")).toHaveText("Simulação concluída.");

    await page.getByTestId("open-evidence-btn").click();
    const drawer = page.getByTestId("evidence-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText("Resultado da simulação.");
    await expect(drawer).toContainText('"amountAtoms": "30000000"');
    await expect(drawer.getByRole("link")).toHaveCount(0);

    await drawer.getByTestId("close-evidence-btn").click();
    await expect(drawer).not.toBeVisible();
    expect(errors).toEqual([]);
  });

  test("bloqueia concentração, corrige somente o campo sem enviar e preserva 6 casas decimais exatas", async ({
    page,
  }) => {
    await page.goto("/?view=transfer");

    await page.getByTestId("recipient-select").selectOption("concentration-target");
    await expect(page.getByTestId("verdict-title")).toHaveText("Verifique novamente.");

    await page.getByTestId("preflight-submit-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Limite do grupo excedido.");
    await expect(page.getByTestId("concentration-summary")).toContainText("23% → 26%");

    // Botão corretivo altera apenas o campo e invalida a decisão (não submete automaticamente)
    await page.getByTestId("verdict-correction-btn").click();
    await expect(page.getByTestId("amount-input")).toHaveValue("20,00");
    await expect(page.getByTestId("verdict-title")).toHaveText("Verifique novamente.");
    await expect(page.getByTestId("confirm-transfer-dialog")).not.toBeVisible();

    // Nova consulta explícita confirma 25% dentro do teto
    await page.getByTestId("preflight-submit-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Dentro das regras.");
    await expect(page.getByTestId("concentration-summary")).toContainText("23% → 25%");

    // Precisão de 6 casas decimais não é truncada
    await page.getByTestId("amount-input").fill("20,000001");
    await page.getByTestId("preflight-submit-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Limite do grupo excedido.");
    await page.getByTestId("open-evidence-btn").click();
    await expect(page.getByTestId("evidence-drawer")).toContainText("20,000001 EURf");
    await expect(page.getByTestId("evidence-drawer")).toContainText("20000001");
  });

  test("cobre carência, indisponibilidade RPC distinta de regra, UNKNOWN com reconciliação e revert", async ({
    page,
  }) => {
    await page.goto("/?view=transfer");

    await page.getByTestId("edge-simulator-disclosure").locator("summary").click();
    const conditionSelect = page.getByTestId("condition-select");

    await conditionSelect.selectOption("lockup-active");
    await page.getByTestId("preflight-submit-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Carência mínima em vigor.");

    await conditionSelect.selectOption("rpc-unavailable");
    await page.getByTestId("preflight-submit-btn").click();
    await expect(page.getByTestId("rule-verdict")).toHaveAttribute("data-verdict-kind", "unavailable");
    await expect(page.getByTestId("verdict-title")).toHaveText("Consulta indisponível.");

    await conditionSelect.selectOption("tx-timeout-unknown");
    await page.getByTestId("amount-input").fill("10");
    await page.getByTestId("review-transfer-btn").click();
    await page.getByTestId("confirm-submit-btn").click();

    await expect(page.getByTestId("verdict-title")).toHaveText("Confirmação pendente.");
    await expect(page.getByTestId("balance-eur")).toContainText("150,00");

    await page.getByTestId("reconcile-unknown-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Simulação concluída.");
    await expect(page.getByTestId("balance-eur")).toContainText("140,00");

    await conditionSelect.selectOption("tx-reverted");
    await page.getByTestId("review-transfer-btn").click();
    await page.getByTestId("confirm-submit-btn").click();
    await expect(page.getByTestId("verdict-title")).toHaveText("Transferência revertida.");
    await expect(page.getByTestId("balance-eur")).toContainText("140,00");
  });

  test("oferece abertura editorial com LapLaceAssembly, skip/replay, Atividade, Regras, temas e zero overflow", async ({
    page,
    context,
  }) => {
    await page.goto("/");

    const opening = page.getByTestId("editorial-opening");
    await expect(opening).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Regras à vista.");

    // Link do GitHub e aba infográfica de competências do Desafio 09
    await expect(page.getByTestId("landing-github-link")).toHaveAttribute(
      "href",
      "https://github.com/01110100chony/glinalab-hackaton",
    );
    await page.getByTestId("landing-checklist-btn").click();
    const checklistPanel = page.getByTestId("d09-checklist-panel");
    await expect(checklistPanel).toBeVisible();
    const checklistText = await checklistPanel.innerText();
    for (const token of ["U10", "U11", "S01", "P11", "G3", "I10", "MINED_SUCCESS"]) {
      expect(checklistText).not.toContain(token);
    }
    await page.keyboard.press("Escape");
    await expect(checklistPanel).toHaveCount(0);

    // Replay explícito + pular animação por Escape sem afetar cookies nem deixar clip-path residual
    await page.getByTestId("opening-replay-btn").click();
    await expect(page.getByTestId("assembly-skip")).toBeVisible();
    await expect(opening.locator('canvas[data-assembly-phase="assembling"]')).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("assembly-skip")).toHaveCount(0);
    await expect(opening.locator("[data-swarm-hide]")).toHaveCount(0);
    const lingeringClips = await opening.locator("[data-build-layer]").evaluateAll((els) =>
      els.filter((el) => (el as HTMLElement).style.clipPath !== "").length,
    );
    expect(lingeringClips).toBe(0);
    expect(await context.cookies()).toHaveLength(0);

    // Entrar na operação
    await page.getByTestId("opening-enter-btn").click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Entenda o projeto.");

    // Atividade vazia
    await page.getByRole("button", { name: "Atividade" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Atividade.");
    await expect(page.getByTestId("activity-empty")).toContainText("Nenhuma transferência ainda.");
    await page.getByTestId("empty-new-transfer-btn").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Transferir.");

    // Policy Studio com matriz direcional e parâmetros técnicos recolhíveis
    await page.getByRole("button", { name: "Políticas", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Políticas");
    await page.getByTestId("policy-mode-manual").click();
    await expect(page.getByTestId("jurisdiction-matrix")).toContainText("Jurisdição C");
    await page.getByTestId("policy-technical-disclosure").locator("summary").click();
    await expect(page.getByTestId("policy-section")).toContainText("1632");

    // Temas persistentes sem cookies
    await page.getByRole("button", { name: /Preferências de aparência/ }).click();
    await page.getByRole("button", { name: /Tema Alabaster/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "alabaster-mono");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "alabaster-mono");
    expect(await context.cookies()).toHaveLength(0);

    // Sem identificadores internos visíveis em main
    const policyText = await page.getByRole("main").innerText();
    for (const token of ["U10", "U11", "S01", "P11", "G3", "I10", "MINED_SUCCESS"]) {
      expect(policyText).not.toContain(token);
    }

    // Zero overflow horizontal na abertura e na tela operacional em todos os viewports (incluindo 320px)
    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1366, height: 768 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      const introMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(introMetrics.scrollWidth, `intro ${vp.width}x${vp.height}`).toBeLessThanOrEqual(
        introMetrics.innerWidth,
      );
    }

    await page.getByTestId("opening-enter-btn").click();
    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1366, height: 768 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      const transferMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(transferMetrics.scrollWidth, `transfer ${vp.width}x${vp.height}`).toBeLessThanOrEqual(
        transferMetrics.innerWidth,
      );
    }
  });
});

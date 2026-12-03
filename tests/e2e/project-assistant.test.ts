import { expect, test } from "@playwright/test";
import type { PolicyConfigJson } from "@lapllace/contracts-api";
import { readFile } from "node:fs/promises";
import { parseConsultantXml } from "@lapllace/contracts-api/consultant-xml";

const baseline: PolicyConfigJson = {
  formatVersion: "1", pairsMask: "1632",
  eur: { capBps: "2500", lockDurationSeconds: "604800" },
  usd: { capBps: "2500", lockDurationSeconds: "604800" },
};
const reference = {
  origin: "eth_call", chainId: "31337",
  snapshot: {
    blockNumber: "148", blockHash: `0x${"aa".repeat(32)}`,
    blockTimestamp: "1796016000", manifestHash: `0x${"bb".repeat(32)}`,
  },
  policyRef: { configHash: `0x${"cc".repeat(32)}`, activationEpoch: "1" },
};
const analysisId = "11331133-1133-4133-8133-113311331133";

test("the landing presents LapLlace and a direct G2 proof without an application API", async ({ browser, baseURL }) => {
  const visitor = await browser.newContext({
    baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 760 },
  });
  try {
    const page = await visitor.newPage();
    const requests: string[] = [];
    await page.route("**/api/**", (route) => {
      requests.push(route.request().url());
      return route.abort();
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("LapLlace");
    await expect(page.getByText("Mercado permissionado com regras verificáveis.")).toBeVisible();
    const proof = page.getByRole("link", { name: "Conferir Passaporte G2" });
    await expect(proof).toBeVisible();
    await proof.focus();
    await expect(proof).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("compliance-passport")).toHaveAttribute("data-passport", "g2-0712");
    expect(requests).toEqual([]);
  } finally {
    await visitor.close();
  }
});

for (const failure of ["http-error", "no-candidate"] as const) {
  test(`Policy Studio continues locally after AI ${failure}`, async ({ page, context }) => {
    const actions: string[] = [];
    const unexpected: string[] = [];
    const localBaseline = { ...baseline, usd: { ...baseline.usd, capBps: "2200" } };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/api/**", (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() === "POST" && path === "/api/policy-intent") {
        const { action } = request.postDataJSON();
        actions.push(action);
        if (action === "reference") {
          return route.fulfill({ json: { schemaVersion: "1", reference, baseline: localBaseline } });
        }
        if (action === "analyze") {
          if (failure === "http-error") {
            return route.fulfill({ status: 503, json: { code: "SNAPSHOT_UNAVAILABLE" } });
          }
          return route.fulfill({ json: { schemaVersion: "1", reference, intent: {
            version: "1", analysisId, revision: 0, baseline: localBaseline,
            humanReviewRequired: true, stage: "analysis", candidate: null,
            alerts: [{ code: "GENERATION_UNAVAILABLE" }],
          } } });
        }
      }
      unexpected.push(request.method() + " " + path);
      return route.abort();
    });

    await page.goto("/?view=policies");
    await expect(page.getByTestId("policy-technical-disclosure")).toContainText("USDf 22%");
    await page.getByTestId("policy-intent-example-0").click();
    await page.getByTestId("policy-intent-analyze-btn").click();
    const continueLocally = page.getByRole("button", { name: "Continuar sem IA" });
    await expect(continueLocally).toBeVisible();
    await continueLocally.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Parâmetros da candidata" })).toBeFocused();
    await page.getByTestId("policy-preset-mixed").click();
    await expect(page.getByTestId("policy-technical-disclosure")).toContainText("USDf 22%");
    await page.getByRole("button", { name: "Simulação local", exact: true }).click();
    await expect(page.getByTestId("policy-provenance")).toContainText("Cenário local rotulado");
    const smallProposal = page.getByTestId("policy-case-1");
    const largeProposal = page.getByTestId("policy-case-2");
    await expect(smallProposal).toContainText("O consentimento anterior perderia a validade.");
    await expect(smallProposal).not.toContainText("Margem do grupo destinatário");
    await expect(largeProposal).toContainText("Limite de concentração do grupo destinatário excedido");
    await expect(largeProposal).toContainText("Margem do grupo destinatário · 10,00 EURf");
    await expect(largeProposal.getByText("64", { exact: true })).toBeHidden();
    await page.getByRole("button", { name: "Switch to English" }).click();
    await expect(largeProposal).toContainText("Receiving group concentration limit exceeded");
    await expect(largeProposal).toContainText("Receiving group headroom · 10.00 EURf");
    await largeProposal.getByText("Evaluator details", { exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(largeProposal.getByText("64", { exact: true })).toBeVisible();
    if (failure === "http-error") {
      await page.getByTestId("jurisdiction-matrix").getByRole("button", { name: "Allow B to A" }).click();
      await page.getByTestId("policy-load-g3-local").click();
      await expect(smallProposal).toContainText("Blocked movement 2 · 5.39 USDf · Buyer → Seller");
      await expect(smallProposal).not.toContainText("Receiving group headroom");
      await expect(largeProposal).toContainText("Blocked movement 1 · 30.00 EURf · Seller → Buyer");
      await expect(largeProposal).toContainText("Receiving group headroom · 10.00 EURf");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(actions.filter((action) => action !== "reference")).toEqual(["analyze"]);
    expect(unexpected).toEqual([]);
    expect((await context.cookies()).map(({ name }) => name)).toEqual(["lapllace-language"]);
  });
}

test("the three-step D09 walkthrough works in a fresh context without admission or sending", async ({ page, context }, testInfo) => {
  const policyActions: string[] = [];
  const transferReads: string[] = [];
  const unexpected: string[] = [];
  const exactPrompt = "Para EURf, proponha limitar a concentração total de cada grupo a 10%, sem modificar as demais regras.";
  const candidate = { ...baseline, eur: { ...baseline.eur, capBps: "1000" } };
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "GET" && url.pathname === "/api/public/transfer") {
      transferReads.push(url.searchParams.get("recipientRole") ?? "");
      return route.fulfill({ json: {
        mode: "public-read", ...reference, chainId: "11155111", asset: "EURf",
        recipientRole: "blocked-jurisdiction", amountAtoms: "30000000",
        materialResult: { allowed: false, primaryReason: "JURISDICTION_BLOCKED" },
        administrativeResult: { allowed: true },
      } });
    }
    if (request.method() === "GET" && url.pathname === "/api/offers") {
      return route.fulfill({ status: 401, json: { code: "NOT_AUTHORIZED" } });
    }
    if (request.method() === "POST" && url.pathname === "/api/policy-intent") {
      const body = request.postDataJSON();
      policyActions.push(body.action);
      expect(request.headers().authorization).toBeUndefined();
      if (body.action === "reference") {
        return route.fulfill({ json: { schemaVersion: "1", reference, baseline } });
      }
      if (body.action === "analyze" || body.action === "review") {
        const reviewed = body.action === "review";
        if (reviewed) {
          expect(body.candidateConfig).toEqual(candidate);
        } else {
          expect(body.text).toBe(exactPrompt);
        }
        return route.fulfill({ json: { schemaVersion: "1", reference, intent: {
          version: "1", analysisId, revision: reviewed ? 1 : 0, baseline, humanReviewRequired: true,
          stage: reviewed ? "reviewed" : "analysis",
          candidate: { config: candidate, source: "suggested", fingerprint: "synthetic-fingerprint", diff: [], directions: [] },
          generation: { status: "needs_review", provenance: {
            provider: "azure-openai-policy-draft", requested_model: "gpt-6-luna",
            returned_model: null, source_mode: "replay", latency_ms: 0,
          } }, alerts: [],
        } } });
      }
    }
    unexpected.push(request.method() + " " + url.pathname);
    return route.abort();
  });

  await page.goto("/");
  const guide = page.getByRole("navigation", { name: "Roteiro da banca em três passos" });
  await expect(guide.getByRole("link")).toHaveText([
    "1. Transferir · ver o bloqueio", "2. Mercado · conferir a liquidação", "3. Políticas · testar uma mudança",
  ]);
  await guide.getByRole("link", { name: /^1\./ }).focus();
  await expect(guide.getByRole("link", { name: /^1\./ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("public-recipient-select")).toHaveValue("blocked-jurisdiction");
  await expect(page.getByText(/Consultar não envia uma transação nem consome vaga/)).toBeVisible();
  expect(transferReads).toEqual([]);
  await page.getByTestId("public-consult-btn").click();
  await expect(page.getByTestId("verdict-title")).toHaveText("Rota de jurisdição bloqueada.");
  await expect(page.getByText("Escolha um destinatário em jurisdição permitida (A ou B).", { exact: false })).toBeVisible();

  await page.goto("/");
  await guide.getByRole("link", { name: /^2\./ }).click();
  await page.getByRole("link", { name: "Inspecionar a liquidação do lote 0712" }).click();
  const flow = page.getByRole("region", { name: "Mapa da liquidação" });
  await expect(flow.getByText("32,34 USDf", { exact: true })).toBeVisible();
  await flow.getByRole("link", { name: /31,6932 USDf.*Transfer #13/ }).click();
  await expect(page.locator("#passport-log-13")).toBeFocused();
  await expect(page.locator("#passport-log-13")).toContainText("31693200 atoms · USDf");
  const receipt = page.getByRole("link", { name: "Recibo confirmado", exact: true });
  const receiptHref = await receipt.getAttribute("href");
  await expect(receipt).toHaveAttribute("href", /0x63a04c30e41adee/);
  await page.getByRole("tab", { name: "Política", exact: true }).click();
  const historicPolicy = page.getByRole("tabpanel", { name: "Política", exact: true });
  await expect(historicPolicy).toContainText("Época da política");
  const policyText = await historicPolicy.innerText();

  await page.goto("/");
  await guide.getByRole("link", { name: /^3\./ }).click();
  await expect(page).toHaveURL(/view=policies&fromPassport=g2-0712/);
  const studyContext = page.getByTestId("passport-study-context");
  await expect(studyContext).toContainText("sem publicação");
  await expect(studyContext).toContainText("conserva sua política original");
  await studyContext.getByRole("button", { name: "Usar sugestão de teto de 10%" }).click();
  await expect(page.getByTestId("policy-intent-input")).toHaveValue(exactPrompt);
  await page.getByTestId("policy-intent-analyze-btn").click();
  const proposal = page.getByRole("article", { name: "Candidata de política" });
  await expect(proposal).toContainText("25%");
  await expect(proposal).toContainText("10%");
  await proposal.getByRole("button", { name: "Revisar proposta", exact: true }).click();
  await page.getByRole("button", { name: "Confirmar revisão" }).click();
  await proposal.getByRole("button", { name: "Simulação local", exact: true }).click();
  await expect(page.getByTestId("policy-provenance")).toContainText("Cenário local rotulado");
  await expect(page.getByTestId("policy-case-2")).toContainText("30,00 EURf");
  await expect(page.getByTestId("policy-case-2")).toContainText("Bloqueada");
  await studyContext.getByRole("link", { name: "Voltar ao passaporte" }).click();
  await expect(receipt).toHaveAttribute("href", receiptHref ?? "");
  await page.getByRole("tab", { name: "Política", exact: true }).click();
  expect(await historicPolicy.innerText()).toBe(policyText);
  expect(transferReads).toEqual(["blocked-jurisdiction"]);
  expect(policyActions.filter((action) => action !== "reference")).toEqual(["analyze", "review"]);
  expect(unexpected).toEqual([]);
  expect(await context.cookies()).toEqual([]);

  for (const { width, height, english } of [
    { width: 1440, height: 900, english: false },
    { width: 390, height: 844, english: false },
    { width: 320, height: 740, english: true },
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    if (english) {
      await page.getByRole("button", { name: /Preferências de aparência/ }).click();
      await page.getByRole("button", { name: /Tema Alabaster/ }).click();
      await page.getByRole("button", { name: "Switch to English" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "alabaster-mono");
      await expect(page.getByRole("navigation", { name: "Three-step jury walkthrough" }).getByRole("link")).toHaveText([
        "1. Transfer · inspect a block", "2. Market · verify settlement", "3. Policies · try a change",
      ]);
    } else {
      await expect(guide.getByRole("link")).toHaveCount(3);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const menu = page.getByTestId("landing-menu-btn");
    const menuBounds = await menu.boundingBox();
    expect(menuBounds?.x).toBeGreaterThanOrEqual(0);
    expect((menuBounds?.x ?? 0) + (menuBounds?.width ?? width + 1)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`landing-${width}.png`), animations: "disabled" });
  }
});

test("Início explica com fontes e continua a mesma candidata até a revisão e a simulação", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  const operations: string[] = [];
  let candidate: PolicyConfigJson = { ...baseline, eur: { ...baseline.eur, capBps: "1000" } };
  let revision = 0;
  await page.route("**/api/policy-intent", async (route) => {
    const request = route.request();
    expect(request.headers().authorization).toBeUndefined();
    expect(request.headers()["x-lapllace-intent"]).toBe("policy-advisory");
    const body = request.postDataJSON();
    if (body.action === "reference") {
      await route.fulfill({ json: { schemaVersion: "1", reference, baseline } });
      return;
    }
    operations.push(body.action);
    if (body.action === "analyze") expect(body.text).toBe(juryRequest);
    if (body.action === "review") {
      expect(body.analysisId).toBe(analysisId);
      expect(body.revision).toBe(revision);
      revision++;
      candidate = body.candidateConfig;
    }
    if (body.action === "compare") {
      expect(body.analysisId).toBe(analysisId);
      expect(body.revision).toBe(revision);
      await route.fulfill({ status: 503, json: { code: "SNAPSHOT_UNAVAILABLE", message: "Comparação on-chain indisponível." } });
      return;
    }
    await route.fulfill({ json: { schemaVersion: "1", reference, intent: {
      version: "1", analysisId, revision, baseline, humanReviewRequired: true, stage: revision ? "reviewed" : "analysis",
      candidate: { config: candidate, source: "suggested", fingerprint: "synthetic-fingerprint", diff: [], directions: [] },
      generation: { status: "needs_review", provenance: { provider: "azure-openai-policy-draft",
        requested_model: "gpt-6-luna", returned_model: null, source_mode: "replay", latency_ms: 0 } }, alerts: [],
    } } });
  });

  const juryRequest = "Para EURf, proponha limitar a concentração total de cada grupo a 10%, sem modificar as demais regras.";
  await page.goto("/");
  await page.getByTestId("opening-enter-btn").click();
  await expect(page.getByRole("button", { name: "Início", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Experimente uma regra.");
  await expect(page.getByText("Um mercado permissionado de ativos fictícios", { exact: false })).toBeVisible();
  const input = page.getByRole("textbox", { name: "Mensagem para o assistente" });
  const question = "Explique o projeto em 30 segundos";
  await page.getByRole("button", { name: question }).click();
  await expect(input).toHaveValue(question);
  await expect(page.getByRole("region", { name: "Mensagens da conversa" })).toHaveCount(0);
  await input.press("Shift+Enter");
  await expect(input).toHaveValue(question + "\n");
  await input.press("Enter");
  const thread = page.getByRole("region", { name: "Mensagens da conversa" });
  await expect(thread).toContainText("O LapLlace é um mercado permissionado");
  await expect(thread.getByTestId("consultant-audit-record").filter({ hasText: "Resposta · Concluído" })).toHaveCount(1);
  const citation = thread.locator("summary").filter({ hasText: "Guia do projeto" });
  await citation.click();
  const link = thread.getByRole("link", { name: "Abrir documento original" });
  await expect(link).toHaveAttribute("href", /github\.com\/01110100chony\/glinalab-hackaton\/blob\/[a-f0-9]{40}\/README\.md#L\d+/);
  await citation.click();

  await input.fill("Reduza a concentração");
  await input.press("Enter");
  await expect(thread).toContainText("Qual ativo e qual deve ser o novo teto");
  expect(operations).toEqual([]);
  await input.fill(juryRequest);
  await input.press("Enter");
  await expect(thread.getByRole("article", { name: "Candidata de política" })).toContainText("Cada grupo poderá concentrar até 10%");
  await thread.getByRole("button", { name: "Revisar proposta", exact: true }).click();
  await page.getByTestId("policy-eur-cap-slider").fill("12");
  await page.getByRole("button", { name: "Confirmar revisão" }).click();
  await expect(thread).toContainText("12%");
  await expect(thread.getByRole("button", { name: "Comparar propostas da sessão", exact: true })).toBeEnabled();

  await thread.getByRole("button", { name: "Abrir em Políticas" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Políticas");
  await expect(page.getByTestId("policy-section")).toContainText(juryRequest);
  await page.getByTestId("policy-intent-study-meta").locator("summary").click();
  await expect(page.getByTestId("policy-intent-study-meta")).toContainText(analysisId);
  await expect(page.getByTestId("policy-study-revision")).toHaveText("1");
  await expect(page.getByTestId("policy-intent-study-meta")).toContainText("gpt-6-luna (solicitado)");
  await page.getByRole("button", { name: "Switch to English" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Policies");
  await expect(page.getByTestId("policy-intent-study-meta")).toContainText(analysisId);
  await expect(page.getByTestId("policy-study-revision")).toHaveText("1");
  await expect(page.getByTestId("policy-intent-compare-btn")).toBeEnabled();
  await page.getByRole("button", { name: "Mudar para português do Brasil" }).click();
  await page.getByTestId("policy-mode-manual").click();
  await page.getByTestId("policy-eur-cap-slider").fill("11");
  await page.getByTestId("policy-mode-intelligent").click();
  await expect(page.getByTestId("policy-intent-stale-warning")).toBeVisible();
  await expect(page.getByTestId("policy-intent-compare-btn")).toHaveCount(0);
  await page.getByTestId("policy-review-expand").click();
  await page.getByRole("button", { name: "Confirmar revisão" }).click();
  await page.getByTestId("policy-intent-compare-btn").click();
  await expect(page.getByTestId("policy-impact-unavailable")).toContainText("indisponível");
  await page.getByRole("button", { name: "Simulação local", exact: true }).click();
  await expect(page.getByTestId("policy-provenance")).toContainText("Cenário local rotulado");
  await page.getByRole("button", { name: "Início", exact: true }).click();
  await expect(thread).toContainText(question);
  await expect(thread.getByTestId("policy-impact-panel")).toBeVisible();
  expect(operations).toEqual(["analyze", "review", "review", "compare"]);
  expect((await context.cookies()).map(({ name }) => name)).toEqual(["lapllace-language"]);

  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(input).toBeVisible();
    await expect(thread.getByTestId("policy-impact-panel")).toBeVisible();
    const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(dimensions[0]).toBeLessThanOrEqual(dimensions[1]);
  }

});

test("XML v1 linka importação, revisão e comparação e preserva o registro na reimportação", async ({ page }) => {
  const actions: string[] = [];
  const unexpected: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && !request.url().endsWith("/api/policy-intent")) unexpected.push(request.url());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/policy-intent", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "reference") {
      await route.fulfill({ json: { schemaVersion: "1", reference, baseline } });
      return;
    }
    actions.push(body.action);
    let imported: Record<string, unknown> | undefined;
    const draft = body.action === "interpret";
    const config = { ...baseline, eur: { ...baseline.eur, capBps: draft ? "1000" : "1100" } };
    if (draft) {
      expect(route.request().headers()["x-lapllace-xml"]).toBe("1");
      expect(route.request().headers().authorization).toBeUndefined();
      const parsed = await parseConsultantXml(body.xml);
      expect(parsed.kind).toBe("request");
      imported = { kind: "request", fileSha256: parsed.fileSha256, referenceStatus: "unspecified", inputs: [{
        path: "/Payload/parameters/item[1]/value", interpretation: "explicit-parameter",
        parameter: { field: "eur.capBps", unit: "bps", value: "1000" },
      }] };
    } else {
      expect(body.action).toBe("review");
      expect(body).toMatchObject({ analysisId, revision: 0, candidateConfig: config });
    }
    await route.fulfill({ json: { schemaVersion: "1", reference, imported, intent: {
      version: "1", analysisId, revision: draft ? 0 : 1, baseline, humanReviewRequired: true,
      stage: draft ? "analysis" : "reviewed", alerts: [],
      candidate: { config, source: "suggested", fingerprint: (draft ? "a" : "b").repeat(64), diff: [], directions: [] },
      generation: { status: "needs_review", provenance: { provider: "azure-openai-policy-draft",
        requested_model: "gpt-6-luna", returned_model: null, source_mode: "replay", latency_ms: 0 } },
    } } });
  });

  await page.goto("/?view=home");
  const panel = page.getByTestId("consultant-xml-import");
  await panel.locator("summary").click();
  await panel.getByRole("button", { name: "Carregar exemplo" }).click();
  await expect(panel.getByTestId("consultant-xml-verified")).toContainText("Sem digest declarado");
  expect(actions).toEqual([]);
  await panel.getByRole("button", { name: "Interpretar e propor regra" }).click();
  const card = page.getByRole("article", { name: "Candidata de política" });
  await expect(card).toContainText("até 10%");
  const proposal = card.locator('[data-event="proposal"]');
  await expect(proposal).toHaveAttribute("data-revision", "0");
  const recordId = await proposal.getAttribute("data-record-id");
  await proposal.locator("summary").first().click();
  await expect(proposal).toContainText("/Payload/parameters/item[1]/value");
  const exportRecord = async () => {
    const [download] = await Promise.all([page.waitForEvent("download"), proposal.getByRole("button", { name: "Exportar XML" }).click()]);
    return readFile((await download.path())!, "utf8");
  };
  const original = await exportRecord();
  expect(await exportRecord()).toBe(original);
  const parsed = await parseConsultantXml(original);
  expect(parsed).toMatchObject({ kind: "record", payload: { recordId, analysisId, revision: "0", language: "pt-BR",
    import: { kind: "request" }, execution: { state: "not-executed" } } });
  await card.getByRole("button", { name: "Revisar proposta", exact: true }).click();
  await page.getByTestId("policy-eur-cap-slider").fill("11");
  await expect(card.getByTestId("policy-intent-compare-btn")).toHaveCount(0);
  await card.getByRole("button", { name: "Confirmar revisão" }).click();
  await expect(card.locator('[data-event="review"]')).toHaveAttribute("data-revision", "1");
  await card.getByRole("button", { name: "Simulação local", exact: true }).click();
  await expect(card.locator('[data-event="comparison"]')).toHaveAttribute("data-revision", "1");
  await card.getByRole("button", { name: "Abrir em Políticas" }).click();
  await page.getByRole("button", { name: "Switch to English" }).click();
  await expect(page.getByTestId("policy-section").locator('[data-event="proposal"]').first()).toHaveAttribute("data-record-id", recordId!);
  await expect(page.getByTestId("policy-provenance")).toContainText("Labeled local scenario");
  await page.reload();
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await page.getByText("Audit record history", { exact: true }).click();
  await expect(page.locator('[data-event="proposal"]')).toHaveAttribute("data-record-id", recordId!);
  await panel.locator("summary").click();
  await panel.getByLabel("XML file").setInputFiles({ name: "proposal.xml", mimeType: "application/xml", buffer: Buffer.from(original) });
  await expect(panel.getByTestId("consultant-xml-verified")).toContainText("Digest verified");
  await expect(panel.getByTestId("consultant-xml-verified")).toContainText("Authorship not authenticated");
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(panel.getByLabel("XML document")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await panel.getByLabel("XML document").fill(original.replace("<revision>0</revision>", "<revision>2</revision>"));
  await panel.getByRole("button", { name: "Verify XML" }).click();
  await expect(panel.getByRole("alert")).toHaveText(/does not match|unknown, duplicate or invalid|supported policy change/);
  await expect(panel.getByRole("button", { name: "Interpret and propose a rule" })).toHaveCount(0);
  expect(actions).toEqual(["interpret", "review"]);
  expect(unexpected).toEqual([]);
});

test("a base abre em um navegador novo sem conversa nem chamada a um provedor", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") requests.push(request.url());
  });
  await page.goto("/?view=home", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("region", { name: "Mensagens da conversa" })).toHaveCount(0);
  const knowledge = page.getByTestId("project-knowledge");
  await knowledge.locator("summary").first().click();
  await knowledge.getByLabel("Tópico").selectOption("desafio");
  await knowledge.locator("summary").filter({ hasText: "Enunciado do Desafio 09" }).click();
  await expect(knowledge.getByRole("link", { name: "Abrir documento original" })).toBeVisible();
  expect(requests).toEqual([]);
});

test("a montagem cede ao foco, IME não envia, e é possível interromper uma resposta pendente", async ({ page }) => {
  await page.goto("/?view=home");
  const input = page.getByRole("textbox", { name: "Mensagem para o assistente" });
  await input.focus();
  await expect(page.locator('canvas[data-assembly-phase="assembling"]')).toHaveCount(0);
  let requests = 0;
  await page.route("**/api/project-assistant", async (route) => {
    requests++;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ json: { type: "complete", answer: { mode: "knowledge", text: "resposta tardia", sources: [] } } });
  });
  await input.fill("Quem usaria o LapLlace?");
  await input.dispatchEvent("compositionstart");
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await input.dispatchEvent("compositionend");
  expect(requests).toBe(0);
  await input.press("Enter");
  await page.getByRole("button", { name: "Interromper" }).click();
  await expect(page.getByRole("region", { name: "Mensagens da conversa" })).toContainText("Resposta interrompida.");
  await expect(input).toHaveValue("Quem usaria o LapLlace?");
  await expect.poll(() => requests).toBe(1);
  await expect(page.getByText("resposta tardia", { exact: true })).toHaveCount(0);
});

test("English and Portuguese switch in place and persist across direct links", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await page.getByRole("button", { name: "Switch to English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByTestId("opening-enter-btn")).toHaveText("Explore the demo");
  await page.getByTestId("opening-enter-btn").click();
  await expect(page.getByRole("button", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: /Appearance preferences/ })).toBeVisible();

  const question = "Explain the project in 30 seconds";
  const input = page.getByRole("textbox", { name: "Message to the assistant" });
  await page.getByRole("button", { name: question }).click();
  await expect(input).toHaveValue(question);
  await input.press("Enter");
  const thread = page.getByRole("region", { name: "Conversation messages" });
  await expect(thread).toContainText("LapLlace is a permissioned market");
  const citation = thread.locator("summary").filter({ hasText: "Project guide" });
  await citation.click();
  await expect(thread.locator("blockquote[lang='pt-BR']")).toBeVisible();

  await page.getByRole("button", { name: "Mudar para português do Brasil" }).click();
  await expect(page.getByRole("region", { name: "Mensagens da conversa" })).toContainText(question);
  await expect(thread).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await page.getByRole("button", { name: "Switch to English" }).click();

  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(input).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  for (const section of ["Transfer", "Policies", "Reserves", "Economics", "Evidence", "Market"]) {
    const button = page.getByRole("navigation", { name: "Main product navigation" }).getByRole("button", { name: section, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-current", "page");
    await expect(page.locator("main h1").first()).toBeVisible();
  }

  await page.goto("/mercado");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Market.", exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/Permissioned Transfer Infrastructure/);
});

import { expect, test } from "@playwright/test";

const historicalReceipt = "https://sepolia.etherscan.io/tx/0x6cef8bb258b5bc2abc05a594e9da82634cade56a6378ba6737023b36d04112de";

test("Evidências exibe os cinco recibos I20 sem JavaScript ou sessão", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    const response = await page.goto("/?view=evidence");
    expect(response?.status()).toBe(200);
    const evidence = page.getByTestId("evidence-card-sepolia-i20-positive");
    await expect(evidence.getByText("31,6932 USDf", { exact: true })).toBeVisible();
    await expect(evidence.getByRole("link", { name: "Aceite e liquidação" })).toHaveAttribute("href", historicalReceipt);
    await expect(evidence.locator('a[href^="https://sepolia.etherscan.io/tx/"]')).toHaveCount(5);
    const railway = page.getByTestId("evidence-card-railway-public-candidate");
    await expect(railway.getByRole("heading")).toHaveText("Ensaio histórico da demo no Railway");
    const promotionRecord = "https://github.com/01110100chony/glinalab-hackaton/blob/main/docs/operations/RAILWAY.md#promoção-observada-de-1a94ade";
    await expect(railway.getByRole("link", { name: "Abrir registro de promoção" })).toHaveAttribute("href", promotionRecord);
    expect(await context.cookies()).toEqual([]);
    await context.addCookies([{ name: "lapllace-language", value: "en", url: page.url() }]);
    await page.reload();
    await expect(railway.getByRole("heading")).toHaveText("Historical demo run on Railway");
    await expect(railway.getByText("Railway · historical candidate 1a94ade")).toBeVisible();
    await expect(railway.getByRole("link", { name: "Open the promotion record" })).toHaveAttribute("href", promotionRecord);
  } finally {
    await context.close();
  }
});

for (const scenario of [
  { status: 401, code: "NOT_AUTHORIZED", admissionEnabled: true },
  { status: 503, code: "SNAPSHOT_UNAVAILABLE", admissionEnabled: false },
]) {
  test("Mercado preserva histórico sem alocar vaga quando o livro retorna " + scenario.status, async ({ page, context }) => {
    const admissionOrWrite: string[] = [];
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === "/api/market-sessions" || request.method() !== "GET") {
        admissionOrWrite.push(path);
        await route.abort();
      } else if (path === "/api/offers") {
        await route.fulfill({ status: scenario.status, json: { code: scenario.code } });
      } else {
        await route.continue();
      }
    });
    await page.goto("/mercado");
    await expect(page.getByTestId("market-unavailable")).toBeVisible();
    const link = page.getByRole("link", { name: "Inspecionar a liquidação do lote 0712" });
    await expect(link).toBeInViewport();
    await expect(link).toHaveAttribute("href", "/?view=passport&operation=g2-0712");
    if (scenario.status === 401) {
      await expect(page.getByRole("heading", { name: "Exploração pública" })).toBeVisible();
      await expect(page.getByTestId("market-retry-btn")).toHaveCount(0);
    } else {
      await expect(page.getByRole("heading", { name: "Mercado indisponível nesta sessão." })).toBeVisible();
      await expect(page.getByTestId("market-retry-btn")).toBeVisible();
    }
    const evidence = page.getByTestId("settlement-visualizer");
    await expect(evidence).toHaveAttribute("data-settlement-mode", "historical");
    await expect(evidence.getByText("31,6932 USDf", { exact: true })).toBeVisible();
    await expect(evidence.getByRole("link")).toHaveCount(5);
    await expect(evidence.locator('a[href="' + historicalReceipt + '"]')).toBeVisible();
    await expect(page.getByTestId("market-admit-seller")).toBeEnabled({ enabled: scenario.admissionEnabled });
    await expect(page.getByTestId("market-admit-buyer")).toBeEnabled({ enabled: scenario.admissionEnabled });
    await page.getByRole("button", { name: "Switch to English" }).click();
    await expect(page.getByRole("heading", { name: scenario.status === 401 ? "Public exploration" : "Market unavailable in this session." })).toBeVisible();
    expect(admissionOrWrite).toEqual([]);
    expect((await context.cookies()).map(({ name }) => name)).toEqual(["lapllace-language"]);
  });
}

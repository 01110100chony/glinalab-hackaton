import { expect, test } from "@playwright/test";

const code = "synthetic-assessment-code";

for (const scenario of [
  { page: "/?surface=public&view=transfer", path: "demo-sessions", button: "start-session-btn", feedback: "verdict-description" },
  { page: "/mercado", path: "market-sessions", button: "market-admit-seller", feedback: "market-admission-status" },
]) {
  test(`envia o código da banca somente na admissão ${scenario.path}`, async ({ page }) => {
    await page.route("**/api/offers", (route) => route.fulfill({
      status: 401, json: { code: "NOT_AUTHORIZED" },
    }));
    await page.route(`**/api/${scenario.path}`, async (route) => {
      const request = route.request();
      const credential = request.headers()["x-lapllace-assessment"];
      if (request.method() === "GET") {
        expect(credential).toBeUndefined();
        await route.fulfill({ status: 204 });
        return;
      }
      expect(credential).toBe(code);
      expect(request.url()).not.toContain(code);
      await route.fulfill({ status: 403, json: { code: "NOT_AUTHORIZED" } });
    });
    await page.goto(scenario.page);
    await page.getByText("Acesso reservado da banca").click();
    const field = page.getByLabel("Código de acesso");
    await expect(field).toHaveAttribute("type", "password");
    await field.fill(code);
    await page.getByTestId(scenario.button).click();
    await expect(page.getByTestId(scenario.feedback)).toHaveText("Confira o código de acesso da banca e tente novamente.");
  });
}

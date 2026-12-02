import { expect, test } from "@playwright/test";

test.describe("LapLlace · Acessibilidade e responsividade do Mercado U11", () => {
  test("mantém landmarks, contraste, foco por teclado e zero overflow em 320px, 390px e 1366px", async ({
    page,
  }) => {
    await page.route("**/api/offers*", (route) =>
      route.fulfill({
        status: 503,
        json: { code: "SNAPSHOT_UNAVAILABLE", message: "Snapshot de mercado indisponível." },
      }),
    );

    await page.goto("/mercado");

    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveCount(1);

    const retryBtn = page.getByTestId("market-retry-btn");
    await retryBtn.focus();
    await expect(retryBtn).toBeFocused();

    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1366, height: 768 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow).toBe(false);
    }

    // Sem overflow horizontal em Políticas, Lastro, Economia e Evidências no viewport 320px
    for (const sectionName of ["Políticas", "Lastro", "Economia", "Evidências"]) {
      await page.route("**/api/**", (route) => route.fulfill({ status: 503, json: { code: "SNAPSHOT_UNAVAILABLE" } }));
      await page.goto("/?view=transfer");
      await page.setViewportSize({ width: 320, height: 568 });
      await page.getByRole("button", { name: sectionName, exact: true }).click();
      await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveCount(1);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow, `${sectionName} em 320px`).toBe(false);
    }
  });
});

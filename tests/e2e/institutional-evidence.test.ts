import { expect, test } from "@playwright/test";

test("the institutional study is available by keyboard without a session", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const apiCalls: string[] = [];
  await context.route("**/api/**", (route) => {
    apiCalls.push(route.request().url());
    return route.abort();
  });
  await page.goto("/?view=evidence");
  const study = page.getByTestId("institutional-study");
  const summary = study.locator("summary");
  await expect(summary).toHaveText("Comparar a liquidação com um ledger central");
  await expect(study).not.toHaveAttribute("open");
  await summary.focus();
  await expect(summary).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(study).toHaveAttribute("open", "");
  await expect(study.getByText("664.095 gas", { exact: true })).toBeVisible();
  await expect(study.getByRole("link", { name: "Metodologia e roteiro de integração" }))
    .toHaveAttribute("href", /\/docs\/evidence\/institutional-benchmark\.md$/);
  await expect(study.getByRole("link", { name: "Resultados do experimento" }))
    .toHaveAttribute("href", /\/docs\/evidence\/institutional-results\.json$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await context.cookies()).toEqual([]);

  await page.getByRole("button", { name: "Switch to English" }).click();
  await expect(summary).toHaveText("Compare settlement with a central ledger");
  if ((await study.getAttribute("open")) === null) await summary.click();
  await expect(study.getByText("664,095 gas", { exact: true })).toBeVisible();
  expect(apiCalls).toEqual([]);
});

import { expect, test } from "@playwright/test";

test("serves the public entry without authentication", async ({ page, context }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/^LapLlace/u);
  expect(await context.cookies()).toHaveLength(0);
});

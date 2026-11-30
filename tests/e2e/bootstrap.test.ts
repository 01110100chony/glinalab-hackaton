import { expect, test } from "@playwright/test";

test("serves the public entry without authentication", async ({ page, context }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "LapLlace", exact: true })).toBeVisible();
  expect(await context.cookies()).toHaveLength(0);
});

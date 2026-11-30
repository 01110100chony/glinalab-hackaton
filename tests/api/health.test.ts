import { expect, test } from "@playwright/test";

test("reports scaffold health and v1 schema", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", schemaVersion: "1" });
});

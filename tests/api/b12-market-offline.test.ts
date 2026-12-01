import { expect, test } from "@playwright/test";

test("unconfigured Next offers cannot serve a market fixture", async ({ request }) => {
  const response = await request.get("/api/offers", { headers: { cookie: `lapllace_market=${"A".repeat(43)}` } });
  expect(response.status()).toBe(503);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["set-cookie"]).toBeUndefined();
  expect(await response.json()).toMatchObject({
    code: "SNAPSHOT_UNAVAILABLE", action: "LIST_OFFERS", requestId: expect.any(String), details: {},
  });
  expect((await request.get("/api/offers?instance=fixture")).status()).toBe(400);
});

test("the default Next policy impact route fails closed without a Lens", async ({ request }) => {
  const response = await request.post("/api/policy-impact", {
    headers: { cookie: `lapllace_market=${"A".repeat(43)}` },
    data: { candidateConfig: { formatVersion: "1", pairsMask: "1632",
      eur: { capBps: "2500", lockDurationSeconds: "0" }, usd: { capBps: "2500", lockDurationSeconds: "0" } },
    cases: [{ offerId: "1", proposalId: "1" }] },
  });
  expect(response.status()).toBe(503);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["set-cookie"]).toBeUndefined();
  expect(await response.json()).toMatchObject({ code: "SNAPSHOT_UNAVAILABLE", action: "POLICY_IMPACT" });
});

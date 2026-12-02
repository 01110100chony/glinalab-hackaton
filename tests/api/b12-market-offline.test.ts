import { expect, test } from "@playwright/test";

test("the default Next Market admission stays unavailable without an operator profile", async ({ request }) => {
  const responses = await Promise.all([
    request.get("/api/market-sessions"),
    request.post("/api/market-sessions", { headers: { "X-Lapllace-Intent": "start-transaction" }, data: { role: "buyer" } }),
  ]);
  for (const response of responses) {
    expect(response.status()).toBe(503);
    expect(response.headers()["cache-control"]).toBe("no-store");
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect(await response.json()).toMatchObject({ code: "SNAPSHOT_UNAVAILABLE", action: "CREATE_MARKET_SESSION" });
  }
});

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

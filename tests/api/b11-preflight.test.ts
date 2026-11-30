import { expect, test } from "@playwright/test";

const transfer = {
  action: "TRANSFER",
  args: { asset: "EURf", recipientRole: "approved", amountAtoms: "1" },
};

test("keeps real preflight disabled in the fixture server", async ({ request }) => {
  const response = await request.post("/api/preflight", {
    headers: { cookie: `lapllace_demo=${"A".repeat(43)}` },
    data: transfer,
  });
  expect(response.status()).toBe(503);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["set-cookie"]).toBeUndefined();
  expect(await response.json()).toMatchObject({
    code: "SNAPSHOT_UNAVAILABLE", action: "TRANSFER", requestId: expect.any(String), details: {},
  });
});

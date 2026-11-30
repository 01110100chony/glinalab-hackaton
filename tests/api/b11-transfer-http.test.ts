import { expect, test } from "@playwright/test";

const transfer = {
  action: "TRANSFER", args: { asset: "EURf", recipientRole: "approved", amountAtoms: "5" },
};

test("disabled routes do not submit a transfer or expose an unscoped hash", async ({ request }) => {
  const cookie = "lapllace_demo=" + "A".repeat(43);
  const hash = "0x" + "1".repeat(64);
  const [post, get] = await Promise.all([
    request.post("/api/demo-actions", { data: transfer, headers: { cookie, "Idempotency-Key": "once" } }),
    request.get("/api/transactions/" + hash, { headers: { cookie } }),
  ]);
  for (const response of [post, get]) {
    expect(response.status()).toBe(503);
    expect(response.headers()["cache-control"]).toBe("no-store");
    expect(await response.json()).toEqual({
      requestId: expect.any(String), code: "SNAPSHOT_UNAVAILABLE", action: "TRANSFER",
      details: {}, message: "Estado da demonstração indisponível.", retryable: true,
    });
  }
});

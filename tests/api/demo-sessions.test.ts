import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openLeaseStore } from "../../packages/server/src/session/leases.ts";
import type { ScenarioPool } from "../../packages/server/src/session/leases.ts";

test("validates input and grants one anonymous lease under contention for the synthetic instance", async ({ playwright, baseURL }) => {
  const clients = await Promise.all([
    playwright.request.newContext({ baseURL }),
    playwright.request.newContext({ baseURL }),
  ]);
  try {
    const invalid = await clients[0].post("/api/demo-sessions", { data: { scenario: "unknown" } });
    expect(invalid.status()).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "INVALID_INPUT", retryable: false });
    expect(invalid.headers()["set-cookie"]).toBeUndefined();

    const requestedAt = Math.floor(Date.now() / 1000);
    const responses = await Promise.all(clients.map((client) =>
      client.post("/api/demo-sessions", { data: { scenario: "transfer" } }),
    ));
    expect(responses.map((response) => response.status()).sort()).toEqual([201, 503]);
    const granted = responses.find((response) => response.status() === 201)!;
    const exhausted = responses.find((response) => response.status() === 503)!;
    const cookie = granted.headers()["set-cookie"];
    expect(cookie).toMatch(/^lapllace_demo=[\w-]{43};/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=strict");
    expect(granted.headers()["cache-control"]).toBe("no-store");
    const session = await granted.json();
    expect(session).toEqual({
      scenario: "transfer",
      expiresAt: expect.stringMatching(/^[1-9]\d*$/),
      source: "synthetic",
    });
    const expiresAt = Number(session.expiresAt);
    expect(expiresAt).toBeGreaterThan(requestedAt);
    expect(cookie).toContain(`Expires=${new Date(expiresAt * 1000).toUTCString()}`);
    expect(exhausted.headers()["set-cookie"]).toBeUndefined();
    expect(await exhausted.json()).toMatchObject({ code: "SNAPSHOT_UNAVAILABLE", retryable: true });
  } finally {
    await Promise.all(clients.map((client) => client.dispose()));
  }
});

test("retains an expired synthetic instance with pending work across SQLite connections", () => {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-lease-"));
  const path = join(directory, "lease.sqlite");
  const pool: ScenarioPool = (scenario) => [{ id: "synthetic-1", scenario }];
  try {
    const original = openLeaseStore(path);
    const competing = openLeaseStore(path);
    try {
      const lease = original.acquire(pool, "transfer", 100, 1000)!;
      expect(lease.expiresAt).toBe(1100);
      expect(competing.acquire(pool, "transfer", 100, 1099)).toBeNull();
      expect(original.beginPending("unknown-token", 1099)).toBe(false);
      expect(original.beginPending(lease.token, 1099)).toBe(true);
      expect(competing.acquire(pool, "transfer", 100, 1100)).toBeNull();
      competing.finishPending(lease.token);
      expect(competing.beginPending(lease.token, 1100)).toBe(false);
      expect(competing.acquire(pool, "transfer", 100, 1100)?.expiresAt).toBe(1200);
    } finally {
      competing.close();
      original.close();
    }
  } finally {
    rmSync(directory, { recursive: true });
  }
});

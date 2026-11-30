import assert from "node:assert/strict";
import { test } from "node:test";
import { isDemoAction, isPolicyConfig } from "@lapllace/contracts-api/validation";

test("rejects arbitrary calldata, JSON numbers and overflow before dispatch", () => {
  const args = { asset: "EURf", recipientRole: "approved", amountAtoms: "1000000" };
  assert.ok(isDemoAction({ action: "TRANSFER", args }));
  assert.ok(!isDemoAction({ action: "TRANSFER", args: { ...args, to: "0x1", data: "0x" } }));
  assert.ok(!isDemoAction({ action: "TRANSFER", args: { ...args, amountAtoms: 1_000_000 } }));
  assert.ok(!isDemoAction({ action: "TRANSFER", args: { ...args, amountAtoms: (1n << 256n).toString() } }));
});

test("policy config rejects uint64 overflow and unknown jurisdiction bits", () => {
  const eur = { capBps: "2500", lockDurationSeconds: "604800" };
  const config = { formatVersion: "1", eur, usd: eur, pairsMask: "1632" };
  assert.ok(isPolicyConfig(config));
  assert.ok(!isPolicyConfig({ ...config, pairsMask: "1633" }));
  assert.ok(!isPolicyConfig({ ...config, eur: { ...eur, lockDurationSeconds: (1n << 64n).toString() } }));
});

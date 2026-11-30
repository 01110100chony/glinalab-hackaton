import assert from "node:assert/strict";
import { test } from "node:test";
import { configHash } from "../../packages/chain/src/policy-hash.ts";

test("viem policy hash matches the canonical tuple encoding from Foundry cast", () => {
  const assetPolicy = { capBps: "2500", lockDurationSeconds: "604800" };
  const syntheticRegistry = "0x0000000000000000000000000000000000000001";
  assert.equal(configHash(11155111n, syntheticRegistry, {
    formatVersion: "1", eur: assetPolicy, usd: assetPolicy, pairsMask: "1632",
  }), "0xc06eb4226daf5e89b7169fadca35658407fe3d4652fbae4e685f159d83157dce");
});

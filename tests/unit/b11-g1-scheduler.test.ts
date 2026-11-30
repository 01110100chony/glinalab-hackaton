import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createG1Scheduler } from "../../packages/server/src/session/g1-scheduler.ts";

test("scheduler starts once, waits for its one bounded tick, and stops without enqueuing a second", async () => {
  let entered!: () => void;
  let finish!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const active = new Promise<void>((resolve) => { finish = resolve; });
  let calls = 0;
  const scheduler = createG1Scheduler({
    async reconcileOnce() {
      calls++;
      entered();
      await active;
      return { status: "scanned", scanned: 1, recorded: 1, waiting: {}, nextAfter: null };
    },
  }, 5);

  assert.equal(calls, 0);
  scheduler.start();
  scheduler.start();
  await Promise.race([started, delay(1000).then(() => assert.fail("No scheduler tick"))]);
  await delay(30);
  assert.equal(calls, 1);
  const stopped = scheduler.stop();
  finish();
  await stopped;
  await delay(30);
  assert.equal(calls, 1);
});

test("scheduler follows retryable ticks and stops at a blocked host", async () => {
  let calls = 0;
  let blocked!: () => void;
  const observed = new Promise<void>((resolve) => { blocked = resolve; });
  const scheduler = createG1Scheduler({
    async reconcileOnce() {
      if (++calls === 1) return { status: "retry", code: "RECONCILIATION_UNAVAILABLE" };
      blocked();
      return { status: "blocked", code: "VOLUME_UNAVAILABLE" };
    },
  }, 5);
  scheduler.start();
  try {
    await Promise.race([observed, delay(1000).then(() => assert.fail("Scheduler did not retry"))]);
    await delay(30);
    assert.equal(calls, 2);
  } finally {
    await scheduler.stop();
  }
});

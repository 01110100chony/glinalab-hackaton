import { versions } from "node:process";
import { defaultG1Host } from "./g1-host.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("G1 scheduler is server-only");

type Host = { reconcileOnce(): Promise<{ status: string }> };
const defaultIntervalMs = 15_000;

export function createG1Scheduler(host: Host, intervalMs = defaultIntervalMs) {
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 1 || intervalMs > 60_000) throw new Error("Invalid G1 scheduler interval");
  let enabled = false;
  let timer: NodeJS.Timeout | undefined;
  let inFlight: Promise<void> | undefined;

  function schedule() {
    if (!enabled || timer || inFlight) return;
    timer = setTimeout(() => {
      timer = undefined;
      inFlight = Promise.resolve().then(() => host.reconcileOnce()).then((result) => {
        // A blocked bootstrap is sticky until restart. A failed tick remains
        // retryable and is never followed by a concurrent sweep.
        if (result.status === "blocked" || result.status === "offline") enabled = false;
      }).catch(() => {
        // The scheduler handles an unexpected failure without logging raw errors.
      }).finally(() => {
        inFlight = undefined;
        schedule();
      });
    }, intervalMs);
    timer.unref();
  }

  return {
    start() {
      enabled = true;
      schedule();
    },
    async stop() {
      enabled = false;
      clearTimeout(timer);
      timer = undefined;
      await inFlight;
    },
  };
}

const serverState = globalThis as typeof globalThis & { lapllaceG1Scheduler?: ReturnType<typeof createG1Scheduler> };

export function startG1Scheduler() {
  if (serverState.lapllaceG1Scheduler) return;
  const scheduler = createG1Scheduler(defaultG1Host);
  serverState.lapllaceG1Scheduler = scheduler;
  const stop = () => { void scheduler.stop(); };
  process.once("exit", stop);
  // Let the server's existing shutdown handlers retain ownership of exit.
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    if (process.listenerCount(signal) > 0) process.once(signal, stop);
  }
  scheduler.start();
}

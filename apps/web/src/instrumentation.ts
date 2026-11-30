export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build" ||
      process.env.LAPLACE_G1_MODE !== "real") return;
  const { startG1Scheduler } = await import("../../../packages/server/src/session/g1-scheduler.ts");
  startG1Scheduler();
}

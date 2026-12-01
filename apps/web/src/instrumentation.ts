export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build" ||
      process.env.LAPLACE_G1_MODE !== "real") return;
  const { startG1Scheduler } = await import("../../../packages/server/src/session/g1-scheduler.ts");
  startG1Scheduler();
}

// Only the separate Node launcher calls this export. Next calls register().
export async function marketAdmissionCommand(args: readonly string[]) {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return "unavailable";
  const { runMarketAdmissionCommand } = await import("../../../packages/server/src/market/market-admission.ts");
  return runMarketAdmissionCommand(args);
}

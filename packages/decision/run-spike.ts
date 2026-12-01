import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { DecisionRequest } from "@lapllace/contracts-api";
import { isDecisionRequest } from "@lapllace/contracts-api/validation";
import { createDecisionProvider, validateProviderTarget } from "./providers.ts";
import type { DecisionProviderName } from "./providers.ts";

const devId = "DEV-001";
const devFile = new URL("../../LapLlace_Execucao_v2/execucao/evals/dev.jsonl", import.meta.url);
const timeoutMs = 8_000;
type Env = Readonly<Record<string, string | undefined>>;
type Target = {
  provider: DecisionProviderName; model: string; resourceOrigin?: string;
  keyVar: "LAPLACE_SPIKE_JEV_KEY" | "LAPLACE_SPIKE_AZURE_KEY";
};
type Options = { transport?: typeof fetch; signal?: AbortSignal };
const blocked = (reason: string) => ({ status: "blocked" as const, reason });

function devRequest(): DecisionRequest {
  const rows = readFileSync(devFile, "utf8").trim().split(/\r?\n/u).map((line) => JSON.parse(line));
  const matches = rows.filter((row) => row?.id === devId);
  const row = matches[0];
  if (matches.length !== 1 || row.split !== "dev" || row.label_provenance !== "synthetic_generated_unvalidated") {
    throw new Error("Invalid dev fixture");
  }
  const request: unknown = { schema_version: "lapllace-advisory-v1", request_id: devId, question_set_version: "1",
    candidate_policy_hash: "", input: row.input };
  if (!isDecisionRequest(request)) throw new Error("Invalid dev fixture");
  return request;
}

function targets(env: Env): Target[] {
  const result: Target[] = [];
  const jev = env.LAPLACE_SPIKE_JEV_PROVIDER;
  const jevModel = env.LAPLACE_SPIKE_JEV_MODEL;
  if (jev || jevModel) {
    if (!jevModel || jev !== "typesafe-jev" && jev !== "jev-ai-gateway") throw new Error("Invalid Jev target");
    result.push({ provider: jev, model: jevModel, keyVar: "LAPLACE_SPIKE_JEV_KEY" });
  }
  const azureModel = env.LAPLACE_SPIKE_AZURE_DEPLOYMENT;
  const azureOrigin = env.LAPLACE_SPIKE_AZURE_ORIGIN;
  if (azureModel || azureOrigin) {
    if (!azureModel || !azureOrigin) throw new Error("Incomplete Azure target");
    result.push({ provider: "azure-microsoft-decision", model: azureModel, resourceOrigin: azureOrigin, keyVar: "LAPLACE_SPIKE_AZURE_KEY" });
  }
  return result;
}

function approvedDeadline(env: Env, planSha256: string, plannedCalls: number) {
  const reference = env.LAPLACE_SPIKE_APPROVAL_REF ?? "";
  const utc = env.LAPLACE_SPIKE_APPROVAL_UNTIL_UTC ?? "";
  const deadline = Date.parse(utc);
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(reference) && Number.isFinite(deadline) &&
    new Date(deadline).toISOString() === utc && deadline > Date.now() &&
    env.LAPLACE_SPIKE_APPROVAL_PLAN_SHA256 === planSha256 && env.LAPLACE_SPIKE_APPROVED_MAX_REQUESTS === String(plannedCalls) ? deadline : null;
}

async function sample(target: Target, key: string, request: DecisionRequest, transport: typeof fetch, signal: AbortSignal) {
  const failed = { provider: target.provider, status: "unavailable" as const, durationMs: null, observedUsage: {} };
  if (signal.aborted) return failed;
  let onAbort: () => void = () => {};
  const interrupted = new Promise<typeof failed>((resolve) => {
    onAbort = () => resolve(failed);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    const adapter = createDecisionProvider(target.provider, { model: target.model, resourceOrigin: target.resourceOrigin,
      access: { mode: "live", key, transport } });
    return await Promise.race([interrupted, adapter.assess(request, signal).then(({ status, provenance }) => ({
      provider: target.provider, status, durationMs: provenance.latency_ms, observedUsage: provenance.observed_usage,
    }))]);
  } catch {
    return failed;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

/** Local AI10 command. The no-argument path never touches credentials or transport. */
export async function runSpike(args: readonly string[], env: Env, options: Options = {}) {
  const live = args.length === 1 && args[0] === "--live";
  if (args.length && !live) return blocked("invalid_arguments");
  let request: DecisionRequest;
  try {
    request = devRequest();
  } catch {
    return blocked("invalid_dev_fixture");
  }
  let configured: Target[];
  let plans: string[][];
  try {
    configured = targets(env);
    plans = configured.map((target) => [target.provider, target.model, validateProviderTarget(target.provider, target).href]);
  } catch {
    return blocked("invalid_target_config");
  }
  const plannedCalls = configured.length;
  const planSha256 = createHash("sha256").update(JSON.stringify([request, plans])).digest("hex");
  const plan = { devId, planSha256, plannedCalls, providers: configured.map(({ provider }) => provider) };
  if (!live) return { status: "validated" as const, ...plan };
  if (!plannedCalls) return blocked("no_targets");
  const expiresAt = approvedDeadline(env, planSha256, plannedCalls);
  if (expiresAt === null) return blocked("approval_required");
  const keys = configured.map(({ keyVar }) => env[keyVar] ?? "");
  if (keys.some((key) => !/^[\x21-\x7e]{1,4096}$/.test(key))) return blocked("credentials_unavailable");
  if (keys.length === 2 && keys[0] === keys[1]) return blocked("shared_credentials");

  const remainingMs = expiresAt - Date.now();
  if (remainingMs <= 0) return blocked("approval_required");
  const timeout = AbortSignal.timeout(Math.min(timeoutMs, remainingMs));
  const deadline = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const results = await Promise.all(configured.map((target, index) => sample(target, keys[index], request, options.transport ?? fetch, deadline)));
  return { status: "completed" as const, ...plan, results };
}

if (import.meta.main) {
  const result = await runSpike(process.argv.slice(2), process.env);
  process.stdout.write(JSON.stringify(result) + "\n");
  process.exitCode = result.status === "validated" || result.status === "completed" &&
    result.results.every(({ status }) => status === "assessed") ? 0 : 1;
}

import { createHash } from "node:crypto";
import type { DemoAction } from "@lapllace/contracts-api";
import { readOperatorFile } from "./operator-file.ts";
import { parseG1Json } from "./verify-g1-manifest.ts";

const finalCutoff = Date.parse("2026-12-08T03:00:00Z");
export const evaluationLeaseMs = 20 * 60_000;
export const evaluationTransferMax = 30_000_000n;
export const evaluationMarketSteps = ["CREATE_OFFER", "CREATE_PROPOSAL", "EURf", "USDf", "ACCEPT_PROPOSAL"] as const;
export const evaluationMarketGas = {
  CREATE_OFFER: 2_084_358n,
  CREATE_PROPOSAL: 3_057_429n,
  EURf: 170_378n,
  USDf: 170_378n,
  ACCEPT_PROPOSAL: 952_504n,
} as const;
const id = /^[a-z0-9][a-z0-9-]{0,63}$/;
const digest = /^[0-9a-f]{64}$/;

export type EvaluationProfile = Readonly<{
  deadline: number;
  reservedInstanceIds: readonly string[];
  credentialSha256: string | null;
}>;

export function evaluationMarketStep(input: DemoAction) {
  switch (input.action) {
    case "CREATE_OFFER": return input.args.baseAmountAtoms === "30000000" ? input.action : null;
    case "CREATE_PROPOSAL": return input.args.bidRateMicros === "1078000" ? input.action : null;
    case "APPROVE_SPEND": return input.args.amountAtoms === (input.args.asset === "EURf" ? "30000000" : "32340000") ?
      input.args.asset : null;
    case "ACCEPT_PROPOSAL": return input.action;
    default: return null;
  }
}

export function readEvaluationProfile(path?: string, expectedSha256?: string): EvaluationProfile | undefined {
  if (!path && !expectedSha256) return undefined;
  const invalid = () => new Error("Invalid evaluation profile");
  if (!path || !expectedSha256 || !digest.test(expectedSha256)) throw invalid();
  const bytes = readOperatorFile(path, 8_192, { privateFile: true });
  if (createHash("sha256").update(bytes).digest("hex") !== expectedSha256) throw invalid();
  const data = parseG1Json(bytes);
  if (!data || typeof data !== "object" || Object.keys(data).length !== 4 ||
      !("schemaVersion" in data) || data.schemaVersion !== "1" ||
      !("deadlineUtc" in data) || typeof data.deadlineUtc !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(data.deadlineUtc) ||
      !("reservedInstanceIds" in data) || !Array.isArray(data.reservedInstanceIds) ||
      data.reservedInstanceIds.length > 64 || data.reservedInstanceIds.some((value) => typeof value !== "string" || !id.test(value)) ||
      new Set(data.reservedInstanceIds).size !== data.reservedInstanceIds.length ||
      !("credentialSha256" in data) || (data.reservedInstanceIds.length ?
        typeof data.credentialSha256 !== "string" || !digest.test(data.credentialSha256) || /^0+$/.test(data.credentialSha256) :
        data.credentialSha256 !== null)) throw invalid();
  const deadline = Date.parse(data.deadlineUtc);
  if (!Number.isFinite(deadline) || deadline > finalCutoff ||
      new Date(deadline).toISOString().replace(".000Z", "Z") !== data.deadlineUtc) throw invalid();
  return Object.freeze({ deadline, reservedInstanceIds: Object.freeze([...data.reservedInstanceIds]),
    credentialSha256: data.credentialSha256 as string | null });
}

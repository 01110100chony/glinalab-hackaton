import { Ajv2020 } from "ajv/dist/2020.js";
import advisory from "../schemas/advisory.schema.json" with { type: "json" };
import http from "../schemas/http.schema.json" with { type: "json" };
import policy from "../schemas/policy.schema.json" with { type: "json" };
import type { CaseSuggestion, DecisionRequest, DecisionResult, DemoAction, DemoSessionRequest, PolicyConfigJson } from "./index.ts";

const ajv = new Ajv2020({ strict: true, allowUnionTypes: true });
ajv.addSchema([advisory, http, policy]);

function compile<T>(schemaId: string) {
  return ajv.compile<T>({ $ref: schemaId });
}

const matchesPolicy = compile<PolicyConfigJson>(policy.$id);
const matchesAction = compile<DemoAction>(http.$id + "#/$defs/demoAction");
const MAX_UINT64 = (1n << 64n) - 1n;
const MAX_UINT256 = (1n << 256n) - 1n;
const UNKNOWN_JURISDICTION_BITS = 0x111fn;

export function isPolicyConfig(value: unknown): value is PolicyConfigJson {
  if (!matchesPolicy(value)) return false;
  const mask = BigInt(value.pairsMask);
  return mask <= 0xffffn && (mask & UNKNOWN_JURISDICTION_BITS) === 0n &&
    [value.eur, value.usd].every(({ capBps, lockDurationSeconds }) =>
      BigInt(capBps) >= 1n && BigInt(capBps) <= 10_000n &&
      BigInt(lockDurationSeconds) <= MAX_UINT64);
}

export function isDemoAction(value: unknown): value is DemoAction {
  if (!matchesAction(value)) return false;
  const { args } = value;
  for (const [field, input] of Object.entries(args)) {
    if (typeof input !== "string" || field === "expectedTermsHash" ||
        field === "asset" || field === "recipientRole") continue;
    const limit = field === "expiresAt" || field === "requestedExpiresAt" ? MAX_UINT64 : MAX_UINT256;
    if (BigInt(input) > limit) return false;
  }
  return !("expectedPolicy" in args) || BigInt(args.expectedPolicy.activationEpoch) <= MAX_UINT64;
}

export const isDemoSessionRequest = compile<DemoSessionRequest>(http.$id + "#/$defs/demoSession");
export const isDecisionRequest = compile<DecisionRequest>(advisory.$id + "#/$defs/decisionRequest");
export const isDecisionResult = compile<DecisionResult>(advisory.$id + "#/$defs/decisionResult");
export const isCaseSuggestion = compile<CaseSuggestion>(advisory.$id + "#/$defs/caseSuggestion");

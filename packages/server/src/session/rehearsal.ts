import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { SEPOLIA_CHAIN_ID } from "@lapllace/contracts-api";
import type { DemoAction } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import { isAddress } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import type { TransferDraft, TransferFeeLimits } from "../../../chain/src/transfer-envelope.ts";
import { readOperatorFile } from "./operator-file.ts";
import { parseG1Json } from "./verify-g1-manifest.ts";

type ProfileKind = "g1" | "g2";
type Role = "sender" | "seller" | "buyer";
export type RehearsalStep = Readonly<{
  number: number; role: Role; sender: Address; target: Address; nonce: number;
  action: DemoAction; limits: TransferFeeLimits;
}>;
export type Rehearsal = Readonly<{
  kind: ProfileKind; digest: string; instanceId: string; manifestHash: Hex;
  steps: readonly RehearsalStep[]; recipient?: Address; open: () => boolean;
}>;

const invalid = () => new Error("Rehearsal authorization unavailable");
const hashPattern = /^0x[0-9a-f]{64}$/;
const minedTerms = `0x${"0".repeat(63)}1` as const;
const roleOrder = ["seller", "buyer", "seller", "buyer", "seller"] as const;
const actionOrder = ["CREATE_OFFER", "CREATE_PROPOSAL", "APPROVE_SPEND", "APPROVE_SPEND", "ACCEPT_PROPOSAL"] as const;
const feeKeys = ["maxGas", "maxFeePerGas", "maxPriorityFeePerGas", "maxCostWei"] as const;

function fields(value: unknown, required: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== required.length ||
      !required.every((key) => Object.hasOwn(value, key))) throw invalid();
  return value as Record<string, unknown>;
}

function address(input: unknown): Address {
  if (typeof input !== "string" || !isAddress(input, { strict: false }) || /^0x0{40}$/.test(input)) throw invalid();
  return input.toLowerCase() as Address;
}

function uint(value: unknown) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,77})$/.test(value) || BigInt(value) >= 1n << 256n) throw invalid();
  return BigInt(value);
}

function fees(input: unknown) {
  const limits = fields(input, feeKeys);
  const result = { maxGas: uint(limits.maxGas), maxFeePerGas: uint(limits.maxFeePerGas),
    maxPriorityFeePerGas: uint(limits.maxPriorityFeePerGas), maxCostWei: uint(limits.maxCostWei) };
  if (!result.maxGas || !result.maxCostWei || !result.maxFeePerGas ||
      result.maxPriorityFeePerGas > result.maxFeePerGas) throw invalid();
  return Object.freeze(result);
}

function canonical(value: unknown): string {
  if (value && typeof value === "object") {
    return JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, canonical(item)]));
  }
  return JSON.stringify(typeof value === "string" && hashPattern.test(value.toLowerCase()) ? value.toLowerCase() : value);
}

function parseStep(input: unknown, index: number, kind: ProfileKind): RehearsalStep {
  const value = fields(input, ["role", "sender", "target", "nonce", "limits", "input"]);
  const role = kind === "g1" ? "sender" : roleOrder[index];
  if (value.role !== role) throw invalid();
  const requested = fields(value.input, ["action", "args"]);
  const expected = kind === "g1" ? "TRANSFER" : actionOrder[index];
  if (requested.action !== expected) throw invalid();
  let action = value.input;
  if (expected === "ACCEPT_PROPOSAL") {
    const args = fields(requested.args, ["offerId", "proposalId", "expectedPolicy", "expectedTermsHash"]);
    if (args.expectedTermsHash !== "mined-proposal") throw invalid();
    action = { action: expected, args: { ...args, expectedTermsHash: minedTerms } };
  }
  if (!isDemoAction(action)) throw invalid();
  if (action.action === "TRANSFER" && (action.args.asset !== "EURf" || action.args.amountAtoms !== "30000000" ||
      action.args.recipientRole !== "approved") ||
      action.action === "CREATE_OFFER" && action.args.baseAmountAtoms !== "30000000" ||
      action.action === "CREATE_PROPOSAL" && action.args.bidRateMicros !== "1078000" ||
      action.action === "APPROVE_SPEND" && (role === "seller" ?
        action.args.asset !== "EURf" || action.args.amountAtoms !== "30000000" :
        action.args.asset !== "USDf" || action.args.amountAtoms !== "32340000")) throw invalid();
  const nonce = Number(uint(value.nonce));
  if (!Number.isSafeInteger(nonce)) throw invalid();
  return Object.freeze({
    number: index + 1, role, sender: address(value.sender), target: address(value.target), nonce,
    action: Object.freeze({ ...action, args: Object.freeze(action.args) }) as DemoAction, limits: fees(value.limits),
  });
}

/** Both inputs supplied by the operator. Missing/invalid control file means paused. */
export function readRehearsal(kind: ProfileKind, path?: string, expectedSha256?: string): Rehearsal | undefined {
  if (!path && !expectedSha256) return undefined;
  if (!path || !expectedSha256 || !/^[0-9a-f]{64}$/.test(expectedSha256)) throw invalid();
  const bytes = readOperatorFile(path, 16_384, { privateFile: true });
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== expectedSha256) throw invalid();
  const value = fields(parseG1Json(bytes), [
    "schemaVersion", "chainId", "instanceId", "manifestHash", "deadlineUtc", "controlPath",
    "maxTotalCostWei", "steps", ...(kind === "g1" ? ["recipient"] : []),
  ]);
  const { instanceId, manifestHash, deadlineUtc, controlPath, steps: rawSteps } = value;
  if (value.schemaVersion !== "1" || value.chainId !== SEPOLIA_CHAIN_ID ||
      typeof instanceId !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(instanceId) ||
      typeof manifestHash !== "string" || !hashPattern.test(manifestHash) || /^0x0+$/.test(manifestHash) ||
      typeof deadlineUtc !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(deadlineUtc) ||
      typeof controlPath !== "string" || !isAbsolute(controlPath) || !Array.isArray(rawSteps) ||
      rawSteps.length < 1 || rawSteps.length > (kind === "g1" ? 1 : 5)) throw invalid();
  const deadline = Date.parse(deadlineUtc);
  if (!Number.isFinite(deadline) || new Date(deadline).toISOString().replace(".000Z", "Z") !== deadlineUtc) throw invalid();
  const steps = rawSteps.map((step, index) => parseStep(step, index, kind));
  const lastNonce = new Map<Role, number>();
  for (const step of steps) {
    const previous = lastNonce.get(step.role);
    if (previous !== undefined && step.nonce !== previous + 1) throw invalid();
    lastNonce.set(step.role, step.nonce);
  }
  if (steps.reduce((total, step) => total + step.limits.maxCostWei, 0n) > uint(value.maxTotalCostWei)) throw invalid();
  if (kind === "g2") {
    const offer = steps[0].action;
    const propose = steps[1]?.action;
    const accept = steps[4]?.action;
    if (offer.action !== "CREATE_OFFER" ||
        propose && (propose.action !== "CREATE_PROPOSAL" ||
          canonical(propose.args.expectedPolicy) !== canonical(offer.args.expectedPolicy)) ||
        accept && (accept.action !== "ACCEPT_PROPOSAL" || propose?.action !== "CREATE_PROPOSAL" ||
          accept.args.offerId !== propose.args.offerId ||
          canonical(accept.args.expectedPolicy) !== canonical(offer.args.expectedPolicy))) throw invalid();
  }
  return Object.freeze({
    kind, digest, instanceId, manifestHash: manifestHash as Hex, steps: Object.freeze(steps),
    recipient: kind === "g1" ? address(value.recipient) : undefined,
    open() {
      if (Date.now() >= deadline) return false;
      try {
        return readOperatorFile(controlPath, 16, { privateFile: true }).toString() === "open\n";
      } catch {
        return false;
      }
    },
  });
}

export function checkRehearsalBinding(profile: Rehearsal, binding: {
  instanceId: string; manifestHash: string; chainId: string;
}, resolve: (step: RehearsalStep) => { sender: string; target: string } | null) {
  if (binding.instanceId !== profile.instanceId || binding.chainId !== SEPOLIA_CHAIN_ID ||
      binding.manifestHash.toLowerCase() !== profile.manifestHash ||
      profile.steps.some((step) => {
        const call = resolve(step);
        return !call || call.sender.toLowerCase() !== step.sender || call.target.toLowerCase() !== step.target;
      })) throw invalid();
}

export function rehearsalStep(profile: Rehearsal | undefined, role: Role, action: DemoAction) {
  return profile?.steps.find((step) => step.role === role && canonical(step.action) === canonical(action.action === "ACCEPT_PROPOSAL" ?
    { ...action, args: { ...action.args, expectedTermsHash: minedTerms } } : action));
}

export function rehearsalLimits(step: RehearsalStep | undefined, limits: TransferFeeLimits): TransferFeeLimits {
  if (!step) return limits;
  const cap = (key: typeof feeKeys[number]) => step.limits[key] < limits[key] ? step.limits[key] : limits[key];
  return { maxGas: cap("maxGas"), maxFeePerGas: cap("maxFeePerGas"),
    maxPriorityFeePerGas: cap("maxPriorityFeePerGas"), maxCostWei: cap("maxCostWei") };
}

export function assertRehearsalDraft(step: RehearsalStep, draft: TransferDraft, data: Hex) {
  if (draft.chainId !== Number(SEPOLIA_CHAIN_ID) || draft.from.toLowerCase() !== step.sender ||
      draft.to.toLowerCase() !== step.target || draft.value !== 0n || draft.nonce !== step.nonce ||
      draft.data.toLowerCase() !== data.toLowerCase()) throw invalid();
}

export async function confirmRehearsalNonce(client: PublicClient, step: RehearsalStep) {
  const [chain, latest, pending] = await Promise.all([
    client.getChainId(), client.getTransactionCount({ address: step.sender, blockTag: "latest" }),
    client.getTransactionCount({ address: step.sender, blockTag: "pending" }),
  ]);
  if (chain !== Number(SEPOLIA_CHAIN_ID) || latest !== step.nonce || pending !== step.nonce) throw invalid();
  return pending;
}

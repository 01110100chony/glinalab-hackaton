import { RULE_FAILURE } from "@lapllace/contracts-api";
import { ERROR_CATALOG } from "../integration/errorCatalog.ts";
import type { PolicyCaseLeg, PolicySideOutcome } from "./policyImpactClient.ts";

const unavailable = "Motivo detalhado indisponível";
const unsignedDecimal = /^(0|[1-9][0-9]{0,77})$/;

// TransferRules.Failure v1: ordinal is the index + 1. The wallet bit has
// priority over the lower approval bits.
const ruleReasons = [
  [RULE_FAILURE.wallet_suspended_or_unlinked, "Carteira suspensa ou sem vínculo com um grupo"],
  [RULE_FAILURE.origin_not_approved, "Grupo de origem sem aprovação"],
  [RULE_FAILURE.recipient_not_approved, "Grupo de destino sem aprovação"],
  [RULE_FAILURE.approval_expired, ERROR_CATALOG.APPROVAL_EXPIRED.title],
  [RULE_FAILURE.jurisdiction, ERROR_CATALOG.JURISDICTION_BLOCKED.title],
  [RULE_FAILURE.lockup, "Carência em vigor"],
  [RULE_FAILURE.concentration, "Limite de concentração do grupo destinatário excedido"],
] as const;
const knownMask = ruleReasons.reduce((mask, [bit]) => mask | bit, 0);
const uint256Max = (1n << 256n) - 1n;

function failedStep(material: PolicySideOutcome["material"] | undefined): number | null {
  const step = material?.failedStep;
  return material?.allowed === false && typeof step === "number" && Number.isInteger(step) &&
    step >= 0 && step <= 2 ? step : null;
}

function primaryRule(material: PolicySideOutcome["material"]) {
  if (material.code !== "TRANSFER_RESTRICTED" ||
      typeof material.failureMask !== "string" || !/^[1-9][0-9]{0,2}$/.test(material.failureMask)) return null;
  const mask = Number(material.failureMask);
  if ((mask & ~knownMask) !== 0) return null;
  const primary = ruleReasons.findIndex(([bit]) => (mask & bit) !== 0);
  return primary >= 0 && primary + 1 === material.primaryFailure ? ruleReasons[primary] : null;
}

export function policyFailureReason(side: PolicySideOutcome): string | null {
  const material = side?.material;
  if (material?.allowed === true) return null;
  if (!material || failedStep(material) === null) return unavailable;

  if (material.code === "TRANSFER_RESTRICTED") return primaryRule(material)?.[1] ?? unavailable;

  if ((material.code === "BALANCE_TOO_LOW" || material.code === "ALLOWANCE_TOO_LOW") &&
      material.primaryFailure === 0 && material.failureMask === "0" &&
      unsignedDecimal.test(material.availableAtoms) && unsignedDecimal.test(material.requiredAtoms) &&
      BigInt(material.availableAtoms) < BigInt(material.requiredAtoms)) {
    return ERROR_CATALOG[material.code].title;
  }
  return unavailable;
}

export function policyConcentrationMargin(
  side: PolicySideOutcome,
  steps: readonly PolicyCaseLeg[],
): { atoms: string; asset: "EURf" | "USDf" } | null {
  const material = side?.material;
  const index = failedStep(material);
  if (index === null || primaryRule(material)?.[0] !== RULE_FAILURE.concentration) return null;

  const step = steps[index];
  if (!step || (step.asset !== 0 && step.asset !== 1)) return null;
  const { maxIncomingAtoms: atoms } = material;
  if (typeof atoms !== "string" || !unsignedDecimal.test(atoms) ||
      typeof step.amountAtoms !== "string" || !unsignedDecimal.test(step.amountAtoms)) return null;
  const amount = BigInt(step.amountAtoms);
  const margin = BigInt(atoms);
  return amount <= uint256Max && margin < amount ? { atoms, asset: step.asset === 0 ? "EURf" : "USDf" } : null;
}

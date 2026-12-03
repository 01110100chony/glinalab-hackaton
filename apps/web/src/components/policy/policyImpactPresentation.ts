import { RULE_FAILURE } from "@lapllace/contracts-api";
import { ERROR_CATALOG } from "../integration/errorCatalog.ts";
import type { PolicySideOutcome } from "./policyImpactClient.ts";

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

export function policyFailureReason(side: PolicySideOutcome): string | null {
  const material = side?.material;
  if (material?.allowed === true) return null;
  if (material?.allowed !== false || typeof material.failedStep !== "number" ||
      !Number.isInteger(material.failedStep) || material.failedStep < 0 || material.failedStep > 2) return unavailable;

  if (material.code === "TRANSFER_RESTRICTED") {
    if (typeof material.failureMask !== "string" || !/^[1-9][0-9]{0,2}$/.test(material.failureMask)) return unavailable;
    const mask = Number(material.failureMask);
    if ((mask & ~knownMask) !== 0) return unavailable;
    const primary = ruleReasons.findIndex(([bit]) => (mask & bit) !== 0);
    return primary >= 0 && primary + 1 === material.primaryFailure ? ruleReasons[primary][1] : unavailable;
  }

  if ((material.code === "BALANCE_TOO_LOW" || material.code === "ALLOWANCE_TOO_LOW") &&
      material.primaryFailure === 0 && material.failureMask === "0" &&
      unsignedDecimal.test(material.availableAtoms) && unsignedDecimal.test(material.requiredAtoms) &&
      BigInt(material.availableAtoms) < BigInt(material.requiredAtoms)) {
    return ERROR_CATALOG[material.code].title;
  }
  return unavailable;
}

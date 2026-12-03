import assert from "node:assert/strict";
import { test } from "node:test";
import { policyFailureReason } from "../../apps/web/src/components/policy/policyImpactPresentation.ts";
import type { PolicySideOutcome } from "../../apps/web/src/components/policy/policyImpactClient.ts";

const unavailable = "Motivo detalhado indisponível";

function outcome(material: Partial<PolicySideOutcome["material"]> = {}): PolicySideOutcome {
  return {
    material: {
      allowed: false, code: "TRANSFER_RESTRICTED", failedStep: 0, availableAtoms: "0", requiredAtoms: "0",
      failureMask: "0", primaryFailure: 0, availableAt: "0", maxIncomingAtoms: "0", ...material,
    },
    administrative: { code: "POLICY_CHANGED", requiresReconsent: true },
  };
}

test("labels all seven TransferRules v1 ordinals, including wallet priority over approval bits", () => {
  const cases = [
    [1, "15", "Carteira suspensa ou sem vínculo com um grupo"],
    [2, "1", "Grupo de origem sem aprovação"],
    [3, "2", "Grupo de destino sem aprovação"],
    [4, "4", "Aprovação expirada."],
    [5, "16", "Rota de jurisdição bloqueada."],
    [6, "96", "Carência em vigor"],
    [7, "64", "Limite de concentração do grupo destinatário excedido"],
  ] as const;
  for (const [primaryFailure, failureMask, reason] of cases) {
    assert.equal(policyFailureReason(outcome({ primaryFailure, failureMask })), reason);
  }
});

test("does not treat reconsent as a material denial", () => {
  assert.equal(policyFailureReason(outcome({ allowed: true, code: null, failedStep: null })), null);
  assert.equal(policyFailureReason(outcome({ code: null })), unavailable);
});

test("falls back on missing or inconsistent v1 failure evidence", () => {
  const cases: Partial<PolicySideOutcome["material"]>[] = [
    {},
    { primaryFailure: 8, failureMask: "128" },
    { primaryFailure: 7, failureMask: "192" },
    { primaryFailure: 2, failureMask: "9" },
    { primaryFailure: 7, failureMask: "064" },
    { primaryFailure: 7, failureMask: "64", failedStep: null },
    { primaryFailure: 7, failureMask: "64", code: "SNAPSHOT_UNAVAILABLE" },
    { primaryFailure: 4, failureMask: "16" },
    { primaryFailure: 5, failureMask: "32" },
    { primaryFailure: 6, failureMask: "64" },
  ];
  for (const material of cases) assert.equal(policyFailureReason(outcome(material)), unavailable);
});

test("distinguishes insufficient balance and spending allowance from eligibility", () => {
  const amounts = { availableAtoms: "10", requiredAtoms: "11" };
  assert.equal(policyFailureReason(outcome({ code: "BALANCE_TOO_LOW", ...amounts })), "Saldo insuficiente.");
  assert.equal(policyFailureReason(outcome({ code: "ALLOWANCE_TOO_LOW", ...amounts })), "Autorização de gasto insuficiente.");
  assert.equal(policyFailureReason(outcome({ code: "BALANCE_TOO_LOW", ...amounts, primaryFailure: 2 })), unavailable);
  assert.equal(policyFailureReason(outcome({ code: "BALANCE_TOO_LOW", requiredAtoms: "0" })), unavailable);
});

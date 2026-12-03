import assert from "node:assert/strict";
import { test } from "node:test";
import { policyConcentrationMargin, policyFailureReason } from "../../apps/web/src/components/policy/policyImpactPresentation.ts";
import { simulateLocalPolicyScenario } from "../../apps/web/src/components/policy/policyImpactClient.ts";
import type { PolicyCaseLeg, PolicySideOutcome } from "../../apps/web/src/components/policy/policyImpactClient.ts";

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

test("concentration margin belongs to the validated failed leg, including zero headroom", () => {
  const steps: PolicyCaseLeg[] = [
    { asset: 0, from: "seller", to: "buyer", amountAtoms: "30" },
    { asset: 1, from: "buyer", to: "seller", amountAtoms: "32" },
  ];
  const blocked = { primaryFailure: 7, failureMask: "64", maxIncomingAtoms: "10" };
  assert.deepEqual(policyConcentrationMargin(outcome(blocked), steps), { atoms: "10", asset: "EURf" });
  assert.deepEqual(policyConcentrationMargin(outcome({ ...blocked, failedStep: 1, maxIncomingAtoms: "0" }), steps),
    { atoms: "0", asset: "USDf" });
  for (const material of [
    { failedStep: -1 }, { failedStep: 0.5 }, { failedStep: 2 }, { failedStep: null }, { allowed: true },
    { primaryFailure: 5, failureMask: "80" }, { failureMask: "80" }, { primaryFailure: 6 },
    { maxIncomingAtoms: "030" }, { maxIncomingAtoms: "30" }, { maxIncomingAtoms: "31" },
    { maxIncomingAtoms: String((1n << 256n) - 1n) },
  ]) {
    assert.equal(policyConcentrationMargin(outcome({ ...blocked, ...material }), steps), null);
  }
  for (const invalid of [{ asset: 2 }, { amountAtoms: "0" }, { amountAtoms: "03" }, { amountAtoms: String(1n << 256n) }]) {
    assert.equal(policyConcentrationMargin(outcome(blocked), [{ ...steps[0], ...invalid }]), null);
  }
});

test("local outcomes use v1 reasons and identify the asset of the blocked route", () => {
  const active = {
    formatVersion: "1", eur: { capBps: "2500", lockDurationSeconds: "0" },
    usd: { capBps: "2500", lockDurationSeconds: "0" }, pairsMask: "576",
  };
  const compare = (patch: Partial<typeof active>) => simulateLocalPolicyScenario(active, { ...active, ...patch }).cases[1];
  const cap = compare({ eur: { ...active.eur, capBps: "1000" } });
  assert.equal(policyFailureReason(cap.candidate), "Limite de concentração do grupo destinatário excedido");
  assert.deepEqual(policyConcentrationMargin(cap.candidate, cap.steps), { atoms: "10000000", asset: "EURf" });
  const lock = compare({ eur: { ...active.eur, lockDurationSeconds: "1209600" } });
  assert.equal(policyFailureReason(lock.candidate), "Carência em vigor");
  assert.equal(policyConcentrationMargin(lock.candidate, lock.steps), null);
  for (const [pairsMask, step] of [["64", 1], ["512", 0], ["0", 0]] as const) {
    const route = compare({ pairsMask, eur: { ...active.eur, capBps: "1000" } });
    assert.equal(policyFailureReason(route.candidate), "Rota de jurisdição bloqueada.");
    assert.equal(route.candidate.material.failedStep, step);
    assert.equal(route.steps[step].asset, step);
    assert.equal(route.candidate.material.requiredAtoms, route.steps[step].amountAtoms);
    assert.equal(policyConcentrationMargin(route.candidate, route.steps), null);
  }
});

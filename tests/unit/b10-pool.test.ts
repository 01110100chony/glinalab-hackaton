import assert from "node:assert/strict";
import { test } from "node:test";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";

const address = (value: number) => `0x${value.toString(16).padStart(40, "a")}`;
const hash32 = (value: number) => `0x${value.toString(16).padStart(64, "b")}`;

function instance(index: number, status: "ready" | "unavailable" = "ready") {
  const offset = index * 100;
  return {
    instanceId: `sepolia-transfer-${index}`,
    scenario: "transfer",
    status,
    contracts: {
      EURf: address(offset + 1),
      USDf: address(offset + 2),
      eligibilityRegistry: address(offset + 3),
      policyRegistry: address(offset + 4),
    },
    controllers: { eligibilityAdministrator: address(1), policyProposer: address(2) },
    accounts: {
      sender: {
        address: address(offset + 5),
        groupId: hash32(1),
        keyRef: `key:00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      },
      approved: { address: address(offset + 6), groupId: hash32(2) },
      "not-approved": { address: address(offset + 7), groupId: hash32(3) },
      "blocked-jurisdiction": { address: address(offset + 8), groupId: hash32(4) },
      "concentration-target": { address: address(offset + 9), groupId: hash32(2) },
    },
    expectedPolicy: { configHash: hash32(index), activationEpoch: "1" },
  };
}

function validate(...instances: unknown[]) {
  return validateRealPoolCatalog({ chainId: "11155111", instances });
}

function uppercase(value: string) {
  return `0x${value.slice(2).toUpperCase()}`;
}

test("accepts disjoint Sepolia deployments and returns immutable inspection metadata", () => {
  const first = instance(1);
  const second = instance(2);
  first.contracts.EURf = uppercase(first.contracts.EURf);
  const { chainId, readyInstances } = validate(first, second, instance(3, "unavailable"));

  assert.equal(chainId, "11155111");
  assert.deepEqual(readyInstances.map(({ instanceId }) => instanceId), [first.instanceId, second.instanceId]);
  assert.equal(readyInstances[0].contracts.EURf, first.contracts.EURf.toLowerCase());
  assert.equal(readyInstances[0].accounts.sender.keyRef, first.accounts.sender.keyRef);
  assert.equal(readyInstances[0].accounts.recipients.approved.groupId,
    readyInstances[0].accounts.recipients["concentration-target"].groupId);
  assert.ok(Object.isFrozen(readyInstances));
  assert.ok(Object.isFrozen(readyInstances[0].accounts.recipients.approved));
  assert.ok(!Object.hasOwn(readyInstances[0], "id")); // Cannot feed ScenarioPool's reusable lease interface.
});

test("rejects missing, incomplete, malformed or unexpected configuration fields", () => {
  const valid = instance(1);
  const { EURf, USDf, eligibilityRegistry } = valid.contracts;
  const missingRegistry = { EURf, USDf, eligibilityRegistry };
  const { approved, ...missingRole } = valid.accounts;
  const badEntries = [
    { ...valid, status: "pending" },
    { ...valid, scenario: "market" },
    { ...valid, instanceId: "" },
    { ...valid, contracts: missingRegistry },
    { ...valid, contracts: { ...valid.contracts, EURf: "0x" + "0".repeat(40) } },
    { ...valid, controllers: { policyProposer: address(2) } },
    { ...valid, accounts: missingRole },
    { ...valid, accounts: { ...valid.accounts, approved: { ...approved, groupId: "0x00" } } },
    { ...valid, accounts: { ...valid.accounts, sender: { ...valid.accounts.sender, keyRef: "not-an-opaque-reference" } } },
    { ...valid, accounts: { ...valid.accounts, sender: { ...valid.accounts.sender, privateKey: "fixture-only" } } },
    { ...valid, expectedPolicy: { ...valid.expectedPolicy, activationEpoch: "18446744073709551616" } },
  ];
  for (const entry of badEntries) {
    assert.throws(() => validate(instance(2), entry), { message: "Invalid real scenario catalog" });
  }
  const sparseInstances = Array<unknown>(2);
  sparseInstances[1] = valid;
  assert.throws(() => validateRealPoolCatalog({ chainId: "11155111", instances: sparseInstances }), {
    message: "Invalid real scenario catalog",
  });
  assert.throws(() => validateRealPoolCatalog(undefined), { message: "Invalid real scenario catalog" });
  assert.throws(() => validateRealPoolCatalog({ chainId: "1", instances: [valid] }), {
    message: "Invalid real scenario catalog",
  });
});

test("rejects resource overlap within and across scenarios, including unavailable instances", () => {
  const first = instance(1);
  const second = instance(2, "unavailable");
  const overlap = [
    { ...second, instanceId: first.instanceId },
    { ...second, expectedPolicy: { ...first.expectedPolicy, configHash: uppercase(first.expectedPolicy.configHash) } },
    ...Object.keys(first.contracts).map((role) => ({
      ...second,
      contracts: { ...second.contracts, [role]: uppercase(first.contracts[role as keyof typeof first.contracts]) },
    })),
    { ...second, contracts: { ...second.contracts, EURf: second.contracts.USDf } },
    { ...second, contracts: { ...second.contracts, EURf: first.accounts.sender.address } },
    { ...second, accounts: { ...second.accounts, approved: first.accounts["not-approved"] } },
    { ...second, accounts: { ...second.accounts, approved: second.accounts["concentration-target"] } },
    { ...second, accounts: {
      ...second.accounts, sender: { ...second.accounts.sender, keyRef: first.accounts.sender.keyRef },
    } },
  ];
  for (const entry of overlap) {
    assert.throws(() => validate(first, entry), { message: "Duplicate resource in real scenario catalog" });
  }
  assert.throws(() => validate(first, {
    ...second, controllers: { ...second.controllers, policyProposer: uppercase(first.accounts.sender.address) },
  }), { message: "Privileged address overlaps a scenario resource" });
});

test("rejects empty catalogs and catalogs with no declared-ready instances", () => {
  assert.throws(() => validate(), { message: "No declared-ready instances in real scenario catalog" });
  assert.throws(() => validate(instance(1, "unavailable")), {
    message: "No declared-ready instances in real scenario catalog",
  });
});

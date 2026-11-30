import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { decodeFunctionData, getAddress, keccak256, toHex } from "viem";
import { createSeedPlan, readRegistryAbi } from "./g1-seed-plan.mjs";

const documentation = await readFile(new URL("./g1-seed-plan.md", import.meta.url), "utf8");
const synthetic = JSON.parse(documentation.match(/<!-- g1-seed-synthetic -->\s*```json\s+([\s\S]+?)\s+```/)[1]);
const abi = await readRegistryAbi();
const publicGroups = ["sender", "approved", "not-approved", "blocked-jurisdiction", "concentration-target"];
const expectedLinks = [
  ["sender", "sender"],
  ["approved", "approved"],
  ["approved-aux", "approved"],
  ["not-approved", "not-approved"],
  ["blocked-jurisdiction", "blocked-jurisdiction"],
  ["concentration-target", "concentration-target"],
  ["concentration-aux", "concentration-target"],
  ["reserve", "reserve"],
];

test("emite os mesmos 19 payloads do ensaio G1, na mesma ordem", () => {
  const { planKeccak256, ...plan } = createSeedPlan(synthetic, abi);
  assert.equal(plan.scenario, "synthetic");
  assert.equal(plan.chainId, "31337");
  assert.equal(plan.abiSha256, "5f3e976adfc5f3df97df966fdaceecdac1e1bf183a6b9aa3d33ab5ecff3ecc9e");
  assert.deepEqual(plan.steps.map(({ id }) => id), [
    ...[...publicGroups, "reserve"].map((role) => `register:${role}`),
    ...publicGroups.map((role) => `configure:${role}`),
    ...expectedLinks.map(([role]) => `link:${role}`),
  ]);
  // Keccak dos bytes concatenados de local-plan.json, steps.slice(2, 21).
  assert.equal(
    keccak256(`0x${plan.steps.map(({ calldata }) => calldata.slice(2)).join("")}`),
    "0xf413bdec1e6bfdcea3962494ceb8a32a57021ec8504452e722e0ca401806422c",
  );
  for (const [index, step] of plan.steps.entries()) {
    assert.equal(step.order, index + 1);
    assert.equal(step.functionName, decodeFunctionData({ abi, data: step.calldata }).functionName);
    assert.equal(step.calldataKeccak256, keccak256(step.calldata));
  }
  assert.equal(planKeccak256, keccak256(toHex(JSON.stringify(plan))));
  assert.deepEqual(createSeedPlan(structuredClone(synthetic), abi), { ...plan, planKeccak256 });
});

test("explicita recibos, dependências e efeitos de cada fase", () => {
  const { prerequisites, steps } = createSeedPlan(synthetic, abi);
  for (const role of ["eligibilityRegistry", "policyRegistry"]) {
    assert.equal(prerequisites[role].address, getAddress(synthetic[role].address));
    assert.deepEqual(prerequisites[role].receipt, synthetic[role].receipt);
  }
  for (const step of steps.slice(0, 6)) {
    const role = step.id.split(":")[1];
    const group = synthetic.groups[role];
    assert.equal(step.functionName, "registerGroup");
    assert.deepEqual(step.dependsOn, ["eligibilityRegistry", "policyRegistry"]);
    assert.deepEqual(step.verify, {
      event: "GroupConfigured",
      groupId: group.groupId,
      groupState: { approved: false, jurisdiction: 0, validUntil: "0", epoch: "1" },
      baseAt: { EUR: group.eurBaseAt, USD: group.usdBaseAt },
    });
  }
  for (const [index, step] of steps.slice(6, 11).entries()) {
    const role = publicGroups[index];
    assert.equal(step.functionName, "configureGroup");
    assert.deepEqual(step.dependsOn, [`register:${role}`]);
    assert.deepEqual(step.verify, {
      event: "GroupConfigured",
      groupId: synthetic.groups[role].groupId,
      groupState: {
        approved: role !== "not-approved",
        jurisdiction: [1, 2, 1, 3, 1][index],
        validUntil: synthetic.validUntil,
        epoch: "2",
      },
    });
  }
  for (const [index, step] of steps.slice(11).entries()) {
    const [role, group] = expectedLinks[index];
    const dependencies = [`register:${group}`];
    if (group !== "reserve") dependencies.push(`configure:${group}`);
    assert.equal(step.functionName, "linkWallet");
    assert.deepEqual(step.dependsOn, dependencies);
    assert.deepEqual(step.verify, {
      event: "WalletLinked",
      wallet: getAddress(synthetic.wallets[role]),
      walletState: { groupId: synthetic.groups[group].groupId, suspended: false, epoch: "1" },
    });
  }
});

test("aceita marcos distintos por moeda e os extremos representáveis de uint64", () => {
  const input = structuredClone(synthetic);
  input.groups.sender.eurBaseAt = "0";
  input.groups.sender.usdBaseAt = "18446744073709551615";
  input.validUntil = input.groups.sender.usdBaseAt;
  const { steps } = createSeedPlan(input, abi);
  const decode = ({ calldata: data }) => decodeFunctionData({ abi, data }).args;
  assert.deepEqual(decode(steps[0]), [input.groups.sender.groupId, 0n, 18446744073709551615n]);
  assert.deepEqual(decode(steps[6]), [input.groups.sender.groupId, true, 1, 18446744073709551615n]);
});

test("rejeita entradas incompletas, ambíguas e fora do domínio público", () => {
  const cases = [
    [(x) => { x.chainId = "1"; }, /chainId/],
    [(x) => { delete x.wallets["approved-aux"]; }, /wallets: campos esperados/],
    [(x) => { delete x.groups.reserve; }, /groups: campos esperados/],
    [(x) => { delete x.eligibilityRegistry.receipt; }, /eligibilityRegistry: campos esperados/],
    [(x) => { delete x.policyRegistry.receipt.blockHash; }, /policyRegistry.receipt: campos esperados/],
    [(x) => { x.validUntil = "18446744073709551616"; }, /validUntil:.*uint64/],
    [(x) => { x.validUntil = 1798608000; }, /validUntil:.*uint64/],
    [(x) => { x.groups.reserve.eurBaseAt = "-1"; }, /eurBaseAt:.*uint64/],
    [(x) => { x.groups.sender.usdBaseAt = "18446744073709551616"; }, /usdBaseAt:.*uint64/],
    [(x) => { x.groups.sender.eurBaseAt = " 1"; }, /eurBaseAt:.*uint64/],
    [(x) => { x.groups.approved.groupId = `0x${x.groups.sender.groupId.slice(2).toUpperCase()}`; }, /groups.groupId: valor duplicado/],
    [(x) => { x.groups.sender.groupId = `0x${"0".repeat(64)}`; }, /groupId: bytes32 inválido ou zero/],
    [(x) => { x.wallets.approved = getAddress(x.wallets.sender); }, /wallets: valor duplicado/],
    [(x) => { x.wallets.sender = `0x${"0".repeat(40)}`; }, /wallets.sender: endereço inválido ou zero/],
    [(x) => { x.wallets.sender = x.deploymentSigner; }, /wallets: endereço privilegiado/],
    [(x) => { x.eligibilityRegistry.administrator = x.wallets.sender; }, /wallets: endereço privilegiado/],
    [(x) => { x.policyRegistry.proposer = x.wallets.sender; }, /wallets: endereço privilegiado/],
    [(x) => { x.wallets.sender = x.policyRegistry.address; }, /wallets: endereço privilegiado/],
    [(x) => { x.policyRegistry.address = getAddress(x.eligibilityRegistry.address); }, /registries: valor duplicado/],
    [(x) => { x.policyRegistry.receipt.transactionHash = x.eligibilityRegistry.receipt.transactionHash; }, /recibos: valor duplicado/],
    [(x) => { x.policyRegistry.receipt.blockNumber = "0"; }, /recibos: blocos incompatíveis/],
    [(x) => { x.policyRegistry.receipt.blockNumber = "1"; }, /recibos: blocos incompatíveis/],
    [(x) => { x.policyRegistry.receipt.transactionHash = "0xabcd"; }, /transactionHash: bytes32 inválido/],
    [(x) => { x.groups.sender.keyRef = "sentinela-sintética"; }, /groups.sender: campos esperados/],
  ];
  for (const [mutate, expected] of cases) {
    const input = structuredClone(synthetic);
    mutate(input);
    assert.throws(() => createSeedPlan(input, abi), expected);
  }
});

test("CLI gera JSON e mantém entradas inválidas fora da saída e do diagnóstico", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "g1-seed-plan-"));
  const input = join(dir, "input.json");
  t.after(async () => {
    await rm(input, { force: true });
    await rmdir(dir);
  });
  const script = fileURLToPath(new URL("./g1-seed-plan.mjs", import.meta.url));
  const run = () => spawnSync(process.execPath, [script, input], { encoding: "utf8" });

  await writeFile(input, JSON.stringify(synthetic));
  const valid = run();
  assert.equal(valid.status, 0, valid.stderr);
  assert.deepEqual(JSON.parse(valid.stdout), createSeedPlan(synthetic, abi));

  await writeFile(input, '{"unexpected":"sentinela-sintética"');
  const invalid = run();
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, "");
  assert.match(invalid.stderr, /Entrada JSON inválida/);
  assert.doesNotMatch(invalid.stderr, /sentinela/);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, Hash } from "viem";
import { createLocalCustodianService, createReserveMonitor } from "../../packages/server/src/reserve/pilot.ts";
import type { ReserveAttestation, ReserveReader } from "../../packages/server/src/reserve/pilot.ts";

const address = (n: number) => `0x${String(n).padStart(40, "0")}` as Address;
const hash = (n: number) => `0x${String(n).padStart(64, "0")}` as Hash;
const binding = { chainId: 31337, target: address(1), custodian: address(2), minter: address(3) };
const first = { coverageAtoms: 125n, observedAt: 10n, validUntil: 30n, nonce: 1n };
const next = { coverageAtoms: 150n, observedAt: 20n, validUntil: 40n, nonce: 2n };

function fixture() {
  const chain = { id: binding.chainId, block: { number: 4n, hash: hash(4), timestamp: 20n }, canonicalHash: hash(4),
    attestation: first as ReserveAttestation | null, totalSupply: 100n, mintPaused: false, custodian: binding.custodian };
  const reader: ReserveReader = {
    getChainId: async () => chain.id,
    head: async () => ({ ...chain.block }),
    atNumber: async (number) => {
      assert.equal(number, chain.block.number);
      return { ...chain.block, hash: chain.canonicalHash };
    },
    read: async (target, pinned) => {
      assert.equal(target, binding.target);
      assert.deepEqual(pinned, { blockHash: chain.block.hash, requireCanonical: true });
      return { attestation: chain.attestation, totalSupply: chain.totalSupply, mintPaused: chain.mintPaused,
        custodian: chain.custodian, minter: binding.minter };
    },
  };
  return { chain, reader, monitor: createReserveMonitor(binding, reader) };
}

test("Reserve Monitor derives capacity and separates manual pause from automatic guards at one pinned block", async () => {
  const { chain, monitor } = fixture();
  const result = await monitor.snapshot();
  assert.deepEqual(result.snapshot, { blockNumber: "4", blockHash: hash(4), blockTimestamp: "20" });
  assert.equal(result.origin, "eth_call");
  assert.equal(result.totalSupplyAtoms, "100");
  assert.equal(result.coverageAtoms, "125");
  assert.equal(result.headroomAtoms, "25");
  assert.equal(result.mintCapacityAtoms, "25");
  assert.equal(result.automaticGuard, "CLEAR");
  chain.mintPaused = true;
  const paused = await monitor.snapshot();
  assert.equal(paused.manualPause, true);
  assert.equal(paused.automaticGuard, "CLEAR");
  assert.equal(paused.mintCapacityAtoms, "0");
  chain.attestation = null;
  const missing = await monitor.snapshot();
  assert.equal(missing.automaticGuard, "MISSING");
  assert.equal(missing.coverageAtoms, null);
  chain.attestation = { ...first, validUntil: chain.block.timestamp };
  const expired = await monitor.snapshot();
  assert.equal(expired.automaticGuard, "EXPIRED");
  assert.equal(expired.headroomAtoms, "25");
  assert.equal(expired.mintCapacityAtoms, "0");
  chain.mintPaused = false;
  chain.totalSupply = 126n;
  chain.attestation = first;
  assert.equal((await monitor.snapshot()).automaticGuard, "INSUFFICIENT");
  chain.totalSupply = first.coverageAtoms;
  const exact = await monitor.snapshot();
  assert.equal(exact.automaticGuard, "CLEAR");
  assert.equal(exact.mintCapacityAtoms, "0");
});

test("Reserve Monitor refuses reorg, wrong chain or unexpected on-chain role bindings", async () => {
  const { chain, monitor } = fixture();
  chain.canonicalHash = hash(90);
  await assert.rejects(monitor.snapshot());
  chain.canonicalHash = chain.block.hash;
  chain.id = 11155111;
  await assert.rejects(monitor.snapshot());
  chain.id = binding.chainId;
  chain.custodian = binding.minter;
  await assert.rejects(monitor.snapshot());
});

test("local custodian compares without writes and passes only a current draft to the operator", async () => {
  const { monitor, reader, chain } = fixture();
  let submissions = 0;
  const operator = { account: binding.custodian, submit: async (input: unknown) => {
    assert.deepEqual(input, { chainId: 31337, target: binding.target, candidate: next, expectedBlockHash: hash(4) });
    submissions++;
    return hash(80);
  } };
  assert.throws(() => createLocalCustodianService(monitor, { ...operator, account: binding.minter }));
  assert.throws(() => createLocalCustodianService(createReserveMonitor({ ...binding, chainId: 11155111 }, reader), operator));
  const service = createLocalCustodianService(monitor, operator);
  const repeatedObservation = { ...next, observedAt: first.observedAt };
  await assert.rejects(service.prepare(repeatedObservation));
  await assert.rejects(service.publish(repeatedObservation, hash(4)));
  const draft = await service.prepare(next);
  assert.equal(draft.before.mintCapacityAtoms, "25");
  assert.equal(draft.proposed.mintCapacityAtoms, "50");
  assert.equal(submissions, 0);
  await assert.rejects(service.publish(next, hash(5)));
  await assert.rejects(service.publish({ ...next, nonce: 3n }, draft.expectedBlockHash));
  await assert.rejects(service.publish({ ...next, observedAt: 9n }, draft.expectedBlockHash));
  await assert.rejects(service.publish({ ...next, observedAt: 21n }, draft.expectedBlockHash));
  assert.equal(submissions, 0);
  assert.deepEqual(await service.publish(draft.candidate, draft.expectedBlockHash), { status: "submitted", txHash: hash(80) });
  assert.equal(submissions, 1);
  assert.equal((await monitor.snapshot()).mintCapacityAtoms, "25", "submission is not an observed attestation");
  chain.attestation = next;
  chain.block = { number: 5n, hash: hash(5), timestamp: 21n };
  chain.canonicalHash = hash(5);
  assert.equal((await monitor.snapshot()).mintCapacityAtoms, "50");
  await assert.rejects(service.publish(draft.candidate, draft.expectedBlockHash));
});

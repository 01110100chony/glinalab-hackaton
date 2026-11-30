import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeErrorResult, parseAbi, toHex } from "viem";
import { planNegativeBudget, verifySimulatedTransfer } from "./i10-negative.mjs";

test("reserves the allowed transfer and rounds each independent cap up", () => {
  const args = { estimate: 80001n, allowedEstimate: 110003n, baseFee: 8n, pendingBaseFee: 11n, balance: 10n ** 15n };
  const plan = planNegativeBudget(args);
  assert.equal(plan.gasLimit, 100002n);
  assert.equal(plan.allowedGasLimit, 137504n);
  assert.equal(plan.maxFee, 100000022n);
  assert.equal(plan.allowedReserveFee, 1000000000n);
  assert.equal(plan.totalReserve, 100002n * 100000022n + 137504n * 1000000000n);
  assert.equal(planNegativeBudget({ ...args, balance: plan.totalReserve }).canFundBoth, true);
  assert.equal(planNegativeBudget({ ...args, balance: plan.totalReserve - 1n }).canFundBoth, false);
});

test("accepts only a measured ABI revert consistent with canonical preview", () => {
  const abi = parseAbi(["error TransferRestricted(uint8,uint256,uint64,uint256)"]);
  const head = { number: "0x15", hash: toHex(4, { size: 32 }) };
  const decision = { availableAt: 1800000000n, maxIncomingAtoms: 250000000n };
  const encode = (mask) => encodeErrorResult({ abi, errorName: "TransferRestricted",
    args: [3, mask, decision.availableAt, decision.maxIncomingAtoms] });
  const sample = { status: "0x0", logs: [], gasUsed: "0x13881", returnData: encode(2n) };
  const verify = (call, parentHash = head.hash) => verifySimulatedTransfer([
    { number: "0x16", parentHash, calls: [call] },
  ], head, decision, 2n);
  assert.equal(verify(sample).gasUsed, 80001n);
  assert.equal(verify({ ...sample, returnData: "0x", error: { data: sample.returnData } }).returnData, sample.returnData);
  assert.throws(() => verify({ ...sample, returnData: encode(16n) }), /diverge/);
  assert.throws(() => verify({ ...sample, status: "0x1" }), /revert ABI/);
  assert.throws(() => verify({ ...sample, logs: [{}] }), /revert ABI/);
  assert.throws(() => verify(sample, toHex(6, { size: 32 })), /snapshot/);
});

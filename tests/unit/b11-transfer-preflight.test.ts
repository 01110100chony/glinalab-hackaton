import assert from "node:assert/strict";
import { test } from "node:test";
import {
  custom, decodeFunctionData, encodeErrorResult, encodeFunctionResult, keccak256, RpcRequestError,
} from "viem";
import type { Abi, Address, Hash, Hex } from "viem";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { createTransferPreflight } from "../../packages/chain/src/transfer-preflight.ts";

function hex32(value: number): Hash { return `0x${value.toString(16).padStart(64, "0")}`; }
function address(value: number): Address { return `0x${value.toString(16).padStart(40, "0")}`; }

const bytecode = "0x6000";
const codeHash = keccak256(bytecode);
const hash = hex32(1);
const configHash = hex32(2);
const deployment = {
  manifestHash: hex32(3),
  targets: {
    EURf: { address: address(1), codeHash },
    USDf: { address: address(2), codeHash },
    eligibilityRegistry: { address: address(3), codeHash },
    policyRegistry: { address: address(4), codeHash },
  },
  sender: address(10),
  recipients: {
    approved: address(11),
    "not-approved": address(12),
    "blocked-jurisdiction": address(13),
    "concentration-target": address(14),
  },
};
const { sender, recipients, targets } = deployment;

function fixture(options: { reorg?: boolean; missing?: boolean; offline?: boolean; wrongNetwork?: boolean; wrongCode?: boolean } = {}) {
  let observedHeaders = 0;
  let calls = 0;
  const transport = custom({
    async request({ method, params }) {
      calls++;
      if (options.offline) throw new Error("fixture provider unavailable");
      if (method === "eth_chainId") return options.wrongNetwork ? "0x1" : "0x7a69";
      if (method === "eth_getBlockByNumber") {
        if (options.missing) return null;
        assert.equal(params?.[0], "0x2a");
        return { number: "0x2a", hash: options.reorg && observedHeaders++ > 0 ? hex32(9) : hash, timestamp: "0x100" };
      }
      assert.deepEqual(params?.[1], { blockHash: hash, requireCanonical: true });
      if (method === "eth_getCode") return options.wrongCode ? "0x6001" : bytecode;
      assert.equal(method, "eth_call");
      const call = params?.[0] as { to: Address; from?: Address; data: Hex };
      const currency = call.to === targets.EURf.address ? 0 : call.to === targets.USDf.address ? 1 : undefined;
      const abi: Abi = currency !== undefined ? restrictedCurrencyAbi : call.to === targets.policyRegistry.address
        ? policyRegistryAbi : eligibilityRegistryAbi;
      const { functionName, args } = decodeFunctionData({ abi, data: call.data });
      const wallet = typeof args?.[0] === "string" ? args[0].toLowerCase() : args?.[0];
      const amount = args?.[2] ?? args?.[1];
      const denied = wallet === recipients["not-approved"] || (typeof args?.[1] === "string" && args[1].toLowerCase() === recipients["not-approved"]);
      let result: unknown;
      switch (functionName) {
        case "asset": result = currency; break;
        case "eligibilityRegistry": result = targets.eligibilityRegistry.address; break;
        case "policyRegistry": result = targets.policyRegistry.address; break;
        case "activePolicy": result = { configHash, activationEpoch: 1n }; break;
        case "walletState": result = { groupId: wallet === sender ? hex32(10) : hex32(11), suspended: false, epoch: 1n }; break;
        case "balanceOf": result = wallet === sender ? 50n : 0n; break;
        case "groupBalance": result = wallet === hex32(10) ? 50n : 0n; break;
        case "fixedSupply": result = 1000n; break;
        case "previewTransfer":
          assert.equal(wallet, sender);
          assert.notEqual(amount, 0n);
          result = {
            failureMask: denied ? 2n : 0n, availableAt: 0n, maxIncomingAtoms: 1000n,
            configHash, activationEpoch: 1n, primaryFailure: denied ? 3 : 0,
          };
          break;
        case "transfer": {
          assert.equal(call.from?.toLowerCase(), sender);
          const reason = denied && amount !== 0n ? encodeErrorResult({
            abi: restrictedCurrencyAbi, errorName: "TransferRestricted", args: [3, 2n, 0n, 1000n],
          }) : typeof amount === "bigint" && amount > 50n ? encodeErrorResult({
            abi: restrictedCurrencyAbi, errorName: "ERC20InsufficientBalance", args: [sender, 50n, amount],
          }) : undefined;
          if (reason) {
            throw new RpcRequestError({ url: "http://127.0.0.1", body: { method, params }, error: { code: 3, message: "execution reverted", data: reason } });
          }
          result = true;
          break;
        }
        default: throw new Error(`Unexpected ABI method ${functionName}`);
      }
      return encodeFunctionResult({ abi, functionName, result });
    },
  }, { retryCount: 0 });
  return { run: createTransferPreflight(transport, { kind: "anvil" }, deployment), calls: () => calls };
}

function transfer(asset = "EURf", recipientRole = "approved", amountAtoms = "1") {
  return { action: "TRANSFER", args: { asset, recipientRole, amountAtoms } };
}

test("reports allowed EURf and denied USDf from the same canonical snapshot", async () => {
  const { run } = fixture();
  const [allowed, denied] = await Promise.all([
    run(transfer(), 42n), run(transfer("USDf", "not-approved"), 42n),
  ]);
  assert.ok(allowed.ok);
  assert.ok(denied.ok);
  assert.deepEqual(allowed.snapshot, { manifestHash: deployment.manifestHash, blockNumber: "42", blockHash: hash, blockTimestamp: "256" });
  assert.deepEqual(denied.snapshot, allowed.snapshot);
  assert.equal(allowed.origin, "eth_call");
  assert.equal(denied.origin, "eth_call");
  assert.deepEqual(denied.policyRef, { configHash, activationEpoch: "1" });
  assert.equal(allowed.materialResult?.allowed, true);
  assert.equal(allowed.execution.allowed, true);
  assert.equal(denied.materialResult?.allowed, false);
  assert.equal(denied.materialResult?.failureMask, "2");
  assert.equal(denied.materialResult?.primaryReason, "RECIPIENT_NOT_APPROVED");
  assert.deepEqual(denied.execution, { allowed: false, code: "TRANSFER_RESTRICTED" });
  assert.deepEqual(allowed.sender, { groupId: hex32(10), balanceAtoms: "50", groupBalanceAtoms: "50" });
  assert.deepEqual(allowed.recipient, { groupId: hex32(11), balanceAtoms: "0", groupBalanceAtoms: "0" });
  assert.equal(allowed.supplyAtoms, "1000");
  assert.doesNotThrow(() => JSON.stringify(denied));
});

test("keeps ERC20 failure separate and rejects zero at the v1 boundary", async () => {
  const { run } = fixture();
  const lowBalance = await run(transfer("EURf", "approved", "51"), 42n);
  assert.ok(lowBalance.ok);
  assert.equal(lowBalance.materialResult?.allowed, true);
  assert.deepEqual(lowBalance.execution, { allowed: false, code: "BALANCE_TOO_LOW" });
  const zero = await run(transfer("EURf", "not-approved", "0"), 42n);
  assert.deepEqual(zero, { ok: false, code: "INVALID_INPUT" });
});

test("fails closed on invalid input, unauthorized chain, wrong bytecode, absent state, reorg and RPC errors", async () => {
  const invalid = fixture();
  const input = transfer();
  assert.deepEqual(await invalid.run({ ...input, args: { ...input.args, to: address(99) } }, 42n), { ok: false, code: "INVALID_INPUT" });
  assert.deepEqual(await invalid.run({ action: "APPROVE_SPEND", args: { asset: "EURf", amountAtoms: "1" } }, 42n),
    { ok: false, code: "INVALID_INPUT" });
  assert.equal(invalid.calls(), 0);
  assert.deepEqual(await fixture({ wrongNetwork: true }).run(input, 42n), { ok: false, code: "NOT_AUTHORIZED" });
  for (const failure of [{ wrongCode: true }, { missing: true }, { reorg: true }]) {
    assert.deepEqual(await fixture(failure).run(input, 42n), { ok: false, code: "SNAPSHOT_UNAVAILABLE" });
  }
  assert.deepEqual(await fixture({ offline: true }).run(input, 42n), { ok: false, code: "RPC_UNAVAILABLE" });
});

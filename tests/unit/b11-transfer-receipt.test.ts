import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { custom, encodeFunctionData } from "viem";
import { restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { openLeaseStore } from "../../packages/server/src/session/leases.ts";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";
import { openTransferActionStore } from "../../packages/server/src/transfer/action-store.ts";
import { createTransferReconciler } from "../../packages/server/src/transfer/reconcile-transfer.ts";

const addr = (n: number): `0x${string}` => `0x${n.toString(16).padStart(40, "0")}`;
const hash = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, "0")}`;
const txHash = hash(1);
const blockHash = hash(2);
const nonce = "9007199254740993";
const input = { action: "TRANSFER", args: { asset: "USDf", recipientRole: "approved", amountAtoms: "5" } };
const binding = {
  chainId: "11155111" as const,
  instanceId: "transfer-1",
  sender: addr(1),
  tokens: { EURf: addr(2), USDf: addr(3) },
  recipients: {
    approved: addr(4), "not-approved": addr(5), "blocked-jurisdiction": addr(6), "concentration-target": addr(7),
  },
};
const calldata = (recipient = binding.recipients.approved, amount = 5n) => encodeFunctionData({
  abi: restrictedCurrencyAbi, functionName: "transfer", args: [recipient, amount],
});

function fixture(options: {
  chain?: string;
  receipt?: Record<string, unknown> | null;
  transaction?: Record<string, unknown> | null;
  nonceCount?: string;
  unavailableMethod?: string;
  missingChild?: boolean;
  wrongParent?: boolean;
  reorg?: boolean;
  omitInclusion?: boolean;
} = {}) {
  const methods: string[] = [];
  let inclusionReads = 0;
  const transport = custom({
    async request({ method, params }) {
      methods.push(method);
      if (method === options.unavailableMethod) throw new Error("Fixture RPC unavailable");
      switch (method) {
        case "eth_chainId": return options.chain ?? "0xaa36a7";
        case "eth_getTransactionReceipt":
          assert.deepEqual(params, [txHash]);
          return options.receipt === null ? null : {
            transactionHash: txHash, blockHash, blockNumber: "0xa", transactionIndex: "0x1",
            from: binding.sender, to: binding.tokens.USDf, status: "0x1", ...options.receipt,
          };
        case "eth_getTransactionByHash":
          assert.deepEqual(params, [txHash]);
          return options.transaction === null ? null : {
            hash: txHash, from: binding.sender, to: binding.tokens.USDf, nonce: "0x20000000000001",
            input: calldata(), value: "0x0", chainId: "0xaa36a7",
            blockHash, blockNumber: "0xa", transactionIndex: "0x1", ...options.transaction,
          };
        case "eth_getTransactionCount":
          assert.deepEqual(params, [binding.sender, "latest"]);
          return options.nonceCount ?? "0x20000000000001";
        case "eth_getBlockByNumber":
          if (params?.[0] === "0xb") {
            assert.deepEqual(params, ["0xb", false]);
            return options.missingChild ? null : { number: "0xb", hash: hash(3), parentHash: options.wrongParent ? hash(4) : blockHash };
          }
          assert.deepEqual(params, ["0xa", false]);
          return {
            number: "0xa", hash: ++inclusionReads > 1 && options.reorg ? hash(4) : blockHash,
            transactions: [hash(5), options.omitInclusion ? hash(6) : txHash],
          };
        default: assert.fail(`Unexpected RPC method ${method}`);
      }
    },
  }, { retryCount: 0 });
  return { transport, methods };
}

function setup(t: TestContext, sign = true) {
  const dir = mkdtempSync(join(tmpdir(), "lapllace-reconcile-"));
  const path = join(dir, "actions.sqlite");
  const store = openTransferActionStore(path);
  t.after(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const person = (address: `0x${string}`) => ({ address, groupId: hash(10) });
  const catalog = validateRealPoolCatalog({
    chainId: binding.chainId,
    instances: [{
      instanceId: binding.instanceId,
      scenario: "transfer",
      status: "ready",
      contracts: { ...binding.tokens, eligibilityRegistry: addr(8), policyRegistry: addr(9) },
      controllers: { eligibilityAdministrator: addr(10), policyProposer: addr(11) },
      accounts: {
        sender: { ...person(binding.sender), keyRef: "key:00000000-0000-4000-8000-000000000001" },
        approved: person(binding.recipients.approved), "not-approved": person(binding.recipients["not-approved"]),
        "blocked-jurisdiction": person(binding.recipients["blocked-jurisdiction"]),
        "concentration-target": person(binding.recipients["concentration-target"]),
      },
      expectedPolicy: { configHash: hash(10), activationEpoch: "1" },
    }],
  });
  const leases = openLeaseStore(path);
  let token: string;
  try {
    const lease = leases.acquireReal({ chainId: catalog.chainId, instance: catalog.readyInstances[0] }, 60_000);
    assert.ok(lease);
    token = lease.token;
  } finally {
    leases.close();
  }

  const reserved = store.reserve({ token, instanceId: binding.instanceId, idempotencyKey: "reconcile", input });
  assert.ok(reserved.ok && reserved.created);
  if (sign) {
    const update = { requestId: reserved.action.requestId, nonce, txHash };
    store.record({ ...update, state: "SIGNED" });
    store.record({ ...update, state: "UNKNOWN" });
  }
  return { path, token, store, pending: store.listPending()[0] };
}

function leasePending(path: string) {
  using database = openDatabase(path);
  return database.prepare("SELECT pending FROM demo_leases").get()?.pending;
}

test("records a canonical two-confirmation success after the real lease expires", async (t) => {
  const { path, token, store, pending } = setup(t);
  assert.equal(leasePending(path), 1);
  {
    using database = openDatabase(path);
    database.exec("UPDATE demo_leases SET expires_at = 0");
  }
  assert.equal(store.findByHash({ token, instanceId: binding.instanceId, txHash }), null);
  const { transport, methods } = fixture();
  const outcome = await createTransferReconciler(store, transport)(pending, binding);
  assert.deepEqual(outcome, {
    kind: "recorded",
    applied: true,
    action: { requestId: pending.requestId, state: "MINED_SUCCESS", txHash,
      receipt: { origin: "receipt", blockHash, blockNumber: "10", status: "success" } },
  });
  assert.deepEqual(methods, [
    "eth_chainId", "eth_getTransactionReceipt", "eth_getTransactionByHash",
    "eth_getBlockByNumber", "eth_getBlockByNumber", "eth_getBlockByNumber",
  ]);
  assert.equal(store.listPending().length, 0);
  assert.equal(leasePending(path), 0);
});

test("records a confirmed on-chain revert without manufacturing a reason", async (t) => {
  const { store, pending } = setup(t);
  const { transport } = fixture({ receipt: { status: "0x0" } });
  const reconcile = createTransferReconciler(store, transport);
  const outcome = await reconcile(pending, binding);
  assert.ok(outcome.kind === "recorded");
  assert.equal(outcome.action.state, "MINED_REVERT");
  assert.equal(outcome.action.receipt?.status, "reverted");
  const retry = await reconcile(pending, binding);
  assert.deepEqual(retry, { ...outcome, applied: false });
});

test("rejects wrong instance, chain, transfer calldata and mismatched receipt or transaction metadata", async (t) => {
  const { path, store, pending } = setup(t);
  const wrongInstance = fixture();
  const reconcile = createTransferReconciler(store, wrongInstance.transport);
  assert.deepEqual(await reconcile(pending, { ...binding, instanceId: "different" }), {
    kind: "pending", reason: "INVALID_BINDING",
  });
  assert.deepEqual(wrongInstance.methods, []);
  const wrongChain = fixture({ chain: "0x1" });
  assert.deepEqual(await createTransferReconciler(store, wrongChain.transport)(pending, binding),
    { kind: "pending", reason: "WRONG_CHAIN" });
  assert.deepEqual(wrongChain.methods, ["eth_chainId"]);

  const invalidTransactions = [
    { hash: hash(4) }, { nonce: "0x20000000000000" }, { from: addr(18) }, { to: binding.tokens.EURf },
    { input: calldata(binding.recipients["not-approved"]) }, { input: calldata(binding.recipients.approved, 6n) },
    { input: calldata() + "00" }, { value: "0x1" }, { chainId: "0x1" },
    { blockHash: hash(4) }, { blockNumber: "0xb" }, { transactionIndex: "0x0" },
  ];
  for (const transaction of invalidTransactions) {
    const { transport } = fixture({ transaction });
    assert.deepEqual(await createTransferReconciler(store, transport)(pending, binding),
      { kind: "pending", reason: "METADATA_MISMATCH" }, JSON.stringify(transaction));
  }
  for (const receipt of [{ transactionHash: hash(4) }, { from: addr(18) }, { to: addr(18) }, { status: "0x2" }]) {
    const { transport } = fixture({ receipt });
    assert.deepEqual(await createTransferReconciler(store, transport)(pending, binding),
      { kind: "pending", reason: "METADATA_MISMATCH" }, JSON.stringify(receipt));
  }
  assert.deepEqual(store.listPending(), [pending]);
  assert.equal(leasePending(path), 1);
});

test("keeps expired UNKNOWN reserved on absent, provisional, nonce-advanced, unavailable and reorg observations", async (t) => {
  const { path, store, pending } = setup(t);
  {
    using database = openDatabase(path);
    database.exec("UPDATE demo_leases SET expires_at = 0");
  }
  for (const [options, reason] of [
    [{ receipt: null }, "RECEIPT_UNAVAILABLE"],
    [{ receipt: { blockHash: null } }, "RECEIPT_UNAVAILABLE"],
    [{ receipt: null, nonceCount: "0x20000000000002" }, "NONCE_ADVANCED_WITHOUT_RECEIPT"],
    [{ transaction: null }, "TRANSACTION_UNAVAILABLE"],
    [{ unavailableMethod: "eth_getTransactionReceipt" }, "RPC_UNAVAILABLE"],
    [{ missingChild: true }, "INSUFFICIENT_CONFIRMATIONS"],
    [{ wrongParent: true }, "CANONICALITY_CHANGED"],
    [{ omitInclusion: true }, "CANONICALITY_CHANGED"],
    [{ reorg: true }, "CANONICALITY_CHANGED"],
  ] as const) {
    const { transport } = fixture(options);
    assert.deepEqual(await createTransferReconciler(store, transport)(pending, binding), { kind: "pending", reason });
    assert.deepEqual(store.listPending(), [pending]);
    assert.equal(leasePending(path), 1);
  }
});

test("leaves CREATED for operational recovery without an RPC call", async (t) => {
  const { path, store, pending } = setup(t, false);
  const { transport, methods } = fixture();
  assert.deepEqual(await createTransferReconciler(store, transport)(pending, binding),
    { kind: "pending", reason: "AWAITING_SIGNED_METADATA" });
  assert.deepEqual(methods, []);
  assert.deepEqual(store.listPending(), [pending]);
  assert.equal(leasePending(path), 1);
});

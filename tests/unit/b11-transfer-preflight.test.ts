import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  custom, decodeFunctionData, encodeErrorResult, encodeFunctionResult, keccak256, RpcRequestError,
} from "viem";
import type { Abi, Address, Hash, Hex } from "viem";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { createTransferPreflight } from "../../packages/chain/src/transfer-preflight.ts";
import { POST as defaultPreflightPost } from "../../apps/web/src/app/api/preflight/route.ts";

import { openLeaseStore } from "../../packages/server/src/session/leases.ts";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";
import { createPreflightPost } from "../../packages/server/src/transfer/preflight-post.ts";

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

function fixture(options: { reorg?: boolean; missing?: boolean; offline?: boolean; wrongNetwork?: boolean; wrongCode?: boolean; sepolia?: boolean; expired?: boolean; wrongGroup?: boolean; inconsistent?: boolean; transientCode?: boolean } = {}) {
  let observedHeaders = 0;
  let calls = 0;
  let unstableCode = options.transientCode;
  const transport = custom({
    async request({ method, params }) {
      calls++;
      if (options.offline) throw new Error("fixture provider unavailable");
      if (method === "eth_chainId") return options.wrongNetwork ? "0x1" : options.sepolia ? "0xaa36a7" : "0x7a69";
      if (method === "eth_getBlockByNumber") {
        if (options.missing) return null;
        assert.ok(params?.[0] === "0x2a" || (options.sepolia && params?.[0] === "latest"));
        return { number: "0x2a", hash: options.reorg && observedHeaders++ > 0 ? hex32(9) : hash, timestamp: "0x100" };
      }
      assert.deepEqual(params?.[1], { blockHash: hash, requireCanonical: true });
      if (method === "eth_getCode") {
        if (unstableCode) {
          unstableCode = false;
          throw new RpcRequestError({ url: "http://127.0.0.1", body: { method, params }, error: { code: -32000, message: "RPC temporarily unavailable" } });
        }
        return options.wrongCode ? "0x6001" : bytecode;
      }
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
        case "walletState": result = { groupId: wallet === sender ? hex32(10) : hex32(options.wrongGroup ? 12 : 11), suspended: false, epoch: 1n }; break;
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
          const reason = denied && amount !== 0n && !options.inconsistent ? encodeErrorResult({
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
  return { transport, run: createTransferPreflight(transport, { kind: "anvil" }, deployment), calls: () => calls };
}

function transfer(asset = "EURf", recipientRole = "approved", amountAtoms = "1") {
  return { action: "TRANSFER", args: { asset, recipientRole, amountAtoms } };
}

test("restarts a live Sepolia preflight once after a transient provider error", async () => {
  const { transport } = fixture({ sepolia: true, transientCode: true });
  const preflight = createTransferPreflight(transport, { kind: "sepolia", authorized: true }, deployment);
  const result = await preflight(transfer());
  assert.ok(result.ok);
  assert.equal(result.snapshot.blockHash, hash);
  assert.equal(result.execution.allowed, true);
});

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

function serverFixture(context: { after: (callback: () => void) => void }, options: Parameters<typeof fixture>[0] = {}) {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-preflight-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const databasePath = join(directory, "demo.sqlite");
  const rpc = fixture({ ...options, sepolia: true });
  const entry = catalogEntry("test-transfer", 0);
  const other = catalogEntry("other-transfer", 30);
  const privateCatalog = { chainId: "11155111", instances: [entry, other] };
  const catalog = validateRealPoolCatalog(privateCatalog);
  const verifiedManifest = {
    chainId: catalog.chainId,
    manifestHash: deployment.manifestHash,
    instances: [{ ...deployment, instanceId: entry.instanceId }],
  };
  const config = { databasePath, transport: rpc.transport, privateCatalog, verifiedManifest };
  const store = openLeaseStore(databasePath);
  try {
    const acquire = (id: string, now?: number) => {
      const instance = catalog.readyInstances.find((entry) => entry.instanceId === id);
      assert.ok(instance);
      const lease = store.acquireReal({ chainId: catalog.chainId, instance }, 60_000, now);
      assert.ok(lease);
      return lease.token;
    };
    const active = acquire(entry.instanceId, options.expired ? Date.now() - 60_000 : undefined);
    const foreign = acquire(other.instanceId);
    const synthetic = store.acquire(() => [{ id: "synthetic-transfer-1", scenario: "transfer" }], "transfer", 60_000);
    assert.ok(synthetic);
    return { config, active, foreign, synthetic: synthetic.token, calls: rpc.calls, post: createPreflightPost(config) };
  } finally {
    store.close();
  }
}

function catalogEntry(instanceId: string, offset: number) {
  const role = (value: number, groupId = hex32(11)) => ({ address: address(value + offset), groupId });
  return {
    instanceId,
    status: "ready",
    scenario: "transfer",
    contracts: {
      EURf: address(1 + offset), USDf: address(2 + offset),
      eligibilityRegistry: address(3 + offset), policyRegistry: address(4 + offset),
    },
    controllers: { eligibilityAdministrator: address(90), policyProposer: address(91) },
    accounts: {
      sender: { ...role(10, hex32(10)), keyRef: `key:00000000-0000-4000-8000-${String(offset).padStart(12, "0")}` },
      approved: role(11), "not-approved": role(12), "blocked-jurisdiction": role(13), "concentration-target": role(14),
    },
    expectedPolicy: { configHash: offset === 0 ? configHash : hex32(6), activationEpoch: "1" },
  };
}

function postRequest(body: unknown, token?: string, query = "") {
  return new Request(`http://localhost/api/preflight${query}`, {
    method: "POST",
    headers: token ? { cookie: `lapllace_demo=${token}` } : {},
    body: JSON.stringify(body),
  });
}

async function response(response: Response, status: number) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("set-cookie"), null);
  const body = await response.json();
  assert.match(body.requestId, /^[a-f0-9-]{36}$/);
  if (status !== 200) assert.deepEqual(Object.keys(body).sort(), ["action", "code", "details", "message", "requestId", "retryable"]);
  return body;
}

test("HTTP preflight binds the active real lease and preserves allowed, policy and ERC20 decisions", async (t) => {
  const { post, active } = serverFixture(t);
  const allowed = await response(await post(postRequest(transfer(), active)), 200);
  const denied = await response(await post(postRequest(transfer("USDf", "not-approved"), active)), 200);
  const balance = await response(await post(postRequest(transfer("EURf", "approved", "51"), active)), 200);
  assert.equal(allowed.schemaVersion, "1");
  assert.equal(allowed.chainId, "11155111");
  assert.equal(allowed.origin, "eth_call");
  assert.deepEqual(allowed.snapshot, denied.snapshot);
  assert.deepEqual(allowed.policyRef, { configHash, activationEpoch: "1" });
  assert.deepEqual(allowed.administrativeResult, { allowed: true, code: null });
  assert.deepEqual(denied.materialResult, {
    allowed: false, failureMask: "2", primaryReason: "RECIPIENT_NOT_APPROVED", availableAt: "0",
    maxIncomingAtoms: "1000", reasons: ["RECIPIENT_NOT_APPROVED"],
  });
  assert.deepEqual(denied.administrativeResult, { allowed: false, code: "TRANSFER_RESTRICTED" });
  assert.equal(balance.materialResult.allowed, true);
  assert.deepEqual(balance.administrativeResult, { allowed: false, code: "BALANCE_TOO_LOW" });
  assert.deepEqual(allowed.sender, { groupId: hex32(10), balanceAtoms: "50", groupBalanceAtoms: "50" });
  assert.deepEqual(allowed.recipient, { groupId: hex32(11), balanceAtoms: "0", groupBalanceAtoms: "0" });
  assert.equal(allowed.supplyAtoms, "1000");
  assert.ok(!JSON.stringify(allowed).includes(active));
  assert.ok(!JSON.stringify(allowed).includes(sender));
  assert.ok(!JSON.stringify(allowed).includes(targets.EURf.address));
});

test("HTTP preflight rejects missing, expired, synthetic and unbound leases before RPC", async (t) => {
  const { post, active, foreign, synthetic, config, calls } = serverFixture(t, { expired: true });
  for (const token of [undefined, "x".repeat(43), active, `${active}; lapllace_demo=${foreign}`]) {
    assert.equal((await response(await post(postRequest(transfer(), token)), 401)).code, "NOT_AUTHORIZED");
  }
  for (const token of [synthetic, foreign]) {
    assert.equal((await response(await post(postRequest(transfer(), token)), 403)).code, "NOT_AUTHORIZED");
  }
  const other = catalogEntry(config.privateCatalog.instances[1].instanceId, 60);
  const renamedDeployment = {
    instanceId: other.instanceId,
    sender: other.accounts.sender.address,
    recipients: {
      approved: other.accounts.approved.address, "not-approved": other.accounts["not-approved"].address,
      "blocked-jurisdiction": other.accounts["blocked-jurisdiction"].address,
      "concentration-target": other.accounts["concentration-target"].address,
    },
    targets: {
      EURf: { address: other.contracts.EURf, codeHash }, USDf: { address: other.contracts.USDf, codeHash },
      eligibilityRegistry: { address: other.contracts.eligibilityRegistry, codeHash },
      policyRegistry: { address: other.contracts.policyRegistry, codeHash },
    },
  };
  const swapped = createPreflightPost({
    ...config,
    privateCatalog: { ...config.privateCatalog, instances: [other] },
    verifiedManifest: { ...config.verifiedManifest, instances: [renamedDeployment] },
  });
  assert.equal((await response(await swapped(postRequest(transfer(), foreign)), 403)).code, "NOT_AUTHORIZED");
  assert.equal(calls(), 0);
});

test("HTTP preflight rejects overrides, unsupported actions and unverified configuration before RPC", async (t) => {
  const { post, active, config, calls } = serverFixture(t);
  const input = transfer();
  for (const field of ["chainId", "contract", "url", "key", "from", "to", "blockNumber", "stateOverride"]) {
    assert.equal((await response(await post(postRequest({ ...input, args: { ...input.args, [field]: "x" } }, active)), 400)).code,
      "INVALID_INPUT");
  }
  assert.equal((await response(await post(postRequest({ ...input, chainId: "31337" }, active)), 400)).code, "INVALID_INPUT");
  assert.equal((await response(await post(postRequest({ action: "APPROVE_SPEND", args: { asset: "EURf", amountAtoms: "1" } }, active)), 400)).code,
    "INVALID_INPUT");
  assert.equal((await response(await post(postRequest(input, active, "?blockNumber=1")), 400)).code, "INVALID_INPUT");
  const decoded = await response(await post(new Request("http://localhost/api/preflight", { method: "POST", body: "{" })), 400);
  assert.equal(decoded.code, "INVALID_INPUT");
  const manifests = [
    { ...config.verifiedManifest, instances: [] },
    { ...config.verifiedManifest, manifestHash: hex32(0) },
    { ...config.verifiedManifest, instances: [{ ...config.verifiedManifest.instances[0], sender: recipients.approved }] },
  ];
  for (const verifiedManifest of manifests) {
    assert.equal((await response(await createPreflightPost({ ...config, verifiedManifest })(postRequest(input, active)), 503)).code,
      "SNAPSHOT_UNAVAILABLE");
  }
  assert.equal((await response(await defaultPreflightPost(postRequest(input, active)), 503)).code, "SNAPSHOT_UNAVAILABLE");
  assert.equal(calls(), 0);
});

test("HTTP preflight keeps RPC unavailable distinct from incoherent state", async (t) => {
  for (const [options, code] of [
    [{ offline: true }, "RPC_UNAVAILABLE"],
    [{ wrongCode: true }, "SNAPSHOT_UNAVAILABLE"],
    [{ wrongGroup: true }, "SNAPSHOT_UNAVAILABLE"],
    [{ inconsistent: true }, "SNAPSHOT_UNAVAILABLE"],
  ] as const) {
    const { post, active } = serverFixture(t, options);
    const body = await response(await post(postRequest(transfer("EURf", "not-approved"), active)), 503);
    assert.equal(body.code, code);
    assert.deepEqual(body.details, {});
    assert.ok(!JSON.stringify(body).includes("fixture provider"));
  }
});

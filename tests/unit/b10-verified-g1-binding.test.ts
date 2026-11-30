import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { custom, decodeFunctionData, encodeFunctionResult, keccak256 } from "viem";
import type { Abi, Address, Hex } from "viem";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { openLeaseStore } from "../../packages/server/src/session/leases.ts";
import { validateRealPoolCatalog } from "../../packages/server/src/session/real-pool.ts";
import { verifyG1Manifest } from "../../packages/server/src/session/verify-g1-manifest.ts";
import { createPreflightPost } from "../../packages/server/src/transfer/preflight-post.ts";
import { createPublicConsultation } from "../../packages/server/src/session/public-consultation.ts";

const address = (n: number): Address => `0x${n.toString(16).padStart(40, "0")}`;
const hash = (n: number): Hex => `0x${n.toString(16).padStart(64, "0")}`;
const blockHash = hash(42);
const supply = 1_000_000_000n;
const runtime = "0x6001";

function seed(index: number) {
  const base = index * 100;
  const account = (n: number) => ({ address: address(base + n), groupId: hash(base + n) });
  const contracts = {
    EURf: address(base + 1), USDf: address(base + 2),
    eligibilityRegistry: address(base + 3), policyRegistry: address(base + 4),
  };
  const targets = {
    EURf: { address: contracts.EURf, codeHash: keccak256(runtime) },
    USDf: { address: contracts.USDf, codeHash: keccak256(runtime) },
    eligibilityRegistry: { address: contracts.eligibilityRegistry, codeHash: keccak256(runtime) },
    policyRegistry: { address: contracts.policyRegistry, codeHash: keccak256(runtime) },
  };
  const instance = {
    instanceId: `transfer-${index}`, scenario: "transfer", status: "ready", contracts,
    controllers: { eligibilityAdministrator: address(90), policyProposer: address(91) },
    accounts: {
      sender: { ...account(5), keyRef: `key:00000000-0000-4000-8000-${String(index).padStart(12, "0")}` },
      approved: account(6), "not-approved": account(7), "blocked-jurisdiction": account(8), "concentration-target": account(9),
    },
    expectedPolicy: { configHash: hash(index), activationEpoch: "1" },
  };
  return { instance, entry: { instanceId: instance.instanceId, targets } };
}

const first = seed(1);
const second = seed(2);
const rawCatalog = { chainId: "11155111", instances: [first.instance, second.instance] };
const catalog = validateRealPoolCatalog(rawCatalog);
const manifest = { schemaVersion: "1", chainId: "11155111", blockNumber: "42", blockHash, instances: [first.entry] };
const encode = (data: unknown) => new TextEncoder().encode(JSON.stringify(data, null, 2));
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function fixture(options: {
  chainId?: string;
  missing?: "inclusion" | "child";
  wrongParent?: boolean;
  reorg?: boolean;
  codeAt?: Address;
  offline?: boolean;
  override?: { at?: Address; method: string; result: unknown };
} = {}) {
  let parentReads = 0;
  const calls: string[] = [];
  const transport = custom({
    async request({ method, params }) {
      calls.push(method);
      if (options.offline) throw new Error("Fixture unreachable");
      if (method === "eth_chainId") return options.chainId ?? "0xaa36a7";
      if (method === "eth_getBlockByNumber") {
        if (params?.[0] === "0x2b") {
          return options.missing === "child" ? null : {
            number: "0x2b", hash: hash(43), parentHash: options.wrongParent ? hash(44) : blockHash, timestamp: "0x200",
          };
        }
        assert.ok(params?.[0] === "0x2a" || params?.[0] === "latest");
        return options.missing === "inclusion" ? null : {
          number: "0x2a", hash: ++parentReads > 1 && options.reorg ? hash(44) : blockHash, timestamp: "0x100",
        };
      }
      assert.deepEqual(params?.[1], { blockHash, requireCanonical: true });
      if (method === "eth_getCode") return params?.[0] === options.codeAt ? "0x6002" : runtime;
      assert.equal(method, "eth_call");
      const call = params?.[0] as { to: Address; data: Hex };
      const instance = rawCatalog.instances.find(({ contracts }) => Object.values(contracts).includes(call.to));
      assert.ok(instance);
      const { contracts, controllers, accounts, expectedPolicy } = instance;
      const asset = call.to === contracts.EURf ? "EURf" : call.to === contracts.USDf ? "USDf" : undefined;
      const abi: Abi = asset ? restrictedCurrencyAbi :
        call.to === contracts.eligibilityRegistry ? eligibilityRegistryAbi : policyRegistryAbi;
      const { functionName, args } = decodeFunctionData({ abi, data: call.data });
      let result: unknown;
      switch (functionName) {
        case "asset": result = asset === "EURf" ? 0 : 1; break;
        case "symbol": result = asset; break;
        case "decimals": result = 6; break;
        case "fixedSupply":
        case "totalSupply": result = supply; break;
        case "balanceOf":
        case "groupBalance": result = 150_000_000n; break;
        case "previewTransfer": result = {
          failureMask: 0n, primaryFailure: 0, availableAt: 0n, maxIncomingAtoms: 100_000_000n,
          configHash: expectedPolicy.configHash, activationEpoch: 1n,
        }; break;
        case "transfer": result = true; break;
        case "eligibilityRegistry": result = contracts.eligibilityRegistry; break;
        case "policyRegistry": result = contracts.policyRegistry; break;
        case "administrator": result = controllers.eligibilityAdministrator; break;
        case "proposer": result = controllers.policyProposer; break;
        case "activePolicy": result = { configHash: expectedPolicy.configHash, activationEpoch: 1n }; break;
        case "walletState": {
          assert.equal(typeof args?.[0], "string");
          const walletAddress = String(args?.[0]).toLowerCase();
          const wallet = Object.values(accounts).find(({ address }) => address === walletAddress);
          assert.ok(wallet);
          result = { groupId: wallet.groupId, epoch: 1n, suspended: false };
          break;
        }
        default: assert.fail(`Unexpected RPC read ${functionName}`);
      }
      if (options.override?.method === functionName && (!options.override.at || options.override.at === call.to)) {
        result = options.override.result;
      }
      return encodeFunctionResult({ abi, functionName, result });
    },
  }, { retryCount: 0 });
  return { calls, transport };
}

test("public exploration shares a verified read without receiving a lease, even on simultaneous visits", async () => {
  const rpc = fixture();
  const bytes = encode(manifest);
  let loads = 0;
  const get = createPublicConsultation(() => {
    loads++;
    return { privateCatalog: rawCatalog, manifestBytes: bytes, expectedSha256: digest(bytes),
      transport: rpc.transport, instanceId: first.instance.instanceId };
  });
  const url = "https://demo.local/api/public/transfer?asset=EURf&recipientRole=approved";
  assert.equal((await get(new Request(url + "&instanceId=other"))).status, 400);
  assert.equal(loads, 0);
  const results = await Promise.all([get(new Request(url)), get(new Request(url))]);
  for (const response of results) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.has("set-cookie"), false);
    const body = await response.json();
    assert.equal(body.mode, "public-read");
    assert.equal(body.origin, "eth_call");
    assert.equal(body.snapshot.blockHash, blockHash);
    assert.equal(body.administrativeResult.allowed, true);
    assert.equal(body.requestId, undefined);
    assert.equal(body.keyRef, undefined);
  }
  const calls = rpc.calls.length;
  await get(new Request(url));
  assert.equal(rpc.calls.length, calls);
  assert.equal(loads, 1);
  assert.ok(rpc.calls.every(method => ["eth_chainId","eth_getBlockByNumber","eth_getCode","eth_call"].includes(method)));
});

test("public consultation rejects an unverified manifest, with no synthetic data or cookie", async () => {
  const rpc = fixture();
  const get = createPublicConsultation(() => ({ privateCatalog: rawCatalog, manifestBytes: encode(manifest),
    expectedSha256: "0".repeat(64), transport: rpc.transport, instanceId: first.instance.instanceId }));
  const response = await get(new Request("https://demo.local/api/public/transfer?asset=EURf&recipientRole=approved"));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "SNAPSHOT_UNAVAILABLE" });
  assert.equal(rpc.calls.length, 0);
  assert.equal(response.headers.has("set-cookie"), false);
});

test("verifies the authenticated seed and supplies the exact existing preflight configuration shape", async (t) => {
  const bytes = encode(manifest);
  const rpc = fixture();
  const result = await verifyG1Manifest(catalog, bytes, digest(bytes).toUpperCase(), rpc.transport);
  assert.ok(result.ok);
  const { verifiedManifest } = result;
  assert.deepEqual(verifiedManifest, {
    chainId: "11155111",
    manifestHash: "0x" + digest(bytes),
    instances: [{
      ...first.entry,
      sender: first.instance.accounts.sender.address,
      recipients: {
        approved: first.instance.accounts.approved.address,
        "not-approved": first.instance.accounts["not-approved"].address,
        "blocked-jurisdiction": first.instance.accounts["blocked-jurisdiction"].address,
        "concentration-target": first.instance.accounts["concentration-target"].address,
      },
    }],
  });
  assert.ok(Object.isFrozen(verifiedManifest.instances));
  assert.equal(rpc.calls.filter((method) => method === "eth_getCode").length, 4);
  assert.equal(rpc.calls.filter((method) => method === "eth_getBlockByNumber").length, 3);
  assert.equal(rpc.calls.at(-1), "eth_getBlockByNumber");

  const directory = mkdtempSync(join(tmpdir(), "lapllace-g1-config-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const databasePath = join(directory, "sessions.sqlite");
  openLeaseStore(databasePath).close();
  const post = createPreflightPost({ databasePath, privateCatalog: rawCatalog, transport: rpc.transport, verifiedManifest });
  const previousCallCount = rpc.calls.length;
  const response = await post(new Request("http://localhost/api/preflight", {
    method: "POST",
    headers: { cookie: "lapllace_demo=" + "A".repeat(43) },
    body: JSON.stringify({ action: "TRANSFER", args: { asset: "EURf", recipientRole: "approved", amountAtoms: "1" } }),
  }));
  assert.equal(response.status, 401); // Configuration accepted, but the isolated database has no lease.
  assert.equal(rpc.calls.length, previousCallCount);
});

test("rejects changes to exact bytes, wrong shapes, duplicate JSON keys and invalid UTF-8 before RPC", async () => {
  const rpc = fixture();
  const bytes = encode(manifest);
  const changedBytes = new TextEncoder().encode(JSON.stringify(manifest));
  assert.deepEqual(await verifyG1Manifest(catalog, changedBytes, digest(bytes), rpc.transport),
    { ok: false, code: "DIGEST_MISMATCH" });
  const duplicateKey = JSON.stringify(manifest).replace('"schemaVersion":"1"', '"schemaVersion":"2","schemaVersi\\u006fn":"1"');
  const duplicateNested = JSON.stringify(manifest).replace('"codeHash":', '"codeHash":"ignored","codeHash":');
  for (const invalid of [
    encode({ ...manifest, chainId: "31337" }),
    encode({ ...manifest, blockNumber: "042" }),
    encode({ ...manifest, keyRef: "synthetic" }),
    encode({ ...manifest, instances: [{ ...first.entry, role: "admin" }] }),
    encode({ ...manifest, instances: [{ ...first.entry, targets: { ...first.entry.targets, market: first.entry.targets.EURf } }] }),
    encode({ ...manifest, instances: [first.entry, first.entry] }),
    new TextEncoder().encode(duplicateKey),
    new TextEncoder().encode(duplicateNested),
    new Uint8Array([0xc0, 0xaf]),
  ]) {
    assert.deepEqual(await verifyG1Manifest(catalog, invalid, digest(invalid), rpc.transport),
      { ok: false, code: "INVALID_MANIFEST" });
  }
  assert.deepEqual(rpc.calls, []);
});

test("rejects unbound instances, substituted addresses and swapped token roles before RPC", async () => {
  const rpc = fixture();
  for (const entry of [
    { ...first.entry, instanceId: "unknown" },
    { ...first.entry, targets: { ...first.entry.targets, EURf: { ...first.entry.targets.EURf, address: address(44) } } },
    { ...first.entry, targets: { ...first.entry.targets, EURf: first.entry.targets.USDf, USDf: first.entry.targets.EURf } },
  ]) {
    const bytes = encode({ ...manifest, instances: [entry] });
    assert.deepEqual(await verifyG1Manifest(catalog, bytes, digest(bytes), rpc.transport),
      { ok: false, code: "CATALOG_MISMATCH" });
  }
  assert.deepEqual(rpc.calls, []);
});

test("withholds the entire configuration on bad bytecode, policy, supply, authority or wallet bindings", async () => {
  const bytes = encode({ ...manifest, instances: [first.entry, second.entry] });
  const failures = [
    { codeAt: second.instance.contracts.policyRegistry },
    { override: { at: second.instance.contracts.USDf, method: "asset", result: 0 } },
    { override: { at: second.instance.contracts.USDf, method: "symbol", result: "EURf" } },
    { override: { at: second.instance.contracts.USDf, method: "decimals", result: 18 } },
    { override: { at: second.instance.contracts.EURf, method: "fixedSupply", result: supply - 1n } },
    { override: { at: second.instance.contracts.EURf, method: "totalSupply", result: supply - 1n } },
    { override: { at: second.instance.contracts.EURf, method: "eligibilityRegistry", result: address(22) } },
    { override: { at: second.instance.contracts.USDf, method: "policyRegistry", result: address(22) } },
    { override: { at: second.instance.contracts.eligibilityRegistry, method: "administrator", result: address(22) } },
    { override: { at: second.instance.contracts.policyRegistry, method: "proposer", result: address(22) } },
    { override: { at: second.instance.contracts.policyRegistry, method: "activePolicy", result: { configHash: hash(5), activationEpoch: 1n } } },
    { override: { at: second.instance.contracts.policyRegistry, method: "activePolicy", result: { configHash: hash(2), activationEpoch: 2n } } },
    { override: { at: second.instance.contracts.eligibilityRegistry, method: "walletState", result: { groupId: hash(5), epoch: 1n, suspended: false } } },
  ];
  for (const failure of failures) {
    const { transport } = fixture(failure);
    assert.deepEqual(await verifyG1Manifest(catalog, bytes, digest(bytes), transport),
      { ok: false, code: "SEED_MISMATCH" });
  }
});

test("fails closed on wrong RPC chain, missing block, disconnected confirmation, reorg or RPC failure", async () => {
  const bytes = encode(manifest);
  for (const [options, code] of [
    [{ chainId: "0x7a69" }, "WRONG_CHAIN"],
    [{ missing: "inclusion" }, "SNAPSHOT_UNAVAILABLE"],
    [{ missing: "child" }, "SNAPSHOT_UNAVAILABLE"],
    [{ wrongParent: true }, "SNAPSHOT_UNAVAILABLE"],
    [{ reorg: true }, "SNAPSHOT_UNAVAILABLE"],
    [{ offline: true }, "RPC_UNAVAILABLE"],
  ] as const) {
    const rpc = fixture(options);
    assert.deepEqual(await verifyG1Manifest(catalog, bytes, digest(bytes), rpc.transport), { ok: false, code });
  }
});

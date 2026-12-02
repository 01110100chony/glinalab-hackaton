import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { custom, decodeFunctionData, encodeFunctionResult, HttpRequestError, keccak256, parseTransaction, toHex } from "viem";
import type { Abi, Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { marketAbi } from "../../packages/chain/src/abi/market.ts";
import { configHash as hashPolicyConfig } from "../../packages/chain/src/policy-hash.ts";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { createMarketHost } from "../../packages/server/src/market/market-host.ts";
import { runMarketAdmission } from "../../packages/server/src/market/market-admission.ts";
import { createMarketSessionHttp } from "../../packages/server/src/market/market-http.ts";
import { parseMarketManifest } from "../../packages/server/src/market/market-manifest.ts";
import { openLocalMarketStore } from "../../packages/server/src/market/market-store.ts";
import { createG1Admission } from "../../packages/server/src/session/g1-admission.ts";
import { scopedActionRead } from "../../packages/server/src/session/action-read-scope.ts";
import type { G1SignerProvider } from "../../packages/server/src/session/g1-host.ts";
import type { PolicyConfigJson } from "@lapllace/contracts-api";

const digest = (n: number) => toHex(n, { size: 32 });
const addr = (n: number) => toHex(n, { size: 20 });
const seller = privateKeyToAccount(digest(1));
const buyer = privateKeyToAccount(digest(2));
const addresses = { Market: addr(10), EURf: addr(11), USDf: addr(12), eligibilityRegistry: addr(13), policyRegistry: addr(14) };
const actors = { seller: seller.address, buyer: buyer.address };
const treasury = addr(15);
const controllers = { administrator: addr(16), proposer: addr(17) };
const groups = { seller: digest(21), buyer: digest(22), treasury: digest(23) };
const bytecode = "0x607b";
const configHash = digest(40);
const refs = { seller: "key:11111111-1111-4111-8111-111111111111", buyer: "key:22222222-2222-4222-8222-222222222222" };
const origin = "https://market-assessment.invalid";
const instanceId = "synthetic-market";
const action = { action: "APPROVE_SPEND", args: { asset: "EURf", amountAtoms: "100" } };

function scenario(t: TestContext, activeConfig?: PolicyConfigJson) {
  const directory = mkdtempSync(join(tmpdir(), "lapllace-market-host-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const files = { configuration: join(directory, "config.json"), catalog: join(directory, "catalog.json"),
    manifest: join(directory, "manifest.json"), signers: join(directory, "signers.json"), database: join(directory, "journal.sqlite") };
  const volumeId = "isolated-market-test-volume";
  writeFileSync(join(directory, ".lapllace-g1-volume"), volumeId);
  writeFileSync(files.database, "");
  writeFileSync(files.signers, JSON.stringify({ schemaVersion: "1", signers: { [refs.seller]: digest(1), [refs.buyer]: digest(2) } }), { mode: 0o600 });
  writeFileSync(files.catalog, JSON.stringify({ instanceId, keyRefs: refs, maxBidRateMicros: "2000000" }));
  const activeHash = activeConfig ? hashPolicyConfig(11155111n, addresses.policyRegistry, activeConfig) : configHash;
  const manifest = Buffer.from(JSON.stringify({
    schemaVersion: "1", chainId: "11155111", instanceId, blockNumber: "1", blockHash: digest(1),
    targets: Object.fromEntries(Object.entries(addresses).map(([name, address]) => [name, { address, codeHash: keccak256(bytecode) }])),
    actors, treasury, controllers, groups, expectedPolicy: { configHash: activeHash, activationEpoch: "2" },
  }));
  writeFileSync(files.manifest, manifest);
  const manifestSha256 = createHash("sha256").update(manifest).digest("hex");
  const config = {
    schemaVersion: "1", catalogPath: files.catalog, manifestPath: files.manifest, manifestSha256, volumeId,
    limits: { maxGas: "500000", maxFeePerGas: "30", maxPriorityFeePerGas: "5", maxCostWei: "15000000",
      maxAmountAtoms: "1000", maxActions: 4, windowMs: 300000 },
  };
  writeFileSync(files.configuration, JSON.stringify(config));
  const environment = {
    LAPLACE_G2_MODE: "real", LAPLACE_G2_CONFIG_PATH: files.configuration,
    LAPLACE_G2_PUBLIC_ORIGIN: origin, LAPLACE_G2_CURSOR_KEY: Buffer.alloc(32, 1).toString("base64url"),
    LAPLACE_SQLITE_PATH: files.database, LAPLACE_G2_SIGNERS_PATH: files.signers,
  };
  const switches = { chain: "0xaa36a7", code: bytecode, base: addresses.EURf, reorg: false, linked: true, epoch: 2n, head: 2,
    prepareFault: false, confirmed: false, sends: 0, calls: 0, balanceReads: 0, balances: { seller: 0xffffffn, buyer: 0xffffffn },
    sellerBalanceFaults: 0, sellerBalanceFaultStatus: 502, changedPolicyConfig: false, economicWindowEnd: 1_796_698_800n };
  const chain = { tx: undefined as undefined | { hash: Hex; input: Hex; from: Address; to: Address } };
  const selectors = new Map<string, { abi: Abi }>([
    [addresses.Market, { abi: marketAbi }], [addresses.eligibilityRegistry, { abi: eligibilityRegistryAbi }],
    [addresses.policyRegistry, { abi: policyRegistryAbi }], [addresses.EURf, { abi: restrictedCurrencyAbi }],
    [addresses.USDf, { abi: restrictedCurrencyAbi }],
  ]);
  async function rpc(method: string, params: readonly unknown[]) {
    switches.calls++;
    switch (method) {
      case "eth_chainId": return switches.chain;
      case "eth_getBlockByNumber": {
        const number = params[0] === "latest" ? switches.head : Number(params[0]);
        const actual = switches.reorg && number === 1 ? 99 : number;
        return { number: toHex(number), hash: digest(actual), parentHash: digest(number - 1), timestamp: "0x69420000",
          baseFeePerGas: "0x2", transactions: number === 2 && chain.tx ? [chain.tx.hash] : [] };
      }
      case "eth_getCode":
        assert.equal((params[1] as { requireCanonical: boolean }).requireCanonical, true);
        return switches.code;
      case "eth_getLogs": return [];
      case "eth_getTransactionCount": return "0x0";
      case "eth_getBalance": {
        switches.balanceReads++;
        const role = String(params[0]).toLowerCase() === actors.seller.toLowerCase() ? "seller" : "buyer";
        if (role === "seller" && switches.sellerBalanceFaults > 0) {
          switches.sellerBalanceFaults--;
          throw new HttpRequestError({ url: "http://fixture.invalid", status: switches.sellerBalanceFaultStatus });
        }
        return toHex(switches.balances[role]);
      }
      case "eth_estimateGas": return "0x5208";
      case "eth_call": {
        const { to, data } = params[0] as { to: string; data: Hex };
        assert.equal((params[1] as { requireCanonical: boolean }).requireCanonical, true);
        const contract = selectors.get(to.toLowerCase());
        assert.ok(contract);
        const { abi } = contract;
        const { functionName, args } = decodeFunctionData({ abi, data });
        const wallet = typeof args?.[0] === "string" ? args[0].toLowerCase() : "";
        const values: Record<string, unknown> = {
          baseToken: switches.base, quoteToken: addresses.USDf, treasury, policyRegistry: addresses.policyRegistry,
          eligibilityRegistry: switches.linked ? addresses.eligibilityRegistry : addr(90),
          administrator: controllers.administrator, proposer: controllers.proposer,
          activePolicy: { configHash: activeHash, activationEpoch: switches.epoch },
          activePolicyConfig: activeConfig && [{
            formatVersion: 1, eur: { maxConcentrationBps: switches.changedPolicyConfig ? 999 : Number(activeConfig.eur.capBps),
              lockDurationSeconds: BigInt(activeConfig.eur.lockDurationSeconds) },
            usd: { maxConcentrationBps: Number(activeConfig.usd.capBps), lockDurationSeconds: BigInt(activeConfig.usd.lockDurationSeconds) },
            allowedPairsMask: Number(activeConfig.pairsMask),
          }, { configHash: activeHash, activationEpoch: switches.epoch }],
          walletState: { groupId: wallet === actors.seller.toLowerCase() ? groups.seller : wallet === actors.buyer.toLowerCase() ? groups.buyer : groups.treasury,
            epoch: 1n, suspended: false },
          asset: to.toLowerCase() === addresses.EURf ? 0 : 1, decimals: 6, totalSupply: 1_000_000n, fixedSupply: 1_000_000n,
          balanceOf: 2_000n, allowance: 100n, approve: true, createOffer: 1n, economicWindowEnd: switches.economicWindowEnd,
        };
        assert.ok(Object.hasOwn(values, functionName), functionName);
        return encodeFunctionResult({ abi, functionName, result: values[functionName] });
      }
      case "eth_sendRawTransaction": {
        const bytes = params[0] as Hex;
        switches.sends++;
        const tx = parseTransaction(bytes);
        assert.ok(tx.to && tx.data);
        chain.tx = { hash: keccak256(bytes), input: tx.data, from: actors.seller, to: tx.to };
        throw new Error("Simulated transport response lost");
      }
      case "eth_getTransactionReceipt":
        return switches.confirmed && chain.tx ? { transactionHash: chain.tx.hash, from: chain.tx.from, to: chain.tx.to,
          status: "0x1", transactionIndex: "0x0", blockNumber: "0x2", blockHash: digest(2) } : null;
      case "eth_getTransactionByHash":
        return chain.tx ? { ...chain.tx, transactionIndex: "0x0", blockHash: digest(2), blockNumber: "0x2",
          value: "0x0", nonce: "0x0", chainId: "0xaa36a7" } : null;
      default: throw new Error("Unexpected local RPC method " + method);
    }
  }
  const transport = custom({ request: ({ method, params }) => rpc(method, params ?? []) }, { retryCount: 0 });
  const provider: G1SignerProvider = {
    async resolveSigner(binding) {
      const account = binding.keyRef === refs.seller ? seller : buyer;
      return { address: account.address, async prepare(draft) {
        if (switches.prepareFault) throw new Error("Interrupted preparation");
        const bytes = await account.signTransaction({ type: "eip1559", chainId: draft.chainId, nonce: draft.nonce, to: draft.to,
          value: draft.value, data: draft.data, gas: 25000n, maxFeePerGas: 20n, maxPriorityFeePerGas: 2n });
        if (!bytes.startsWith("0x02")) throw new Error("Expected a type 2 fixture transaction");
        return `0x02${bytes.slice(4)}` as const;
      } };
    },
    async submit(bytes) { await rpc("eth_sendRawTransaction", [bytes]); throw new Error("Unobserved submission"); },
  };
  const hosts: ReturnType<typeof createMarketHost>[] = [];
  t.after(async () => { await Promise.all(hosts.map((host) => host.stop())); });
  const host = (env: Record<string, string> = environment, signer: G1SignerProvider | null = provider) => {
    const app = createMarketHost(env, { transport, provider: signer ?? undefined, volumeRoot: directory });
    hosts.push(app);
    return app;
  };
  return { host, provider, files, directory, environment, transport, rpc, switches, chain, config };
}

const cookie = (token: string) => "lapllace_market=" + token;

const marketAdmission = {
  LAPLACE_G2_ADMISSION_INSTANCE_ID: instanceId,
  LAPLACE_G2_ADMISSION_KEY: Buffer.alloc(32, 9).toString("base64url"),
  LAPLACE_G2_MAX_ACQUISITIONS: "1",
  LAPLACE_G2_ACQUISITION_WINDOW_MS: "60000",
};
const marketSessions = origin + "/api/market-sessions";

test("market pages reuse verified reads for one hash and recheck canonicality and seed", async (t) => {
  const { host, switches } = scenario(t);
  const app = host();
  const lease = await app.issue();
  assert.ok(lease);
  switches.head = 1025;
  const get = (cursor?: string) => app.http.getOffers(new Request(origin + "/api/offers" +
    (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""), { headers: { cookie: cookie(lease.tokens.seller) } }));
  let before = switches.calls;
  const first = await get();
  assert.equal(first.status, 200);
  const pageOne = await first.json();
  assert.ok(pageOne.nextCursor);
  assert.equal(switches.calls - before, 56);
  before = switches.calls;
  const second = await get(pageOne.nextCursor);
  assert.equal(second.status, 200);
  const pageTwo = await second.json();
  assert.ok(pageTwo.nextCursor);
  assert.deepEqual(pageTwo.snapshot, pageOne.snapshot);
  assert.deepEqual(pageTwo.balances, pageOne.balances);
  assert.equal(switches.calls - before, 20);
  before = switches.calls;
  switches.head++;
  const refreshed = await get();
  assert.equal(refreshed.status, 200);
  assert.notEqual((await refreshed.json()).snapshot.blockHash, pageOne.snapshot.blockHash);
  assert.equal(switches.calls - before, 56);
  switches.reorg = true;
  const reorg = await get(pageTwo.nextCursor);
  assert.equal(reorg.status, 503);
  assert.equal((await reorg.json()).code, "SNAPSHOT_UNAVAILABLE");
});

test("Policy Studio reads canonical active configuration under an existing lease without a signer", async (t) => {
  const active = { formatVersion: "1" as const, eur: { capBps: "2000", lockDurationSeconds: "0" },
    usd: { capBps: "9000", lockDurationSeconds: "3600" }, pairsMask: "32" };
  const { host, environment, switches } = scenario(t, active);
  const lease = await host().issue();
  assert.ok(lease);
  const reader = host({ ...environment, LAPLACE_G2_SIGNERS_PATH: "" }, null);
  const result = await reader.policyIntentReference(lease.tokens.seller);
  assert.ok(result.ok);
  assert.deepEqual(result.baseline, active);
  assert.equal(result.reference.policyRef.configHash, hashPolicyConfig(11155111n, addresses.policyRegistry, active));
  assert.equal(result.reference.snapshot.blockHash, digest(2));
  assert.equal(switches.balanceReads, 0);
  switches.changedPolicyConfig = true;
  assert.deepEqual(await reader.policyIntentReference(lease.tokens.seller), { ok: false, code: "SNAPSHOT_UNAVAILABLE" });
  assert.equal(switches.sends, 0);
});

test("concurrent G2 startup shares one retry of a transient signer balance read", async (t) => {
  const { host, switches } = scenario(t);
  switches.sellerBalanceFaults = 1;
  const app = host(undefined, null);
  const calls = await Promise.all([app.status(), app.status(), app.issue()]);
  assert.deepEqual(calls.slice(0, 2), [{ status: "ready" }, { status: "ready" }]);
  assert.ok(calls[2]);
  assert.equal(switches.balanceReads, 3, "two actors share one provisioning pass and one read retry");
  assert.equal(switches.sends, 0);
});

test("G2 startup exhausts the balance retry and keeps permanent failures closed", async (t) => {
  const { host, switches, files } = scenario(t);
  const unavailable = { status: "blocked", code: "SIGNER_UNAVAILABLE" };

  switches.sellerBalanceFaults = 2;
  const exhausted = host(undefined, null);
  assert.deepEqual(await exhausted.status(), unavailable);
  assert.equal(switches.balanceReads, 3);
  assert.equal(await exhausted.issue(), null);
  assert.equal(switches.balanceReads, 3);

  switches.sellerBalanceFaults = 1;
  switches.sellerBalanceFaultStatus = 403;
  const forbidden = host(undefined, null);
  assert.deepEqual(await forbidden.status(), unavailable);
  assert.equal(switches.balanceReads, 5, "a 403 is not eligible for a retry");

  writeFileSync(files.signers, "{}");
  const invalid = host(undefined, null);
  assert.deepEqual(await invalid.status(), unavailable);
  assert.equal(await invalid.issue(), null);
  assert.equal(switches.balanceReads, 5, "invalid configuration never reaches the RPC");
  assert.equal(switches.sends, 0);
});

test("I20 stays closed until opened and restarts with each actor's remaining budget", async (t) => {
  const { host, files, environment, directory, config, switches, chain } = scenario(t);
  const controlPath = join(directory, "control");
  const profilePath = join(directory, "profile.json");
  const expectedPolicy = { configHash, activationEpoch: "2" };
  const offer = { action: "CREATE_OFFER", args: { baseAmountAtoms: "30000000", expiresAt: "1765935000", expectedPolicy } };
  const proposal = { action: "CREATE_PROPOSAL", args: { offerId: "1", bidRateMicros: "1078000", requestedExpiresAt: "1765933200", expectedPolicy } };
  const step = (role: keyof typeof actors, target: Address, nonce: string, maxCostWei: string, input: unknown) => ({
    role, sender: actors[role], target, nonce, input, limits: { maxGas: "500000", maxFeePerGas: "30", maxPriorityFeePerGas: "5", maxCostWei },
  });
  const bytes = JSON.stringify({ schemaVersion: "1", chainId: "11155111", instanceId, manifestHash: "0x" + config.manifestSha256,
    deadlineUtc: new Date(Date.now() + 300_000).toISOString().replace(/\.\d{3}Z$/, "Z"), controlPath, maxTotalCostWei: "26000000",
    steps: [step("seller", addresses.Market, "0", "9000000", offer), step("buyer", addresses.Market, "0", "10000000", proposal),
      step("seller", addresses.EURf, "1", "2000000", { action: "APPROVE_SPEND", args: { asset: "EURf", amountAtoms: "30000000" } }),
      step("buyer", addresses.USDf, "1", "2000000", { action: "APPROVE_SPEND", args: { asset: "USDf", amountAtoms: "32340000" } }),
      step("seller", addresses.Market, "2", "3000000", { action: "ACCEPT_PROPOSAL", args: { offerId: "1", proposalId: "1",
        expectedPolicy, expectedTermsHash: "mined-proposal" } })],
  });
  writeFileSync(controlPath, "closed\n", { mode: 0o600 });
  writeFileSync(profilePath, bytes, { mode: 0o600 });
  writeFileSync(files.configuration, JSON.stringify({ ...config, limits: { ...config.limits, maxActions: 5, maxAmountAtoms: "32340000" } }));
  const env = { ...environment, ...marketAdmission, LAPLACE_G2_MAX_ACQUISITIONS: "2", LAPLACE_G2_REHEARSAL_PATH: profilePath,
    LAPLACE_G2_REHEARSAL_SHA256: createHash("sha256").update(bytes).digest("hex") };
  const start = () => host(env, null);
  const initial = start();
  const challenge = () => {
    const response = initial.sessions.get(new Request(marketSessions));
    assert.equal(response.status, 204);
    return response.headers.get("set-cookie")!.split(";")[0];
  };
  const sellerChallenge = challenge();
  const buyerChallenge = challenge();
  assert.equal(switches.calls, 0);
  assert.equal(readFileSync(files.database).length, 0);
  const claim = (instance: typeof initial, role: string, browser: string) => instance.sessions.post(new Request(marketSessions, {
    method: "POST", headers: { origin, cookie: browser, "Content-Type": "application/json", "X-Lapllace-Intent": "start-transaction" },
    body: JSON.stringify({ role }),
  }));
  assert.equal((await claim(initial, "seller", sellerChallenge)).status, 503);
  assert.equal(await initial.issue(), null);
  assert.equal(switches.balanceReads, 0);
  writeFileSync(controlPath, "open\n");
  switches.balances.buyer = 11_999_999n;
  assert.equal((await claim(start(), "seller", sellerChallenge)).status, 503, "both actors need their initial budgets");
  {
    using db = openDatabase(files.database);
    assert.equal(db.prepare("SELECT count(*) AS total FROM local_market_instances").get()?.total, 0);
  }
  switches.balances.buyer = 12_000_000n;
  const readsBeforeOpen = switches.balanceReads;
  const [granted, replay] = await Promise.all([
    claim(initial, "seller", sellerChallenge), claim(initial, "seller", sellerChallenge),
  ]);
  assert.deepEqual([granted.status, replay.status], [201, 201], "opening enables the already started process");
  assert.equal(granted.headers.get("set-cookie"), replay.headers.get("set-cookie"));
  assert.equal(switches.balanceReads - readsBeforeOpen, 2, "concurrent admission provisions both actors once per process");
  const sellerHeaders = headers(granted.headers.get("set-cookie")!.split(";")[0].split("=")[1], "i20-offer");
  const post = () => new Request(origin + "/api/demo-actions", { method: "POST", headers: sellerHeaders, body: JSON.stringify(offer) });
  const sent = await initial.http.postAction(post());
  assert.equal(sent.status, 202);
  assert.equal((await sent.json()).details.status, "UNKNOWN");
  assert.ok(chain.tx);
  switches.balances.seller = 5_000_000n;
  const pending = start();
  assert.equal((await claim(pending, "buyer", buyerChallenge)).status, 503, "an unconfirmed debit stays in the conservative budget");
  writeFileSync(controlPath, "closed\n");
  switches.confirmed = true;
  assert.equal((await pending.reconcileOnce()).kind, "recorded", "the cutoff still permits reconciliation");
  assert.equal((await claim(start(), "buyer", buyerChallenge)).status, 503, "the empty seat stays protected during pause");
  writeFileSync(controlPath, "open\n");
  const restarted = start();
  assert.equal((await claim(restarted, "buyer", buyerChallenge)).status, 201, "same volume allows the funded remaining budget");
  assert.equal((await restarted.http.postAction(post())).status, 200);
  assert.equal(switches.sends, 1);

  using db = openDatabase(files.database);
  assert.equal(db.prepare("SELECT count(*) AS total FROM local_market_receipt_access").get()?.total, 0);
});

test("anonymous Market grants isolated seats atomically and replays only the original claim", async (t) => {
  const { host, files, environment, switches } = scenario(t);
  const env = { ...environment, ...marketAdmission };
  const initial = host(env);
  const challenge = () => {
    const response = initial.sessions.get(new Request(marketSessions));
    assert.equal(response.status, 204);
    assert.match(response.headers.get("set-cookie") ?? "", /^lapllace_market_admission=.*; HttpOnly; SameSite=Strict; Secure$/);
    return response.headers.get("set-cookie")!.split(";")[0];
  };
  const first = challenge();
  const second = challenge();
  assert.equal(initial.sessions.get(new Request(marketSessions, { headers: { cookie: first } })).headers.get("set-cookie"), null);
  assert.equal(initial.sessions.get(new Request(marketSessions, { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  assert.equal(switches.calls, 0);
  assert.equal(readFileSync(files.database).length, 0);
  const submit = (app: typeof initial, role: string, cookie: string, patch: Record<string, string> = {}) => app.sessions.post(new Request(marketSessions, {
    method: "POST", headers: { origin, cookie, "Content-Type": "application/json", "X-Lapllace-Intent": "start-transaction", ...patch },
    body: JSON.stringify({ role }),
  }));
  assert.equal((await submit(initial, "seller", first, { origin: "https://other.invalid" })).status, 403);
  assert.equal((await submit(initial, "administrator", first)).status, 400);
  const transfer = createG1Admission({ key: marketAdmission.LAPLACE_G2_ADMISSION_KEY, origin, publicInstanceIds: [instanceId],
    maxAcquisitions: 1, windowMs: 60_000 }).challenge(new Request(origin + "/api/demo-sessions"));
  const wrongScope = transfer.headers.get("set-cookie")!.split(";")[0].replace("lapllace_admission", "lapllace_market_admission");
  assert.equal((await submit(initial, "seller", wrongScope)).status, 403);
  assert.equal(switches.calls, 0);

  const competitors = await Promise.all([submit(initial, "seller", first), submit(host(env), "seller", second)]);
  assert.deepEqual(competitors.map(({ status }) => status).sort(), [201, 409]);
  const [winning, losing] = competitors[0].status === 201 ? [first, second] : [second, first];
  const success = competitors.find(({ status }) => status === 201)!;
  const result = await success.json();
  assert.deepEqual(Object.keys(result).sort(), ["expiresAt", "role", "source"]);
  assert.deepEqual({ role: result.role, source: result.source }, { role: "seller", source: "real" });
  assert.equal(success.headers.get("cache-control"), "no-store");
  const sellerCookie = success.headers.get("set-cookie")!.split(";")[0];
  assert.match(sellerCookie, /^lapllace_market=[A-Za-z0-9_-]{43}$/);
  const reopened = host(env);
  const replay = await submit(reopened, "seller", winning);
  assert.equal(replay.status, 201);
  assert.deepEqual(await replay.json(), result);
  assert.equal(replay.headers.get("set-cookie"), success.headers.get("set-cookie"));
  assert.equal((await submit(reopened, "buyer", winning)).status, 409);
  assert.equal((await submit(reopened, "buyer", losing + "; " + sellerCookie)).status, 409);
  assert.equal((await submit(reopened, "buyer", losing)).status, 429);
  {
    using db = openDatabase(files.database);
    assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_actors").get()?.count, 1);
    db.exec("UPDATE local_market_public_claims SET admitted_at = 1");
  }
  const buyerResponse = await submit(reopened, "buyer", losing);
  assert.equal(buyerResponse.status, 201);
  const buyerCookie = buyerResponse.headers.get("set-cookie")!.split(";")[0];
  assert.notEqual(buyerCookie, sellerCookie);
  assert.deepEqual(await buyerResponse.json(), { ...result, role: "buyer" });
  assert.equal(await reopened.issue(), null);
  {
    using db = openDatabase(files.database);
    assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_instances").get()?.count, 1);
    assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_actors").get()?.count, 2);
    assert.ok(!readFileSync(files.database).includes(sellerCookie.slice("lapllace_market=".length)));
    db.exec("UPDATE local_market_instances SET expires_at = 0");
  }
  assert.equal((await submit(host(env), "seller", winning)).status, 409);
  assert.equal((await submit(host(env), "buyer", challenge())).status, 503);
  assert.equal(switches.sends, 0);
});

test("reserved G2 evaluation has two independent non-recyclable 20-minute roles and reconciles past cutoff", async (t) => {
  const { host, directory, environment, files, switches } = scenario(t);
  const deadline = Date.parse("2026-12-08T03:00:00Z");
  const credential = Buffer.alloc(32, 19).toString("base64url");
  let now = deadline - 1_800_000;
  t.mock.method(Date, "now", () => now);
  const profilePath = join(directory, "market-evaluation.json");
  const profile = JSON.stringify({ schemaVersion: "1", deadlineUtc: "2026-12-08T03:00:00Z",
    reservedInstanceIds: [instanceId], credentialSha256: createHash("sha256").update(credential).digest("hex") });
  writeFileSync(profilePath, profile, { mode: 0o600 });
  const env = { ...environment, ...marketAdmission, LAPLACE_G2_MAX_ACQUISITIONS: "2",
    LAPLACE_G2_EVALUATION_PROFILE_PATH: profilePath,
    LAPLACE_G2_EVALUATION_PROFILE_SHA256: createHash("sha256").update(profile).digest("hex") };
  const hostConfig = JSON.parse(readFileSync(files.configuration, "utf8"));
  writeFileSync(files.configuration, JSON.stringify({ ...hostConfig, limits: { ...hostConfig.limits, maxAmountAtoms: "32340000" } }));
  const app = host(env);
  const challenge = (instance = app) => {
    const response = instance.sessions.get(new Request(marketSessions));
    assert.equal(response.status, 204);
    return response.headers.get("set-cookie")!.split(";")[0];
  };
  const claim = (instance: typeof app, role: string, cookie: string, key?: string) => instance.sessions.post(new Request(marketSessions, {
    method: "POST", headers: { origin, cookie, "Content-Type": "application/json", "X-Lapllace-Intent": "start-transaction",
      ...(key && { "X-Lapllace-Assessment": key }) }, body: JSON.stringify({ role }),
  }));
  now -= 86_399_000;
  const first = challenge();
  now += 86_399_000;
  const nowSeller = now;
  assert.equal((await claim(app, "seller", first)).status, 403);
  assert.equal(await app.issue(), null);
  const seller = await claim(app, "seller", first, credential);
  assert.equal(seller.status, 201);
  assert.equal((await seller.json()).expiresAt, String((nowSeller + 1_200_000) / 1000));
  const sellerCookie = seller.headers.get("set-cookie")!.split(";")[0];
  now += 120_000;
  const second = challenge();
  const restarted = host(env);
  assert.equal((await claim(host({ ...env, LAPLACE_G2_MAX_ACQUISITIONS: "1" }), "buyer", second, credential)).status, 429);
  const buyer = await claim(restarted, "buyer", second, credential);
  assert.equal(buyer.status, 201);
  assert.equal((await buyer.json()).expiresAt, String((now + 1_200_000) / 1000));
  const buyerCookie = buyer.headers.get("set-cookie")!.split(";")[0];
  assert.equal((await claim(host(env), "buyer", second, credential)).headers.get("set-cookie"), buyer.headers.get("set-cookie"));
  const offer = { action: "CREATE_OFFER", args: { baseAmountAtoms: "30000000", expiresAt: String((nowSeller + 1_200_000) / 1000),
    expectedPolicy: { configHash, activationEpoch: "2" } } };
  const submit = (instance: typeof app, token: string, key: string, input: unknown = offer) => instance.http.postAction(new Request(origin + "/api/demo-actions", {
    method: "POST", headers: { origin, "Content-Type": "application/json", cookie: token, "Idempotency-Key": key },
    body: JSON.stringify(input),
  }));
  assert.equal((await submit(restarted, sellerCookie, "early-approve", {
    action: "APPROVE_SPEND", args: { asset: "EURf", amountAtoms: "30000000" },
  })).status, 403);
  assert.equal((await submit(restarted, sellerCookie, "long-offer", {
    ...offer, args: { ...offer.args, expiresAt: String((nowSeller + 1_201_000) / 1000) },
  })).status, 403);
  switches.economicWindowEnd = BigInt(offer.args.expiresAt) - 1n;
  assert.equal((await (await submit(restarted, sellerCookie, "economic-window")).json()).code, "ECONOMIC_WINDOW_CHANGED");
  switches.economicWindowEnd = BigInt(deadline / 1000);
  assert.equal(switches.sends, 0);
  const sent = await submit(restarted, sellerCookie, "assessment-action");
  assert.equal(sent.status, 202);
  assert.equal(switches.sends, 1);
  now = nowSeller + 1_200_000;
  assert.equal((await claim(restarted, "seller", challenge(), credential)).status, 409);
  assert.equal((await submit(restarted, sellerCookie, "expired-seller")).status, 401);
  assert.equal((await restarted.http.getOffers(new Request(origin + "/api/offers", { headers: { cookie: buyerCookie } }))).status, 200);
  now = deadline;
  assert.equal(restarted.sessions.get(new Request(marketSessions)).status, 503);
  assert.equal((await claim(host(env), "buyer", second, credential)).status, 403);
  assert.equal((await submit(restarted, buyerCookie, "late")).status, 401);
  switches.confirmed = true;
  assert.equal((await host(env).reconcileOnce()).kind, "recorded");
  assert.equal(switches.sends, 1);
  using db = openDatabase(files.database);
  assert.equal(db.prepare("SELECT count(*) AS total FROM local_market_actors").get()?.total, 2);
  assert.equal(db.prepare("SELECT count(*) AS total FROM local_market_instances").get()?.total, 1);
  assert.equal(db.prepare("SELECT count(*) AS total FROM demo_market_admissions").get()?.total, 1);
});

test("G2 assessment admission uses a disjoint partition and rejects cross-profile capabilities and resource aliases", async (t) => {
  const { host, files, environment, config } = scenario(t);
  const publicHttp = host({ ...environment, ...marketAdmission }).sessions;
  const data = JSON.parse(readFileSync(files.manifest, "utf8"));
  const target = (address: Address) => ({ address, codeHash: keccak256(bytecode) });
  const assessment = Buffer.from(JSON.stringify({ ...data, instanceId: "assessment-market", targets: {
    Market: target(addr(110)), EURf: target(addr(111)), USDf: target(addr(112)),
    eligibilityRegistry: target(addr(113)), policyRegistry: target(addr(114)),
  }, actors: { seller: addr(115), buyer: addr(116) }, treasury: addr(117),
  groups: { seller: digest(115), buyer: digest(116), treasury: digest(117) } }));
  const binding = parseMarketManifest(assessment, createHash("sha256").update(assessment).digest("hex"));
  const assessmentOrigin = "https://private-assessment.invalid";
  const assessmentSessions = assessmentOrigin + "/api/market-sessions";
  const admission = createG1Admission({ key: Buffer.alloc(32, 8).toString("base64url"), origin: assessmentOrigin,
    publicInstanceIds: [binding.instanceId], maxAcquisitions: 2, windowMs: 60_000 }, "market");
  const bankHttp = createMarketSessionHttp(admission, async (instance, role, acquisition, token) => {
    assert.equal(instance, binding.instanceId);
    const store = openLocalMarketStore(files.database, binding);
    try { return store.acquirePublic(role, acquisition, token); } finally { store.close(); }
  });
  function claim(http: typeof publicHttp, url: string, cookie: string, body: object) {
    return http.post(new Request(url, { method: "POST", body: JSON.stringify(body), headers: {
      origin: new URL(url).origin, cookie, "Content-Type": "application/json", "X-Lapllace-Intent": "start-transaction",
    } }));
  }
  function challenge(http: typeof publicHttp, url: string) {
    const response = http.get(new Request(url));
    assert.equal(response.status, 204);
    return response.headers.get("set-cookie")!.split(";")[0];
  }
  const publicChallenge = challenge(publicHttp, marketSessions);
  assert.equal((await claim(publicHttp, marketSessions, publicChallenge, { role: "seller", instanceId: binding.instanceId })).status, 400);
  assert.equal((await claim(bankHttp, assessmentSessions, publicChallenge, { role: "seller" })).status, 403);
  assert.equal((await claim(publicHttp, marketSessions, publicChallenge, { role: "seller" })).status, 201);
  const testSession = await claim(bankHttp, assessmentSessions, challenge(bankHttp, assessmentSessions), { role: "buyer" });
  assert.equal(testSession.status, 201, "public quota is independent of the assessment partition");
  const token = testSession.headers.get("set-cookie")!.split(";")[0].split("=")[1];
  const original = parseMarketManifest(readFileSync(files.manifest), config.manifestSha256);
  const publicStore = openLocalMarketStore(files.database, original);
  try { assert.equal(publicStore.authorize(token), null); } finally { publicStore.close(); }
  const alias = openLocalMarketStore(files.database, { ...binding, instanceId: "alias-assessment" });
  try { assert.equal(alias.issue(60_000), null); } finally { alias.close(); }
  using db = openDatabase(files.database);
  assert.deepEqual(db.prepare("SELECT instance_id FROM local_market_instances ORDER BY instance_id").all().map((row) => row.instance_id),
    [binding.instanceId, instanceId]);
});

test("anonymous Market fails closed without an eligible configured instance and preserves private issuance", async (t) => {
  const { host, environment, switches } = scenario(t);
  const env = { ...environment, ...marketAdmission };
  const off = host();
  assert.equal(off.sessions.get(new Request(marketSessions)).status, 503);
  assert.equal(switches.calls, 0);
  const post = (app: typeof off) => {
    const challenge = app.sessions.get(new Request(marketSessions));
    assert.equal(challenge.status, 204);
    return app.sessions.post(new Request(marketSessions, { method: "POST", body: JSON.stringify({ role: "seller" }), headers: {
      origin, "Content-Type": "application/json", "X-Lapllace-Intent": "start-transaction",
      cookie: challenge.headers.get("set-cookie")!.split(";")[0],
    } }));
  };
  assert.equal((await post(host({ ...env, LAPLACE_G2_ADMISSION_INSTANCE_ID: "reserved-other-instance" }))).status, 503);
  assert.equal((await post(host(env, { resolveSigner: async () => null, async submit() { assert.fail("unexpected send"); } }))).status, 503);
  const privateHost = host();
  assert.ok(await privateHost.issue());
  assert.equal((await post(host(env))).status, 503);
});

function headers(token: string, key = "market-pending", requestOrigin = origin, recover = false) {
  return { cookie: cookie(token), "content-type": "application/json", origin: requestOrigin,
    "Idempotency-Key": key, ...(recover ? { "X-Lapllace-Intent": "recover-action" } : {}) };
}

test("P11 never provisions a signer, initializes a journal or consumes a Market session", async (t) => {
  const { host, files, environment, transport, directory, switches, config } = scenario(t);
  let signerCalls = 0;
  const request = (token: string) => new Request(origin + "/api/policy-impact", {
    method: "POST", headers: headers(token),
    body: JSON.stringify({
      candidateConfig: { formatVersion: "1", pairsMask: "1632", eur: { capBps: "2500", lockDurationSeconds: "0" },
        usd: { capBps: "2500", lockDurationSeconds: "0" } },
      cases: [{ offerId: "1", proposalId: "1" }],
    }),
  });
  const provider: G1SignerProvider = {
    async resolveSigner() { signerCalls++; return null; },
    async submit() { throw new Error("Unexpected submission"); },
  };
  const missing = createMarketHost(environment, { transport, volumeRoot: directory, provider });
  assert.equal((await missing.http.policyImpact(request("a".repeat(43)))).status, 503);
  assert.equal(switches.calls, 0);
  const lensPath = join(directory, "lens.json");
  const lensConfig = JSON.stringify({ schemaVersion: "1", chainId: "11155111", marketManifestHash: "0x" + config.manifestSha256,
    market: addresses.Market, lens: { address: addr(90), codeHash: digest(90) } });
  writeFileSync(lensPath, lensConfig);
  const reader = createMarketHost({ ...environment, LAPLACE_G3_LENS_CONFIG_PATH: lensPath,
    LAPLACE_G3_LENS_CONFIG_SHA256: createHash("sha256").update(lensConfig).digest("hex"),
  }, { transport, volumeRoot: directory, provider });
  assert.equal((await reader.http.policyImpact(request("a".repeat(43)))).status, 503);
  assert.equal(readFileSync(files.database).length, 0);
  const lease = await host().issue();
  assert.ok(lease);
  const before = readFileSync(files.database);
  assert.equal((await reader.http.policyImpact(request("a".repeat(43)))).status, 401);
  assert.equal((await reader.http.policyImpact(request(lease.tokens.buyer))).status, 503); // Lens runtime mismatch
  assert.equal(signerCalls, 0);
  assert.equal(switches.sends, 0);
  assert.deepEqual(readFileSync(files.database), before);
});

test("An interrupted operator export cannot reissue a reserved Market pair", async (t) => {
  const { directory, host, files } = scenario(t);
  const running = host();
  const first = join(directory, "first");
  // Present an I/O failure after the real SQLite reservation commits.
  const driver = {
    async checkRehearsalAdmission() { return origin; },
    async issue() {
      const pair = await running.issue();
      if (pair) mkdirSync(join(first, "READY"));
      return pair;
    },
  };
  assert.equal(await runMarketAdmission(["--issue", first], driver), "incomplete");
  assert.equal(await runMarketAdmission(["--issue", first], driver), "invalid-destination");
  const restarted = host();
  const second = join(directory, "second");
  assert.equal(await runMarketAdmission(["--issue", second], {
    ...driver, issue: () => restarted.issue(),
  }), "incomplete");
  assert.equal(existsSync(join(second, "READY")), false);
  using db = openDatabase(files.database);
  assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_instances").get()?.count, 1);
  assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_actors").get()?.count, 2);
});

test("Market host optionally activates only a verified Sepolia configuration", async (t) => {
  const { host, environment, switches, files, config, provider } = scenario(t);
  const offline = createMarketHost({});
  assert.equal((await offline.status()).status, "offline");
  assert.equal((await offline.http.getOffers(new Request(origin + "/api/offers"))).status, 503);
  writeFileSync(files.configuration, JSON.stringify({ ...config, manifestSha256: "f".repeat(64) }));
  assert.deepEqual(await host().status(), { status: "blocked", code: "MANIFEST_OR_CONFIG_UNAVAILABLE" });
  assert.equal(switches.calls, 0);
  writeFileSync(files.configuration, JSON.stringify(config));
  for (const patch of [{ chain: "0x7a69" }, { code: "0x6000" }, { base: addr(80) }, { linked: false }, { reorg: true }, { epoch: 3n }]) {
    const previous = { ...switches };
    Object.assign(switches, patch);
    const blocked = host();
    assert.deepEqual(await blocked.status(), { status: "blocked", code: "CHAIN_BINDING_UNAVAILABLE" });
    assert.equal(await blocked.issue(), null);
    Object.assign(switches, previous);
  }
  assert.deepEqual(await host(environment, { ...provider, resolveSigner: async () => null }).status(),
    { status: "blocked", code: "SIGNER_UNAVAILABLE" });
  assert.deepEqual(await host().status(), { status: "ready" });
});

test("Market recovery keeps the same durable reservation and never resends UNKNOWN", async (t) => {
  const { host, switches, chain } = scenario(t);
  const initial = host();
  const issue = await initial.issue();
  assert.ok(issue);
  const { seller: sellerToken, buyer: buyerToken } = issue.tokens;
  function post(token = sellerToken, recover = false, requestOrigin = origin, input = action) {
    return new Request(origin + "/api/demo-actions", { method: "POST", headers: headers(token, "market-pending", requestOrigin, recover),
      body: JSON.stringify(input) });
  }
  function read(token = sellerToken) {
    return new Request(origin + "/api/demo-actions", { headers: headers(token) });
  }
  const offers = await initial.http.getOffers(new Request(origin + "/api/offers", { headers: { cookie: cookie(sellerToken) } }));
  assert.equal(offers.status, 200);
  assert.equal((await offers.json()).chainId, "11155111");
  assert.equal((await initial.http.preflight(post(buyerToken))).status, 403);
  assert.equal((await initial.http.getAttempt(read())).status, 404);
  assert.equal((await initial.http.postAction(post(sellerToken, false, "https://outside.invalid"))).status, 403);
  assert.equal((await initial.http.postAction(post(sellerToken, true, "https://outside.invalid"))).status, 403);
  const excessive = { ...action, args: { ...action.args, amountAtoms: "1001" } };
  assert.equal((await initial.http.postAction(post(sellerToken, false, origin, excessive))).status, 422);
  assert.equal((await initial.http.getAttempt(read())).status, 404);
  switches.prepareFault = true;
  assert.equal((await initial.http.postAction(post())).status, 503);
  const created = await (await initial.http.getAttempt(read())).json();
  assert.equal(created.status, "CREATED");
  const receiptAccess = new Request(origin + "/api/demo-actions", {
    headers: { cookie: "lapllace_market_receipt=" + issue.receiptTokens.seller, "Idempotency-Key": "market-pending" },
  });
  assert.equal((await initial.http.getAttempt(receiptAccess)).status, 404);
  assert.equal(switches.sends, 0);
  const restarted = host();
  assert.equal(await restarted.issue(), null);
  switches.prepareFault = false;
  const explicit = await Promise.all([
    restarted.http.postAction(post(sellerToken, true)), host().http.postAction(post(sellerToken, true)),
  ]);
  assert.deepEqual(explicit.map((response) => response.status), [202, 202]);
  const results = await Promise.all(explicit.map((response) => response.json()));
  assert.ok(results.every((item) => item.requestId === created.requestId));
  assert.equal(switches.sends, 1);
  assert.ok(chain.tx);
  assert.equal((await restarted.http.getAttempt(read(buyerToken))).status, 404);
  assert.equal((await restarted.http.getTransaction(read(buyerToken), chain.tx.hash)).status, 404);
  assert.equal((await restarted.http.postAction(post(sellerToken, true, origin, { ...action, args: { ...action.args, amountAtoms: "101" } }))).status, 409);
  assert.equal((await restarted.reconcileOnce()).kind, "pending");
  switches.confirmed = true;
  switches.reorg = true;
  assert.equal((await restarted.reconcileOnce()).status, "retry");
  assert.equal((await (await restarted.http.getTransaction(read(), chain.tx.hash)).json()).status, "UNKNOWN");
  switches.reorg = false;
  assert.equal((await restarted.reconcileOnce()).kind, "recorded");
  const mined = await (await restarted.http.getTransaction(read(), chain.tx.hash)).json();
  assert.equal(mined.status, "MINED_SUCCESS");
  assert.equal(mined.receipt.origin, "receipt");
  assert.equal((await restarted.http.postAction(post(sellerToken, true))).status, 200);
  assert.equal(switches.sends, 1);
});

test("a restarted Market worker reconciles after capabilities expire and signer provisioning is lost", async (t) => {
  const { host, switches, files, environment, provider } = scenario(t);
  const initial = host();
  const issue = await initial.issue();
  assert.ok(issue);
  const bearer = headers(issue.tokens.seller);
  const started = await initial.http.postAction(new Request(origin + "/api/demo-actions", {
    method: "POST", headers: bearer, body: JSON.stringify(action),
  }));
  assert.equal((await started.json()).details.status, "UNKNOWN");
  using db = openDatabase(files.database);
  db.exec("UPDATE local_market_instances SET expires_at = 0");
  switches.confirmed = true;
  const restarted = host();
  assert.equal((await restarted.http.getAttempt(new Request(origin + "/api/demo-actions", { headers: bearer }))).status, 401);
  const unprovisioned = host(environment, { ...provider, resolveSigner: async () => null });
  assert.deepEqual(await unprovisioned.status(), { status: "blocked", code: "SIGNER_UNAVAILABLE" });
  assert.equal(await unprovisioned.issue(), null);
  assert.equal((await unprovisioned.reconcileOnce()).kind, "recorded");
  assert.equal(db.prepare("SELECT state FROM local_market_actions").get()?.state, "MINED_SUCCESS");
  assert.equal(switches.sends, 1);
});

test("private receipts survive a closed window and restart without restoring write access", async (t) => {
  const { host, environment, directory, config, files, switches, chain } = scenario(t);
  const controlPath = join(directory, "closed-window");
  const profile = join(directory, "receipt-profile.json");
  const offer = { action: "CREATE_OFFER", args: { baseAmountAtoms: "30000000", expiresAt: "1765935000",
    expectedPolicy: { configHash, activationEpoch: "2" } } };
  const wire = JSON.stringify({
    schemaVersion: "1", chainId: "11155111", instanceId, manifestHash: "0x" + config.manifestSha256,
    deadlineUtc: new Date(Date.now() + 300_000).toISOString().replace(/\.\d{3}Z$/, "Z"), controlPath, maxTotalCostWei: "15000000",
    steps: [{ role: "seller", sender: actors.seller, target: addresses.Market, nonce: "0", input: offer,
      limits: { maxGas: "500000", maxFeePerGas: "30", maxPriorityFeePerGas: "5", maxCostWei: "15000000" } }],
  });
  writeFileSync(controlPath, "open\n", { mode: 0o600 });
  writeFileSync(profile, wire, { mode: 0o600 });
  writeFileSync(files.configuration, JSON.stringify({ ...config, limits: { ...config.limits, maxAmountAtoms: "30000000" } }));
  const env = { ...environment, LAPLACE_G2_REHEARSAL_PATH: profile,
    LAPLACE_G2_REHEARSAL_SHA256: createHash("sha256").update(wire).digest("hex") };
  const app = host(env);
  const lease = await app.issue();
  assert.ok(lease);
  assert.equal(lease.receiptExpiresAt - lease.expiresAt, 300_000);
  assert.notEqual(lease.receiptTokens.seller, lease.receiptTokens.buyer);
  assert.notEqual(lease.receiptTokens.seller, lease.tokens.seller);
  assert.equal((await app.http.postAction(new Request(origin + "/api/demo-actions", {
    method: "POST", headers: headers(lease.tokens.seller, "private-offer"), body: JSON.stringify(offer),
  }))).status, 202);
  assert.ok(chain.tx);
  const txHash = chain.tx.hash;
  const receiptCookie = (role: "seller" | "buyer") => "lapllace_market_receipt=" + lease.receiptTokens[role];
  const statusRequest = (role: "seller" | "buyer", path = "/api/demo-actions") => new Request(origin + path, {
    headers: { cookie: receiptCookie(role), "Idempotency-Key": "private-offer" },
  });
  writeFileSync(controlPath, "closed\n");
  using db = openDatabase(files.database);
  db.exec("UPDATE local_market_instances SET expires_at = 0");
  const restarted = host({ ...env, LAPLACE_G2_SIGNERS_PATH: "" }, null);
  const before = await scopedActionRead(statusRequest("seller"), {
    market: () => restarted.http.getAttempt(statusRequest("seller")),
    transfer: () => { assert.fail("Receipt-only cookie must route to G2"); },
  });
  assert.equal(before.status, 200);
  assert.equal(before.headers.get("cache-control"), "no-store");
  assert.equal((await before.json()).status, "UNKNOWN");
  const conflictingScope = new Request(origin + "/api/demo-actions", {
    headers: { cookie: receiptCookie("seller") + "; lapllace_demo=" + "A".repeat(43) },
  });
  assert.equal((await scopedActionRead(conflictingScope, {
    market: () => assert.fail("Ambiguous scope"), transfer: () => assert.fail("Ambiguous scope"),
  })).status, 400);
  assert.equal((await restarted.http.getAttempt(statusRequest("buyer"))).status, 404);
  assert.equal((await restarted.http.getTransaction(statusRequest("buyer"), txHash)).status, 404);
  const binding = parseMarketManifest(readFileSync(files.manifest), config.manifestSha256);
  for (const different of [{ ...binding, instanceId: "different-market" }, { ...binding, manifestHash: digest(88) }]) {
    const otherStore = openLocalMarketStore(files.database, different, undefined, true);
    try { assert.equal(otherStore.authorizeReceipt(lease.receiptTokens.seller), false); }
    finally { otherStore.close(); }
  }
  assert.equal((await restarted.http.getOffers(statusRequest("seller", "/api/offers"))).status, 401);
  assert.deepEqual(await restarted.policyIntentReference(lease.receiptTokens.seller), { ok: false, code: "NOT_AUTHORIZED" });
  const denied = await restarted.http.postAction(new Request(origin + "/api/demo-actions", { method: "POST",
    headers: { origin, "Content-Type": "application/json", cookie: receiptCookie("seller"), "Idempotency-Key": "private-offer",
      "X-Lapllace-Intent": "recover-action" }, body: JSON.stringify(offer) }));
  assert.equal(denied.status, 401);
  assert.equal(await restarted.issue(), null);
  switches.confirmed = true;
  assert.equal((await restarted.reconcileOnce()).kind, "recorded");
  const readHash = () => restarted.http.getTransaction(statusRequest("seller", "/api/transactions/" + txHash), txHash);
  const terminal = await readHash();
  assert.equal(terminal.status, 200);
  assert.equal((await terminal.json()).status, "MINED_SUCCESS");
  assert.equal((await (await restarted.http.getAttempt(statusRequest("seller"))).json()).status, "MINED_SUCCESS");
  assert.equal(switches.balanceReads, 0);
  assert.equal(switches.sends, 1);
  assert.equal(db.prepare("SELECT count(*) AS total FROM demo_market_admissions").get()?.total, 1);
  assert.equal(db.prepare("SELECT count(*) AS total FROM local_market_instances").get()?.total, 1);
  assert.ok(!readFileSync(files.database).includes(lease.receiptTokens.seller));
  db.exec("UPDATE local_market_receipt_access SET expires_at = 0");
  assert.equal((await readHash()).status, 401);
  assert.equal((await restarted.http.getAttempt(statusRequest("seller"))).status, 401);
});

test("production Next routes use the verified Market host and shared journal", {
  skip: process.env.LAPLACE_TEST_G2_NEXT !== "1", timeout: 90_000,
}, async (t) => {
  const { host, environment, directory, rpc, switches, chain } = scenario(t);
  const operator = host();
  const issue = await operator.issue();
  assert.ok(issue);
  const service = createServer(async (request, res) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk as Uint8Array));
    const { method, params, id } = JSON.parse(Buffer.concat(chunks).toString());
    try {
      const result = await rpc(method, params ?? []);
      res.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
    } catch {
      res.end(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message: "Mock RPC failure" } }));
    }
  });
  const port = async (server: ReturnType<typeof createServer>) => new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address && typeof address !== "string") resolve(address.port);
      else reject(new Error("No test port"));
    });
  });
  const rpcPort = await port(service);
  t.after(() => { service.closeAllConnections(); service.close(); });
  const reservation = createServer();
  const appPort = await port(reservation);
  await new Promise<void>((resolve) => reservation.close(() => resolve()));
  const base = "http://127.0.0.1:" + appPort;
  const preload = Buffer.from(`
    import { createMarketHost } from ${JSON.stringify(import.meta.resolve("../../packages/server/src/market/market-host.ts"))};
    import { http } from ${JSON.stringify(import.meta.resolve("viem"))};
    globalThis.lapllaceG2Host = createMarketHost(process.env, {
      volumeRoot: ${JSON.stringify(directory)},
      transport: http("http://127.0.0.1:${rpcPort}", { retryCount: 0, timeout: 2000 })
    });
  `).toString("base64");
  const child = spawn(process.execPath, ["--import", "data:text/javascript;base64," + preload,
    "../../node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)], {
    cwd: new URL("../../apps/web/", import.meta.url), stdio: ["ignore", "ignore", "ignore"], windowsHide: true,
    env: { ...process.env, ...environment, LAPLACE_G1_MODE: "offline", NEXT_TELEMETRY_DISABLED: "1" },
  });
  let spawnError: Error | undefined;
  child.once("error", (error) => { spawnError = error; });
  const exited = new Promise((resolve) => child.once("close", resolve));
  t.after(async () => { child.kill(); await exited; });
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (spawnError) throw spawnError;
    if (child.exitCode !== null) throw new Error("Production Next exited before binding");
    ready = await fetch(base + "/api/health").then((response) => response.ok, () => false);
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, "Production Next did not bind");
  const session = headers(issue.tokens.seller);
  const both = { ...session, cookie: session.cookie + "; lapllace_demo=" + "a".repeat(43) };
  const scoped = { ...both, "X-Lapllace-Action-Scope": "market" };
  const wrong = { ...both, "X-Lapllace-Action-Scope": "transfer" };
  assert.equal((await fetch(base + "/api/offers", { headers: session })).status, 200);
  const simulation = await fetch(base + "/api/preflight", { method: "POST", headers: session, body: JSON.stringify(action) });
  assert.equal(simulation.status, 200);
  assert.deepEqual((await simulation.json()).administrativeResult, { allowed: true, code: null });
  assert.equal((await fetch(base + "/api/demo-actions", { headers: session })).status, 404);
  const submitted = await fetch(base + "/api/demo-actions", { method: "POST", headers: session, body: JSON.stringify(action) });
  assert.equal(submitted.status, 202);
  assert.equal((await submitted.json()).details.status, "UNKNOWN");
  assert.ok(chain.tx);
  assert.equal(switches.sends, 1);
  for (const path of ["/api/demo-actions", "/api/transactions/" + chain.tx.hash]) {
    const ambiguous = await fetch(base + path, { headers: both });
    assert.equal(ambiguous.status, 400);
    assert.equal(ambiguous.headers.get("cache-control"), "no-store");
    assert.equal((await (await fetch(base + path, { headers: scoped })).json()).status, "UNKNOWN");
    assert.equal((await fetch(base + path, { headers: wrong })).status, 503);
    assert.equal((await fetch(base + path, { headers: {
      ...scoped, cookie: scoped.cookie.replace(session.cookie, cookie(issue.tokens.buyer)),
    } })).status, 404);
    assert.equal((await fetch(base + path, { headers: { ...scoped, cookie: scoped.cookie + "; " + session.cookie } })).status, 400);
  }
  const recover = await fetch(base + "/api/demo-actions", {
    method: "POST", headers: { ...scoped, "X-Lapllace-Intent": "recover-action" }, body: JSON.stringify(action),
  });
  assert.equal(recover.status, 202);
  assert.equal((await recover.json()).details.txHash, chain.tx.hash);
  switches.confirmed = true;
  assert.equal((await operator.reconcileOnce()).kind, "recorded");
  const receipt = await fetch(base + "/api/transactions/" + chain.tx.hash, { headers: session });
  assert.equal(receipt.status, 200);
  assert.equal((await receipt.json()).status, "MINED_SUCCESS");
  const refresh = await fetch(base + "/api/demo-actions", { headers: scoped });
  assert.equal((await refresh.json()).status, "MINED_SUCCESS");
  const db = openDatabase(environment.LAPLACE_SQLITE_PATH);
  try {
    db.exec("UPDATE local_market_instances SET expires_at = 0");
    assert.equal((await fetch(base + "/api/demo-actions", { headers: scoped })).status, 401);
    assert.equal((await fetch(base + "/api/transactions/" + chain.tx.hash, { headers: scoped })).status, 401);
  } finally {
    db.close();
  }
  assert.equal(switches.sends, 1);
});

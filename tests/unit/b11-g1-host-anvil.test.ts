import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createPublicClient, createWalletClient, custom, http, keccak256, stringToHex, toHex } from "viem";
import type { Abi, Address, Hash, Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { transferDraft } from "../../packages/chain/src/transfer-envelope.ts";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { createG1Host } from "../../packages/server/src/session/g1-host.ts";
import { createLocalG1SignerProvider } from "../../packages/server/src/session/g1-signer-provider.ts";
import { fixtureAdmissionEnv, fixtureAdmissionHeaders } from "../fixtures/g1-admission.ts";

const artifacts = process.env.LAPLACE_G1_ANVIL_ARTIFACT_ROOT;
const rehearsalMode = process.env.LAPLACE_TEST_G1_REHEARSAL === "1";
const chainId = 11155111;
const gasBudget = 2_000_000_000_000_000n;
const mint = 1_000_000_000n;
const amount = rehearsalMode ? 30_000_000n : 1_000_000n;

function bind(server: Server) {
  return new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") return reject(new Error("No port"));
      resolve(address.port);
    });
  });
}

function close(server: Server) {
  return new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function anvil(t: TestContext) {
  const probe = createServer();
  const port = await bind(probe);
  await close(probe);
  // Match the production chain ID without using any public network.
  const process = spawn("anvil", [
    "--quiet", "--host", "127.0.0.1", "--port", String(port), "--chain-id", String(chainId),
    "--hardfork", "cancun", "--accounts", "6", "--mnemonic-random",
  ], { stdio: "ignore", windowsHide: true });
  let failed: Error | undefined;
  process.on("error", (error) => { failed = error; });
  const exited = new Promise<void>((resolve) => process.once("close", () => resolve()));
  t.after(async () => {
    if (process.exitCode === null) process.kill();
    await exited;
  });
  const transport = http(`http://127.0.0.1:${port}`, { retryCount: 0, timeout: 5000 });
  const client = createPublicClient({ transport, cacheTime: 0, ccipRead: false });
  for (let n = 0; n < 50; n++) {
    if (failed) throw failed;
    if (process.exitCode !== null) throw new Error("Anvil exited before setup");
    const observed = await client.getChainId().catch(() => null);
    if (observed !== null) {
      assert.equal(observed, chainId);
      return { client, transport, url: `http://127.0.0.1:${port}` };
    }
    await delay(100);
  }
  throw new Error("Anvil unavailable on loopback");
}

async function listen(t: TestContext, host: ReturnType<typeof createG1Host>) {
  const server = createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url ?? "/", "https://fixture.invalid");
      const chunks = [];
      for await (const chunk of incoming) chunks.push(Buffer.from(chunk as Uint8Array));
      const req = new Request(url, {
        method: incoming.method, headers: incoming.headers as Record<string, string>,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      });
      const prefix = "/api/transactions/";
      const response = url.pathname === "/api/demo-sessions" ?
        req.method === "GET" ? host.http.getDemoAdmission(req) : await host.http.createDemoSession(req) :
        url.pathname === "/api/preflight" ? await host.http.preflight(req) :
          url.pathname === "/api/demo-actions" ? await host.http.postAction(req) :
            url.pathname.startsWith(prefix) ? await host.http.getTransaction(req, url.pathname.slice(prefix.length)) :
              new Response(null, { status: 404 });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  const port = await bind(server);
  t.after(() => close(server));
  return `http://127.0.0.1:${port}/api/`;
}

async function restartReconciliation(environment: Record<string, string>, volumeRoot: string, url: string) {
  // Use the same SQLite in a fresh process with its own module cache and cursor.
  const source = `
    import { http } from "viem";
    import { createG1Host } from "./packages/server/src/session/g1-host.ts";
    import { createG1Scheduler } from "./packages/server/src/session/g1-scheduler.ts";
    const { environment, volumeRoot, url } = JSON.parse(process.argv[1]);
    const host = createG1Host(environment, { volumeRoot, transport: http(url, { retryCount: 0, timeout: 5000 }), pageSize: 1 });
    let resolve;
    const done = new Promise((ok) => { resolve = ok; });
    const expiry = setTimeout(() => resolve(false), 18000);
    const scheduler = createG1Scheduler({
      async reconcileOnce() {
        const result = await host.reconcileOnce();
        if (result.status === "scanned" && result.recorded === 1) resolve(true);
        if (result.status === "blocked") {
          console.error(result.code);
          resolve(false);
        }
        return result;
      },
    }, 10);
    scheduler.start();
    const success = await done;
    clearTimeout(expiry);
    await scheduler.stop();
    if (!success) process.exitCode = 1;
  `;
  const worker = spawn(process.execPath, ["--input-type=module", "--eval", source, JSON.stringify({ environment, volumeRoot, url })],
    { stdio: ["ignore", "ignore", "pipe"], windowsHide: true, timeout: 26000 });
  let codeHint = "";
  worker.stderr.setEncoding("utf8");
  worker.stderr.on("data", (data: string) => {
    codeHint += data.match(/^(?:[A-Z][A-Z_]+)\r?$/m)?.[0] ?? "";
  });
  await new Promise<void>((resolve, reject) => {
    worker.once("error", reject);
    worker.once("close", (code) => code === 0 ? resolve() : reject(new Error(`Fresh G1 worker did not reconcile (${codeHint || code})`)));
  });
}

async function startProductionNext(t: TestContext, environment: Record<string, string>, volumeRoot: string, upstream: string) {
  const portProbe = createServer();
  const port = await bind(portProbe);
  await close(portProbe);
  const preload = Buffer.from(`
    import { createG1Host } from ${JSON.stringify(import.meta.resolve("../../packages/server/src/session/g1-host.ts"))};
    import { http } from ${JSON.stringify(import.meta.resolve("viem"))};
    globalThis.lapllaceG1Host = createG1Host(process.env, {
      volumeRoot: ${JSON.stringify(volumeRoot)},
      transport: http(${JSON.stringify(upstream)}, { retryCount: 0, timeout: 5000 })
    });
  `).toString("base64");
  const child = spawn(process.execPath, ["--import", "data:text/javascript;base64," + preload,
    "../../node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: new URL("../../apps/web/", import.meta.url), stdio: "ignore", windowsHide: true,
    env: { ...process.env, ...environment, LAPLACE_G2_MODE: "offline", NEXT_TELEMETRY_DISABLED: "1" },
  });
  let failed: Error | undefined;
  child.once("error", (error) => { failed = error; });
  const exited = new Promise((resolve) => child.once("close", resolve));
  t.after(async () => { child.kill(); await exited; });
  const base = "http://127.0.0.1:" + port + "/api/";
  for (let attempt = 0; attempt < 60; attempt++) {
    if (failed) throw failed;
    if (child.exitCode !== null) throw new Error("Production Next exited");
    if (await fetch(base + "health").then((response) => response.ok, () => false)) return base;
    await delay(250);
  }
  throw new Error("Production Next unavailable");
}

test("G1 HTTP uses the runtime secret on Anvil, honors quotas and reconciles in a fresh process", {
  skip: !artifacts && "Set LAPLACE_G1_ANVIL_ARTIFACT_ROOT to a local Foundry contracts/out build",
  timeout: 90000,
}, async (t) => {
  const { client, transport, url } = await anvil(t);
  const rpc = client.transport.request;
  const [operator, approved, unapproved, blocked, concentrated, reserve] = await rpc({ method: "eth_accounts" }) as Address[];
  assert.ok(operator && approved && unapproved && blocked && concentrated && reserve);
  const privateKey = generatePrivateKey();
  const { address: sender } = privateKeyToAccount(privateKey);
  const keyRef = "key:" + randomUUID();
  const wallet = createWalletClient({ transport, account: operator });
  const mined = (hash: Hash) => client.waitForTransactionReceipt({ hash, pollingInterval: 25 });
  const deploy = async (name: string, abi: Abi, args: readonly unknown[]) => {
    const artifact = JSON.parse(readFileSync(join(artifacts!, `${name}.sol`, `${name}.json`), "utf8")) as { bytecode: { object: Hex } };
    const receipt = await mined(await wallet.deployContract({ abi, bytecode: artifact.bytecode.object, chain: null, args }));
    assert.equal(receipt.status, "success");
    assert.ok(receipt.contractAddress);
    return receipt.contractAddress;
  };
  const registry = await deploy("EligibilityRegistry", eligibilityRegistryAbi, [operator]);
  const group = (id: string) => stringToHex(id, { size: 32 });
  for (const [role, address, jurisdiction, allowed] of [
    ["sender", sender, 1, true], ["approved", approved, 2, true], ["not-approved", unapproved, 2, false],
    ["blocked-jurisdiction", blocked, 3, true], ["concentration-target", concentrated, 2, true],
    ["reserve", reserve, 2, true],
  ] as const) {
    for (const [functionName, args] of [
      ["registerGroup", [group(role), 1n, 1n]],
      ["configureGroup", [group(role), allowed, jurisdiction, 4_000_000_000n]],
      ["linkWallet", [address, group(role)]],
    ] as const) {
      const hash = await wallet.writeContract({ abi: eligibilityRegistryAbi as Abi, address: registry, chain: null, functionName, args });
      assert.equal((await mined(hash)).status, "success");
    }
  }
  const policyRegistry = await deploy("PolicyRegistry", policyRegistryAbi, [operator, {
    formatVersion: 1, eur: { maxConcentrationBps: 2500, lockDurationSeconds: 0n },
    usd: { maxConcentrationBps: 2500, lockDurationSeconds: 0n }, allowedPairsMask: 1632,
  }]);
  const allocations = [sender, concentrated, reserve].map((wallet, i) => ({ wallet, amount: [150_000_000n, 250_000_000n, 600_000_000n][i] }));
  assert.equal(allocations.reduce((total, item) => total + item.amount, 0n), mint);
  const EURf = await deploy("RestrictedCurrency", restrictedCurrencyAbi, [registry, policyRegistry, 0, allocations]);
  const USDf = await deploy("RestrictedCurrency", restrictedCurrencyAbi, [registry, policyRegistry, 1, allocations]);
  await rpc({ method: "anvil_setBalance", params: [sender, toHex(gasBudget * 5n)] });
  const contracts = { EURf, USDf, eligibilityRegistry: registry, policyRegistry };
  const seed = await client.getBlock();
  await rpc({ method: "evm_mine", params: [] });
  const targets = Object.fromEntries(await Promise.all(Object.entries(contracts).map(async ([name, address]) => {
    const code = await client.getCode({ address });
    assert.ok(code);
    return [name, { address, codeHash: keccak256(code) }];
  })));
  const policy = await client.readContract({ abi: policyRegistryAbi, address: policyRegistry, functionName: "activePolicy" });
  const instanceId = "anvil-g1";
  const catalog = { chainId: String(chainId), instances: [{
    instanceId, scenario: "transfer", status: "ready", contracts,
    expectedPolicy: { configHash: policy.configHash, activationEpoch: String(policy.activationEpoch) },
    controllers: { eligibilityAdministrator: operator, policyProposer: operator },
    accounts: {
      sender: { address: sender, groupId: group("sender"), keyRef },
      ...Object.fromEntries(Object.entries({
        approved, "not-approved": unapproved, "blocked-jurisdiction": blocked, "concentration-target": concentrated,
      }).map(([role, address]) => [role, { address, groupId: group(role) }])),
    },
  }] };
  const manifest = JSON.stringify({
    schemaVersion: "1", chainId: String(chainId), blockNumber: String(seed.number),
    blockHash: seed.hash, instances: [{ instanceId, targets }],
  });

  const local = mkdtempSync(join(tmpdir(), "lapllace-g1-anvil-"));
  t.after(() => rmSync(local, { recursive: true, force: true }));
  const volumeRoot = join(local, "data");
  mkdirSync(volumeRoot);
  const file = (name: string) => join(local, name);
  const databasePath = join(volumeRoot, "g1.sqlite");
  const marker = "fixture-local-volume";
  writeFileSync(databasePath, "");
  writeFileSync(join(volumeRoot, ".lapllace-g1-volume"), marker);
  writeFileSync(file("catalog.json"), JSON.stringify(catalog));
  writeFileSync(file("manifest.json"), manifest);
  function secret(name: string, key: Hex) {
    writeFileSync(file(name), JSON.stringify({ schemaVersion: "1", signers: { [keyRef]: key } }), { mode: 0o600 });
  }
  secret("dedicated.json", privateKey);
  secret("wrong.json", generatePrivateKey());
  writeFileSync(file("config.json"), JSON.stringify({
    schemaVersion: "1", catalogPath: file("catalog.json"), manifestPath: file("manifest.json"),
    manifestSha256: createHash("sha256").update(manifest).digest("hex"), volumeId: marker,
    limits: {
      maxGas: "200000", maxFeePerGas: "10000000000", maxPriorityFeePerGas: "1000000000",
      maxCostWei: String(gasBudget), maxAmountAtoms: String(amount), maxActions: 1, windowMs: 300000,
    },
  }));
  const env = {
    ...fixtureAdmissionEnv([instanceId], "https://fixture.invalid"),
    LAPLACE_G1_MODE: "real", LAPLACE_G1_CONFIG_PATH: file("config.json"),
    LAPLACE_G1_SIGNERS_PATH: file("dedicated.json"), LAPLACE_SQLITE_PATH: databasePath,
  };
  if (rehearsalMode) {
    const target = { action: "TRANSFER", args: { asset: "EURf", recipientRole: "approved", amountAtoms: String(amount) } };
    const limit = { maxGas: "155500", maxFeePerGas: "3000000000", maxPriorityFeePerGas: "1000000000", maxCostWei: "466500000000000" };
    const profileFile = file("rehearsal.json");
    const controlPath = file("window.txt");
    writeFileSync(controlPath, "open\n", { mode: 0o600 });
    const profile = {
      schemaVersion: "1", chainId: "11155111", instanceId, manifestHash: "0x" + createHash("sha256").update(manifest).digest("hex"),
      deadlineUtc: new Date(Date.now() + 120_000).toISOString().replace(/\.\d{3}Z$/, "Z"), controlPath,
      recipient: approved, maxTotalCostWei: limit.maxCostWei,
      steps: [{ role: "sender", nonce: "0", sender, target: EURf, limits: limit, input: target }],
    };
    function environment(value: typeof profile) {
      const bytes = JSON.stringify(value);
      writeFileSync(profileFile, bytes, { mode: 0o600 });
      return { ...env, LAPLACE_G1_REHEARSAL_PATH: profileFile, LAPLACE_G1_REHEARSAL_SHA256: createHash("sha256").update(bytes).digest("hex") };
    }
    const wrongTarget = createG1Host(environment({ ...profile, steps: [{ ...profile.steps[0], target: USDf }] }), { transport, volumeRoot });
    assert.equal((await wrongTarget.status()).status, "blocked");
    const wrongBudget = createG1Host(environment({ ...profile, maxTotalCostWei: "1" }), { transport, volumeRoot });
    assert.equal((await wrongBudget.status()).status, "blocked");
    const expiredDatabase = join(volumeRoot, "expired.sqlite");
    writeFileSync(expiredDatabase, "");
    const expired = createG1Host({ ...environment({ ...profile, deadlineUtc: "2000-01-01T00:00:00Z" }),
      LAPLACE_SQLITE_PATH: expiredDatabase }, { transport, volumeRoot });
    assert.equal(await expired.issueRehearsal(), null);
    const approvedEnvironment = environment(profile);
    let sends = 0;
    let ambiguousNonce = true;
    const witnessedTransport = custom({ async request({ method, params }) {
      if (method === "eth_getTransactionCount" && params?.[1] === "pending" && ambiguousNonce) return "0x1";
      const result = await rpc({ method, params } as Parameters<typeof rpc>[0]);
      if (method === "eth_sendRawTransaction") {
        sends++;
        throw new Error("Dropped local response");
      }
      return result;
    } }, { retryCount: 0 });
    const host = createG1Host(approvedEnvironment, { volumeRoot, transport: witnessedTransport });
    assert.equal((await host.http.createDemoSession(new Request("https://fixture.invalid/api/demo-sessions", { method: "POST" }))).status, 403);
    const issued = await host.issueRehearsal();
    assert.ok(issued);
    const post = (key: string, input: unknown, recover = false) => new Request("https://fixture.invalid/api/demo-actions", {
      method: "POST", body: JSON.stringify(input), headers: { cookie: "lapllace_demo=" + issued.token,
        origin: "https://fixture.invalid", "Content-Type": "application/json", "Idempotency-Key": key,
        ...(recover ? { "X-Lapllace-Intent": "recover-action" } : {}) },
    });
    const read = () => new Request("https://fixture.invalid/api/demo-actions", { headers: {
      cookie: "lapllace_demo=" + issued.token, "Idempotency-Key": "rehearsal-1",
    } });
    const deniedInput = { ...target, args: { ...target.args, recipientRole: "not-approved" } };
    assert.equal((await host.http.postAction(post("wrong-role", deniedInput, true))).status, 403);
    assert.equal((await host.http.postAction(post("rehearsal-1", target))).status, 503);
    assert.equal((await (await host.http.getAttempt(read())).json()).status, "CREATED");
    assert.equal(sends, 0);
    writeFileSync(controlPath, "paused\n");
    assert.equal((await host.http.postAction(post("rehearsal-1", target, true))).status, 403);
    writeFileSync(controlPath, "open\n");
    ambiguousNonce = false;
    const restarted = createG1Host(approvedEnvironment, { volumeRoot, transport: witnessedTransport });
    const contested = await Promise.all([host, restarted].map((worker) => worker.http.postAction(post("rehearsal-1", target, true))));
    assert.ok(contested.every((reply) => reply.status === 202));
    const unknown = await (await restarted.http.getAttempt(read())).json();
    assert.equal(unknown.status, "UNKNOWN");
    assert.equal((await restarted.http.postAction(post("rehearsal-1", target, true))).status, 202);
    assert.equal(sends, 1);
    const value = await client.getTransaction({ hash: unknown.txHash });
    assert.ok(value.gas <= BigInt(limit.maxGas) && value.maxFeePerGas! <= BigInt(limit.maxFeePerGas) &&
      value.maxPriorityFeePerGas! <= BigInt(limit.maxPriorityFeePerGas) && value.gas * value.maxFeePerGas! <= BigInt(limit.maxCostWei));
    writeFileSync(controlPath, "paused\n");
    const cutoff = createG1Host({ ...approvedEnvironment, LAPLACE_G1_SIGNERS_PATH: "" }, { volumeRoot, transport });
    assert.equal(await cutoff.issueRehearsal(), null);
    const provisional = await cutoff.reconcileOnce();
    assert.deepEqual("waiting" in provisional && provisional.waiting, { INSUFFICIENT_CONFIRMATIONS: 1 });
    await rpc({ method: "evm_mine", params: [] });
    await restartReconciliation({ ...approvedEnvironment, LAPLACE_G1_SIGNERS_PATH: "" }, volumeRoot, url);
    assert.equal((await (await cutoff.http.getAttempt(read())).json()).status, "MINED_SUCCESS");
    const noProfile = createG1Host(env, { volumeRoot, transport });
    assert.equal((await noProfile.http.postAction(post("new-key", target, true))).status, 403);
    assert.equal(sends, 1);
    t.diagnostic("G1 rehearsal 11155111 on Anvil: fixed 30 EURf, one submission, nonce disagreement and paused restart exercised");
    return;
  }

  // Budget and funding failures refuse the signer or sign no envelope.
  const dedicated = createLocalG1SignerProvider(file("dedicated.json"), transport, gasBudget * 6n);
  const binding = { chainId: "11155111", instanceId, address: sender, keyRef } as const;
  assert.equal(await dedicated.resolveSigner(binding, new AbortController().signal), null);
  const signer = await createLocalG1SignerProvider(file("dedicated.json"), transport, gasBudget)
    .resolveSigner(binding, new AbortController().signal);
  assert.ok(signer);
  const draft = transferDraft(sender, EURf, approved, String(amount), 0);
  const generousFees = {
    maxGas: 200000n, maxFeePerGas: 10000000000n, maxPriorityFeePerGas: 1000000000n, maxCostWei: gasBudget,
  };
  await assert.rejects(signer.prepare(draft, { ...generousFees, maxGas: 21000n }), /Dedicated G1 signer unavailable/);
  await assert.rejects(signer.prepare(draft, { ...generousFees, maxCostWei: 1n }), /Dedicated G1 signer unavailable/);
  const wrong = createG1Host({ ...env, LAPLACE_G1_SIGNERS_PATH: file("wrong.json") }, { volumeRoot, transport });
  assert.deepEqual(await wrong.status(), { status: "blocked", code: "PROVIDER_UNAVAILABLE" });
  const missing = createG1Host({ ...env, LAPLACE_G1_SIGNERS_PATH: file("missing.json") }, { volumeRoot, transport });
  assert.deepEqual(await missing.status(), { status: "blocked", code: "PROVIDER_UNAVAILABLE" });
  assert.equal(readFileSync(databasePath).length, 0);

  let submissions = 0;
  const loseAcknowledgment = custom({
    async request({ method, params }) {
      const result = await rpc({ method, params } as Parameters<typeof rpc>[0]);
      if (method === "eth_sendRawTransaction") {
        submissions++;
        throw new Error("Fixture dropped the response after local acceptance");
      }
      return result;
    },
  }, { retryCount: 2 });
  const host = createG1Host(env, { volumeRoot, transport: loseAcknowledgment });
  const production = process.env.LAPLACE_TEST_G1_NEXT === "1";
  const proxy = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks).toString();
    try {
      const upstream = await fetch(url, { method: "POST", body, headers: { "Content-Type": "application/json" } });
      const reply = await upstream.text();
      const { method, id } = JSON.parse(body);
      response.setHeader("Content-Type", "application/json");
      if (method === "eth_sendRawTransaction" && typeof JSON.parse(reply).result === "string") {
        submissions++;
        response.end(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message: "Unobserved local submission" } }));
        return;
      }
      response.writeHead(upstream.status).end(reply);
    } catch {
      response.writeHead(502).end();
    }
  });
  const proxyPort = production ? await bind(proxy) : undefined;
  if (production) t.after(() => { proxy.closeAllConnections(); proxy.close(); });
  const base = production ? await startProductionNext(t, env, volumeRoot, "http://127.0.0.1:" + proxyPort) : await listen(t, host);
  async function call(prefix: string, path: string, status: number, input?: unknown, cookie?: string, key?: string) {
    const result = await fetch(prefix + path, {
      method: input ? "POST" : "GET", ...(input ? { body: JSON.stringify(input) } : {}),
      headers: {
        ...(path === "demo-sessions" ? fixtureAdmissionHeaders(cookie ?? "", "https://fixture.invalid") : cookie ? { cookie } : {}),
        ...(key ? { "Idempotency-Key": key } : {}),
      },
    });
    const body = await result.json();
    assert.equal(result.status, status, path + " returned " + (typeof body.code === "string" ? body.code : result.status));
    assert.equal(result.headers.get("cache-control"), "no-store");
    return { body, cookie: result.headers.get("set-cookie") };
  }
  async function challenge(url: string) {
    const response = await fetch(url + "demo-sessions");
    assert.equal(response.status, 204);
    return response.headers.get("set-cookie")!.split(";")[0];
  }
  const admission = await challenge(base);
  const lease = await call(base, "demo-sessions", 201, { scenario: "transfer" }, admission);
  assert.deepEqual(Object.keys(lease.body).sort(), ["expiresAt", "scenario", "source"]);
  assert.equal(lease.body.source, "real");
  assert.match(lease.cookie ?? "", /HttpOnly; SameSite=strict; Secure$/);
  const cookie = lease.cookie!.split(";")[0];
  assert.equal(JSON.stringify(lease.body).includes(sender), false);
  assert.equal(JSON.stringify(lease.body).includes(keyRef), false);
  await call(base, "demo-sessions", 503, { scenario: "transfer" }, await challenge(base));
  const transfer = { action: "TRANSFER", args: { asset: "EURf", recipientRole: "approved", amountAtoms: String(amount) } };
  const denied = { ...transfer, args: { ...transfer.args, recipientRole: "not-approved" } };
  const tooMuch = { ...transfer, args: { ...transfer.args, amountAtoms: String(amount + 1n) } };
  assert.equal((await call(base, "preflight", 200, transfer, cookie)).body.materialResult.allowed, true);
  assert.equal((await call(base, "preflight", 200, denied, cookie)).body.materialResult.allowed, false);
  await call(base, "demo-actions", 422, denied, cookie, "denied");
  await call(base, "demo-actions", 403, tooMuch, cookie, "too-much");
  const submitted = (await call(base, "demo-actions", 202, transfer, cookie, "one")).body;
  assert.equal(submitted.code, "TX_STATUS_UNKNOWN");
  const txHash: Hash = submitted.details.txHash;
  assert.equal((await call(base, "demo-actions", 202, transfer, cookie, "one")).body.requestId, submitted.requestId);
  assert.equal((await call(base, "demo-actions", 409, tooMuch, cookie, "one")).body.code, "IDEMPOTENCY_CONFLICT");
  assert.equal(submissions, 1);
  const receipt = await mined(txHash);
  assert.equal(receipt.status, "success");
  const tx = await client.getTransaction({ hash: txHash });
  assert.equal(tx.from.toLowerCase(), sender.toLowerCase());
  assert.equal(tx.to?.toLowerCase(), EURf.toLowerCase());
  assert.equal(tx.value, 0n);
  assert.ok(tx.gas <= 200000n && tx.maxFeePerGas != null && tx.gas * tx.maxFeePerGas <= gasBudget);
  const balance = (address: Address) => client.readContract({ abi: restrictedCurrencyAbi, address: EURf, functionName: "balanceOf", args: [address] });
  assert.equal(await balance(approved), amount);
  assert.equal(await balance(sender), allocations[0].amount - amount);
  const before = await call(base, "transactions/" + txHash, 200, undefined, cookie);
  assert.equal(before.body.receipt, null);
  assert.equal(before.body.status, "UNKNOWN");
  if (production) {
    const mixed = cookie + "; lapllace_market=" + "a".repeat(43);
    const attempt = await fetch(base + "demo-actions", { headers: { cookie: mixed, "Idempotency-Key": "one" } });
    assert.equal(attempt.status, 400);
    const scoped = { cookie: mixed, "Idempotency-Key": "one", "X-Lapllace-Action-Scope": "transfer" };
    for (const path of ["demo-actions", "transactions/" + txHash]) {
      assert.equal((await fetch(base + path, { headers: { cookie: mixed, "Idempotency-Key": "one" } })).status, 400);
      const status = await fetch(base + path, { headers: scoped });
      assert.equal(status.status, 200);
      assert.equal((await status.json()).status, "UNKNOWN");
      assert.equal((await fetch(base + path, { headers: { ...scoped, cookie: "lapllace_demo=" + "a".repeat(43) } })).status, 401);
    }
    const replay = await fetch(base + "demo-actions", { method: "POST", body: JSON.stringify(transfer), headers: {
      ...scoped, origin: "https://fixture.invalid", "Content-Type": "application/json", "X-Lapllace-Intent": "recover-action",
    } });
    assert.equal(replay.status, 202);
    assert.equal((await replay.json()).requestId, submitted.requestId);
    assert.equal(submissions, 1);
  }

  const reopened = createG1Host(env, { volumeRoot, transport: loseAcknowledgment, pageSize: 1 });
  const secondBase = await listen(t, reopened);
  const provisional = await reopened.reconcileOnce();
  assert.deepEqual("waiting" in provisional && provisional.waiting, { INSUFFICIENT_CONFIRMATIONS: 1 });
  await rpc({ method: "evm_mine", params: [] });
  await restartReconciliation(env, volumeRoot, url);
  const terminal = (await call(secondBase, "transactions/" + txHash, 200, undefined, cookie)).body;
  assert.equal(terminal.status, "MINED_SUCCESS");
  assert.deepEqual(terminal.receipt, {
    origin: "receipt", status: "success", blockNumber: String(receipt.blockNumber), blockHash: receipt.blockHash,
  });
  await call(secondBase, "demo-actions", 403, transfer, cookie, "would-exceed-frequency");
  await call(secondBase, "demo-sessions", 503, { scenario: "transfer" }, await challenge(secondBase));
  assert.equal(submissions, 1);
  assert.equal(await client.getTransactionCount({ address: sender }), 1);
  using database = openDatabase(databasePath);
  assert.equal(database.prepare("SELECT count(*) AS count FROM demo_transfer_actions").get()?.count, 1);
  assert.equal(database.prepare("SELECT pending FROM demo_leases").get()?.pending, 0);
  if (production) {
    const refresh = { cookie, "Idempotency-Key": "one", "X-Lapllace-Action-Scope": "transfer" };
    assert.equal((await (await fetch(base + "demo-actions", { headers: refresh })).json()).status, "MINED_SUCCESS");
    database.exec("UPDATE demo_leases SET expires_at = 0");
    assert.equal((await fetch(base + "demo-actions", { headers: refresh })).status, 401);
    assert.equal((await fetch(base + "transactions/" + txHash, { headers: refresh })).status, 401);
  }
  t.diagnostic(JSON.stringify({
    network: "anvil-loopback", productionNext: production, chainId, txHash, blockHash: receipt.blockHash, blockNumber: String(receipt.blockNumber),
    gasUsed: String(receipt.gasUsed), gasLimit: String(tx.gas), nonce: tx.nonce, submissionAttempts: submissions,
  }));
});

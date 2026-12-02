import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { createPublicClient, createWalletClient, custom, http, keccak256, parseTransaction, stringToHex, toHex } from "viem";
import type { Abi, Address, Hash, Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { transferDraft } from "../../packages/chain/src/transfer-envelope.ts";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { marketAbi } from "../../packages/chain/src/abi/market.ts";
import { marketLensAbi } from "../../packages/chain/src/abi/lens.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { createG1Host } from "../../packages/server/src/session/g1-host.ts";
import { createLocalG1SignerProvider } from "../../packages/server/src/session/g1-signer-provider.ts";
import { createMarketHost } from "../../packages/server/src/market/market-host.ts";
import { runMarketAdmission } from "../../packages/server/src/market/market-admission.ts";
import { createLocalCustodianService, createReserveMonitor } from "../../packages/server/src/reserve/pilot.ts";
import { createViemReserveReader } from "../../packages/server/src/reserve/pilot-reader.ts";
import { fixtureAdmissionEnv, fixtureAdmissionHeaders } from "../fixtures/g1-admission.ts";

const artifacts = process.env.LAPLACE_G1_ANVIL_ARTIFACT_ROOT;
const packagedRoot = process.env.LAPLACE_TEST_STANDALONE_ROOT;
const packagedApp = packagedRoot ? pathToFileURL(resolve(packagedRoot, "apps/web") + sep) : undefined;
const rehearsalMode = process.env.LAPLACE_TEST_G1_REHEARSAL === "1";
const poolMode = process.env.LAPLACE_TEST_G2_POOL === "1";
const poolEpoch = Date.parse("2026-12-01T12:00:00Z");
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

async function anvil(t: TestContext, networkId = chainId) {
  const probe = createServer();
  const port = await bind(probe);
  await close(probe);
  // Match the production chain ID without using any public network.
  const process = spawn("anvil", [
    "--quiet", "--host", "127.0.0.1", "--port", String(port), "--chain-id", String(networkId),
    "--hardfork", "cancun", "--accounts", "6", "--mnemonic-random",
    ...(poolMode ? ["--timestamp", String(poolEpoch / 1000)] : []),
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
      assert.equal(observed, networkId);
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

function localHostPreload(volumeRoot: string, upstream: string, operator = false) {
  const preload = Buffer.from(`
    import { createG1Host } from ${JSON.stringify(import.meta.resolve("../../packages/server/src/session/g1-host.ts"))};
    import { createMarketHost } from ${JSON.stringify(import.meta.resolve("../../packages/server/src/market/market-host.ts"))};
    import { http } from ${JSON.stringify(import.meta.resolve("viem"))};
    ${operator ? `import { Server } from 'node:net';
    Server.prototype.listen = () => { process.exit(98); };` : ""}
    const dependencies = {
      volumeRoot: ${JSON.stringify(volumeRoot)},
      transport: http(${JSON.stringify(upstream)}, { retryCount: 0, timeout: 5000 })
    };
    globalThis.lapllaceG1Host = createG1Host(process.env, dependencies);
    globalThis.lapllaceG2Host = createMarketHost(process.env, dependencies);
    ${operator ? `process.on('exit', () => {
      if (globalThis.lapllaceG1Scheduler) process.exitCode = 99;
    });` : ""}
  `).toString("base64");
  return "data:text/javascript;base64," + preload;
}

async function startProductionNext(t: TestContext, environment: Record<string, string>, volumeRoot: string, upstream: string) {
  const portProbe = createServer();
  const port = await bind(portProbe);
  await close(portProbe);
  const args = packagedApp ? ["server.js"] :
    ["../../node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)];
  const child = spawn(process.execPath, ["--import", localHostPreload(volumeRoot, upstream), ...args], {
    cwd: packagedApp ?? new URL("../../apps/web/", import.meta.url), stdio: "ignore", windowsHide: true,
    env: { ...process.env, LAPLACE_G2_MODE: "offline", ...environment, NEXT_TELEMETRY_DISABLED: "1",
      HOSTNAME: "127.0.0.1", PORT: String(port) },
  });
  let failed: Error | undefined;
  child.once("error", (error) => { failed = error; });
  const exited = new Promise((resolve) => child.once("close", resolve));
  const stop = async () => { child.kill(); await exited; };
  t.after(stop);
  const base = "http://127.0.0.1:" + port + "/api/";
  for (let attempt = 0; attempt < 60; attempt++) {
    if (failed) throw failed;
    if (child.exitCode !== null) throw new Error("Production Next exited");
    if (await fetch(base + "health").then((response) => response.ok, () => false)) return { base, stop };
    await delay(250);
  }
  throw new Error("Production Next unavailable");
}

function restrictOperatorDirectory(path: string) {
  if (process.platform !== "win32") return;
  const script = `
    $ErrorActionPreference = 'Stop'
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $path = $env:LAPLACE_SYNTHETIC_DIRECTORY
    $acl = [System.IO.Directory]::GetAccessControl($path)
    $acl.SetAccessRuleProtection($true, $false)
    $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($user, 'FullControl',
      [System.Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit',
      [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow)
    $acl.SetAccessRule($rule)
    [System.IO.Directory]::SetAccessControl($path, $acl)
  `;
  const powershell = join(process.env.SystemRoot!, "System32/WindowsPowerShell/v1.0/powershell.exe");
  const result = spawnSync(powershell, ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { env: { ...process.env, LAPLACE_SYNTHETIC_DIRECTORY: path }, windowsHide: true });
  assert.equal(result.status, 0, "Could not set fixture ACL: " + String(result.stderr));
}

function standaloneOperator(environment: Record<string, string>, volumeRoot: string, upstream: string) {
  const app = packagedApp;
  assert.ok(app && ["server.js", "run-market-admission.mjs", ".next/server/instrumentation.js"].every((file) =>
    existsSync(new URL(file, app))), "Set LAPLACE_TEST_STANDALONE_ROOT to the staged runtime with the operator and server entrypoints");
  return async (args: string[], patch: Record<string, string> = {}, useFixture = true) => {
    const params = useFixture ? ["--import", localHostPreload(volumeRoot, upstream, true)] : [];
    const child = spawn(process.execPath, [...params, "run-market-admission.mjs", ...args], {
      cwd: app, env: { ...process.env, ...environment, LAPLACE_G1_MODE: "real", ...patch }, stdio: ["ignore", "pipe", "ignore"], windowsHide: true,
      timeout: 20_000,
    });
    let stdout = "";
    child.stdout.setEncoding("utf8").on("data", (data: string) => { stdout += data; });
    const code = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    // Assertion messages never include raw stdout, even if the CLI regresses.
    const match = /^(ready|issued|invalid-command|invalid-destination|unavailable|incomplete|operator-entry-unavailable)\r?\n$/.exec(stdout);
    assert.ok(match, "Operator output must be one fixed status line");
    assert.equal(code, match[1] === "ready" || match[1] === "issued" ? 0 : 1);
    return match[1];
  };
}

async function issuePackagedPair(t: TestContext, environment: Record<string, string>, volumeRoot: string, upstream: string) {
  const parent = mkdtempSync(join(process.env.LAPLACE_TEST_I20_OPERATOR_ROOT ?? tmpdir(), "lapllace-i20-profile-"));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  restrictOperatorDirectory(parent);
  const path = join(parent, "pair");
  const operator = standaloneOperator(environment, volumeRoot, upstream);
  assert.equal(await operator(["--check", path]), "ready");
  assert.equal(await operator(["--issue", path]), "issued");
  assert.ok(existsSync(join(path, "READY")));
  const token = (role: "seller" | "buyer") => {
    const state = JSON.parse(readFileSync(join(path, role + ".json"), "utf8"));
    const value: string = state.cookies[0]?.value;
    assert.ok(typeof value === "string" && /^[\w-]{43}$/.test(value));
    return value;
  };
  return { seller: token("seller"), buyer: token("buyer") };
}

async function claimAnonymousPair(t: TestContext, base: string, allowedOrigin: string, databasePath: string) {
  const browser = await chromium.launch();
  const seller = await browser.newContext();
  const buyer = await browser.newContext();
  t.after(() => browser.close());
  const api = base.replace("127.0.0.1", "localhost");
  const url = api + "market-sessions";
  for (const context of [seller, buyer]) {
    const challenge = await context.request.get(url);
    assert.equal(challenge.status(), 204);
    assert.equal(challenge.headers()["cache-control"], "no-store");
    assert.ok(!(await context.cookies()).some(({ name }) => name === "lapllace_market"));
  }
  {
    using db = openDatabase(databasePath);
    assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_instances").get()?.count, 0);
  }
  // The local Next process is plain loopback HTTP. The APIRequestContexts send
  // the HTTPS origin that the production reverse proxy would preserve.
  const claim = (context: typeof seller, role: "seller" | "buyer") => context.request.post(url, {
    data: { role }, headers: { origin: allowedOrigin, "X-Lapllace-Intent": "start-transaction" },
  });
  const accept = async (context: typeof seller, role: "seller" | "buyer") => {
    const response = await claim(context, role);
    assert.equal(response.status(), 201);
    const { expiresAt, ...body } = await response.json();
    assert.deepEqual(body, { role, source: "real" });
    assert.match(expiresAt, /^\d+$/);
    const cookie = (await context.cookies()).find(({ name }) => name === "lapllace_market");
    assert.ok(cookie?.httpOnly && cookie.secure && cookie.sameSite === "Strict");
    return { value: cookie.value, expiresAt };
  };
  const [sell, buy] = await Promise.all([accept(seller, "seller"), accept(buyer, "buyer")]);
  assert.equal(sell.expiresAt, buy.expiresAt);
  assert.ok(sell.value !== buy.value);
  assert.equal((await claim(seller, "buyer")).status(), 409);
  assert.ok((await accept(seller, "seller")).value === sell.value);
  for (const context of [seller, buyer]) {
    const page = await context.newPage();
    assert.equal((await page.goto(api + "offers"))?.status(), 200);
    assert.equal(await page.evaluate(() => document.cookie), "");
  }
  return { seller: sell.value, buyer: buy.value };
}

function marketActions(clock: bigint, expectedPolicy: { configHash: Hex; activationEpoch: string }) {
  return {
    offer: { action: "CREATE_OFFER", args: { baseAmountAtoms: "30000000", expiresAt: String(clock + 3600n), expectedPolicy } },
    proposal: { action: "CREATE_PROPOSAL", args: { offerId: "1", bidRateMicros: "1078000",
      requestedExpiresAt: String(clock + 1800n), expectedPolicy } },
    approveEur: { action: "APPROVE_SPEND", args: { asset: "EURf", amountAtoms: "30000000" } },
    approveUsd: { action: "APPROVE_SPEND", args: { asset: "USDf", amountAtoms: "32340000" } },
  };
}

async function proveAdmissionDriver(t: TestContext, base: string, market: {
  environment: Record<string, string>; dependencies: Parameters<typeof createMarketHost>[1];
  clock: bigint; policyRef: { configHash: Hex; activationEpoch: string };
}, databasePath: string, file: (name: string) => string, volumeRoot: string, upstream: string) {
  const standalone = Boolean(packagedApp);
  const outputParent = mkdtempSync(join(process.env.LAPLACE_TEST_I20_OPERATOR_ROOT ?? tmpdir(), "lapllace-i20-operator-"));
  t.after(() => rmSync(outputParent, { recursive: true, force: true }));
  if (standalone) restrictOperatorDirectory(outputParent);
  const output = (name: string) => join(outputParent, name);
  const host = (patch: Record<string, string> = {}) => createMarketHost({ ...market.environment, ...patch }, market.dependencies);
  const operator = standalone ? standaloneOperator(market.environment, volumeRoot, upstream) :
    (args: string[], patch?: Record<string, string>) => runMarketAdmission(args, host(patch));
  const absent = { LAPLACE_G2_REHEARSAL_PATH: "", LAPLACE_G2_REHEARSAL_SHA256: "" };
  assert.equal(await operator(["--issue", output("absent")], absent, false), "unavailable");
  assert.equal(await operator(["--issue", output("tampered")], { LAPLACE_G2_REHEARSAL_SHA256: "0".repeat(64) }), "unavailable");
  assert.ok(!existsSync(output("absent")) && !existsSync(output("tampered")));
  if (standalone) {
    const shared = file("shared-output");
    mkdirSync(shared, { mode: 0o755 });
    assert.equal(await operator(["--issue", join(shared, "refused")]), "invalid-destination");
    assert.equal(await operator(["--issue", output("offline")], { LAPLACE_G2_MODE: "offline" }), "unavailable");
    assert.equal(await operator(["--issue", output("no-signer")], { LAPLACE_G2_SIGNERS_PATH: "" }), "unavailable");
    assert.equal(existsSync(output("no-signer")), false);
    assert.equal((await fetch(base + "market-admission", { method: "POST" })).status, 404);
  }
  assert.equal(await operator(["--check", output("pair")]), "ready");
  assert.equal(existsSync(output("pair")), false);
  {
    using db = openDatabase(databasePath);
    assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_actors").get()?.count, 0);
    assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_instances").get()?.count, 0);
  }
  const pairs = [output("pair"), output("race")];
  const outcomes = standalone ? [await operator(["--issue", pairs[0]]), await operator(["--issue", pairs[1]])] :
    await Promise.all(pairs.map((path) => operator(["--issue", path])));
  assert.equal(outcomes.filter((status) => status === "issued").length, 1, outcomes.join(", "));
  const published = pairs.filter((path) => existsSync(join(path, "READY")));
  assert.equal(published.length, 1);
  using db = openDatabase(databasePath);
  db.exec("PRAGMA busy_timeout = 5000");
  const lease = db.prepare("SELECT expires_at FROM local_market_instances").get();
  assert.ok(typeof lease?.expires_at === "number" && lease.expires_at > Date.now() && lease.expires_at - Date.now() <= 300_000);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = async (actor: "seller" | "buyer") => {
    const statePath = join(published[0], actor + ".json");
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    assert.equal(state.cookies.length, 2);
    const { value, ...cookie } = state.cookies[0];
    assert.deepEqual(cookie, { name: "lapllace_market", domain: "localhost", path: "/api", expires: Number(lease.expires_at) / 1000,
      httpOnly: true, secure: true, sameSite: "Strict" });
    const digest = createHash("sha256").update(value).digest("hex");
    assert.ok(db.prepare("SELECT actor FROM local_market_actors WHERE token_hash = ?").get(digest)?.actor === actor);
    const { value: receiptToken, ...receiptCookie } = state.cookies[1];
    assert.deepEqual(receiptCookie, { ...cookie, name: "lapllace_market_receipt", expires: cookie.expires + 300 });
    assert.notEqual(receiptToken, value);
    assert.equal(db.prepare("SELECT token_hash FROM local_market_receipt_access WHERE receipt_hash = ?").get(
      createHash("sha256").update(receiptToken).digest("hex"),
    )?.token_hash, digest);
    return browser.newContext({ storageState: statePath });
  };
  const seller = await context("seller");
  const buyer = await context("buyer");
  const localBase = base.replace("127.0.0.1", "localhost");
  const sellerPage = await seller.newPage();
  const buyerPage = await buyer.newPage();
  for (const page of [sellerPage, buyerPage]) {
    assert.equal((await page.goto(localBase + "offers"))?.status(), 200);
    assert.equal(await page.evaluate(() => document.cookie), "");
  }
  const action = { action: "CREATE_OFFER", args: { baseAmountAtoms: "30000000", expiresAt: String(market.clock + 3600n),
    expectedPolicy: market.policyRef } };
  const preflight = (page: typeof sellerPage) => page.evaluate(async (input) => (await fetch("/api/preflight", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  })).status, action);
  assert.equal(await preflight(sellerPage), 200);
  assert.equal(await preflight(buyerPage), 403);
  assert.equal(await sellerPage.evaluate(async () => (await fetch("/api/demo-actions", {
    headers: { "X-Lapllace-Action-Scope": "transfer", "Idempotency-Key": "scope-check" },
  })).status), 401);
  assert.equal((await fetch(base + "offers")).status, 401);
  assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_actions").get()?.count, 0);
  db.exec("UPDATE local_market_instances SET expires_at = 0");
  for (const page of [sellerPage, buyerPage]) assert.equal((await page.reload())?.status(), 401);
  await seller.clearCookies({ name: "lapllace_market" });
  assert.equal(await sellerPage.evaluate(async () => (await fetch("/api/demo-actions", {
    headers: { "Idempotency-Key": "unissued-attempt" },
  })).status), 404);
  await seller.clearCookies({ name: "lapllace_market_receipt" });
  assert.equal(await sellerPage.evaluate(async () => (await fetch("/api/demo-actions", {
    headers: { "X-Lapllace-Action-Scope": "market", "Idempotency-Key": "unissued-attempt" },
  })).status), 401);
  assert.equal(await operator(["--issue", output("restart")]), "unavailable");
  assert.equal(existsSync(output("restart")), false);
  assert.equal(db.prepare("SELECT count(*) AS count FROM local_market_actors").get()?.count, 2);
  t.diagnostic("I20 operator driver: two private Playwright states, two isolated browser contexts, no action reservations or submissions");
}

test("Reserve Monitor reads the BackedPilotToken ABI and leaves issuance to the local minter", {
  skip: (!artifacts || process.env.LAPLACE_TEST_RESERVE_ANVIL !== "1") && "Set BackedPilotToken artifacts and opt into the 31337 fixture",
  timeout: 60_000,
}, async (t) => {
  const { client, transport } = await anvil(t, 31337);
  const [administrator, custodian, minter, recipient] = await client.transport.request({ method: "eth_accounts" }) as Address[];
  assert.equal(new Set([administrator, custodian, minter, recipient]).size, 4);
  const wallet = (account: Address) => createWalletClient({ transport, account });
  const mined = (hash: Hash) => client.waitForTransactionReceipt({ hash, pollingInterval: 25 });
  const deploy = async (name: string, args: readonly unknown[]) => {
    const { abi, bytecode } = JSON.parse(readFileSync(join(artifacts!, `${name}.sol`, `${name}.json`), "utf8")) as
      { abi: Abi; bytecode: { object: Hex } };
    const receipt = await mined(await wallet(administrator).deployContract({ abi, bytecode: bytecode.object, args, chain: null }));
    assert.equal(receipt.status, "success");
    assert.ok(receipt.contractAddress);
    return { abi, address: receipt.contractAddress };
  };
  const write = (actor: Address, contract: Awaited<ReturnType<typeof deploy>>, functionName: string, args: readonly unknown[]) =>
    wallet(actor).writeContract({ ...contract, functionName, args, chain: null });
  const registry = await deploy("EligibilityRegistry", [administrator]);
  const group = stringToHex("reserve-pilot", { size: 32 });
  for (const [name, args] of [
    ["registerGroup", [group, 1n, 1n]], ["configureGroup", [group, true, 1, 4_000_000_000n]], ["linkWallet", [recipient, group]],
  ] as const) assert.equal((await mined(await write(administrator, registry, name, args))).status, "success");
  const asset = { maxConcentrationBps: 10000, lockDurationSeconds: 0n };
  const policy = await deploy("PolicyRegistry", [administrator, { formatVersion: 1, eur: asset, usd: asset, allowedPairsMask: 1632 }]);
  const pilot = await deploy("BackedPilotToken", [registry.address, policy.address, 0, custodian, minter]);
  const code = await client.getCode({ address: pilot.address });
  assert.ok(code);
  const binding = { chainId: 31337, target: pilot.address, custodian, minter };
  const monitor = createReserveMonitor(binding, createViemReserveReader(client, keccak256(code)));
  await assert.rejects(createReserveMonitor(binding, createViemReserveReader(client, keccak256("0x01"))).snapshot());
  const before = await monitor.snapshot();
  assert.equal(before.automaticGuard, "MISSING");
  const publisher = createLocalCustodianService(monitor, {
    account: custodian,
    async submit({ candidate, expectedBlockHash }) {
      const args = [candidate.coverageAtoms, candidate.observedAt, candidate.validUntil, candidate.nonce];
      await client.simulateContract({ ...pilot, account: custodian, functionName: "attest", args,
        blockHash: expectedBlockHash, requireCanonical: true });
      return write(custodian, pilot, "attest", args);
    },
  });
  const observedAt = BigInt(before.snapshot.blockTimestamp);
  const draft = await publisher.prepare({ coverageAtoms: 125n, observedAt, validUntil: observedAt + 3600n, nonce: 1n });
  assert.equal(draft.proposed.mintCapacityAtoms, "125");
  assert.equal((await monitor.snapshot()).automaticGuard, "MISSING");
  const submitted = await publisher.publish(draft.candidate, draft.expectedBlockHash);
  const receipt = await mined(submitted.txHash);
  assert.equal(receipt.status, "success");
  assert.equal((await monitor.snapshot()).snapshot.blockHash, receipt.blockHash);
  await assert.rejects(client.simulateContract({ ...pilot, account: custodian, functionName: "mint", args: [recipient, 100n] }));
  assert.equal((await mined(await write(minter, pilot, "mint", [recipient, 100n]))).status, "success");
  const after = await monitor.snapshot();
  assert.equal(after.totalSupplyAtoms, "100");
  assert.equal(after.mintCapacityAtoms, "25");
  assert.equal((await mined(await write(administrator, pilot, "setMintPaused", [true]))).status, "success");
  const paused = await monitor.snapshot();
  assert.equal(paused.manualPause, true);
  assert.equal(paused.automaticGuard, "CLEAR");
  assert.equal(paused.mintCapacityAtoms, "0");
});

test(poolMode ? "G2 HTTP admits two independent negotiations and an isolated assessment pair on one Anvil pool" :
  "G1 HTTP uses the runtime secret on Anvil, honors quotas and reconciles in a fresh process", {
  skip: !artifacts && "Set LAPLACE_G1_ANVIL_ARTIFACT_ROOT to a local Foundry contracts/out build",
  timeout: packagedApp || poolMode ? 180_000 : 90_000,
}, async (t) => {
  const { client, transport, url } = await anvil(t);
  const rpc = client.transport.request;
  if (poolMode) await rpc({ method: "anvil_setBlockTimestampInterval", params: [1] });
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
  const mixedPolicy = process.env.LAPLACE_TEST_P11_MIXED === "1";
  const visualMarket = process.env.LAPLACE_TEST_G2_VISUAL_NEXT === "1";
  const anonymousMarket = visualMarket || process.env.LAPLACE_TEST_G2_ANONYMOUS_NEXT === "1";
  const marketProfile = anonymousMarket || process.env.LAPLACE_TEST_G2_PROFILE_NEXT === "1";
  if (marketProfile) assert.ok(packagedApp && !mixedPolicy, "G2 profile requires the staged runtime and its own fixture run");
  const convergence = mixedPolicy || marketProfile || process.env.LAPLACE_TEST_CONVERGENCE_NEXT === "1";
  const driverMode = process.env.LAPLACE_TEST_I20_DRIVER_NEXT === "1";
  const production = convergence || driverMode || process.env.LAPLACE_TEST_G1_NEXT === "1";
  const setupMarket = async (instanceId = "convergence-market") => {
    const marketFile = (name: string) => file(`${instanceId}-${name}`);
    const keys = [generatePrivateKey(), generatePrivateKey()];
    const [seller, buyer] = keys.map((key) => privateKeyToAccount(key).address);
    const treasury = privateKeyToAccount(generatePrivateKey()).address;
    const marketReserve = privateKeyToAccount(generatePrivateKey()).address;
    const actors = { seller, buyer };
    const groups = { seller: group("market-seller"), buyer: group("market-buyer"), treasury: group("market-treasury") };
    const marketRegistry = await deploy("EligibilityRegistry", eligibilityRegistryAbi, [operator]);
    for (const [address, id, jurisdiction] of [
      [seller, groups.seller, 1], [buyer, groups.buyer, 2], [treasury, groups.treasury, 1], [marketReserve, group("market-reserve"), 2],
    ] as const) {
      for (const [functionName, args] of [
        ["registerGroup", [id, 1n, 1n]], ["configureGroup", [id, true, jurisdiction, 4_000_000_000n]], ["linkWallet", [address, id]],
      ] as const) {
        assert.equal((await mined(await wallet.writeContract({ address: marketRegistry, abi: eligibilityRegistryAbi as Abi,
          chain: null, functionName, args }))).status, "success");
      }
    }
    const initialPolicy = {
      formatVersion: 1, eur: { maxConcentrationBps: 2500, lockDurationSeconds: 0n },
      usd: { maxConcentrationBps: 2500, lockDurationSeconds: 0n }, allowedPairsMask: 1632,
    };
    const reviewedAbi = mixedPolicy ? (JSON.parse(readFileSync(join(artifacts!,
      "ReviewedPolicyRegistry.sol", "ReviewedPolicyRegistry.json"), "utf8")) as { abi: Abi }).abi : undefined;
    const marketPolicy = reviewedAbi
      ? await deploy("ReviewedPolicyRegistry", reviewedAbi, [operator, approved, reserve, initialPolicy])
      : await deploy("PolicyRegistry", policyRegistryAbi, [operator, initialPolicy]);
    await Promise.all([seller, buyer].map((address) =>
      rpc({ method: "anvil_setBalance", params: [address, toHex(gasBudget * 10n)] })));
    const allocate = (amounts: bigint[]) => [seller, buyer, treasury, marketReserve].map((wallet, i) => ({ wallet, amount: amounts[i] }));
    const eur = await deploy("RestrictedCurrency", restrictedCurrencyAbi, [marketRegistry, marketPolicy, 0,
      allocate([60_000_000n, 10_000_000n, 0n, 130_000_000n])]);
    const usd = await deploy("RestrictedCurrency", restrictedCurrencyAbi, [marketRegistry, marketPolicy, 1,
      allocate([5_000_000n, 100_000_000n, 15_000_000n, 80_000_000n])]);
    const clock = (await client.getBlock()).timestamp;
    const market = await deploy("Market", marketAbi, [eur, usd, treasury,
      { id: group("convergence-quote"), rateMicros: 1_100_000n, observedAt: clock },
      { version: 1n, cycleStartsAt: clock, cycleDurationSeconds: 86_400n, spreadBps: 100, earlyPenaltyBps: 100 },
    ]);
    const lens = await deploy("MarketLens", marketLensAbi, [market]);
    const unrelatedLens = await deploy("MarketLens", marketLensAbi, [eur]);
    const anchor = await client.getBlock();
    await rpc({ method: "evm_mine", params: [] });
    const target = async (address: Address) => {
      const code = await client.getCode({ address });
      assert.ok(code);
      return { address, codeHash: keccak256(code) };
    };
    const active = await client.readContract({ address: marketPolicy, abi: policyRegistryAbi, functionName: "activePolicy" });
    const policyRef = { configHash: active.configHash, activationEpoch: String(active.activationEpoch) };
    const manifest = JSON.stringify({
      schemaVersion: "1", chainId: "11155111", instanceId, blockNumber: String(anchor.number), blockHash: anchor.hash,
      targets: { Market: await target(market), EURf: await target(eur), USDf: await target(usd),
        eligibilityRegistry: await target(marketRegistry), policyRegistry: await target(marketPolicy) },
      actors, treasury, controllers: { administrator: operator, proposer: operator }, groups, expectedPolicy: policyRef,
    });
    const refs = { seller: "key:" + randomUUID(), buyer: "key:" + randomUUID() };
    writeFileSync(marketFile("g2.json"), manifest);
    writeFileSync(marketFile("g2-catalog.json"), JSON.stringify({ instanceId, keyRefs: refs, maxBidRateMicros: "1078000" }));
    writeFileSync(marketFile("g2-signers.json"), JSON.stringify({ schemaVersion: "1", signers: {
      [refs.seller]: keys[0], [refs.buyer]: keys[1],
    } }), { mode: 0o600 });
    const manifestSha256 = createHash("sha256").update(manifest).digest("hex");
    writeFileSync(marketFile("g2-config.json"), JSON.stringify({
      schemaVersion: "1", catalogPath: marketFile("g2-catalog.json"), manifestPath: marketFile("g2.json"),
      manifestSha256, volumeId: marker,
      limits: { maxGas: "900000", maxFeePerGas: "3000000000", maxPriorityFeePerGas: "1000000000",
        maxCostWei: "2700000000000000", maxAmountAtoms: "32340000", maxActions: mixedPolicy ? 7 : 6, windowMs: 300_000 },
    }), { mode: 0o600 });
    const profileEnv: Record<string, string> = driverMode || marketProfile ? (() => {
      const controlPath = file("i20-control");
      const profilePath = file("i20-profile.json");
      const feeLimits = { maxGas: "900000", maxFeePerGas: "3000000000", maxPriorityFeePerGas: "1000000000", maxCostWei: "2700000000000000" };
      const { offer, proposal, approveEur, approveUsd } = marketActions(clock, policyRef);
      const step = (role: "seller" | "buyer", target: Address, nonce: string, input: unknown) =>
        ({ role, sender: actors[role], target, nonce, limits: feeLimits, input });
      const steps = [step("seller", market, "0", offer)];
      if (marketProfile) steps.push(
        step("buyer", market, "0", proposal), step("seller", eur, "1", approveEur), step("buyer", usd, "1", approveUsd),
        step("seller", market, "2", { action: "ACCEPT_PROPOSAL", args: { offerId: "1", proposalId: "1", expectedPolicy: policyRef,
          expectedTermsHash: "mined-proposal" } }),
      );
      const profile = JSON.stringify({ schemaVersion: "1", chainId: "11155111", instanceId, manifestHash: "0x" + manifestSha256,
        deadlineUtc: new Date(Date.now() + 600_000).toISOString().replace(/\.\d{3}Z$/, "Z"), controlPath,
        maxTotalCostWei: String(BigInt(feeLimits.maxCostWei) * BigInt(steps.length)), steps });
      writeFileSync(controlPath, "open\n", { mode: 0o600 });
      writeFileSync(profilePath, profile, { mode: 0o600 });
      return { LAPLACE_G2_REHEARSAL_PATH: profilePath, LAPLACE_G2_REHEARSAL_SHA256: createHash("sha256").update(profile).digest("hex") };
    })() : {};
    const environment = {
      LAPLACE_G2_MODE: "real", LAPLACE_G2_CONFIG_PATH: marketFile("g2-config.json"), LAPLACE_G2_SIGNERS_PATH: marketFile("g2-signers.json"),
      LAPLACE_G2_PUBLIC_ORIGIN: driverMode ? "https://localhost" : "https://fixture.invalid",
      LAPLACE_G2_CURSOR_KEY: Buffer.alloc(32, 14).toString("base64url"), LAPLACE_SQLITE_PATH: databasePath, ...profileEnv,
      ...(anonymousMarket ? { LAPLACE_G2_ADMISSION_INSTANCE_ID: instanceId,
        LAPLACE_G2_ADMISSION_KEY: Buffer.alloc(32, 11).toString("base64url"),
        LAPLACE_G2_MAX_ACQUISITIONS: "2", LAPLACE_G2_ACQUISITION_WINDOW_MS: "300000" } : {}),
    };
    const dependencies = { volumeRoot, transport };
    const operatorHost = createMarketHost(environment, dependencies);
    if (marketProfile) {
      const status = await operatorHost.status();
      assert.equal(status.status, "ready", `I20 bootstrap: ${"code" in status ? status.code : status.status}`);
      assert.equal(await operatorHost.checkRehearsalAdmission(), environment.LAPLACE_G2_PUBLIC_ORIGIN);
    }
    const capabilities = driverMode || marketProfile || poolMode ? undefined : await operatorHost.issue();
    const lensConfig = { schemaVersion: "1", chainId: "11155111", marketManifestHash: "0x" + manifestSha256, market, lens: await target(lens) };
    return { environment, dependencies, actors, capabilities, market, eur, usd, treasury, policyRef, clock, marketRegistry, groups,
      marketPolicy, reviewedAbi, initialPolicy,
      lensConfig, unrelatedLens: await target(unrelatedLens) };
  };
  if (poolMode) {
    const now = Date.now.bind(Date);
    const startedAt = now();
    let timeShift = 0;
    t.mock.method(Date, "now", () => poolEpoch + now() - startedAt + timeShift);
    const bindings: Awaited<ReturnType<typeof setupMarket>>[] = [];
    for (let i = 0; i < 6; i++) bindings.push(await setupMarket(`pool-${i}`));
    const h = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
    const credential = Buffer.alloc(32, 18).toString("base64url");
    const makeFile = (name: string, data: unknown) => {
      const path = file(name);
      const bytes = JSON.stringify(data);
      writeFileSync(path, bytes, { mode: 0o600 });
      return { path, digest: h(bytes) };
    };
    const evaluation = makeFile("evaluation.json", { schemaVersion: "1", deadlineUtc: "2026-12-08T03:00:00Z",
      reservedInstanceIds: ["pool-4"], credentialSha256: h(credential) });
    const entries = bindings.map(({ environment }, i) => ({
      partition: i < 4 ? "public" : i === 4 ? "reserved" : "contingency", lens: null,
      configPath: environment.LAPLACE_G2_CONFIG_PATH, configSha256: h(readFileSync(environment.LAPLACE_G2_CONFIG_PATH)),
      signersPath: i < 5 ? environment.LAPLACE_G2_SIGNERS_PATH : null,
    }));
    const descriptor = makeFile("pool.json", { schemaVersion: "1", bindings: entries });
    const poolEnv = {
      LAPLACE_G2_MODE: "real", LAPLACE_G2_PUBLIC_ORIGIN: "https://fixture.invalid", LAPLACE_SQLITE_PATH: databasePath,
      LAPLACE_G2_ADMISSION_KEY: Buffer.alloc(32, 11).toString("base64url"), LAPLACE_G2_MAX_ACQUISITIONS: "4",
      LAPLACE_G2_ACQUISITION_WINDOW_MS: "300000", LAPLACE_G2_CURSOR_KEY: Buffer.alloc(32, 14).toString("base64url"),
      LAPLACE_G2_EVALUATION_PROFILE_PATH: evaluation.path, LAPLACE_G2_EVALUATION_PROFILE_SHA256: evaluation.digest,
      LAPLACE_G2_POOL_PATH: descriptor.path, LAPLACE_G2_POOL_SHA256: descriptor.digest,
    };
    let sends = 0;
    let drop = false;
    const watched = custom({ async request({ method, params }) {
      const result = await rpc({ method, params } as Parameters<typeof rpc>[0]);
      if (method === "eth_sendRawTransaction") {
        sends++;
        if (drop) throw new Error("Dropped loopback acknowledgment");
      }
      return result;
    } }, { retryCount: 0 });
    const makeHost = () => createMarketHost(poolEnv, { volumeRoot, transport: watched });
    let host = makeHost();
    const otherHost = makeHost();
    const url = (path: string) => "https://fixture.invalid/api/" + path;
    const cookieFrom = (response: Response, name: string) => response.headers.getSetCookie()
      .map((value) => value.split(";")[0]).find((value) => value.startsWith(name + "=")) ?? "";
    const challenge = async () => {
      const response = await host.sessions.get(new Request(url("market-sessions")));
      assert.equal(response.status, 204);
      return cookieFrom(response, "lapllace_market_admission");
    };
    const admit = (target: typeof host, visit: string, role: string, assessment?: string) =>
      target.sessions.post(new Request(url("market-sessions"), { method: "POST", body: JSON.stringify({ role }),
        headers: { cookie: visit, origin: poolEnv.LAPLACE_G2_PUBLIC_ORIGIN, "Content-Type": "application/json",
          "X-Lapllace-Intent": "start-transaction", ...(assessment && { "X-Lapllace-Assessment": assessment }) } }));
    const session = async (response: Response, role: string) => {
      assert.equal(response.status, 201);
      const json = await response.json();
      assert.equal(json.role, role);
      assert.equal(json.source, "real");
      assert.ok(!("instanceId" in json));
      const write = cookieFrom(response, "lapllace_market");
      const receipt = cookieFrom(response, "lapllace_market_receipt");
      assert.ok(write && receipt);
      return { write, receipt, expires: BigInt(json.expiresAt) };
    };
    const sellerVisit = await challenge();
    assert.equal(readFileSync(databasePath).length, 0, "GET challenge leaves SQLite untouched");
    assert.equal((await admit(host, sellerVisit, "seller", "i".repeat(43))).status, 403);
    const firstResponses = await Promise.all([admit(host, sellerVisit, "seller"), admit(otherHost, sellerVisit, "seller")]);
    const [first, replay] = await Promise.all(firstResponses.map((response) => session(response, "seller")));
    assert.deepEqual(first, replay);
    assert.equal((await admit(otherHost, sellerVisit, "buyer")).status, 409);
    const firstBuyer = await session(await admit(host, await challenge(), "buyer"), "buyer");
    const secondVisit = await challenge();
    const second = await session(await admit(otherHost, secondVisit, "seller"), "seller");
    const secondBuyer = await session(await admit(host, await challenge(), "buyer"), "buyer");
    assert.equal((await admit(host, await challenge(), "seller")).status, 429, "durable public quota spans bindings");
    assert.equal((await admit(host, secondVisit, "seller", credential)).status, 409, "visitor cannot change partition");
    const reservedVisit = await challenge();
    const reserved = await session(await admit(host, reservedVisit, "seller", credential), "seller");
    await session(await admit(host, await challenge(), "buyer", credential), "buyer");
    assert.equal((await admit(host, await challenge(), "seller", credential)).status, 409);
    const book = async (cookie: string) => {
      const response = await host.http.getOffers(new Request(url("offers"), { headers: { cookie } }));
      assert.equal(response.status, 200);
      return response.json();
    };
    const manifestOf = (index: number) => "0x" +
      JSON.parse(readFileSync(entries[index].configPath, "utf8")).manifestSha256;
    assert.equal((await book(reserved.write)).snapshot.manifestHash, manifestOf(4));
    const journal = openDatabase(databasePath);
    try {
      assert.deepEqual(journal.prepare("SELECT instance_id FROM local_market_instances ORDER BY instance_id").all()
        .map((row) => row.instance_id), ["pool-0", "pool-1", "pool-4"]);
    } finally {
      journal.close();
    }
    const receipt = (hash: Hash, cookie: string) =>
      host.http.getTransaction(new Request(url("transactions/" + hash), { headers: { cookie } }), hash);
    const attempt = (key: string, cookie: string) => host.http.getAttempt(new Request(url("demo-actions"), {
      headers: { cookie, "Idempotency-Key": key },
    }));
    const act = (cookie: string, input: unknown, key: string, recover = false) => host.http.postAction(new Request(url("demo-actions"), {
      method: "POST", body: JSON.stringify(input), headers: { cookie, origin: poolEnv.LAPLACE_G2_PUBLIC_ORIGIN,
        "Content-Type": "application/json", "Idempotency-Key": key, ...(recover && { "X-Lapllace-Intent": "recover-action" }) },
    }));
    async function negotiate(market: typeof bindings[number], seller: typeof first, buyer: typeof first,
      outside: typeof first, restart: boolean) {
      const { offer, proposal, approveEur, approveUsd } = marketActions(market.clock, market.policyRef);
      offer.args.expiresAt = String(seller.expires - 20n);
      proposal.args.requestedExpiresAt = String(buyer.expires - 30n);
      const perform = async (seat: typeof first, input: unknown, key: string, lose = false) => {
        drop = lose;
        const reply = await act(seat.write, input, key);
        drop = false;
        const state = await reply.json();
        assert.equal(reply.status, 202, `${key}: ${state.code ?? state.status}`);
        const txHash: Hash = state.txHash ?? state.details.txHash;
        if (lose) {
          assert.equal(state.code, "TX_STATUS_UNKNOWN");
          await host.stop();
          host = makeHost();
          const again = await act(seat.write, input, key, true);
          assert.equal(again.status, 202);
          assert.equal((await again.json()).requestId, state.requestId);
        }
        assert.equal((await mined(txHash)).status, "success");
        await rpc({ method: "evm_mine", params: [] });
        for (let i = 0; i < 10; i++) {
          const sweep = await host.reconcileOnce();
          if (sweep.status !== "busy") break;
          await delay(30);
        }
        assert.equal((await (await receipt(txHash, seat.receipt)).json()).status, "MINED_SUCCESS");
        assert.equal((await (await attempt(key, seat.receipt)).json()).requestId, state.requestId);
        assert.equal((await receipt(txHash, outside.receipt)).status, 404);
        assert.equal((await receipt(txHash, seat.write + "; " + outside.receipt)).status, 401);
        return txHash;
      };
      await perform(seller, offer, "offer", restart);
      await perform(buyer, proposal, "proposal");
      await perform(seller, approveEur, "approve-eur");
      await perform(buyer, approveUsd, "approve-usd");
      const view = await book(seller.write);
      assert.equal(view.session.role, "seller");
      assert.equal(view.offers.length, 1);
      assert.equal(view.proposals.length, 1);
      const hash = await perform(seller, { action: "ACCEPT_PROPOSAL", args: { offerId: "1", proposalId: "1", expectedPolicy: market.policyRef,
        expectedTermsHash: view.proposals[0].data.terms.termsHash } }, "accept");
      const balance = (token: Address, address: Address) =>
        client.readContract({ abi: restrictedCurrencyAbi, address: token, functionName: "balanceOf", args: [address] });
      assert.equal(await balance(market.eur, market.actors.buyer), 40_000_000n);
      assert.equal(await balance(market.usd, market.actors.seller), 36_693_200n);
      return hash;
    }
    await negotiate(bindings[0], first, firstBuyer, second, true);
    assert.equal((await book(second.write)).offers.length, 0);
    assert.deepEqual(await session(await admit(host, sellerVisit, "seller"), "seller"), first);
    const finalHash = await negotiate(bindings[1], second, secondBuyer, first, false);
    assert.equal((await book(reserved.write)).offers.length, 0);
    timeShift = 20 * 60_000 + 10_000;
    assert.equal((await receipt(finalHash, second.write)).status, 401);
    assert.equal((await receipt(finalHash, second.receipt)).status, 200);
    assert.equal((await host.http.getOffers(new Request(url("offers"), { headers: { cookie: second.receipt } }))).status, 401);
    timeShift += 300_000;
    assert.equal((await receipt(finalHash, second.receipt)).status, 401);
    assert.equal(sends, 10);
    const invalid = createMarketHost({ ...poolEnv, LAPLACE_G2_POOL_SHA256: "0".repeat(64) }, { volumeRoot, transport: watched });
    assert.equal((await invalid.sessions.get(new Request(url("market-sessions")))).status, 503);
    await host.stop();
    await otherHost.stop();
    return;
  }
  const market = convergence || driverMode ? await setupMarket() : undefined;
  let marketSubmissions = 0;
  let dropMarketAcknowledgment = false;
  let failNextMarketSignerBalance = false;
  let restartedMarketBalanceReads = 0;
  let signerBalanceFaults = 0;
  const lensReads: { blockHash: Hash; requireCanonical: boolean }[] = [];
  const proxy = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks).toString();
    try {
      const { method, id, params } = JSON.parse(body);
      if (anonymousMarket && market && method === "eth_getBalance" &&
          Object.values(market.actors).some((address) => address.toLowerCase() === String(params[0]).toLowerCase())) {
        restartedMarketBalanceReads++;
        if (failNextMarketSignerBalance) {
          failNextMarketSignerBalance = false;
          signerBalanceFaults++;
          response.writeHead(502).end();
          return;
        }
      }
      const upstream = await fetch(url, { method: "POST", body, headers: { "Content-Type": "application/json" } });
      const reply = await upstream.text();
      response.setHeader("Content-Type", "application/json");
      if (market && (method === "eth_getCode" || method === "eth_call")) {
        const target = method === "eth_getCode" ? params[0] : params[0].to;
        if (target.toLowerCase() === market.lensConfig.lens.address.toLowerCase()) lensReads.push(params[1]);
      }
      if (method === "eth_sendRawTransaction" && typeof JSON.parse(reply).result === "string") {
        const marketSend = market && [market.market, market.eur, market.usd]
          .some((address) => address.toLowerCase() === parseTransaction(params[0]).to?.toLowerCase());
        if (marketSend) marketSubmissions++;
        else submissions++;
        if (!marketSend || dropMarketAcknowledgment) {
          response.end(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message: "Unobserved local submission" } }));
          return;
        }
      }
      response.writeHead(upstream.status).end(reply);
    } catch {
      response.writeHead(502).end();
    }
  });
  const proxyPort = production ? await bind(proxy) : undefined;
  if (production) t.after(() => { proxy.closeAllConnections(); proxy.close(); });
  const upstream = "http://127.0.0.1:" + proxyPort;
  const issued = marketProfile && !anonymousMarket && market ? await issuePackagedPair(t, market.environment, volumeRoot, upstream) : undefined;
  if (issued) t.diagnostic("I20 staged: private capabilities issued on the shared journal");
  const start = () => startProductionNext(t, { ...env, ...market?.environment }, volumeRoot, upstream);
  let server = production ? await start() : undefined;
  let base = server?.base ?? await listen(t, host);
  const anonymous = anonymousMarket && market ? await claimAnonymousPair(t, base, market.environment.LAPLACE_G2_PUBLIC_ORIGIN, databasePath) : undefined;
  if (visualMarket) {
    assert.ok(market && anonymous);
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const marketUrl = new URL("/mercado", base.replace("127.0.0.1", "localhost"));
    const openRole = async (role: "seller" | "buyer", label: string) => {
      const context = await browser.newContext();
      await context.addCookies([{
        name: "lapllace_market", value: anonymous[role], domain: marketUrl.hostname, path: "/",
        httpOnly: true, secure: true, sameSite: "Strict",
      }]);
      // Simulate the approved HTTPS edge for the standalone's loopback fixture.
      await context.route("**/api/demo-actions", async (route) => {
        const request = route.request();
        if (request.method() !== "POST") return route.continue();
        const response = await route.fetch({ headers: {
          ...request.headers(), origin: market.environment.LAPLACE_G2_PUBLIC_ORIGIN,
        } });
        await route.fulfill({ response });
      });
      const page = await context.newPage();
      assert.equal((await page.goto(marketUrl.href))?.status(), 200);
      await expect(page.getByTestId("market-admission-active")).toContainText(label);
      return page;
    };
    const sellerPage = await openRole("seller", "Vendedor");
    const buyerPage = await openRole("buyer", "Comprador");
    const submit = async (page: typeof sellerPage, role: "seller" | "buyer", button: string, action: string) => {
      await page.getByTestId(button).click();
      const response = page.waitForResponse((result) =>
        new URL(result.url()).pathname === "/api/demo-actions" && result.request().method() === "POST");
      await page.getByTestId("confirm-submit-btn").click();
      const sent = await response;
      assert.equal(sent.request().postDataJSON().action, action);
      const result = await sent.json();
      assert.equal(sent.status(), 202, String(result.code ?? result.status));
      assert.equal(result.status, "BROADCAST");
      const receipt = await mined(result.txHash);
      assert.equal(receipt.status, "success", role + " " + action);
      await rpc({ method: "evm_mine", params: [] });
      await createMarketHost(market.environment, market.dependencies).reconcileOnce();
      await page.getByTestId("market-reconcile-btn").click();
      await expect(page.getByTestId("verdict-title")).toHaveText("Operação confirmada.");
      return result.txHash as Hash;
    };
    const refreshOffer = async (page: typeof sellerPage) => {
      await page.getByTestId("market-refresh-btn").click();
      await page.getByTestId("market-offer-1").click();
    };
    await sellerPage.locator("#market-offer-amount").fill("30,00");
    await submit(sellerPage, "seller", "market-create-offer-btn", "CREATE_OFFER");
    await refreshOffer(buyerPage);
    await buyerPage.locator("#market-bid-rate").fill("1,078000");
    await submit(buyerPage, "buyer", "market-create-proposal-btn", "CREATE_PROPOSAL");
    await sellerPage.locator("#market-seller-allowance").fill("30,00");
    await submit(sellerPage, "seller", "market-approve-spend-btn", "APPROVE_SPEND");
    await buyerPage.locator("#market-allowance-input").fill("32,34");
    await submit(buyerPage, "buyer", "market-approve-spend-btn", "APPROVE_SPEND");
    await refreshOffer(sellerPage);
    const settled = await submit(sellerPage, "seller", "accept-proposal-1", "ACCEPT_PROPOSAL");
    await expect(sellerPage.getByTestId("market-offer-1")).toContainText("Liquidada");
    await expect(sellerPage.getByTestId("market-history")).toContainText("TradeSettled");
    assert.equal((await client.getTransactionReceipt({ hash: settled })).status, "success");
    assert.equal(marketSubmissions, 5);
    t.diagnostic("Chromium: five G2 writes initiated from the rendered workspaces, with the final receipt and history visible");
    return;
  }
  if (driverMode) {
    assert.ok(market);
    await proveAdmissionDriver(t, base, market, databasePath, file, volumeRoot, upstream);
    assert.equal(marketSubmissions + submissions, 0);
    return;
  }
  if (packagedApp) {
    await t.test("G1 execution fails closed without the signer file", async (scenario) => {
      const { base: blocked } = await startProductionNext(scenario, { ...env, LAPLACE_G1_SIGNERS_PATH: "" }, volumeRoot, upstream);
      const response = await fetch(blocked + "demo-sessions", {
        method: "POST", headers: fixtureAdmissionHeaders("", "https://fixture.invalid"), body: JSON.stringify({ scenario: "transfer" }),
      });
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("set-cookie"), null);
      assert.equal(submissions, 0);
    });
  }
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
  async function waitForReceipt(fetchReceipt: () => Promise<Response>) {
    const end = Date.now() + 23_000;
    let status: number | "transport unavailable" = "transport unavailable";
    do {
      const response = await fetchReceipt().catch((error: unknown) => {
        if (!(error instanceof TypeError)) throw error;
        return null;
      });
      if (!response) {
        status = "transport unavailable";
        await delay(250);
        continue;
      }
      status = response.status;
      assert.ok(status === 200 || status === 503, `Unexpected receipt status ${status}`);
      const result = await response.json();
      if (result.receipt) return result;
      await delay(250);
    } while (Date.now() < end);
    throw new Error(`Standalone scheduler did not reconcile the mined transaction (last HTTP ${status})`);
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
  let submitted;
  if (mixedPolicy || marketProfile) {
    const headers = { cookie, "Idempotency-Key": "one", "X-Lapllace-Action-Scope": "transfer" };
    const missing = await fetch(base + "demo-actions", { headers });
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("cache-control"), "no-store");
    assert.equal(submissions, 0);
    const recover = await fetch(base + "demo-actions", { method: "POST", body: JSON.stringify(transfer), headers: {
      ...headers, origin: "https://fixture.invalid", "Content-Type": "application/json", "X-Lapllace-Intent": "recover-action",
    } });
    assert.equal(recover.status, 202);
    submitted = await recover.json();
  } else {
    submitted = (await call(base, "demo-actions", 202, transfer, cookie, "one")).body;
  }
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
  if (packagedApp) await server?.stop();
  await rpc({ method: "evm_mine", params: [] });
  let terminal;
  if (packagedApp) {
    if (anonymousMarket) {
      restartedMarketBalanceReads = 0;
      failNextMarketSignerBalance = true;
    }
    server = await start();
    base = server.base;
    terminal = await waitForReceipt(() => fetch(base + "transactions/" + txHash, { headers: { cookie } }));
  } else {
    await restartReconciliation(env, volumeRoot, url);
    terminal = (await call(secondBase, "transactions/" + txHash, 200, undefined, cookie)).body;
  }
  assert.equal(terminal.status, "MINED_SUCCESS");
  assert.deepEqual(terminal.receipt, {
    origin: "receipt", status: "success", blockNumber: String(receipt.blockNumber), blockHash: receipt.blockHash,
  });
  await call(secondBase, "demo-actions", 403, transfer, cookie, "would-exceed-frequency");
  await call(secondBase, "demo-sessions", 503, { scenario: "transfer" }, await challenge(secondBase));
  assert.equal(submissions, 1);
  assert.equal(await client.getTransactionCount({ address: sender }), 1);
  if (market) {
    const tokens = anonymous ?? issued ?? market.capabilities?.tokens;
    assert.ok(tokens);
    const marketCookie = (role: "seller" | "buyer") => "lapllace_market=" + tokens[role];
    const mixed = (role: "seller" | "buyer") => cookie + "; " + marketCookie(role);
    const read = (path: string, role: "seller" | "buyer", key: string, scope?: "transfer" | "market") =>
      fetch(base + path, { headers: { cookie: mixed(role), "Idempotency-Key": key,
        ...(scope ? { "X-Lapllace-Action-Scope": scope } : {}) } });
    const post = (path: string, role: "seller" | "buyer", input: unknown, key: string, recover = false) =>
      fetch(base + path, {
        method: "POST", body: JSON.stringify(input),
        headers: { cookie: mixed(role), "Idempotency-Key": key, origin: "https://fixture.invalid",
          "Content-Type": "application/json", ...(recover ? { "X-Lapllace-Intent": "recover-action" } : {}) },
      });
    const confirm = async (hash: Hash, role: "seller" | "buyer", restart = false) => {
      const receipt = await mined(hash);
      assert.equal(receipt.status, "success");
      if (restart) await server?.stop();
      await rpc({ method: "evm_mine", params: [] });
      if (restart) {
        server = await start();
        base = server.base;
      } else {
        await createMarketHost(market.environment, market.dependencies).reconcileOnce();
      }
      const recorded = await waitForReceipt(() => read("transactions/" + hash, role, "receipt", "market"));
      assert.deepEqual(recorded.receipt, {
        origin: "receipt", status: "success", blockNumber: String(receipt.blockNumber), blockHash: receipt.blockHash,
      });
    };
    const act = async (role: "seller" | "buyer", input: unknown, key: string) => {
      const response = await post("demo-actions", role, input, key);
      const state = await response.json();
      assert.equal(response.status, 202, String(state.code ?? state.status));
      assert.equal(state.status, "BROADCAST");
      await confirm(state.txHash, role);
    };
    const expectedPolicy = market.policyRef;
    const { offer, proposal, approveEur, approveUsd } = marketActions(market.clock, expectedPolicy);
    for (const route of ["preflight", "demo-actions"]) {
      const deniedRole = await post(route, "buyer", offer, "wrong-actor");
      const { code } = await deniedRole.json();
      assert.equal(deniedRole.status, 403, `${route}: ${code}`);
    }
    assert.equal(marketSubmissions, 0);
    const largeId = mixedPolicy ? "2" : "1";
    const actionsBeforeAccept = marketProfile ? 4 : mixedPolicy ? 6 : 5;
    if (marketProfile) {
      const early = await post("demo-actions", "seller", approveEur, "early-approve");
      const { code } = await early.json();
      assert.equal(early.status, 403, `early-approve: ${code}`);
      assert.equal(code, "NOT_AUTHORIZED");
      assert.equal(marketSubmissions, 0);
      if (anonymousMarket) {
        assert.equal(signerBalanceFaults, 1);
        assert.equal(restartedMarketBalanceReads, 3, "restarted process resolves both actors and retries only the failed read");
        t.diagnostic("G2 restart: one balance 502 recovered in process, out-of-order approval refused, zero market submissions");
      }
    }
    await act("seller", mixedPolicy ? { ...offer, args: { ...offer.args, baseAmountAtoms: "5000000" } } : offer, "one");
    await act("buyer", proposal, "proposal-1");
    if (mixedPolicy) await act("seller", offer, "offer-2");
    if (!marketProfile) await act("buyer", { ...proposal, args: { ...proposal.args, offerId: largeId } }, "proposal-2");
    await act("seller", approveEur, "approve-eur");
    await act("buyer", approveUsd, "approve-usd");
    const book = await fetch(base + "offers", { headers: { cookie: mixed("seller") } });
    assert.equal(book.status, 200);
    const { offers, proposals } = await book.json();
    assert.equal(offers.length, mixedPolicy ? 2 : 1);
    assert.equal(proposals.length, marketProfile ? 1 : 2);
    if (marketProfile) t.diagnostic("I20 staged: profile order and four receipts verified before acceptance");
    const cases = proposals.map(({ id, offerId }: { id: string; offerId: string }) => ({ proposalId: id, offerId }))
      .sort((a: { proposalId: string }, b: { proposalId: string }) => Number(a.proposalId) - Number(b.proposalId));
    const mode = { ...env, ...market.environment, LAPLACE_G1_MODE: "offline", LAPLACE_G2_SIGNERS_PATH: "" };
    const lensEnv = (name: string, config: typeof market.lensConfig, fileSuffix = "") => {
      const path = file(name + ".json");
      const bytes = JSON.stringify(config);
      writeFileSync(path, bytes + fileSuffix);
      return { ...mode, LAPLACE_G3_LENS_CONFIG_PATH: path, LAPLACE_G3_LENS_CONFIG_SHA256: createHash("sha256").update(bytes).digest("hex") };
    };
    const policyInput = (capBps: string) => ({
      candidateConfig: { formatVersion: "1", pairsMask: "1632", eur: { capBps, lockDurationSeconds: "0" },
        usd: { capBps: "2500", lockDurationSeconds: "0" } },
      cases,
    });
    const policyRequest = (prefix: string, capBps: string, sessionCookie = marketCookie("seller")) =>
      fetch(prefix + "policy-impact", { method: "POST", headers: { cookie: sessionCookie, "Content-Type": "application/json" },
        body: JSON.stringify(policyInput(capBps)) });
    const journal = readFileSync(databasePath);
    for (const [name, config] of [
      ["missing Lens", { ...mode, LAPLACE_G3_LENS_CONFIG_PATH: "", LAPLACE_G3_LENS_CONFIG_SHA256: "" }],
      ["tampered Lens file", lensEnv("tampered", market.lensConfig, "\n")],
      ["wrong Market manifest", lensEnv("wrong-market-digest", { ...market.lensConfig, marketManifestHash: group("other manifest") })],
      ["wrong Lens runtime hash", lensEnv("wrong-code", { ...market.lensConfig,
        lens: { ...market.lensConfig.lens, codeHash: group("invalid Lens runtime") } })],
      ["Lens points to another contract", lensEnv("unrelated-lens", { ...market.lensConfig, lens: market.unrelatedLens })],
    ] as const) {
      await t.test(name, async (scenario) => {
        const { base: prefix } = await startProductionNext(scenario, config, volumeRoot, upstream);
        const denied = await policyRequest(prefix, "2400");
        assert.equal(denied.status, 503);
        assert.equal(denied.headers.get("cache-control"), "no-store");
        assert.equal(denied.headers.get("set-cookie"), null);
      });
    }
    const readerServer = await startProductionNext(t, lensEnv("lens", market.lensConfig), volumeRoot, upstream);
    const reader = readerServer.base;
    assert.equal((await policyRequest(reader, "2400", cookie)).status, 401);
    const policyImpact = async (capBps: string, administrative = "POLICY_CHANGED") => {
      const start = lensReads.length;
      const result = await policyRequest(reader, capBps);
      assert.equal(result.status, 200);
      assert.equal(result.headers.get("set-cookie"), null);
      const report = await result.json();
      assert.equal(report.origin, "eth_call");
      assert.equal(report.cases.length, cases.length);
      assert.deepEqual(report.reconsentOfferIds, mixedPolicy ? ["1", "2"] : ["1"]);
      assert.ok(report.cases.every((item: { candidate: { administrative: { code: string } } }) =>
        item.candidate.administrative.code === administrative));
      const block = await client.getBlock({ blockNumber: BigInt(report.snapshot.blockNumber) });
      assert.equal(report.snapshot.blockHash, block.hash);
      const reads = lensReads.slice(start);
      assert.ok(reads.length >= 2);
      assert.ok(reads.every(({ blockHash, requireCanonical }) => blockHash === block.hash && requireCanonical));
      return report;
    };
    assert.deepEqual((await policyImpact("2400")).affectedOfferIds, []);
    assert.deepEqual((await policyImpact("1750")).affectedOfferIds, [largeId]);
    if (mixedPolicy) {
      const report = await policyImpact("1000");
      assert.deepEqual(report.affectedOfferIds, ["2"]);
      const [small, large] = report.cases;
      assert.equal(small.offerId, "1");
      assert.equal(small.steps[0].amountAtoms, "5000000");
      assert.equal(small.active.material.allowed, true);
      assert.equal(small.candidate.material.allowed, true);
      assert.equal(small.candidate.administrative.requiresReconsent, true);
      assert.equal(large.offerId, "2");
      assert.equal(large.steps[0].amountAtoms, "30000000");
      assert.equal(large.active.material.allowed, true);
      assert.equal(large.candidate.material.allowed, false);
      assert.equal(large.candidate.material.failedStep, 0);
      assert.equal(large.candidate.material.failureMask, "64");
      assert.equal(large.candidate.material.maxIncomingAtoms, "10000000");
      const evidence = process.env.LAPLACE_TEST_P11_EVIDENCE_PATH;
      if (evidence) writeFileSync(evidence, JSON.stringify({ source: "anvil-loopback", request: policyInput("1000"), response: report }, null, 2) + "\n", { flag: "wx" });

      await t.test("Reviewed pilot reports stale consent through HTTP after restricted activation", async () => {
        const pilotState = await rpc({ method: "evm_snapshot", params: [] });
        try {
          assert.ok(market.reviewedAbi);
          const abi = market.reviewedAbi;
          const draft = { ...market.initialPolicy, eur: { ...market.initialPolicy.eur, maxConcentrationBps: 1000 } };
          const previous = { ...expectedPolicy, activationEpoch: BigInt(expectedPolicy.activationEpoch) };
          const contract = { address: market.marketPolicy, abi } as const;
          const registryAction = async (actor: Address, functionName: string, args: readonly unknown[]) => {
            const signer = createWalletClient({ transport, account: actor });
            assert.equal((await mined(await signer.writeContract({ ...contract, chain: null, functionName, args }))).status, "success");
          };
          await registryAction(operator, "proposePolicy", [draft, previous]);
          const witness = { ...report.snapshot, blockNumber: BigInt(report.snapshot.blockNumber), blockTimestamp: BigInt(report.snapshot.blockTimestamp) };
          const review = [1n, keccak256(toHex(JSON.stringify(report))), witness, previous];
          await assert.rejects(client.simulateContract({ ...contract, account: operator, functionName: "reviewPolicy", args: review }));
          await registryAction(approved, "reviewPolicy", review);
          const activation = [1n, 1n, previous];
          await assert.rejects(client.simulateContract({ ...contract, account: approved, functionName: "activatePolicy", args: activation }));
          await registryAction(reserve, "activatePolicy", activation);

          const observed = await policyImpact("1000");
          assert.deepEqual(observed.policyRef, { configHash: report.candidateHash, activationEpoch: "2" });
          assert.deepEqual(observed.affectedOfferIds, []);
          assert.equal(observed.cases[0].active.material.allowed, true);
          assert.equal(observed.cases[0].active.administrative.requiresReconsent, true);
          const renewedPolicy = observed.policyRef;
          const outdated = await post("preflight", "seller", { action: "ACCEPT_PROPOSAL", args: {
            offerId: "1", proposalId: "1", expectedPolicy: renewedPolicy, expectedTermsHash: proposals[0].data.terms.termsHash,
          } }, "stale-accept");
          assert.equal(outdated.status, 200);
          assert.deepEqual((await outdated.json()).administrativeResult, { allowed: false, code: "POLICY_CHANGED" });
          const oldOffer = await post("preflight", "buyer", { ...proposal, args: { ...proposal.args, expectedPolicy: renewedPolicy } }, "stale-offer");
          assert.equal(oldOffer.status, 200);
          assert.deepEqual((await oldOffer.json()).administrativeResult, { allowed: false, code: "POLICY_CHANGED" });
          const freshOffer = await post("preflight", "seller", { ...offer, args: { ...offer.args, baseAmountAtoms: "5000000",
            expectedPolicy: renewedPolicy } }, "fresh-offer");
          assert.equal(freshOffer.status, 200);
          assert.deepEqual((await freshOffer.json()).administrativeResult, { allowed: true, code: null });
          assert.equal(marketSubmissions, actionsBeforeAccept);
        } finally {
          assert.equal(await rpc({ method: "evm_revert", params: [pilotState] }), true);
        }
      });
    }
    const unavailableAction = await fetch(reader + "demo-actions", {
      method: "POST", body: JSON.stringify(offer), headers: { cookie: marketCookie("seller"), "Idempotency-Key": "reader-action",
        origin: "https://fixture.invalid", "Content-Type": "application/json" },
    });
    assert.equal(unavailableAction.status, 503);
    assert.deepEqual((await policyImpact("2400")).affectedOfferIds, []);
    assert.equal(marketSubmissions, actionsBeforeAccept);
    assert.deepEqual(readFileSync(databasePath), journal);
    const chainSnapshot = await rpc({ method: "evm_snapshot", params: [] });
    const changedEligibility = await wallet.writeContract({ address: market.marketRegistry, abi: eligibilityRegistryAbi, chain: null,
      functionName: "configureGroup", args: [market.groups.buyer, true, 2, 4_000_000_001n] });
    assert.equal((await mined(changedEligibility)).status, "success");
    assert.deepEqual((await policyImpact("2500", "ELIGIBILITY_CHANGED")).affectedOfferIds, []);
    assert.equal(await rpc({ method: "evm_revert", params: [chainSnapshot] }), true);
    assert.equal(marketSubmissions, actionsBeforeAccept);
    assert.deepEqual(readFileSync(databasePath), journal);
    await readerServer.stop();
    const accepted = { action: "ACCEPT_PROPOSAL", args: { offerId: largeId, proposalId: largeId, expectedPolicy,
      expectedTermsHash: proposals.find((item: { id: string }) => item.id === largeId).data.terms.termsHash } };
    dropMarketAcknowledgment = true;
    const unobserved = await post("demo-actions", "seller", accepted, "accept");
    assert.equal(unobserved.status, 202);
    await unobserved.body?.cancel(); // Recover with the key after losing the body and its hash.
    const recovered = await read("demo-actions", "seller", "accept", "market");
    assert.equal(recovered.status, 200);
    const attempt = await recovered.json();
    assert.equal(attempt.status, "UNKNOWN");
    assert.equal((await read("demo-actions", "seller", "accept")).status, 400);
    assert.equal((await read("demo-actions", "buyer", "accept", "market")).status, 404);
    assert.equal((await read("demo-actions", "seller", "accept", "transfer")).status, 404);
    const transferAttempt = await read("demo-actions", "seller", "one", "transfer");
    const marketAttempt = await read("demo-actions", "seller", "one", "market");
    assert.equal((await transferAttempt.json()).txHash, txHash);
    assert.notEqual((await marketAttempt.json()).txHash, txHash);
    assert.equal((await read("transactions/" + txHash, "seller", "one", "market")).status, 404);
    assert.equal((await read("transactions/" + attempt.txHash, "seller", "accept", "transfer")).status, 404);
    const replay = await post("demo-actions", "seller", accepted, "accept", true);
    assert.equal((await replay.json()).details.txHash, attempt.txHash);
    assert.equal(marketSubmissions, actionsBeforeAccept + 1);
    await confirm(attempt.txHash, "seller", Boolean(packagedApp));
    assert.equal((await (await read("demo-actions", "seller", "accept", "market")).json()).status, "MINED_SUCCESS");
    const marketBalance = (address: Address, owner: Address) =>
      client.readContract({ address, abi: restrictedCurrencyAbi, functionName: "balanceOf", args: [owner] });
    assert.deepEqual(await Promise.all([
      marketBalance(market.eur, market.actors.seller), marketBalance(market.eur, market.actors.buyer),
      marketBalance(market.usd, market.actors.seller), marketBalance(market.usd, market.actors.buyer),
      marketBalance(market.usd, market.treasury),
    ]), [30_000_000n, 40_000_000n, 36_693_200n, 67_660_000n, 15_646_800n]);
    assert.equal(marketSubmissions, actionsBeforeAccept + 1);
    assert.equal(submissions, 1);
    t.diagnostic(JSON.stringify({ observation: "converged Next/Anvil loopback", g1Submissions: submissions,
      g2Submissions: marketSubmissions, policyProposals: cases.length, sharedJournal: true }));
  }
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
    network: "anvil-loopback", productionNext: production, stagedRuntime: Boolean(packagedApp), chainId,
    txHash, blockHash: receipt.blockHash, blockNumber: String(receipt.blockNumber),
    gasUsed: String(receipt.gasUsed), gasLimit: String(tx.gas), nonce: tx.nonce, submissionAttempts: submissions,
  }));
});

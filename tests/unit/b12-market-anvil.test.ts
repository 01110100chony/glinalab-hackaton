import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createPublicClient, createWalletClient, decodeEventLog, http, keccak256, stringToHex, toHex } from "viem";
import type { Abi, Address, Hash, Hex } from "viem";
import { foundry } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { marketAbi } from "../../packages/chain/src/abi/market.ts";
import { marketLensAbi } from "../../packages/chain/src/abi/lens.ts";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import type { LocalMarketBinding } from "../../packages/chain/src/market-local.ts";
import type { SepoliaMarketBinding } from "../../packages/chain/src/market-local.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { localMarketCookie } from "../../packages/server/src/market/market-http.ts";
import { createLocalMarketRuntime } from "../../packages/server/src/market/market-runtime.ts";
import { createDemoHttp } from "../../packages/server/src/session/demo-http.ts";
import { readRehearsal } from "../../packages/server/src/session/rehearsal.ts";

const artifacts = process.env.LAPLACE_ANVIL_ARTIFACT_ROOT;
const rehearsalMode = process.env.LAPLACE_TEST_G2_REHEARSAL === "1";
const chainId = rehearsalMode ? 11155111 : 31337;
const localChain = { ...foundry, id: chainId };
const cycle = 1_795_132_800n;
const proposalTime = 1_795_996_800;
const expires = "1796169600";
const proposalExpires = "1796083200";
const day = 86_400n;
const limits = { maxGas: 1_500_000n, maxFeePerGas: 6_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n, maxCostWei: 9_000_000_000_000_000n };

async function listen(server: Server) {
  return await new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const socket = server.address();
      if (!socket || typeof socket === "string") return reject(new Error("No loopback port"));
      resolve(socket.port);
    });
  });
}

async function close(server: Server) {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function startAnvil(t: TestContext) {
  const reserved = createServer();
  const port = await listen(reserved);
  await close(reserved);
  const child = spawn("anvil", [
    "--quiet", "--host", "127.0.0.1", "--port", String(port), "--chain-id", String(chainId),
    "--hardfork", "cancun", "--timestamp", String(proposalTime), "--accounts", "5", "--mnemonic-random",
  ], { stdio: "ignore", windowsHide: true });
  let launchError: Error | undefined;
  child.on("error", (error) => { launchError = error; });
  const exited = new Promise<void>((resolve) => child.once("close", () => resolve()));
  t.after(async () => {
    if (child.exitCode === null) child.kill();
    await exited;
  });
  const url = `http://127.0.0.1:${port}`;
  const transport = http(url, { retryCount: 0, timeout: 2_000 });
  const client = createPublicClient({ chain: localChain, transport, cacheTime: 0, ccipRead: false });
  for (let attempt = 0; attempt < 50; attempt++) {
    if (launchError) throw launchError;
    if (child.exitCode !== null) throw new Error("Anvil stopped before binding");
    const id = await client.getChainId().catch(() => null);
    if (id !== null) {
      assert.equal(id, chainId);
      return { client, transport, url };
    }
    await delay(100);
  }
  throw new Error("Anvil did not bind to loopback");
}

async function listenToDemo(t: TestContext, handlers: ReturnType<typeof createDemoHttp>) {
  const server = createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url ?? "/", "http://127.0.0.1");
      const chunks = [];
      for await (const chunk of incoming) chunks.push(Buffer.from(chunk as Uint8Array));
      const method = incoming.method ?? "GET";
      const request = new Request(url, {
        method, headers: incoming.headers as Record<string, string>,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      });
      const response = method === "GET" && url.pathname === "/api/offers" ? await handlers.getOffers(request) :
        method === "POST" && url.pathname === "/api/preflight" ? await handlers.preflight(request) :
        method === "POST" && url.pathname === "/api/policy-impact" ? await handlers.policyImpact(request) :
          method === "POST" && url.pathname === "/api/demo-actions" ? await handlers.postAction(request) :
            method === "GET" && url.pathname.startsWith("/api/transactions/") ?
              await handlers.getTransaction(request, url.pathname.slice("/api/transactions/".length)) :
              new Response(null, { status: 404 });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    } catch {
      outgoing.writeHead(500);
      outgoing.end();
    }
  });
  const port = await listen(server);
  t.after(() => close(server));
  return `http://127.0.0.1:${port}`;
}

function bytecode(contract: string): Hex {
  const file = join(artifacts!, `${contract}.sol`, `${contract}.json`);
  return (JSON.parse(readFileSync(file, "utf8")) as { bytecode: { object: Hex } }).bytecode.object;
}

async function startPolicyNext(t: TestContext, config: {
  databasePath: string; url: string; binding: LocalMarketBinding; lens: { address: Address; codeHash: Hex }; reorgMarker: string;
}) {
  const reserved = createServer();
  const port = await listen(reserved);
  await close(reserved);
  const binding = { ...config.binding, deploymentBlock: String(config.binding.deploymentBlock) };
  const preload = Buffer.from(`
    import { existsSync } from "node:fs";
    import { createMarketHttp } from ${JSON.stringify(import.meta.resolve("../../packages/server/src/market/market-http.ts"))};
    import { createLocalMarketRuntime } from ${JSON.stringify(import.meta.resolve("../../packages/server/src/market/market-runtime.ts"))};
    import { custom, http } from ${JSON.stringify(import.meta.resolve("viem"))};
    const config = ${JSON.stringify({ ...config, binding })};
    config.binding.deploymentBlock = BigInt(config.binding.deploymentBlock);
    const upstream = http(config.url, { retryCount: 0 })({}).request;
    const transport = custom({ async request(input) {
      if (!["eth_chainId", "eth_call", "eth_getCode", "eth_getBlockByNumber"].includes(input.method)) {
        throw new Error("Unexpected P11 RPC method");
      }
      if (["eth_call", "eth_getCode"].includes(input.method) && !input.params[1]?.requireCanonical) {
        throw new Error("P11 requires canonical pinned state");
      }
      const result = await upstream(input);
      if (input.method === "eth_getBlockByNumber" && input.params[0] !== "latest" && existsSync(config.reorgMarker)) {
        return { ...result, hash: "0x" + "ab".repeat(32) };
      }
      return result;
    } }, { retryCount: 0 });
    const runtime = createLocalMarketRuntime({
      ...config, transport, limits: {},
      prepare() { throw new Error("P11 must not prepare"); },
      submit() { throw new Error("P11 must not submit"); },
    });
    globalThis.lapllaceG2Host = { http: createMarketHttp({ runtime, cursorKey: Buffer.alloc(32, 8) }) };
  `).toString("base64");
  const child = spawn(process.execPath, ["--import", "data:text/javascript;base64," + preload,
    "../../node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: new URL("../../apps/web/", import.meta.url), stdio: "ignore", windowsHide: true,
    env: { ...process.env, LAPLACE_G1_MODE: "offline", LAPLACE_G2_MODE: "offline", NEXT_TELEMETRY_DISABLED: "1" },
  });
  let launchError: Error | undefined;
  child.once("error", (error) => { launchError = error; });
  const exited = new Promise((resolve) => child.once("close", resolve));
  t.after(async () => { child.kill(); await exited; });
  const base = "http://127.0.0.1:" + port;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (launchError) throw launchError;
    if (child.exitCode !== null) throw new Error("Production Next stopped");
    if (await fetch(base + "/api/health").then((response) => response.ok, () => false)) return base;
    await delay(250);
  }
  throw new Error("Production Next did not bind");
}

test("I20 loopback: HTTP market executes three on-chain legs and a separately mined revocation revert", {
  skip: !artifacts && "Set LAPLACE_ANVIL_ARTIFACT_ROOT to a local Foundry contracts/out build",
  timeout: 120_000,
}, async (t) => {
  const { client, transport, url } = await startAnvil(t);
  const rpc = client.transport.request;
  const [operator, treasury, reserve] = await rpc({ method: "eth_accounts" }) as Address[];
  const sellerAccount = privateKeyToAccount(generatePrivateKey());
  const buyerAccount = privateKeyToAccount(generatePrivateKey());
  const seller = sellerAccount.address;
  const buyer = buyerAccount.address;
  assert.ok(operator && seller && buyer && treasury && reserve);
  const wallet = createWalletClient({ chain: localChain, transport, account: operator });
  const receipt = (hash: Hash) => client.waitForTransactionReceipt({ hash, pollingInterval: 50 });
  const deploy = async (contract: string, abi: Abi, args: readonly unknown[]) => {
    const mined = await receipt(await wallet.deployContract({ abi, bytecode: bytecode(contract), args }));
    assert.equal(mined.status, "success");
    assert.ok(mined.contractAddress);
    return { address: mined.contractAddress, blockNumber: mined.blockNumber };
  };
  const registry = (await deploy("EligibilityRegistry", eligibilityRegistryAbi, [operator])).address;
  const group = (name: string) => stringToHex(name, { size: 32 });
  const validUntil = cycle + 40n * day;
  async function registryWrite(functionName: string, args: readonly unknown[]) {
    const hash = await wallet.writeContract({
      abi: eligibilityRegistryAbi as Abi, address: registry, functionName, args,
    });
    assert.equal((await receipt(hash)).status, "success");
  }
  for (const [name, account, jurisdiction] of [
    ["seller", seller, 1], ["buyer", buyer, 2], ["treasury", treasury, 1], ["reserve", reserve, 2],
  ] as const) {
    await registryWrite("registerGroup", [group(name), cycle, cycle]);
    await registryWrite("configureGroup", [group(name), true, jurisdiction, validUntil]);
    await registryWrite("linkWallet", [account, group(name)]);
  }
  const policies = (await deploy("PolicyRegistry", policyRegistryAbi, [operator, {
    formatVersion: 1, eur: { maxConcentrationBps: 2500, lockDurationSeconds: 7n * day },
    usd: { maxConcentrationBps: 2500, lockDurationSeconds: 7n * day }, allowedPairsMask: 1632,
  }])).address;
  const owners = [seller, buyer, treasury, reserve];
  const allocations = (amounts: bigint[]) => owners.map((wallet, i) => ({ wallet, amount: amounts[i] }));
  const eur = (await deploy("RestrictedCurrency", restrictedCurrencyAbi, [
    registry, policies, 0, allocations([60_000_000n, 10_000_000n, 0n, 130_000_000n]),
  ])).address;
  const usd = (await deploy("RestrictedCurrency", restrictedCurrencyAbi, [
    registry, policies, 1, allocations([5_000_000n, 100_000_000n, 15_000_000n, 80_000_000n]),
  ])).address;
  const deployment = await deploy("Market", marketAbi, [eur, usd, treasury, {
    id: group("fixture-quote"), rateMicros: 1_100_000n, observedAt: cycle,
  }, {
    version: 1n, cycleStartsAt: cycle, cycleDurationSeconds: 30n * day, spreadBps: 100, earlyPenaltyBps: 100,
  }]);
  const market = deployment.address;
  const lens = (await deploy("MarketLens", marketLensAbi, [market])).address;
  await Promise.all([seller, buyer].map((address) => rpc({ method: "anvil_setBalance", params: [address, toHex(10n ** 17n)] })));
  const target = async (address: Address) => {
    const code = await client.getCode({ address });
    assert.ok(code);
    return { address, codeHash: keccak256(code) };
  };
  const dir = mkdtempSync(join(tmpdir(), "lapllace-anvil-market-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const databasePath = join(dir, "market.sqlite");
  const lensTarget = await target(lens);
  const binding = {
    chainId: "31337", instanceId: "i20-anvil",
    manifestHash: `0x${createHash("sha256").update(JSON.stringify([market, eur, usd, policies])).digest("hex")}`,
    deploymentBlock: deployment.blockNumber,
    market: await target(market), policyRegistry: await target(policies),
    tokens: { EURf: await target(eur), USDf: await target(usd) }, actors: { seller, buyer }, treasury,
  } satisfies LocalMarketBinding;
  if (rehearsalMode) {
    const block = await client.getBlock({ blockNumber: deployment.blockNumber });
    const observed = await client.readContract({ address: policies, abi: policyRegistryAbi,
      functionName: "activePolicy", blockHash: block.hash, requireCanonical: true });
    const expectedPolicy = { configHash: observed.configHash, activationEpoch: String(observed.activationEpoch) };
    const liveBinding: SepoliaMarketBinding = {
      ...binding, chainId: "11155111", deploymentBlockHash: block.hash, eligibilityRegistry: await target(registry),
      controllers: { administrator: operator, proposer: operator },
      groups: { seller: group("seller"), buyer: group("buyer"), treasury: group("treasury") }, expectedPolicy,
    };
    const controlPath = join(dir, "window.txt");
    const profilePath = join(dir, "rehearsal.json");
    writeFileSync(controlPath, "open\n", { mode: 0o600 });
    const offer = { action: "CREATE_OFFER", args: { baseAmountAtoms: "30000000", expiresAt: expires, expectedPolicy } };
    const propose = { action: "CREATE_PROPOSAL", args: { offerId: "1", bidRateMicros: "1078000",
      requestedExpiresAt: proposalExpires, expectedPolicy } };
    const eurApproval = { action: "APPROVE_SPEND", args: { asset: "EURf", amountAtoms: "30000000" } };
    const usdApproval = { action: "APPROVE_SPEND", args: { asset: "USDf", amountAtoms: "32340000" } };
    const accept = { action: "ACCEPT_PROPOSAL", args: { offerId: "1", proposalId: "1", expectedPolicy, expectedTermsHash: "mined-proposal" } };
    const roles = ["seller", "buyer", "seller", "buyer", "seller"] as const;
    const approvedNonces = ["0", "0", "1", "1", "2"];
    const approvedFee = { maxGas: "800000", maxFeePerGas: "5000000000", maxPriorityFeePerGas: "1000000000", maxCostWei: "4000000000000000" };
    const targets = [market, market, eur, usd, market];
    const plan = JSON.stringify({
      schemaVersion: "1", chainId: "11155111", instanceId: liveBinding.instanceId, manifestHash: liveBinding.manifestHash,
      deadlineUtc: new Date(Date.now() + 180_000).toISOString().replace(/\.\d{3}Z$/, "Z"), controlPath, maxTotalCostWei: "20000000000000000",
      steps: [offer, propose, eurApproval, usdApproval, accept].map((input, index) => ({
        input, role: roles[index], sender: roles[index] === "seller" ? seller : buyer,
        target: targets[index], limits: approvedFee, nonce: approvedNonces[index],
      })),
    });
    writeFileSync(profilePath, plan, { mode: 0o600 });
    const rehearsal = readRehearsal("g2", profilePath, createHash("sha256").update(plan).digest("hex"));
    assert.ok(rehearsal);
    let sends = 0;
    let loseAck = false;
    let corrupt: "selector" | "target" | "actor" | "gas" | null = null;
    const setup = (restricted = true) => {
      const runtime = createLocalMarketRuntime({
        databasePath, transport, limits, binding: liveBinding, assertStorage() {},
        capacity: { maxAmountAtoms: 32_340_000n, maxBidRateMicros: 1_078_000n, maxActions: 5, windowMs: 300_000 },
        rehearsal: restricted ? rehearsal : undefined,
        async prepare(role, draft, fee, beforeSign) {
          beforeSign?.();
          const account = (role === "seller") !== (corrupt === "actor") ? sellerAccount : buyerAccount;
          const estimate = await client.estimateGas({ account: draft.from, to: draft.to, data: draft.data });
          const bytes = await account.signTransaction({ type: "eip1559", chainId, nonce: draft.nonce,
            to: corrupt === "target" ? reserve : draft.to, value: 0n, data: corrupt === "selector" ? "0xdeadbeef" : draft.data,
            gas: corrupt === "gas" ? fee.maxGas + 1n : estimate * 12n / 10n,
            maxFeePerGas: 4_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n });
          return `0x02${bytes.slice(4)}` as const;
        },
        async submit(bytes) {
          const hash = await client.sendRawTransaction({ serializedTransaction: bytes });
          sends++;
          if (loseAck) throw new Error("Unobserved local response");
          return hash;
        },
      });
      runtime.checkStorage();
      return runtime;
    };
    let worker = setup();
    const session = await worker.issue();
    assert.ok(session);
    const http = createDemoHttp({ market: { runtime: worker, cursorKey: new Uint8Array(32).fill(7) } });
    const headers = (role: "seller" | "buyer") => ({
      cookie: localMarketCookie(session.tokens[role], session.expiresAt).split(";")[0],
      "Content-Type": "application/json",
    });
    const book = (role: "seller" | "buyer") =>
      http.getOffers(new Request("https://market.test/api/offers", { headers: headers(role) }));
    const preflight = (role: "seller" | "buyer", action: unknown) =>
      http.preflight(new Request("https://market.test/api/preflight", {
        method: "POST", headers: headers(role), body: JSON.stringify(action),
      }));
    assert.equal((await http.getOffers(new Request("https://market.test/api/offers"))).status, 401);
    assert.deepEqual((await (await book("seller")).json()).session, {
      role: "seller", rehearsal: { state: "open", offerExpiresAt: expires },
    });
    assert.deepEqual((await (await book("buyer")).json()).session, {
      role: "buyer", rehearsal: { state: "open", proposalRequestedExpiresAt: proposalExpires },
    });
    const wrongExpiry = { ...offer, args: { ...offer.args, expiresAt: String(BigInt(expires) + 1n) } };
    assert.equal((await preflight("seller", wrongExpiry)).status, 403);
    assert.equal((await preflight("buyer", offer)).status, 403);
    const approved = await preflight("seller", offer);
    assert.equal(approved.status, 200);
    assert.deepEqual((await approved.json()).administrativeResult, { allowed: true, code: null });
    assert.equal(sends, 0);
    assert.equal(await setup().issue(), null);
    assert.equal((await worker.execute(session.tokens.buyer, "actor", offer, true))?.ok, false);
    assert.equal((await worker.execute(session.tokens.seller, "unexpected", { ...offer, args: { ...offer.args, baseAmountAtoms: "1" } }, true))?.ok, false);
    for (const field of ["selector", "target", "actor", "gas"] as const) {
      corrupt = field;
      const refused = await worker.execute(session.tokens.seller, "offer", offer, true);
      assert.ok(refused && !refused.ok);
      assert.equal(worker.getAttempt(session.tokens.seller, "offer")?.status, "CREATED");
      assert.equal(sends, 0);
    }
    corrupt = null;
    let index = 0;
    for (const action of [offer, propose, eurApproval, usdApproval, accept]) {
      const role = roles[index];
      const key = index === 0 ? "offer" : "step-" + index;
      let payload = action;
      if (action === accept) {
        const proposal = await client.readContract({ address: market, abi: marketAbi, functionName: "getProposal", args: [1n, 1n] });
        assert.equal(proposal.terms.totalBuyerAtoms, 32_340_000n);
        assert.equal((await worker.execute(session.tokens.seller, "bad-hash", {
          ...accept, args: { ...accept.args, expectedTermsHash: toHex(777, { size: 32 }) },
        }, true))?.ok, false);
        payload = { ...accept, args: { ...accept.args, expectedTermsHash: proposal.terms.termsHash } };
      }
      loseAck = index === 0;
      const competing = setup();
      const outcomes = await Promise.all([worker, competing].map((runtime) => runtime.execute(session.tokens[role], key, payload, true)));
      assert.ok(outcomes.every((result) => result?.ok));
      const status = worker.getAttempt(session.tokens[role], key);
      assert.ok(status?.txHash);
      assert.equal(status.status, index === 0 ? "UNKNOWN" : "BROADCAST");
      assert.equal(sends, index + 1);
      assert.equal((await worker.reconcile()).kind, "pending");
      if (!index) assert.equal((await worker.execute(session.tokens.buyer, "early", propose, true))?.ok, false);
      await rpc({ method: "evm_mine", params: [] });
      if (!index) {
        writeFileSync(controlPath, "paused\n");
        assert.deepEqual((await (await book("buyer")).json()).session, { role: "buyer", rehearsal: { state: "closed" } });
        assert.equal((await preflight("buyer", propose)).status, 403);
        assert.equal((await competing.execute(session.tokens.buyer, "paused", propose, true))?.ok, false);
      }
      assert.equal((await competing.reconcile()).kind, "recorded");
      if (!index) {
        writeFileSync(controlPath, "open\n");
        const unconfigured = setup(false);
        assert.equal((await unconfigured.execute(session.tokens.buyer, "would-bypass", propose, true))?.ok, false);
        assert.equal(unconfigured.getAttempt(session.tokens.buyer, "would-bypass"), null);
      }
      assert.equal(competing.getAttempt(session.tokens[role], key)?.status, "MINED_SUCCESS");
      assert.equal((await competing.execute(session.tokens[role], key + "-duplicate", payload, true))?.ok, false);
      assert.equal(sends, ++index);
      worker = competing;
    }
    assert.equal(await client.getTransactionCount({ address: seller }), 3);
    assert.equal(await client.getTransactionCount({ address: buyer }), 2);
    t.diagnostic("G2 rehearsal 11155111 on Anvil: exactly five submissions, confirmed order, mined terms and byte-envelope bounds");
    return;
  }
  let revokeBeforeSend = false;
  let loseAck = false;
  let sends = 0;
  const runtime = createLocalMarketRuntime({
    databasePath, transport, limits, lens: lensTarget, binding,
    async prepare(role, draft) {
      assert.equal(draft.from, role === "seller" ? seller : buyer);
      const gas = await client.estimateGas({ account: draft.from, to: draft.to, data: draft.data }) * 12n / 10n;
      const account = role === "seller" ? sellerAccount : buyerAccount;
      const signed = await account.signTransaction({
        type: "eip1559", chainId: draft.chainId, to: draft.to, data: draft.data, nonce: draft.nonce, value: 0n, gas,
        maxFeePerGas: 3_000_000_000n, maxPriorityFeePerGas: limits.maxPriorityFeePerGas,
      });
      return `0x02${signed.slice(4)}` as const;
    },
    async submit(bytes) {
      if (revokeBeforeSend) {
        revokeBeforeSend = false;
        await registryWrite("configureGroup", [group("treasury"), false, 1, validUntil]);
      }
      const hash = await client.sendRawTransaction({ serializedTransaction: bytes });
      sends++;
      if (loseAck) {
        loseAck = false;
        throw new Error("Fixture drops the reply after Anvil accepted the bytes");
      }
      return hash;
    },
  });
  const session = await runtime.issue();
  assert.ok(session);
  const base = await listenToDemo(t, createDemoHttp({ market: { runtime, cursorKey: randomBytes(32) } }));
  type Role = "seller" | "buyer";
  async function httpCall(role: Role, path: string, expected: number, input?: unknown, key?: string) {
    const cookie = localMarketCookie(session!.tokens[role], session!.expiresAt).split(";")[0];
    const response = await fetch(base + "/api/" + path, {
      method: input ? "POST" : "GET", headers: { cookie, ...(key ? { "Idempotency-Key": key } : {}) },
      ...(input ? { body: JSON.stringify(input) } : {}),
    });
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    const body = await response.json();
    assert.equal(response.status, expected, JSON.stringify(body));
    return body;
  }
  const steps: Array<{
    action: string; txHash: Hash; blockNumber: string; blockHash: Hash;
    gasUsed: string; txGasLimit: string; effectiveGasPrice: string; state: string;
  }> = [];
  async function finish(role: Role, action: string, txHash: Hash, state = "MINED_SUCCESS") {
    const onchain = await receipt(txHash);
    await rpc({ method: "evm_mine", params: [] });
    assert.equal((await runtime.reconcile()).kind, "recorded");
    const body = await httpCall(role, "transactions/" + txHash, 200);
    assert.equal(body.status, state);
    assert.deepEqual(body.receipt, {
      origin: "receipt", status: onchain.status, blockNumber: String(onchain.blockNumber), blockHash: onchain.blockHash,
    });
    const transaction = await client.getTransaction({ hash: txHash });
    steps.push({
      action, txHash, blockNumber: String(onchain.blockNumber), blockHash: onchain.blockHash,
      gasUsed: String(onchain.gasUsed), txGasLimit: String(transaction.gas),
      effectiveGasPrice: String(onchain.effectiveGasPrice), state,
    });
    return onchain;
  }
  async function transact(role: Role, action: string, args: object, key: string) {
    const body = await httpCall(role, "demo-actions", 202, { action, args }, key);
    assert.equal(body.status, "BROADCAST");
    return finish(role, action, body.txHash);
  }
  const initial = await httpCall("seller", "offers", 200);
  assert.equal(initial.chainId, "31337");
  assert.equal(initial.schemaVersion, "1");
  assert.equal(initial.policyRef.activationEpoch, "1");
  const expectedPolicy = initial.policyRef;
  async function makeTerms(index: string, amount: string) {
    await transact("seller", "CREATE_OFFER", { baseAmountAtoms: amount, expiresAt: expires, expectedPolicy }, "offer-" + index);
    await transact("buyer", "CREATE_PROPOSAL", {
      offerId: index, bidRateMicros: "1078000", requestedExpiresAt: proposalExpires, expectedPolicy,
    }, "proposal-" + index);
    const proposal = await client.readContract({ abi: marketAbi, address: market, functionName: "getProposal", args: [BigInt(index), BigInt(index)] });
    await transact("seller", "APPROVE_SPEND", { asset: "EURf", amountAtoms: amount }, "eur-" + index);
    await transact("buyer", "APPROVE_SPEND", { asset: "USDf", amountAtoms: String(proposal.terms.totalBuyerAtoms) }, "usd-" + index);
    return { proposal, action: {
      action: "ACCEPT_PROPOSAL", args: { offerId: index, proposalId: index, expectedPolicy, expectedTermsHash: proposal.terms.termsHash },
    } };
  }
  const first = await makeTerms("1", "30000000");
  assert.deepEqual([
    first.proposal.terms.grossQuoteAtoms, first.proposal.terms.spreadAtoms, first.proposal.terms.penaltyAtoms,
    first.proposal.terms.sellerNetAtoms, first.proposal.terms.totalBuyerAtoms,
  ], [32_340_000n, 323_400n, 323_400n, 31_693_200n, 32_340_000n]);
  assert.deepEqual((await httpCall("seller", "preflight", 200, first.action)).administrativeResult, { allowed: true, code: null });
  const witness = { offerId: "1", proposalId: "1" };
  const impactInput = { candidateConfig: {
    formatVersion: "1", eur: { capBps: "2500", lockDurationSeconds: String(30n * day) },
    usd: { capBps: "2500", lockDurationSeconds: String(7n * day) }, pairsMask: "1632",
  }, cases: [witness, witness] };
  await httpCall("seller", "policy-impact", 400, { ...impactInput, snapshot: "latest" });
  const impact = await httpCall("seller", "policy-impact", 200, impactInput);
  assert.equal(impact.chainId, "31337");
  assert.equal(impact.origin, "eth_call");
  assert.deepEqual(impact.policyRef, expectedPolicy);
  assert.deepEqual(impact.affectedOfferIds, ["1"]);
  assert.deepEqual(impact.reconsentOfferIds, ["1"]);
  assert.equal(impact.cases.length, 1);
  assert.equal(impact.cases[0].active.material.allowed, true);
  assert.equal(impact.cases[0].candidate.material.code, "TRANSFER_RESTRICTED");
  assert.deepEqual(impact.cases[0].candidate.administrative, { code: "POLICY_CHANGED", requiresReconsent: true });
  assert.equal(sends, 4);
  const productionNext = process.env.LAPLACE_TEST_P11_NEXT === "1";
  let productionImpact: Awaited<ReturnType<typeof startPolicyNext>> | undefined;
  if (productionNext) {
    const reorgMarker = join(dir, "simulate-reorg");
    productionImpact = await startPolicyNext(t, { databasePath, url, binding, lens: lensTarget, reorgMarker });
    const cookie = localMarketCookie(session.tokens.seller, session.expiresAt).split(";")[0];
    const policyRequest = (body: unknown, capability?: string) => fetch(productionImpact + "/api/policy-impact", {
      method: "POST", headers: { "Content-Type": "application/json", ...(capability ? { cookie: capability } : {}) }, body: JSON.stringify(body),
    });
    const journalBefore = readFileSync(databasePath);
    const [sellerNonce, buyerNonce] = await Promise.all([
      client.getTransactionCount({ address: seller }), client.getTransactionCount({ address: buyer }),
    ]);
    const noCookie = await policyRequest(impactInput);
    assert.equal(noCookie.status, 401);
    assert.equal((await policyRequest({ ...impactInput, blockNumber: "1" }, cookie)).status, 400);
    const observed = await policyRequest(impactInput, cookie);
    assert.equal(observed.status, 200);
    assert.equal(observed.headers.get("cache-control"), "no-store");
    assert.equal(observed.headers.get("set-cookie"), null);
    const report = await observed.json();
    const block = await client.getBlock({ blockNumber: BigInt(report.snapshot.blockNumber) });
    assert.equal(report.snapshot.blockHash, block.hash);
    assert.equal(report.snapshot.blockTimestamp, String(block.timestamp));
    assert.equal(report.humanReviewRequired, true);
    assert.deepEqual(report.cases, impact.cases);
    writeFileSync(reorgMarker, "");
    const forked = await policyRequest(impactInput, cookie);
    assert.equal(forked.status, 503);
    assert.equal((await forked.json()).code, "SNAPSHOT_UNAVAILABLE");
    rmSync(reorgMarker);
    assert.deepEqual(readFileSync(databasePath), journalBefore, "P11 changed the journal or quota");
    assert.deepEqual(await Promise.all([
      client.getTransactionCount({ address: seller }), client.getTransactionCount({ address: buyer }),
    ]), [sellerNonce, buyerNonce]);
    assert.equal(sends, 4);
  }
  await httpCall("buyer", "demo-actions", 403, first.action, "different-actor");
  const wrongTerms = { ...first.action, args: { ...first.action.args, expectedTermsHash: toHex(123n, { size: 32 }) } };
  const denied = await httpCall("seller", "demo-actions", 422, wrongTerms, "wrong-terms");
  assert.equal(denied.code, "INVALID_INPUT");
  assert.equal(denied.details.contractError, "TermsChanged");
  loseAck = true;
  const submitted = await httpCall("seller", "demo-actions", 202, first.action, "accept-1");
  assert.equal(submitted.code, "TX_STATUS_UNKNOWN");
  const hash = submitted.details.txHash as Hash;
  const replay = await httpCall("seller", "demo-actions", 202, first.action, "accept-1");
  assert.equal(replay.requestId, submitted.requestId);
  assert.equal(replay.details.txHash, hash);
  assert.equal(sends, 5);
  const conflict = await httpCall("seller", "demo-actions", 409, wrongTerms, "accept-1");
  assert.equal(conflict.code, "IDEMPOTENCY_CONFLICT");
  await httpCall("buyer", "transactions/" + hash, 404);
  const settled = await finish("seller", "ACCEPT_PROPOSAL", hash);
  const legs = settled.logs.filter((log) => [eur, usd].includes(log.address)).flatMap((log) => {
    const result = decodeEventLog({ abi: restrictedCurrencyAbi, topics: log.topics, data: log.data });
    return result.eventName === "Transfer" ? [{ token: log.address, ...result.args }] : [];
  });
  const lower = (address: string) => address.toLowerCase();
  assert.deepEqual(legs.map(({ token, from, to, value }) => [lower(token), lower(from), lower(to), value]), [
    [lower(eur), lower(seller), lower(buyer), 30_000_000n],
    [lower(usd), lower(buyer), lower(seller), 31_693_200n],
    [lower(usd), lower(buyer), lower(treasury), 646_800n],
  ]);
  const book = await httpCall("seller", "offers", 200);
  assert.equal(book.offers[0].state, "SETTLED");
  assert.equal(book.proposals[0].state, "SETTLED");
  assert.equal(book.proposals[0].data.terms.termsHash, first.proposal.terms.termsHash);
  assert.ok(book.history.some((item: { event: string; txHash: string }) => item.event === "TradeSettled" && item.txHash === hash));
  assert.deepEqual(book.balances, {
    seller: { EURf: { balanceAtoms: "30000000", allowanceAtoms: "0" }, USDf: { balanceAtoms: "36693200", allowanceAtoms: "0" } },
    buyer: { EURf: { balanceAtoms: "40000000", allowanceAtoms: "0" }, USDf: { balanceAtoms: "67660000", allowanceAtoms: "0" } },
  });

  const second = await makeTerms("2", "10000000");
  async function state() {
    const balance = (address: Address, wallet: Address) => client.readContract({
      abi: restrictedCurrencyAbi, address, functionName: "balanceOf", args: [wallet],
    });
    const allowance = (address: Address, wallet: Address) => client.readContract({
      abi: restrictedCurrencyAbi, address, functionName: "allowance", args: [wallet, market],
    });
    return Promise.all([
      ...[eur, usd].flatMap((address) => owners.map((wallet) => balance(address, wallet))),
      allowance(eur, seller), allowance(usd, buyer),
      client.readContract({ abi: marketAbi, address: market, functionName: "offerStatus", args: [2n] }),
      client.readContract({ abi: marketAbi, address: market, functionName: "proposalStatus", args: [2n, 2n] }),
    ]);
  }
  const before = await state();
  revokeBeforeSend = true;
  const attempted = await httpCall("seller", "demo-actions", 202, second.action, "accept-2");
  const reverted = await finish("seller", "ACCEPT_PROPOSAL_AFTER_REVOCATION", attempted.txHash, "MINED_REVERT");
  assert.equal(reverted.status, "reverted");
  assert.equal(reverted.logs.length, 0);
  assert.deepEqual(await state(), before);
  assert.deepEqual((await httpCall("seller", "preflight", 200, second.action)).administrativeResult, {
    allowed: false, code: "ELIGIBILITY_CHANGED",
  });
  assert.equal(sends, 10);
  if (productionImpact) {
    // The fixture creates a valid Market witness with a seller outside the capability binding.
    const policy = { configHash: expectedPolicy.configHash as Hex, activationEpoch: BigInt(expectedPolicy.activationEpoch) };
    const foreignOffer = await receipt(await wallet.writeContract({ account: reserve, abi: marketAbi, address: market,
      functionName: "createOffer", args: [1_000_000n, BigInt(expires), policy] }));
    assert.equal(foreignOffer.status, "success");
    const foreignProposal = await receipt(await wallet.writeContract({ account: buyerAccount, abi: marketAbi, address: market,
      functionName: "createProposal", args: [3n, 1_078_000n, BigInt(proposalExpires), policy] }));
    assert.equal(foreignProposal.status, "success");
    const rejected = await fetch(productionImpact + "/api/policy-impact", { method: "POST",
      headers: { "Content-Type": "application/json", cookie: localMarketCookie(session.tokens.seller, session.expiresAt).split(";")[0] },
      body: JSON.stringify({ ...impactInput, cases: [{ offerId: "3", proposalId: "3" }] }),
    });
    assert.equal(rejected.status, 503);
    assert.equal((await rejected.json()).code, "SNAPSHOT_UNAVAILABLE");
    // Expiration is checked from the shared journal even when the Next worker remains up.
    using database = openDatabase(databasePath);
    database.exec("UPDATE local_market_instances SET expires_at = 0");
    const expired = await fetch(productionImpact + "/api/policy-impact", { method: "POST",
      headers: { "Content-Type": "application/json", cookie: `lapllace_market=${session.tokens.seller}` },
      body: JSON.stringify(impactInput),
    });
    assert.equal(expired.status, 401);
  }
  const tip = await client.getBlock();
  t.diagnostic(JSON.stringify({ network: "anvil-loopback", productionNextPolicy: productionNext, chainId, deploymentBlock: String(deployment.blockNumber), market,
    blockGasLimit: String(tip.gasLimit), termsHash: first.proposal.terms.termsHash, steps,
    legs: legs.map(({ token, from, to, value }) => ({ token, from, to, amountAtoms: String(value) })),
    balancesAfterSettlement: book.balances,
    rollback: { tokenBalancesAllowancesAndBookEqual: true, logs: 0 },
    limits: Object.fromEntries(Object.entries(limits).map(([field, amount]) => [field, String(amount)])),
  }));
});

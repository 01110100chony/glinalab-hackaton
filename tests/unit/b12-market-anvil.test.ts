import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createPublicClient, createWalletClient, decodeEventLog, http, keccak256, stringToHex, toHex } from "viem";
import type { Abi, Address, Hash, Hex, TransactionSerializedEIP1559 } from "viem";
import { foundry } from "viem/chains";
import { marketAbi } from "../../packages/chain/src/abi/market.ts";
import { marketLensAbi } from "../../packages/chain/src/abi/lens.ts";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { localMarketCookie } from "../../packages/server/src/market/market-http.ts";
import { createLocalMarketRuntime } from "../../packages/server/src/market/market-runtime.ts";
import { createDemoHttp } from "../../packages/server/src/session/demo-http.ts";

const artifacts = process.env.LAPLACE_ANVIL_ARTIFACT_ROOT;
const chainId = 31337;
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
  const transport = http(`http://127.0.0.1:${port}`, { retryCount: 0, timeout: 2_000 });
  const client = createPublicClient({ chain: foundry, transport, cacheTime: 0, ccipRead: false });
  for (let attempt = 0; attempt < 50; attempt++) {
    if (launchError) throw launchError;
    if (child.exitCode !== null) throw new Error("Anvil stopped before binding");
    const id = await client.getChainId().catch(() => null);
    if (id !== null) {
      assert.equal(id, chainId);
      return { client, transport };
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

test("I20 loopback: HTTP market executes three on-chain legs and a separately mined revocation revert", {
  skip: !artifacts && "Set LAPLACE_ANVIL_ARTIFACT_ROOT to a local Foundry contracts/out build",
  timeout: 120_000,
}, async (t) => {
  const { client, transport } = await startAnvil(t);
  const rpc = client.transport.request;
  const [operator, seller, buyer, treasury, reserve] = await rpc({ method: "eth_accounts" }) as Address[];
  assert.ok(operator && seller && buyer && treasury && reserve);
  const wallet = createWalletClient({ chain: foundry, transport, account: operator });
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
  const target = async (address: Address) => {
    const code = await client.getCode({ address });
    assert.ok(code);
    return { address, codeHash: keccak256(code) };
  };
  const dir = mkdtempSync(join(tmpdir(), "lapllace-anvil-market-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let revokeBeforeSend = false;
  let loseAck = false;
  let sends = 0;
  const runtime = createLocalMarketRuntime({
    databasePath: join(dir, "market.sqlite"), transport, limits,
    lens: await target(lens),
    binding: {
      chainId: "31337", instanceId: "i20-anvil",
      manifestHash: `0x${createHash("sha256").update(JSON.stringify([market, eur, usd, policies])).digest("hex")}`,
      deploymentBlock: deployment.blockNumber,
      market: await target(market), policyRegistry: await target(policies),
      tokens: { EURf: await target(eur), USDf: await target(usd) }, actors: { seller, buyer }, treasury,
    },
    async prepare(role, draft) {
      assert.equal(draft.from, role === "seller" ? seller : buyer);
      const gas = await client.estimateGas({ account: draft.from, to: draft.to, data: draft.data }) * 12n / 10n;
      const signed = await rpc({
        method: "eth_signTransaction",
        params: [{
          from: draft.from, to: draft.to, input: draft.data, value: "0x0", chainId: toHex(draft.chainId),
          nonce: toHex(draft.nonce), gas: toHex(gas), type: "0x2",
          maxFeePerGas: toHex(3_000_000_000n), maxPriorityFeePerGas: toHex(limits.maxPriorityFeePerGas),
        }],
      });
      assert.equal(typeof signed, "string");
      return signed as TransactionSerializedEIP1559;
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
  const tip = await client.getBlock();
  t.diagnostic(JSON.stringify({ network: "anvil-loopback", chainId, deploymentBlock: String(deployment.blockNumber), market,
    blockGasLimit: String(tip.gasLimit), termsHash: first.proposal.terms.termsHash, steps,
    legs: legs.map(({ token, from, to, value }) => ({ token, from, to, amountAtoms: String(value) })),
    balancesAfterSettlement: book.balances,
    rollback: { tokenBalancesAllowancesAndBookEqual: true, logs: 0 },
    limits: Object.fromEntries(Object.entries(limits).map(([field, amount]) => [field, String(amount)])),
  }));
});

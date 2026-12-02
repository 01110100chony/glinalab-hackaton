import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import {
  custom, decodeFunctionData, encodeAbiParameters, encodeErrorResult, encodeEventTopics, encodeFunctionData, encodeFunctionResult,
  keccak256, recoverTransactionAddress, serializeTransaction,
} from "viem";
import type { Abi, AbiEvent, Address, Hex } from "viem";
import { marketAbi } from "../../packages/chain/src/abi/market.ts";
import { policyRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { createLocalMarketAdapter } from "../../packages/chain/src/market-local.ts";
import type { LocalMarketBinding } from "../../packages/chain/src/market-local.ts";
import { openDatabase } from "../../packages/server/src/database.ts";
import { createDemoHttp } from "../../packages/server/src/session/demo-http.ts";
import { localMarketCookie } from "../../packages/server/src/market/market-http.ts";
import { createLocalMarketRuntime } from "../../packages/server/src/market/market-runtime.ts";

const abi = marketAbi as Abi;
const address = (value: number): Address => `0x${value.toString(16).padStart(40, "0")}`;
const hash = (value: number): Hex => `0x${value.toString(16).padStart(64, "0")}`;
const code = "0x6001";
const market = address(1);
const eur = address(2);
const usd = address(3);
const buyer = address(4);
const treasury = address(5);
const registry = address(6);
const codeHash = keccak256(code);
const policy = { configHash: hash(8), activationEpoch: 1n };
const expectedPolicy = { configHash: policy.configHash, activationEpoch: "1" };
const termsHash = hash(9);
const terms = {
  grossQuoteAtoms: 100n, spreadAtoms: 2n, penaltyAtoms: 3n, sellerNetAtoms: 95n, totalBuyerAtoms: 100n,
  economicsVersion: 1n, economicsHash: hash(10), economicWindowEnd: 180n,
  sellerEpochs: { groupEpoch: 1n, walletEpoch: 1n }, buyerEpochs: { groupEpoch: 2n, walletEpoch: 1n },
  treasuryEpochs: { groupEpoch: 3n, walletEpoch: 1n }, termsHash,
};
const createOffer = { action: "CREATE_OFFER", args: { baseAmountAtoms: "101", expiresAt: "200", expectedPolicy } };
const propose = { action: "CREATE_PROPOSAL", args: { offerId: "1", bidRateMicros: "995000", requestedExpiresAt: "195", expectedPolicy } };
const accept = { action: "ACCEPT_PROPOSAL", args: { offerId: "1", proposalId: "2", expectedPolicy, expectedTermsHash: termsHash } };

function quantity(value: bigint): Hex {
  return `0x${value.toString(16)}`;
}

async function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "lapllace-market-local-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const databasePath = join(dir, "local.sqlite");
  const data = encodeFunctionData({ abi, functionName: "acceptProposal", args: [1n, 2n, policy, termsHash] });
  // Deterministically recovered public fixture. No key or real signer exists.
  const bytes = serializeTransaction({
    type: "eip1559", chainId: 31337, nonce: 0, to: market, data, value: 0n,
    gas: 40_000n, maxFeePerGas: 9n, maxPriorityFeePerGas: 1n,
  }, { r: hash(1), s: hash(1), yParity: 0 });
  const seller = (await recoverTransactionAddress({ serializedTransaction: bytes })).toLowerCase() as Address;
  const predicted = keccak256(bytes);
  const binding: LocalMarketBinding = {
    chainId: "31337", instanceId: "local-market", manifestHash: hash(7), deploymentBlock: 41n,
    market: { address: market, codeHash }, policyRegistry: { address: registry, codeHash }, tokens: { EURf: { address: eur, codeHash }, USDf: { address: usd, codeHash } },
    actors: { buyer, seller }, treasury,
  };
  const offer = {
    id: 1n, seller, baseToken: eur, quoteToken: usd, baseAmountAtoms: 101n,
    referenceQuote: { id: hash(11), rateMicros: 1_000_000n, observedAt: 95n },
    expiresAt: 200n, offeredPolicyRef: policy, nonce: 1n,
  };
  const proposal = { id: 2n, offerId: 1n, buyer, bidRateMicros: 995_000n, expiresAt: 180n, consentedPolicyRef: policy, terms };
  let stage = 0;
  let sendCount = 0;
  let available = false;
  let changedBlock: bigint | undefined;
  let latestBlock = 44n;
  let packed = false;
  let chainId = "0x7a69";
  let denied: string | undefined;
  let wrongCalldata = false;
  let receiptStatus = "0x1";
  const calls: string[] = [];
  const scanned: { from: bigint; to: bigint }[] = [];
  const event = (eventName: string, args: Record<string, unknown>, block: bigint, txHash = hash(60 + Number(block))) => {
    const descriptor = abi.find((item): item is AbiEvent => item.type === "event" && item.name === eventName);
    assert.ok(descriptor);
    const nonIndexed = descriptor.inputs.filter((field) => !field.indexed);
    return {
      address: market, blockHash: hash(Number(block)), blockNumber: quantity(block), transactionHash: txHash, transactionIndex: "0x0",
      logIndex: "0x0", removed: false, topics: encodeEventTopics({ abi, eventName, args }),
      data: encodeAbiParameters(nonIndexed, nonIndexed.map(({ name }) => args[name ?? ""])),
    };
  };
  const transport = custom({
    async request({ method, params }) {
      calls.push(method);
      switch (method) {
        case "eth_chainId": return chainId;
        case "eth_getCode": {
          assert.equal((params?.[1] as { requireCanonical: true }).requireCanonical, true);
          return code;
        }
        case "eth_getBlockByNumber": {
          const number = params?.[0] === "latest" ? latestBlock : BigInt(String(params?.[0]));
          return {
            number: quantity(number), timestamp: "0x78",
            hash: number === changedBlock ? hash(Number(number + 100n)) : hash(Number(number)), parentHash: hash(Number(number - 1n)),
            transactions: number === 44n && available ? [predicted] : [],
          };
        }
        case "eth_getTransactionCount":
          assert.deepEqual(params, [seller, params?.[1]]);
          return "0x0";
        case "eth_getLogs": {
          const logs = packed ? Array.from({ length: 24 }, (_, n) => ({
            ...event("OfferCreated", { offerId: BigInt(n + 1), seller }, 44n, hash(200 + n)), logIndex: quantity(BigInt(n)),
          })).reverse() : [
            event("OfferCreated", { offerId: 1n, seller }, 42n),
            event("ProposalCreated", { offerId: 1n, proposalId: 2n, buyer }, 43n),
            event("TradeSettled", {
              offerId: 1n, proposalId: 2n, termsHash, seller, buyer, treasury,
              baseAmountAtoms: 101n, sellerNetAtoms: terms.sellerNetAtoms, treasuryAtoms: 5n,
            }, 44n, predicted),
          ].slice(0, stage);
          const range = params?.[0] as { fromBlock: Hex; toBlock: Hex };
          const from = BigInt(range.fromBlock);
          const to = BigInt(range.toBlock);
          scanned.push({ from, to });
          const events = latestBlock > 44n && !packed ?
            [event("OfferCreated", { offerId: 1n, seller }, latestBlock), ...logs] : logs;
          return events.filter(({ blockNumber }) => BigInt(blockNumber) >= from && BigInt(blockNumber) <= to);
        }
        case "eth_getTransactionReceipt":
        case "eth_getTransactionByHash":
          assert.deepEqual(params, [predicted]);
          if (!available) return null;
          return {
            status: receiptStatus, hash: predicted, transactionHash: predicted, nonce: "0x0", transactionIndex: "0x0",
            to: market, from: seller, blockNumber: "0x2c", blockHash: hash(44), value: "0x0",
            input: wrongCalldata ? "0x12345678" : data,
          };
        case "eth_call": {
          const point = params?.[1] as { blockHash?: Hex; requireCanonical?: boolean };
          assert.ok(point.blockHash);
          assert.equal(point.requireCanonical, true);
          const call = params?.[0] as { to: Address; from?: Address; data: Hex };
          const targetAbi = call.to === market ? abi : call.to === registry ? policyRegistryAbi : restrictedCurrencyAbi;
          const { functionName, args } = decodeFunctionData({ abi: targetAbi, data: call.data });
          let result: unknown;
          switch (functionName) {
            case "baseToken": result = eur; break;
            case "quoteToken": result = usd; break;
            case "treasury": result = treasury; break;
            case "policyRegistry": result = registry; break;
            case "activePolicy": result = policy; break;
            case "createOffer": assert.equal(call.from, seller); result = 1n; break;
            case "createProposal": assert.equal(call.from, buyer); result = 2n; break;
            case "acceptProposal":
              assert.equal(call.from, seller);
              assert.deepEqual(args, [1n, 2n, policy, termsHash]);
              if (denied) throw Object.assign(new Error("execution reverted"), {
                code: 3, data: encodeErrorResult({ abi, errorName: denied, args: [0, 0n, 101n] }),
              });
              return "0x";
            case "getOffer": result = { ...offer, id: packed ? args?.[0] : 1n }; break;
            case "offerStatus": result = stage >= 3 ? 1 : 0; break;
            case "getProposal": assert.deepEqual(args, [1n, 2n]); result = proposal; break;
            case "proposalStatus": result = stage >= 3 ? 3 : 0; break;
            case "balanceOf": result = stage < 3 ? 150n : 49n; break;
            case "allowance":
              assert.equal(args?.[1], market);
              result = stage < 3 ? 100n : 0n;
              break;
            default: assert.fail(functionName);
          }
          return encodeFunctionResult({ abi: targetAbi, functionName, result });
        }
        default: assert.fail(method);
      }
    },
  }, { retryCount: 0 });
  const config: Parameters<typeof createLocalMarketRuntime>[0] = {
    databasePath, binding, transport,
    limits: { maxCostWei: 400_000n, maxGas: 50_000n, maxFeePerGas: 10n, maxPriorityFeePerGas: 2n },
    prepare: async () => bytes,
    submit: async (supplied) => {
      assert.equal(supplied, bytes);
      using db = openDatabase(databasePath);
      assert.equal(db.prepare("SELECT state FROM local_market_actions").get()?.state, "SIGNED");
      sendCount++;
      throw new Error("Simulated ambiguous transport");
    },
  };
  return {
    config, calls, scanned, predicted, sent: () => sendCount,
    extend: (height: bigint) => { latestBlock = height; },
    stage: (value: number) => { stage = value; }, deny: (value?: string) => { denied = value; },
    include: () => { available = true; }, fork: (block = 43n) => { changedBlock = block; }, pack: () => { packed = true; },
    revert: () => { receiptStatus = "0x0"; },
    wrongMetadata: (value: boolean) => { wrongCalldata = value; }, wrongChain: () => { chainId = "0xaa36a7"; },
  };
}

test("C21 book and acceptance share the fixture deployment, price memory, terms and reconciled history", async (t) => {
  const fixture = await setup(t);
  const { config, predicted } = fixture;
  const runtime = createLocalMarketRuntime(config);
  const adapter = createLocalMarketAdapter(config.transport, config.binding);
  const session = await runtime.issue();
  assert.ok(session);
  const { buyer, seller } = session.tokens;
  const noRpc = fixture.calls.length;
  assert.deepEqual(await runtime.execute(buyer, "offer-1", createOffer), { ok: false, code: "NOT_AUTHORIZED" });
  assert.deepEqual(await runtime.execute(seller, "bad", { ...createOffer, target: eur }), { ok: false, code: "INVALID_INPUT" });
  assert.equal(fixture.calls.length, noRpc);

  assert.equal((await adapter.preflight(createOffer, "seller")).ok, true);
  fixture.stage(1);
  assert.equal((await adapter.preflight(propose, "buyer")).ok, true);
  fixture.stage(2);
  const book = await runtime.read(seller, undefined, { from: 41n, to: 43n });
  assert.ok(book.ok);
  assert.equal(book.snapshot.blockHash, hash(43));
  assert.equal(book.offers[0].state, "OPEN");
  assert.equal(book.proposals[0].state, "LIVE");
  assert.deepEqual(book.history.map((item) => item.event), ["OfferCreated", "ProposalCreated"]);
  assert.deepEqual(book.balances.buyer.USDf, { balanceAtoms: "150", allowanceAtoms: "100" });
  const proposal = book.proposals[0].data as { terms: { termsHash: string; grossQuoteAtoms: string; sellerNetAtoms: string; totalBuyerAtoms: string } };
  assert.equal(proposal.terms.termsHash, termsHash);
  assert.equal(proposal.terms.grossQuoteAtoms, "100");
  assert.equal(proposal.terms.sellerNetAtoms, "95");
  assert.equal(proposal.terms.totalBuyerAtoms, "100");

  fixture.deny("AllowanceTooLow");
  const denied = await runtime.execute(seller, "accept-1", accept);
  assert.ok(denied && !denied.ok);
  assert.equal(denied.code, "ALLOWANCE_TOO_LOW");
  assert.equal(fixture.sent(), 0);
  fixture.deny();

  const [one, two] = await Promise.all([
    runtime.execute(seller, "accept-1", accept), runtime.execute(seller, "accept-1", accept),
  ]);
  assert.ok(one?.ok && two?.ok);
  assert.equal(Number(one.created) + Number(two.created), 1);
  assert.equal(one.action.requestId, two.action.requestId);
  assert.equal(fixture.sent(), 1);

  const reopened = createLocalMarketRuntime(config);
  assert.equal(reopened.getTransaction(buyer, predicted), null);
  assert.equal(reopened.getTransaction(seller, predicted)?.status, "UNKNOWN");
  assert.deepEqual(await reopened.execute(seller, "accept-1", {
    ...accept, args: { ...accept.args, expectedTermsHash: hash(999) },
  }), { ok: false, code: "IDEMPOTENCY_CONFLICT" });
  assert.deepEqual(await reopened.execute(seller, "accept-2", accept), { ok: false, code: "TX_STATUS_UNKNOWN" });
  assert.deepEqual(await reopened.reconcile(), { kind: "pending", reason: "RECEIPT_UNAVAILABLE" });

  fixture.include();
  fixture.wrongMetadata(true);
  assert.deepEqual(await reopened.reconcile(), { kind: "pending", reason: "METADATA_MISMATCH" });
  fixture.wrongMetadata(false);
  fixture.stage(3);
  const receipt = await reopened.reconcile();
  assert.equal(receipt.kind, "recorded");
  assert.equal(reopened.getTransaction(seller, predicted)?.status, "MINED_SUCCESS");
  assert.deepEqual(reopened.getTransaction(seller, predicted)?.receipt, {
    origin: "receipt", blockHash: hash(44), blockNumber: "44", status: "success",
  });
  const history = await reopened.read(buyer, undefined, { from: 41n, to: 44n });
  assert.ok(history.ok);
  assert.equal(history.history[2].event, "TradeSettled");
  assert.equal(history.offers[0].state, "SETTLED");
  assert.equal(history.proposals[0].state, "SETTLED");
  assert.equal(fixture.sent(), 1);
  assert.equal(await reopened.issue(), null);

  fixture.fork();
  assert.deepEqual(await reopened.read(buyer, undefined, { from: 41n, to: 44n }), { ok: false, code: "SNAPSHOT_UNAVAILABLE" });
});

test("uses the C21 ABI and fixed Market spender or actor for every v1 write", async (t) => {
  const { config, wrongChain } = await setup(t);
  const adapter = createLocalMarketAdapter(config.transport, config.binding);
  const ids = { offerId: "1", proposalId: "2" };
  for (const [input, actor, functionName] of [
    [createOffer, "seller", "createOffer"],
    [propose, "buyer", "createProposal"],
    [accept, "seller", "acceptProposal"],
    [{ action: "WITHDRAW_PROPOSAL", args: ids }, "buyer", "withdrawProposal"],
    [{ action: "REJECT_PROPOSAL", args: ids }, "seller", "rejectProposal"],
    [{ action: "CANCEL_OFFER", args: { offerId: "1" } }, "seller", "cancelOffer"],
    [{ action: "APPROVE_SPEND", args: { asset: "USDf", amountAtoms: "100" } }, "buyer", "approve"],
  ] as const) {
    const call = adapter.plan(input, actor);
    assert.ok(call.ok);
    const { functionName: encoded, args } = decodeFunctionData({ abi: call.abi, data: call.data });
    assert.equal(encoded, functionName);
    assert.equal(call.target, functionName === "approve" ? usd : market);
    if (functionName === "approve") assert.deepEqual(args, [market, 100n]);
  }
  wrongChain();
  await assert.rejects(createLocalMarketRuntime(config).issue(), /snapshot unavailable/);
});

test("an expired Market lease preserves UNKNOWN until a canonical revert", async (t) => {
  const { config, include, revert, sent, predicted } = await setup(t);
  const runtime = createLocalMarketRuntime(config);
  const session = await runtime.issue();
  assert.ok(session);
  const { seller } = session.tokens;
  const attempted = await runtime.execute(seller, "accept-1", accept);
  assert.equal(attempted?.ok, true);
  {
    using db = openDatabase(config.databasePath);
    db.exec("UPDATE local_market_instances SET expires_at = 0");
  }
  const reopened = createLocalMarketRuntime(config);
  assert.equal(reopened.getTransaction(seller, predicted), null);
  assert.deepEqual(await reopened.execute(seller, "accept-1", accept), { ok: false, code: "NOT_AUTHORIZED" });
  assert.deepEqual(await reopened.reconcile(), { kind: "pending", reason: "RECEIPT_UNAVAILABLE" });
  include();
  revert();
  const terminal = await reopened.reconcile();
  assert.equal(terminal.kind, "recorded");
  assert.equal("action" in terminal && terminal.action.status, "MINED_REVERT");
  assert.equal(sent(), 1);
});

test("HTTP pages a dense block, pins the policy snapshot, and rejects a cursor from another capability or fork", async (t) => {
  const { config, pack, fork } = await setup(t);
  const runtime = createLocalMarketRuntime(config);
  const session = await runtime.issue();
  assert.ok(session);
  const http = createDemoHttp({ market: { runtime, cursorKey: new Uint8Array(32).fill(9) } });
  const cookie = (actor: "buyer" | "seller") => localMarketCookie(session.tokens[actor], session.expiresAt).split(";")[0];
  const read = (actor: "buyer" | "seller", query = "") => http.getOffers(new Request("https://market.test/api/offers" + query, {
    headers: { cookie: cookie(actor) },
  }));
  pack();
  const first = await read("seller");
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("Cache-Control"), "no-store");
  const page = await first.json();
  assert.equal(page.schemaVersion, "1");
  assert.deepEqual(page.session, { role: "seller" });
  assert.deepEqual(page.policyRef, expectedPolicy);
  assert.equal(page.snapshot.blockNumber, "44");
  assert.equal(page.history.length, 20);
  assert.deepEqual(page.history.map((log: { logIndex: string }) => log.logIndex), Array.from({ length: 20 }, (_, i) => String(i)));
  const query = "?cursor=" + encodeURIComponent(page.nextCursor);
  assert.equal((await read("buyer", query)).status, 400);
  assert.equal((await read("seller", query + "&blockNumber=44")).status, 400);
  const rest = await read("seller", query);
  assert.equal(rest.status, 200);
  const other = await rest.json();
  assert.deepEqual(other.snapshot, page.snapshot);
  assert.deepEqual(other.history.map((log: { logIndex: string }) => log.logIndex), ["20", "21", "22", "23"]);
  assert.equal(other.nextCursor, null);
  fork(44n);
  const changed = await read("seller", query);
  assert.equal(changed.status, 503);
  assert.equal((await changed.json()).code, "SNAPSHOT_UNAVAILABLE");
});

test("HTTP scans a sparse 6025-block book in twelve pinned pages with bounded RPC windows", async (t) => {
  const { config, scanned, stage, extend } = await setup(t);
  const runtime = createLocalMarketRuntime(config);
  const session = await runtime.issue();
  assert.ok(session);
  stage(1);
  extend(6065n);
  const http = createDemoHttp({ market: { runtime, cursorKey: new Uint8Array(32).fill(9) } });
  const cookie = localMarketCookie(session.tokens.buyer, session.expiresAt).split(";")[0];
  let cursor: string | null = null;
  const observed: string[] = [];
  for (let index = 0; index < 12; index++) {
    const query: string = cursor ? "?cursor=" + encodeURIComponent(cursor) : "";
    const response: Response = await http.getOffers(new Request("https://market.test/api/offers" + query, { headers: { cookie } }));
    assert.equal(response.status, 200);
    const page = await response.json();
    assert.deepEqual(page.session, { role: "buyer" });
    assert.equal(page.snapshot.blockNumber, "6065");
    assert.equal(page.snapshot.blockHash, hash(6065));
    observed.push(...page.history.map((event: { blockNumber: string }) => event.blockNumber));
    cursor = page.nextCursor;
    assert.equal(Boolean(cursor), index < 11);
  }
  assert.deepEqual(observed, ["42", "6065"]);
  assert.equal(scanned.length, 189);
  for (const [index, { from, to }] of scanned.entries()) {
    assert.equal(from, index === 0 ? 41n : scanned[index - 1].to + 1n);
    assert.ok(to >= from && to - from < 32n);
  }
});

test("concurrent replay observes its durable intent if the winner changes market state during preflight", { timeout: 15_000 }, async (t) => {
  const { config, deny, sent } = await setup(t);
  const winner = createLocalMarketRuntime(config);
  const session = await winner.issue();
  assert.ok(session);
  let signalEntered!: () => void;
  let release!: () => void;
  const entered = new Promise<void>((resolve) => { signalEntered = resolve; });
  const resume = new Promise<void>((resolve) => { release = resolve; });
  t.after(() => release());
  const upstream = config.transport({ retryCount: 0 });
  const lagging = createLocalMarketRuntime({
    ...config,
    transport: custom({
      async request(request) {
        if (request.method === "eth_chainId") {
          signalEntered();
          await resume;
        }
        return upstream.request(request);
      },
    }, { retryCount: 0 }),
  });
  const token = session.tokens.seller;
  const duplicate = lagging.execute(token, "same-accept", accept, true);
  await entered;
  assert.equal(winner.getAttempt(token, "same-accept"), null);
  const executed = await winner.execute(token, "same-accept", accept, true);
  assert.ok(executed?.ok);
  deny("AllowanceTooLow"); // The winning settlement consumes the approvals.
  release();
  const reported = await duplicate;
  assert.ok(reported?.ok, reported && !reported.ok ? reported.code : "No attempt");
  assert.equal(reported.created, false);
  assert.equal(reported.action.requestId, executed.action.requestId);
  assert.equal(reported.action.status, "UNKNOWN");
  assert.equal(sent(), 1);
});

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { encodeEventTopics, encodeFunctionData, encodeFunctionResult, keccak256, toFunctionSelector, toHex, zeroHash } from "viem";
import { eligibilityRegistryAbi, restrictedCurrencyAbi } from "../../packages/chain/src/abi/transfer.ts";
import { buildMigration, buildPlan, deploy, encodeStep, fee, feesFit, i10Reserve, migrationCaps, sellerGroup, tip } from "./market-i20-plan.mjs";
import { checkReceipt, decodeReviewed, operate, renewRound, resolveStep, rpcEnvelope, seedAuthorization, verifyNegativeSimulation } from "./market-i20.mjs";
import { checkRoundReadiness, summarizeRound } from "./market-i20-readiness.mjs";

const hash = n => toHex(n, { size: 32 });
const hex = n => toHex(n);
const ts = 1796094000n;
const seller = "0x0000000000000000000000000000000000000100";
const json = (value) => Buffer.from(JSON.stringify(value, (_key, item) => typeof item === "bigint" ? String(item) : item));

function makeState() {
  const players = Object.fromEntries(["admin", "seller", "buyer", "treasury"].map((role, idx) => {
    const nonce = idx ? 0n : 26n;
    return [role, { address: role === "seller" ? seller : deploy[role], sequence: [nonce, nonce, nonce],
      nativeWei: [10n ** 17n, 0n, 296976000000000n, 0n][idx],
      wallet: { suspended: false, epoch: 1n, groupId: role === "seller" ? sellerGroup : hash(idx) }, group: { validUntil: ts + 50000n },
      eur: role === "seller" ? 60000000n : 100000000n, usd: 320000000n, eurGroup: 150000000n,
      usdGroup: role === "buyer" ? 320000000n : 140000000n,
      eurBaseAt: ts - 604800n, usdBaseAt: ts - 604800n, eurAllowance: 0n, usdAllowance: 0n }];
  }));
  return { head: { number: "0x64", hash: hash(100) }, timestamp: ts, baseFee: 8n, pendingBaseFee: 8n,
    players, controls: { economicWindowEnd: ts + 100000n, cycleStartsAt: ts - 1000n },
    migration: [{ id: "link-seller", hash: hash(10) }, { id: "seed-seller", hash: hash(11) }],
    active: { configHash: hash(1), activationEpoch: 1n } };
}

function report() {
  const state = makeState();
  return { state, plan: buildPlan(state) };
}

test("bounds 14 operations by actor, preserves I10, and requires mined terms before encoding an accept", () => {
  const raw = json(report());
  const plan = decodeReviewed(raw, keccak256(raw));
  assert.equal(plan.steps.length, 14);
  assert.equal(plan.seller, seller);
  assert.equal(plan.phase, "rehearsal");
  assert.throws(() => buildPlan({ ...makeState(), migration: undefined }), /Seed/);
  assert.deepEqual(plan.steps.filter(step => step.role === "admin").map(step => step.nonce), ["26", "27", "28", "29"]);
  assert.equal(plan.i10Reserve, String(i10Reserve));
  assert.equal(BigInt(plan.actorFunding.buyer) + 296976000000000n, BigInt(plan.buyerCap));
  assert.equal(plan.steps.filter(step => step.role === "admin").reduce((sum, step) => sum + BigInt(step.worstWei), 0n),
    BigInt(plan.prepareCostWei));
  assert.throws(() => decodeReviewed(raw, hash(1)), /Digest/);
  const edited = report();
  edited.plan.steps[0].to = deploy.buyer;
  const tampered = json(edited);
  assert.throws(() => decodeReviewed(tampered, keccak256(tampered)), /rodada I20/);
  const accept = plan.steps.find(step => step.id === "positive-accept");
  assert.equal(accept.gas, "952504");
  assert.equal(plan.sellerCap, "598309095729440");
  assert.equal(plan.gasCostWei, "1315718410514912");
  assert.equal(accept.data, null);
  assert.throws(() => resolveStep(accept, new Map()), /termsHash/);
  const resolved = resolveStep(accept, new Map([["positive-proposal", { offerId: 7n, proposalId: 9n, termsHash: hash(2) }]]));
  assert.equal(resolved.data.slice(0, 10), toFunctionSelector("acceptProposal(uint256,uint256,(bytes32,uint64),bytes32)"));
  assert.deepEqual(resolved.args, [7n, 9n, { configHash: hash(1), activationEpoch: 1n }, hash(2)]);
});

test("partitions the positive sequence and reserves revert and restore separately", () => {
  const raw = json(report());
  const round = decodeReviewed(raw, keccak256(raw));
  const summary = summarizeRound(round);
  assert.deepEqual(summary.positive.steps.map(step => step.id), ["positive-offer", "positive-proposal", "positive-seller-approve",
    "positive-buyer-approve", "positive-accept"]);
  assert.deepEqual(summary.positive.steps[1].awaiting, ["positive-offer:OfferCreated.offerId"]);
  assert.deepEqual(summary.positive.steps.at(-1).awaiting, ["positive-offer:offerId", "positive-proposal:proposalId/termsHash"]);
  assert.deepEqual(summary.negativeAccept.gasCostByActorWei, { seller: 52111408337824n });
  assert.deepEqual(summary.restoration.gasCostByActorWei, { admin: 10000001600000n });
  assert.equal(Object.values(summary).flatMap(phase => Object.values(phase.gasCostByActorWei)).reduce((a, b) => a + b),
    BigInt(round.gasCostWei));
});

test("checks the two ordered funding receipts and rejects absent or stale funding evidence", async () => {
  const raw = json(report());
  const plan = decodeReviewed(raw, keccak256(raw));
  const headers = new Map(Array.from({ length: 4 }, (_, i) => [hex(100 + i), {
    number: hex(100 + i), hash: hash(100 + i), parentHash: hash(99 + i), baseFeePerGas: "0x8", timestamp: hex(ts + BigInt(i)),
  }]));
  const observed = new Map(plan.steps.slice(0, 2).map((row, i) => {
    const envelope = rpcEnvelope(resolveStep(row, new Map()));
    const block = headers.get(hex(101 + i));
    const tx = { ...envelope, hash: hash(41 + i), input: envelope.data, chainId: hex(deploy.chainId),
      blockNumber: block.number, blockHash: block.hash, transactionIndex: "0x0" };
    return [tx.hash, { tx, receipt: { from: tx.from, to: tx.to, type: tx.type, transactionHash: tx.hash,
      blockNumber: tx.blockNumber, blockHash: tx.blockHash, transactionIndex: tx.transactionIndex, status: "0x1",
      gasUsed: "0x5208", effectiveGasPrice: hex(100000008) } }];
  }));
  let buyerNonce = 0n;
  let buyerBalance = BigInt(plan.buyerCap);
  let head = headers.get(hex(103));
  const rpc = async (method, [a, b] = []) => {
    switch (method) {
      case "eth_chainId": return hex(deploy.chainId);
      case "eth_getBlockByNumber": return ["latest", "pending"].includes(a) ? head : headers.get(a);
      case "eth_getTransactionByHash": return observed.get(a)?.tx;
      case "eth_getTransactionReceipt": return observed.get(a)?.receipt;
      case "eth_getTransactionCount": return a === deploy.buyer ? hex(buyerNonce) : "0x0";
      case "eth_getBalance": {
        assert.equal(b.requireCanonical, true);
        if (a === plan.seller) return b.blockHash === hash(100) ? "0x0" : hex(BigInt(plan.sellerCap));
        if (b.blockHash === hash(101)) return hex(296976000000000n);
        if (b.blockHash === hash(102)) return hex(BigInt(plan.buyerCap));
        return hex(buyerBalance);
      }
      default: assert.fail(`Unexpected ${method}`);
    }
  };
  const hashes = [...observed.keys()];
  const good = await checkRoundReadiness(rpc, plan, hashes);
  assert.equal(good.status, "FUNDING_RECONCILED_REVIEW_ONLY");
  assert.equal(good.next, "positive-offer");
  assert.equal((await checkRoundReadiness(rpc, plan, [hashes[0], null])).funding[1].status, "HASH_REQUIRED");
  await assert.rejects(checkRoundReadiness(rpc, plan, hashes.toReversed()), /envelope/);
  buyerNonce++;
  buyerBalance--;
  const blocked = await checkRoundReadiness(rpc, plan, hashes);
  assert.equal(blocked.status, "BLOCKED");
  assert.equal(blocked.actors[1].funded, false);
  assert.equal(blocked.actors[1].stable, false);
  assert.equal(blocked.next, null);
  head.baseFeePerGas = "0x11";
  head.timestamp = hex(BigInt(plan.expiresAt));
  const expired = await checkRoundReadiness(rpc, plan, hashes);
  assert.deepEqual(expired.blockers, ["buyer:INSUFFICIENT_NATIVE_RESERVE", "buyer:NONCE_CHANGED", "FEE_CAP", "EXPIRED"]);
  head = headers.get(hex(102));
  assert.equal((await checkRoundReadiness(rpc, plan, hashes)).funding[1].status, "UNCONFIRMED");
});

async function renewalFixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "i20-renew-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const before = makeState();
  for (const role of ["seller", "buyer", "treasury"]) before.players[role].group.validUntil = ts + 200000n;
  const original = buildPlan(before);
  const bytes = json({ state: before, plan: original });
  const digest = keccak256(bytes);
  const after = structuredClone(before);
  after.head = { number: "0x68", hash: hash(104) };
  after.timestamp = original.expiresAt;
  const blocks = new Map(Array.from({ length: 5 }, (_, i) => [hex(100 + i), {
    number: hex(100 + i), hash: hash(100 + i), parentHash: hash(99 + i), baseFeePerGas: "0x8", timestamp: hex(after.timestamp),
  }]));
  const feePaid = 21000n * 100000008n;
  const transactions = new Map();
  const historicalBalances = new Map();
  const paths = [];
  for (const [i, row] of JSON.parse(json(original)).steps.slice(0, 2).entries()) {
    const step = resolveStep(row, new Map());
    const tx = { ...rpcEnvelope(step), input: step.data, hash: hash(201 + i), chainId: hex(deploy.chainId),
      blockNumber: hex(101 + i), blockHash: hash(101 + i), transactionIndex: "0x0" };
    const receipt = { transactionHash: tx.hash, blockHash: tx.blockHash, blockNumber: tx.blockNumber, transactionIndex: tx.transactionIndex,
      from: tx.from, to: tx.to, type: "0x2", status: "0x1", logs: [], gasUsed: "0x5208", effectiveGasPrice: hex(100000008) };
    transactions.set(tx.hash, { tx, receipt });
    const role = ["seller", "buyer"][i];
    historicalBalances.set(`${step.to}:${hash(100 + i)}`, before.players[role].nativeWei);
    after.players[role].nativeWei += BigInt(step.value);
    historicalBalances.set(`${step.to}:${hash(101 + i)}`, after.players[role].nativeWei);
    after.players.admin.nativeWei -= feePaid + BigInt(step.value);
    const path = join(directory, `${step.from.toLowerCase()}-${step.nonce}.intent.json`);
    const intent = { step: step.id, status: "UNKNOWN", digest, hash: tx.hash };
    await writeFile(path, json(intent));
    paths.push({ path, intent });
  }
  after.players.admin.sequence = after.players.admin.sequence.map(nonce => nonce + 2n);
  const rpc = async (method, [a, b] = []) => {
    switch (method) {
      case "eth_chainId": return hex(deploy.chainId);
      case "eth_getBlockByNumber": return blocks.get(a === "latest" ? after.head.number : a);
      case "eth_getTransactionByHash": return transactions.get(a)?.tx;
      case "eth_getTransactionReceipt": return transactions.get(a)?.receipt;
      case "eth_getBalance": {
        assert.equal(b.requireCanonical, true);
        return hex(historicalBalances.get(`${a}:${b.blockHash}`));
      }
      case "eth_getTransactionCount": return hex(Object.values(after.players).find(actor => actor.address === a).sequence[0]);
      case "eth_estimateGas": return "0x5208";
      default: assert.fail(`Unexpected ${method}`);
    }
  };
  const make = () => renewRound(rpc, directory, bytes, digest, {
    observeState: async () => structuredClone(after), verifyMigration: async () => before.migration,
  });
  return { directory, bytes, digest, before, after, original, paths, transactions, blocks, historicalBalances, rpc, make };
}

async function cliFixture(t, { baseFee = 8n, pendingBaseFee = 8n } = {}) {
  const f = await renewalFixture(t);
  const { directory, before, after, blocks, paths, transactions, historicalBalances } = f;
  after.head.gasLimit = hex(30_000_000);
  Object.assign(after, { baseFee, pendingBaseFee });
  const reads = {};
  const record = (method, args, result) => { reads[JSON.stringify([method, ...args])] = result; };
  function getter(target, abi, functionName, args, blockHash, result) {
    record("eth_call", [target, encodeFunctionData({ abi, functionName, args }), blockHash],
      encodeFunctionResult({ abi, functionName, result }));
  }
  const transfer = { address: deploy.eur, topics: encodeEventTopics({ abi: restrictedCurrencyAbi,
    eventName: "Transfer", args: { from: deploy.buyer, to: seller } }), data: toHex(60_000_000n, { size: 32 }) };
  const link = { address: deploy.eligibility, topics: encodeEventTopics({ abi: eligibilityRegistryAbi,
    eventName: "WalletLinked", args: { wallet: seller, groupId: sellerGroup } }), data: "0x" };
  const migration = [
    { id: "link-seller", role: "admin", from: deploy.admin, to: deploy.eligibility, functionName: "linkWallet",
      args: [seller, sellerGroup], gas: migrationCaps.link, nonce: 25n, logs: [link] },
    { id: "seed-seller", role: "buyer", from: deploy.buyer, to: deploy.eur, functionName: "transfer",
      args: [seller, 60_000_000n], gas: migrationCaps.seed, nonce: 0n, logs: [transfer] },
  ];
  // Put the commercial buyer after its seed nonce while preserving the original funding amounts and journal paths.
  before.players.buyer.sequence = after.players.buyer.sequence = [1n, 1n, 1n];
  for (const [i, { logs, ...step }] of migration.entries()) {
    const block = 98 + i;
    const envelope = rpcEnvelope(JSON.parse(json({ ...step, data: encodeStep(step), value: 0n, maxFeePerGas: fee, maxPriorityFeePerGas: tip })));
    const tx = { ...envelope, input: envelope.data, hash: hash(181 + i), chainId: hex(deploy.chainId),
      blockNumber: hex(block), blockHash: hash(block), transactionIndex: "0x0" };
    transactions.set(tx.hash, { tx, receipt: { transactionHash: tx.hash, from: tx.from, to: tx.to, blockNumber: tx.blockNumber,
      blockHash: tx.blockHash, transactionIndex: tx.transactionIndex, type: "0x2", status: "0x1", logs,
      gasUsed: "0x5208", effectiveGasPrice: hex(tip + 8n) } });
    blocks.set(tx.blockNumber, { number: tx.blockNumber, hash: tx.blockHash, parentHash: hash(block - 1), baseFeePerGas: "0x8" });
    migration[i] = { id: step.id, hash: tx.hash, blockNumber: tx.blockNumber, blockHash: tx.blockHash,
      nonce: String(step.nonce), gas: String(step.gas) };
  }
  before.migration = migration;
  getter(deploy.eligibility, eligibilityRegistryAbi, "walletState", [seller], hash(98), before.players.seller.wallet);
  for (const [i, senderBalance] of [160_000_000n, 100_000_000n].entries()) {
    const block = hash(98 + i);
    getter(deploy.eur, restrictedCurrencyAbi, "balanceOf", [seller], block, i ? 60_000_000n : 0n);
    getter(deploy.eur, restrictedCurrencyAbi, "balanceOf", [deploy.buyer], block, senderBalance);
    getter(deploy.eur, restrictedCurrencyAbi, "groupBalance", [sellerGroup], block, i ? 150_000_000n : 90_000_000n);
  }
  const original = join(directory, "original.json");
  const reviewed = json({ state: before, plan: buildPlan(before) });
  const originalDigest = keccak256(reviewed);
  await writeFile(original, reviewed);
  for (const row of paths) await writeFile(row.path, json({ ...row.intent, digest: originalDigest }));
  const fixturePath = join(directory, "fixture.json");
  await writeFile(fixturePath, JSON.stringify({ after, blocks: Object.fromEntries(blocks), transactions: Object.fromEntries(transactions),
    balances: Object.fromEntries(historicalBalances), reads }, (_, value) => typeof value === "bigint" ? `${value}n` : value));
  const preloader = join(directory, "transport.mjs");
  await writeFile(preloader, `import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mock } from 'node:test';
import * as real from ${JSON.stringify(new URL("./market-i20-plan.mjs", import.meta.url).href)};
const { after, blocks, transactions, balances, reads } = JSON.parse(await readFile(${JSON.stringify(fixturePath)}, 'utf8'),
  (_, value) => typeof value === 'string' && /^(0|[1-9][0-9]*)n$/.test(value) ? BigInt(value.slice(0, -1)) : value);
mock.module(${JSON.stringify(new URL("./market-i20-plan.mjs", import.meta.url).href)},
  { namedExports: { ...real, observe: async (_, { seller }) => {
    assert.equal(seller, after.players.seller.address);
    return structuredClone(after);
  } } });
globalThis.fetch = async (url, options) => {
  assert.equal(url.href, 'https://fixture.invalid/');
  const { method, params: [a,b] = [], id } = JSON.parse(options.body);
  let result;
  switch (method) {
    case 'eth_chainId': result = '0xaa36a7'; break;
    case 'eth_getBlockByNumber': result = blocks[a === 'latest' ? after.head.number : a]; break;
    case 'eth_getTransactionByHash': result = transactions[a]?.tx; break;
    case 'eth_getTransactionReceipt': result = transactions[a]?.receipt; break;
    case 'eth_getBalance': assert.equal(b.requireCanonical, true); result = '0x' + balances[a + ':' + b.blockHash].toString(16); break;
    case 'eth_getTransactionCount': result = '0x' + Object.values(after.players).find(actor => actor.address === a).sequence[0].toString(16); break;
    case 'eth_estimateGas': assert.equal(b, after.head.number); result = '0x61a80'; break;
    case 'eth_call':
      assert.equal(b.requireCanonical, true);
      result = reads[JSON.stringify([method, a.to, a.data, b.blockHash])];
      if (result === undefined && a.from === after.players.seller.address && a.to === real.deploy.market &&
          a.data.startsWith('0x386b8b0c') && b.blockHash === after.head.hash) result = '0x';
      break;
    default: assert.fail('unexpected RPC ' + method);
  }
  assert.notEqual(result, undefined, 'missing fixture for ' + method);
  return { ok: true, json: async () => ({ jsonrpc: '2.0', id, result }) };
};`);
  const run = (...args) => promisify(execFile)(process.execPath, ["--experimental-test-module-mocks", "--import", pathToFileURL(preloader).href,
    fileURLToPath(new URL("./market-i20.mjs", import.meta.url)), ...args],
  { env: { ...process.env, SEPOLIA_RPC_URL: "https://fixture.invalid/", SEPOLIA_ARCHIVE_RPC_URL: "" }, windowsHide: true });
  return { ...f, original, originalDigest, run };
}

test("v2 CLI goes from the two original funding receipts to a renewed offer preflight without writes", async t => {
  const f = await cliFixture(t, { baseFee: 34n, pendingBaseFee: 35n });
  const entries = await readdir(f.directory);
  const journals = await Promise.all(f.paths.map(({ path }) => readFile(path, "utf8")));
  const { stdout } = await f.run("renew", f.directory, f.original, f.originalDigest);
  const bytes = Buffer.from(stdout);
  const reviewed = JSON.parse(stdout);
  assert.equal(reviewed.plan.steps.length, 12);
  assert.equal(reviewed.plan.gasCostWei, "1263870602219264");
  const originalPlan = decodeReviewed(await readFile(f.original), f.originalDigest);
  assert.equal(reviewed.plan.sellerCap, originalPlan.sellerCap);
  assert.equal(reviewed.plan.buyerCap, originalPlan.buyerCap);
  assert.deepEqual(reviewed.plan.actorFunding, { seller: "0", buyer: "0" });
  assert.ok(reviewed.plan.steps.every(step => step.value === "0" &&
    step.maxFeePerGas === "100000016" && step.maxPriorityFeePerGas === "100000000"));
  const digest = keccak256(bytes);
  assert.notEqual(digest, f.originalDigest);
  const renewed = join(f.directory, "renewed.json");
  await writeFile(renewed, bytes);
  const preview = (...args) => f.run("preview", f.directory, renewed, digest, ...args);
  const result = JSON.parse((await preview("positive-offer", "--original", f.original)).stdout);
  assert.equal(result.status, "READY_FOR_REVIEW");
  assert.equal(result.step.nonce, "0");
  assert.equal(result.step.gas, "2084358");
  assert.equal(result.measuredGas, "400000");
  assert.equal(result.marginGas, "500000");
  assert.equal(result.step.data, reviewed.plan.steps[0].data);
  assert.match(result.signingHash, /^0x[0-9a-f]{64}$/);
  await assert.rejects(preview("fund-buyer", "--original", f.original), { stderr: /Etapa fora do plano/ });
  await assert.rejects(preview("positive-proposal", "--original", f.original), { stderr: /Aguardando recibo e efeitos de positive-offer/ });
  assert.deepEqual((await readdir(f.directory)).sort(), [...entries, "renewed.json"].sort());
  assert.deepEqual(await Promise.all(f.paths.map(({ path }) => readFile(path, "utf8"))), journals);
  t.diagnostic(JSON.stringify({ evidence: "synthetic RPC", originalDigest: f.originalDigest, renewedDigest: digest,
    reconciledFunding: reviewed.plan.renewal.funding, renewedSteps: reviewed.plan.steps.length, status: result.status,
    step: result.step.id, nonce: result.step.nonce, measuredGas: result.measuredGas, marginGas: result.marginGas, gasCap: result.step.gas,
    journalsUnchanged: true }));
});

test("caps EIP-1559 tip clipping at 100 wei only for original-funding renewals", async t => {
  const f = await renewalFixture(t);
  const observed = { baseFee: 34n, pendingBaseFee: 35n };
  assert.equal(feesFit(observed), false);
  assert.equal(buildPlan({ ...f.before, ...observed }).feesUsable, false);
  assert.equal(feesFit(observed, true), true);
  assert.equal(feesFit({ baseFee: 116n, pendingBaseFee: 116n }, true), true);
  assert.equal(feesFit({ baseFee: 117n, pendingBaseFee: 8n }, true), false);
  assert.equal(feesFit({ baseFee: 8n, pendingBaseFee: 117n }, true), false);
  Object.assign(f.after, observed);
  await f.make();
  f.after.pendingBaseFee = 117n;
  await assert.rejects(f.make(), /Taxas, orçamento ou extensão/);
  f.after.pendingBaseFee = 35n;
  const buyer = f.transactions.get(f.paths[1].intent.hash);
  buyer.tx.maxPriorityFeePerGas = hex(tip - 1n);
  await assert.rejects(f.make(), /envelope diverge/);
  buyer.tx.maxPriorityFeePerGas = hex(tip);
  buyer.receipt.effectiveGasPrice = hex(tip + 7n);
  await assert.rejects(f.make(), /Taxa efetiva diverge/);
});

test("renews only an expired and pristine commercial window using the original funding journal", async t => {
  const f = await renewalFixture(t);
  const renewed = await f.make();
  assert.ok(renewed.plan.expiresAt > f.original.expiresAt);
  assert.equal(renewed.plan.renewal.originalDigest, f.digest);
  assert.deepEqual(renewed.plan.renewal.funding.map(item => item.hash), [...f.transactions.keys()]);
  assert.deepEqual(renewed.settledFunding.map(item => item.creditWei), [f.original.actorFunding.seller, f.original.actorFunding.buyer]);
  assert.deepEqual(renewed.plan.actorFunding, { seller: 0n, buyer: 0n });
  assert.equal(renewed.plan.prepareCostWei, 20000003200000n);
  assert.equal(renewed.plan.steps.length, 12);
  assert.equal(renewed.plan.steps[0].id, "positive-offer");
  assert.equal(renewed.plan.steps[0].nonce, f.original.steps[2].nonce);
  assert.deepEqual(renewed.plan.steps.filter(row => row.role === "admin").map(row => row.nonce), [28n, 29n]);
  assert.ok(renewed.plan.steps.every(row => row.value === 0n && !row.id.startsWith("fund-")));

  const raw = json(renewed);
  const digest = keccak256(raw);
  assert.notEqual(digest, f.digest);
  const plan = decodeReviewed(raw, digest);
  const args = { mode: "check", directory: f.directory, plan, digest, id: "positive-offer" };
  await assert.rejects(operate(f.rpc, null, args), /arquivo original/);
  await assert.rejects(operate(f.rpc, null, { ...args, originalBytes: f.bytes, id: "fund-buyer" }), /Etapa fora/);
  assert.deepEqual(await operate(f.rpc, null, { ...args, originalBytes: f.bytes }), { status: "NO_INTENT" });
  const forged = structuredClone(renewed);
  forged.plan.renewal.funding[0].hash = hash(301);
  const forgedBytes = json(forged);
  const forgedDigest = keccak256(forgedBytes);
  await assert.rejects(operate(f.rpc, null, { ...args, digest: forgedDigest, plan: decodeReviewed(forgedBytes, forgedDigest),
    originalBytes: f.bytes }), /Fundings originais divergem/);
  await assert.rejects(renewRound(f.rpc, f.directory, raw, digest), /sem encadear/);
  renewed.plan.steps.unshift(f.original.steps[0]);
  const tampered = json(renewed);
  assert.throws(() => decodeReviewed(tampered, keccak256(tampered)), /Operações ou limites/);
});

test("renewal fails closed on missing buyer evidence, foreign journals, reorg and any start of trading", async t => {
  const f = await renewalFixture(t);
  const buyer = f.paths[1];
  await rm(buyer.path);
  await assert.rejects(f.make(), /intento original de fund-buyer/);
  await writeFile(buyer.path, json({ ...buyer.intent, digest: hash(9) }));
  await assert.rejects(f.make(), /Intento não corresponde/);
  await writeFile(buyer.path, json(buyer.intent));
  const buyerTx = f.transactions.get(buyer.intent.hash);
  f.transactions.delete(buyer.intent.hash);
  await assert.rejects(f.make(), /recibo canônico de fund-buyer/);
  f.transactions.set(buyer.intent.hash, buyerTx);
  const block = f.blocks.get("0x66");
  block.hash = hash(309);
  await assert.rejects(f.make(), /cadeia canônica/);
  block.hash = hash(102);
  buyerTx.tx.value = "0x0";
  await assert.rejects(f.make(), /envelope diverge/);
  buyerTx.tx.value = hex(f.original.actorFunding.buyer);

  const seller = f.after.players.seller;
  const marker = join(f.directory, `${seller.address.toLowerCase()}-${seller.sequence[0]}.intent.json`);
  await writeFile(marker, "{}");
  await assert.rejects(f.make(), /tentativa ou envelope/);
  await rm(marker);
  const signed = join(f.directory, "positive-offer.raw");
  await writeFile(signed, "fixture marker");
  await assert.rejects(f.make(), /tentativa ou envelope/);
  await rm(signed);
  seller.sequence[2]++;
  await assert.rejects(f.make(), /Nonce canônico ou pendente/);
  seller.sequence[2]--;
  seller.usdAllowance = 1n;
  await assert.rejects(f.make(), /allowances ou epochs/);
  seller.usdAllowance = 0n;
  seller.nativeWei--;
  await assert.rejects(f.make(), /Posições/);
  seller.nativeWei++;
  f.after.timestamp--;
  await assert.rejects(f.make(), /janela original ainda/);
  f.after.timestamp = f.after.controls.economicWindowEnd;
  await assert.rejects(f.make(), /Janela econômica/);
});

test("accepts only the isolated eligibility revert without logs on the same snapshot", () => {
  const head = { number: "0x64", hash: hash(100) };
  const block = { number: "0x65", parentHash: head.hash,
    calls: [{ status: "0x0", gasUsed: hex(161886), logs: [], returnData: toFunctionSelector("EligibilityChanged()") }] };
  assert.equal(verifyNegativeSimulation([block], head), 161886n);
  assert.throws(() => verifyNegativeSimulation([block, block], head), /sucessor/);
  assert.throws(() => verifyNegativeSimulation([{ ...block, parentHash: hash(2) }], head), /sucessor/);
  assert.throws(() => verifyNegativeSimulation([{ ...block, calls: [{ ...block.calls[0], logs: [{}] }] }], head), /sem logs/);
});

test("funding receipt matches the exact envelope and change in canonical balance after confirmation", async () => {
  const raw = json(report());
  const plan = decodeReviewed(raw, keccak256(raw));
  const step = resolveStep(plan.steps[0], new Map());
  const envelope = rpcEnvelope(step);
  const tx = { ...envelope, hash: hash(1), input: envelope.data, chainId: hex(deploy.chainId), blockNumber: "0x65",
    blockHash: hash(101), transactionIndex: "0x0" };
  const receipt = { from: envelope.from, to: envelope.to, blockNumber: tx.blockNumber, blockHash: tx.blockHash,
    transactionHash: tx.hash, transactionIndex: tx.transactionIndex, logs: [], type: "0x2", status: "0x1", gasUsed: "0x5208",
    effectiveGasPrice: hex(100000008) };
  let credited = envelope.value;
  const rpc = async (method, [a, b]) => {
    switch (method) {
      case "eth_getTransactionByHash": return tx;
      case "eth_getTransactionReceipt": return receipt;
      case "eth_getBlockByNumber": return a === "0x65" ? { number: "0x65", hash: hash(101), parentHash: hash(100), baseFeePerGas: "0x8" } :
        { number: "0x64", hash: hash(100) };
      case "eth_getBalance":
        assert.equal(a, seller);
        assert.equal(b.requireCanonical, true);
        return b.blockHash === hash(100) ? "0x0" : credited;
      default: throw new Error(`Unexpected mock ${method}`);
    }
  };
  assert.equal((await checkReceipt(rpc, step, tx.hash, { number: "0x65" })).status, "UNCONFIRMED");
  assert.equal((await checkReceipt(rpc, step, tx.hash, { number: "0x66" })).status, "CONFIRMED");
  credited = "0x0";
  await assert.rejects(checkReceipt(rpc, step, tx.hash, { number: "0x66" }), /posição nativa/i);
  tx.nonce = "0x1d";
  await assert.rejects(checkReceipt(rpc, step, tx.hash, { number: "0x66" }), /envelope/);
});

test("separates the new seller's link and 60 EURf seed from custody and gas funding", () => {
  const state = makeState();
  const actor = state.players.seller;
  Object.assign(actor, { eur: 0n, usd: 0n, wallet: { ...actor.wallet, groupId: zeroHash, epoch: 0n } });
  state.players.buyer.nativeWei = i10Reserve;
  const plan = buildMigration(state);
  assert.deepEqual(plan.steps.map(step => [step.id, step.from, step.to]), [
    ["link-seller", deploy.admin, deploy.eligibility], ["top-up-buyer-seed", deploy.admin, deploy.buyer],
    ["seed-seller", deploy.buyer, deploy.eur],
  ]);
  assert.deepEqual(plan.steps.at(-1).args, [seller, 60000000n]);
  assert.equal(plan.buyerTopUp, migrationCaps.seed * 100000016n);
  state.players.buyer.nativeWei += plan.buyerTopUp;
  delete state.migration;
  const bytes = json({ state, plan: buildMigration(state) });
  const authorized = decodeReviewed(bytes, keccak256(bytes));
  assert.deepEqual(authorized.steps.map(step => [step.id, step.gas]), [["link-seller", "304843"], ["seed-seller", "270873"]]);
  assert.equal(authorized.gasCostWei, "57571609211456");
  actor.eurGroup = 160000001n;
  assert.throws(() => buildMigration(state), /cap/);
  actor.address = deploy.passiveApproved;
  assert.throws(() => buildMigration(state), /distinto/);
});

test("binds the revised gas cap to the approved seed and preserves the original link authorization", () => {
  const state = makeState();
  const seller = state.players.seller;
  Object.assign(seller, { address: "0xB26Bb1511526631C5f36591495B567274661034b", eur: 0n, usd: 0n,
    wallet: { ...seller.wallet, groupId: zeroHash, epoch: 0n } });
  const plan = JSON.parse(json(buildMigration(state)));
  const [link, seed] = plan.steps.map(step => resolveStep(step, new Map()));
  const reviewed = "0xf5ae16bd603609d876f2266616db84ba19e191e91d43d381dd717f7f5fe539c9";
  const authorization = seedAuthorization(seed, reviewed);
  assert.deepEqual(authorization.step, { ...seed, gas: "274482", worstWei: "27448204391712" });
  assert.match(authorization.digest, /^0x[0-9a-f]{64}$/);
  assert.notEqual(authorization.digest, reviewed);
  assert.deepEqual(seedAuthorization(link, reviewed), { step: link, digest: reviewed });
  assert.deepEqual(seedAuthorization(seed, hash(2)), { step: seed, digest: hash(2) });
  assert.throws(() => seedAuthorization({ ...seed, nonce: "1" }, reviewed), /revisão autorizada/);
  assert.throws(() => seedAuthorization({ ...seed, args: [seller.address, 1n] }, reviewed), /revisão autorizada/);
});

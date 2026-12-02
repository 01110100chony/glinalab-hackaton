import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { keccak256 } from "viem";
import { deploy } from "./market-i20-plan.mjs";
import { operate, resolveStep } from "./market-i20.mjs";
import { checkNegativeState, compileNegative, decodeNegative, negativeDocument, proveAcceptBeforeSuspension,
  separateNegativeJournal, validateNegativeDirectory, verifySealedPositive } from "./market-i20-negative-scope.mjs";

const fixture = process.env.I20_NEGATIVE_REVIEW_FILE;
const fixtureRequired = { skip: !fixture && "Set I20_NEGATIVE_REVIEW_FILE to the frozen candidate-review.json" };
const load = async () => {
  const reviewed = await readFile(fixture);
  const { bytes, digest } = negativeDocument(reviewed);
  return { compiled: decodeNegative(bytes, digest), bytes, digest };
};

test("negative journal is fixed to a separate canonical path", () => {
  const root = join(process.cwd(), "scratch");
  assert.doesNotThrow(() => validateNegativeDirectory(join(root, separateNegativeJournal), root));
  assert.throws(() => validateNegativeDirectory(join(root, "i20-original"), root), /diário negativo/);
  assert.throws(() => validateNegativeDirectory(join(root, "other", separateNegativeJournal), root), /diário negativo/);
});

test("legacy operations cannot use the negative journal", async t => {
  const root = await mkdtemp(join(tmpdir(), "i20-negative-path-"));
  t.after(() => rm(root, { recursive:true, force:true }));
  const directory = join(root, separateNegativeJournal);
  await mkdir(directory);
  await assert.rejects(operate(null, null, { directory, plan:{} }), /Diário reservado/);
});

test("pre-candidate is deterministic and excludes the positive and funding steps", fixtureRequired, async () => {
  const { compiled, bytes, digest } = await load();
  assert.equal(digest, "0xcb3bf8dbbe80db15c2ac2f47e9edde11a2366e182986f645d9e6d44265537012");
  assert.equal(compiled.predecessors.length, 5);
  assert.deepEqual(compiled.plan.steps.map(row => row.nonce), ["3","3","4","4","29","5","30"]);
  assert.ok(compiled.plan.steps.every(row => row.value === "0" && !row.id.startsWith("positive-") && !row.id.startsWith("fund-")));
  const tampered = JSON.parse(bytes);
  tampered.plan.steps[4].to = deploy.market;
  const changed = Buffer.from(JSON.stringify(tampered, null, 2) + "\n");
  assert.throws(() => decodeNegative(changed, digest), /Digest/);
  assert.throws(() => decodeNegative(changed, keccak256(changed)), /Escopo/);
  tampered.source.positive.proofs[0].blockHash = "0x" + "11".repeat(32);
  assert.throws(() => compileNegative(tampered.source), /bytes revisados/);
});

test("five sealed proofs resolve positive IDs without reading a journal and fail closed", fixtureRequired, async () => {
  const { compiled } = await load();
  const { positive, scope } = compiled.source;
  const head = { number: "0xbaff2d" };
  const calls = [];
  const check = async (rpc, step, hash, targetHead) => {
    assert.equal(rpc, null);
    assert.equal(targetHead, head);
    const expected = compiled.predecessors[calls.length];
    assert.equal(hash, expected.proof.hash);
    assert.equal(step.id, expected.step.id);
    calls.push(step);
    const proof = expected.proof;
    const { offerId, proposalId } = positive;
    return { status:"CONFIRMED", blockNumber:proof.number, blockHash:proof.blockHash, offerId:BigInt(offerId),
      proposalId:BigInt(proposalId), termsHash:scope.positiveTermsHash, gasUsed:BigInt(proof.gasUsed),
      costWei:BigInt(proof.gasUsed)*BigInt(proof.effectiveGasPrice) };
  };
  await verifySealedPositive(null, compiled, head, resolveStep, check);
  assert.equal(calls.length, 5);
  assert.deepEqual(calls[4].args.slice(0,2), [1n,1n]);
  assert.equal(calls[4].args[3], scope.positiveTermsHash);
  for (const replacement of [{status:"UNCONFIRMED"}, {blockHash:"0x" + "ab".repeat(32)}, {costWei:0n}]) {
    calls.length = 0;
    await assert.rejects(verifySealedPositive(null, compiled, head, resolveStep, async (...args) => ({
      ...await check(...args), ...replacement,
    })), /Prova selada/);
  }
});

test("future proofs drive exact allowance, epoch and accept probe before suspension", fixtureRequired, async () => {
  const { compiled } = await load();
  const prior = new Map();
  const actors = Object.fromEntries(Object.entries(compiled.source.state).map(([role,state]) => {
    const nonce = BigInt(state.nonce);
    const actor = { sequence:[nonce,nonce,nonce],nativeWei:BigInt(state.nativeWei) };
    if (role === "admin") return [role,actor];
    return [role,{ ...actor, wallet:{...state.wallet,epoch:BigInt(state.wallet.epoch)},
      group:{...state.group,epoch:BigInt(state.group.epoch),validUntil:BigInt(state.group.validUntil)},
      eur:BigInt(state.position.eur),usd:BigInt(state.position.usd),eurAllowance:0n,usdAllowance:0n }];
  }));
  const report = { players:actors, timestamp:BigInt(compiled.plan.anchor.timestamp), head:compiled.plan.anchor };
  const maybeOffer = compiled.plan.steps[0];
  assert.doesNotThrow(() => checkNegativeState(compiled,report,prior,maybeOffer));
  actors.seller.eurAllowance = 1n;
  assert.throws(() => checkNegativeState(compiled,report,prior,maybeOffer), /Allowance/);
  actors.seller.eurAllowance = 0n;
  for (const step of compiled.plan.steps.slice(0,4)) prior.set(step.id, {});
  prior.set("negative-offer", {offerId:2n});
  prior.set("negative-proposal", {offerId:2n,proposalId:2n,termsHash:"0x"+"22".repeat(32)});
  actors.seller.eurAllowance = 30000000n;
  actors.buyer.usdAllowance = 32340000n;
  actors.seller.sequence = [5n,5n,5n];
  actors.buyer.sequence = [5n,5n,5n];
  assert.doesNotThrow(() => checkNegativeState(compiled,report,prior,compiled.plan.steps[4]));
  const reads = [];
  await proveAcceptBeforeSuspension(async (...args)=>reads.push(args),compiled.plan,prior,report.head,resolveStep);
  assert.deepEqual(reads.map(([method])=>method),["eth_call"]);
  assert.equal(reads[0][1][0].from,compiled.plan.seller);
  assert.deepEqual(reads[0][1][1],{blockHash:report.head.hash,requireCanonical:true});
  await assert.rejects(proveAcceptBeforeSuspension(async()=>{throw new Error("reverted");},compiled.plan,prior,report.head,resolveStep), /reverted/);
  report.timestamp = BigInt(compiled.plan.expiresAt)-1800n;
  assert.throws(() => checkNegativeState(compiled,report,prior,compiled.plan.steps[4]), /30 minutos/);
  report.timestamp--;
  prior.set("suspend-treasury",{walletEpoch:2n});
  actors.admin.sequence = [30n,30n,30n];
  actors.treasury.wallet = {...actors.treasury.wallet,epoch:2n,suspended:true};
  assert.doesNotThrow(() => checkNegativeState(compiled,report,prior,compiled.plan.steps[5]));
  prior.set("negative-accept",{});
  actors.seller.sequence = [6n,6n,6n];
  assert.doesNotThrow(() => checkNegativeState(compiled,report,prior,compiled.plan.steps[6]));
});

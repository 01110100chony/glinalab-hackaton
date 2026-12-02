import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { decodeAbiParameters, keccak256, toFunctionSelector } from "viem";
import { cleanupActions, cleanupScope } from "./i20-cleanup-preflight.mjs";
import { deploy, encodeStep, fee, tip } from "./market-i20-plan.mjs";

const seller = "0xB26Bb1511526631C5f36591495B567274661034b";
const policy = { configHash: `0x${"1".repeat(64)}`, activationEpoch: "1" };
const expiresAt = "1798600000";

function scopeFixture() {
  const step = (id, role, from, to, functionName, args) => ({ id, role, from, to, functionName, args, data: null,
    value: "0", type: "eip1559", chainId: String(deploy.chainId), maxFeePerGas: String(fee), maxPriorityFeePerGas: String(tip) });
  return { plan: { schemaVersion: "2", phase: "rehearsal", status: "REVIEW_ONLY", seller, treasuryEpoch: "1", policy, expiresAt, steps: [
    step("negative-offer", "seller", seller, deploy.market, "createOffer", ["30000000", expiresAt, policy]),
    step("restore-treasury", "admin", deploy.admin, deploy.eligibility, "setWalletSuspended", [deploy.treasury, false]),
    step("negative-seller-approve", "seller", seller, deploy.eur, "approve", [deploy.market, "30000000"]),
    step("negative-buyer-approve", "buyer", deploy.buyer, deploy.usd, "approve", [deploy.market, "32340000"]),
  ] } };
}

function validate(document) {
  const bytes = Buffer.from(JSON.stringify(document));
  return cleanupScope(bytes, keccak256(bytes));
}

test("the canonical I20 scope rejects another SKU, spender, signer, selector or restore flag", () => {
  assert.equal(validate(scopeFixture()).seller, seller);
  for (const [index, key, replacement] of [
    [3, "to", deploy.eur], [3, "args", [deploy.treasury, "32340000"]], [3, "args", [deploy.market, "32340001"]],
    [0, "from", deploy.buyer], [0, "data", "0x12345678"], [1, "args", [deploy.treasury, true]], [1, "from", seller],
  ]) {
    const change = scopeFixture();
    change.plan.steps[index][key] = replacement;
    assert.throws(() => validate(change), /diverge|divergente|fora do escopo/);
  }
  assert.throws(() => cleanupScope(Buffer.from("{}"), policy.configHash), /Digest/);
});

function positions() {
  return {
    seller: { address: seller, sequence: [6n, 6n, 6n], eurAllowance: 30_000_000n, usdAllowance: 0n },
    buyer: { address: deploy.buyer, sequence: [5n, 5n, 5n], eurAllowance: 0n, usdAllowance: 32_340_000n },
  };
}

test("dedicated actor nonces bind only cancel and ERC20 zero approvals", () => {
  const actors = positions();
  const values = cleanupActions(2n, 0, actors);
  assert.deepEqual(values.map(({ id, from, to, nonce, measuredNonce }) => [id, from, to, nonce, measuredNonce]), [
    ["cancel-residual-offer", seller, deploy.market, 6n, 6n], ["revoke-seller-eurf", seller, deploy.eur, 7n, 6n],
    ["revoke-buyer-usdf", deploy.buyer, deploy.usd, 5n, 5n],
  ]);
  assert.deepEqual(values.map(({ args, value }) => [args, value]), [[[2n], 0n], [[deploy.market, 0n], 0n], [[deploy.market, 0n], 0n]]);
  assert.ok(values.every(step => step.data === encodeStep(step)));
  actors.seller.sequence[2]++;
  assert.throws(() => cleanupActions(2n, 0, actors), /Nonce/);
  actors.seller.sequence[2]--;
  actors.buyer.eurAllowance = 1n;
  assert.throws(() => cleanupActions(2n, 0, actors), /SKU/);
});

test("a terminal residual offer and zero allowances produce no action", () => {
  const actors = positions();
  assert.equal(cleanupActions(2n, 3, actors).length, 2);
  actors.seller.eurAllowance = actors.buyer.usdAllowance = 0n;
  assert.deepEqual(cleanupActions(2n, 2, actors), []);
  assert.deepEqual(cleanupActions(2n, 3, actors), []);
  assert.throws(() => cleanupActions(2n, 1, actors), /Liquidação/);
});

async function freePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}

const fixtureArtifact = process.env.I20_CLEANUP_ANVIL_ARTIFACT;
test("Anvil read-only fixture settles three legs and preserves positions during negative cleanup", {
  skip: !fixtureArtifact && "Point I20_CLEANUP_ANVIL_ARTIFACT at Foundry I20CleanupTest.json",
  timeout: 120000,
}, async (t) => {
  const artifact = JSON.parse(await readFile(fixtureArtifact, "utf8"));
  const port = await freePort();
  const child = spawn("anvil", ["--host", "127.0.0.1", "--port", String(port), "--chain-id", "31337",
    "--hardfork", "cancun", "--accounts", "0", "--silent"],
    { windowsHide: true, stdio: "ignore" });
  t.after(() => child.kill());
  let launchError;
  child.once("error", error => { launchError = error; });
  const rpc = async (method, params = []) => {
    assert.ok(["eth_chainId", "eth_getCode", "eth_call"].includes(method));
    const response = await fetch(`http://127.0.0.1:${port}`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const body = await response.json();
    assert.ok(response.ok && !body.error, JSON.stringify(body.error));
    return body.result;
  };
  let network;
  for (let attempt = 0; !network && attempt < 40; attempt++) {
    if (launchError) throw launchError;
    try { network = await rpc("eth_chainId"); } catch { await delay(100); }
  }
  assert.equal(network, "0x7a69");
  const local = "0x000000000000000000000000000000000000beef";
  const simulate = signature => rpc("eth_call", [{ to: local, data: toFunctionSelector(signature), gas: "0x1c9c380" },
    "latest", { [local]: { code: artifact.deployedBytecode.object } }]);
  const [settlementGas] = decodeAbiParameters([{ type: "uint256" }], await simulate("proveSettlement()"));
  assert.ok(settlementGas > 0n);
  const result = await simulate("proveCleanup()");
  const underCall = decodeAbiParameters(Array.from({ length: 3 }, () => ({ type: "uint256" })), result);
  assert.ok(underCall.every(value => value > 0n));
  assert.equal(await rpc("eth_getCode", [local, "latest"]), "0x");
  t.diagnostic(JSON.stringify({ network: "anvil-loopback", signedOrSent: false, settlementGas: String(settlementGas),
    innerGas: underCall.map(String) }));
});

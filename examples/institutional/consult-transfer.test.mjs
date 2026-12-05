import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { consultTransfer } from "./consult-transfer.mjs";

const blockHash = "0x" + "ab".repeat(32);
const body = {
  schemaVersion: "1", action: "TRANSFER", mode: "public-read", origin: "eth_call", chainId: "11155111",
  asset: "EURf", recipientRole: "blocked-jurisdiction", amountAtoms: "30000000", supplyAtoms: "1000000000",
  snapshot: { blockNumber: "12272582", blockTimestamp: "1796428488", blockHash, manifestHash: blockHash },
  policyRef: { configHash: blockHash, activationEpoch: "1" },
  materialResult: {
    allowed: false, failureMask: "16", primaryReason: "JURISDICTION_BLOCKED", availableAt: "0",
    maxIncomingAtoms: "225000000", reasons: ["JURISDICTION_BLOCKED"],
  },
  administrativeResult: { allowed: false, code: "TRANSFER_RESTRICTED" },
};

test("the integration uses one anonymous GET and distinguishes blocked, malformed and unavailable", async (t) => {
  const requests = [];
  let status = 200;
  let payload = body;
  const instance = createServer((request, response) => {
    requests.push({ url: request.url, method: request.method, cookie: request.headers.cookie, auth: request.headers.authorization });
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(payload));
  });
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  t.after(() => new Promise((resolve, reject) => instance.close((error) => error ? reject(error) : resolve())));
  const origin = "http://127.0.0.1:" + instance.address().port;
  const result = await consultTransfer({ origin });
  assert.equal(result.kind, "observation");
  assert.equal(result.verdict, "blocked");
  assert.deepEqual(result.snapshot, body.snapshot);
  assert.equal(result.materialResult.primaryReason, "JURISDICTION_BLOCKED");

  payload = { ...body, materialResult: { ...body.materialResult, failureMask: "0" } };
  assert.equal((await consultTransfer({ origin })).kind, "invalid-response");
  status = 503;
  assert.equal((await consultTransfer({ origin })).kind, "unavailable");
  assert.deepEqual(requests, Array.from({ length: 3 }, () => ({
    url: "/api/public/transfer?asset=EURf&recipientRole=blocked-jurisdiction",
    method: "GET", cookie: undefined, auth: undefined,
  })));
});

test("the integration rejects unsupported inputs before transport", async () => {
  await assert.rejects(consultTransfer({ origin: "https://example.com" }), TypeError);
  await assert.rejects(consultTransfer({ asset: "USD" }), TypeError);
  await assert.rejects(consultTransfer({ recipientRole: "unknown" }), TypeError);
});

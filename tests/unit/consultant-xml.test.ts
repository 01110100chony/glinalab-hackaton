import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { PolicyConfigJson } from "@lapllace/contracts-api";
import { policyDeltas, type ConsultantRecord } from "@lapllace/contracts-api/consultant-record";
import { canonicalConsultantPayload, ConsultantXmlError, exportConsultantRecord, parseConsultantXml,
  policyRequestExample, sealConsultantRecord, sha256Text, xmlUtf8 } from "@lapllace/contracts-api/consultant-xml";
import { preparePolicyXmlImport, verifyImportedChanges } from "../../packages/server/src/market/policy-xml-import.ts";

const config: PolicyConfigJson = {
  formatVersion: "1", eur: { capBps: "2500", lockDurationSeconds: "604800" },
  usd: { capBps: "2500", lockDurationSeconds: "604800" }, pairsMask: "1632",
};
const candidate: PolicyConfigJson = { ...config, eur: { ...config.eur, capBps: "1000" } };
const hash = (part: string) => "0x" + part.repeat(64);
const reference = {
  chainId: "31337", origin: "eth_call" as const,
  snapshot: { manifestHash: hash("1"), blockHash: hash("2"), blockNumber: "148", blockTimestamp: "1796016000" },
  policyRef: { configHash: hash("3"), activationEpoch: "1" },
};
const record: ConsultantRecord = {
  schemaVersion: "1", recordId: "2e09489f-5234-4fec-8b77-53ef50919afa", language: "en",
  timestampUtc: "2026-12-02T23:00:00.000Z", app: { version: "0.1.0", sha: "unknown" },
  eventType: "review", status: "completed", origin: "editor", mode: "replay",
  actor: "anonymous-session", analysisId: "2e09489f-5234-4fec-8b77-53ef50919afb", revision: "1",
  candidate: { id: "fixture-candidate", baseline: config, config: candidate, changes: policyDeltas(config, candidate) },
  reference, response: "A & B < C.\r\nAccents: carência.",
  review: { state: "explicit", revision: "1", candidateId: "fixture-candidate", reason: "accepted" },
  sources: [], models: [], notes: ["fixture"], validations: [{ check: "policy-v1", outcome: "passed" }],
  execution: { state: "not-executed" },
};

test("JCS and SHA-256 match the public fixture; the XML round-trip preserves the payload", async () => {
  const sealed = await sealConsultantRecord(record);
  const fixture = readFileSync(new URL("../../docs/operations/consultant-xml/record-v1.xml", import.meta.url), "utf8");
  const expected = readFileSync(new URL("../../docs/operations/consultant-xml/record-v1.sha256", import.meta.url), "utf8").trim();
  assert.equal(sealed.digest, expected);
  assert.equal(exportConsultantRecord(sealed), fixture.replace(/\r\n/g, "\n"));
  assert.equal(exportConsultantRecord(sealed), exportConsultantRecord(sealed));
  const read = await parseConsultantXml(fixture);
  assert.equal(read.kind, "record");
  assert.equal(read.semanticSha256, expected);
  assert.notEqual(read.fileSha256, expected);
  assert.equal(canonicalConsultantPayload(read.payload), canonicalConsultantPayload(record));
  assert.equal(read.payload.recordId, record.recordId);
});

test("altered content must rehash; a recomputed digest verifies content only", async () => {
  const original = await sealConsultantRecord(record);
  const xml = exportConsultantRecord(original);
  await assert.rejects(parseConsultantXml(xml.replace("Accents:", "Amended:")), { code: "digest" });
  const replacement = await sha256Text(canonicalConsultantPayload({ ...record, response: record.response!.replace("Accents:", "Amended:") }));
  const parsed = await parseConsultantXml(xml.replace("Accents:", "Amended:").replace(original.digest, replacement));
  assert.equal(parsed.semanticSha256, replacement);
  assert.equal(Object.hasOwn(parsed, "authenticated"), false);
  await assert.rejects(sealConsultantRecord({ ...record, execution: { state: "confirmed", txHash: hash("a"), blockHash: hash("b"), blockNumber: "5" } }), { code: "domain" });
});

test("XML reader rejects external features, malformed input, duplicates and excess bounds", async () => {
  const request = policyRequestExample("pt-BR");
  for (const [xml, code] of [
    [request.replace("schemaVersion=\"1\"", "schemaVersion=\"2\""), "version"],
    [request.replace("</objective>", "</wrong>"), "syntax"],
    [request.replace("<objective>", "<extra>x</extra><objective>"), "schema"],
    [request.replace("<objective>", "<objective>dup</objective><objective>"), "schema"],
    [request.replace("<value>", '<value x="1">'), "schema"],
    [request.replace("<value>1000", "<value>10001"), "domain"],
    [request.replace("<objective>", "<objective>&custom;"), "syntax"],
    [request.replace("<LapLlacePolicyRequest", '<!DOCTYPE LapLlacePolicyRequest SYSTEM "https://example.invalid/blank.dtd"><LapLlacePolicyRequest'), "unsafe"],
    [request.replace("<LapLlacePolicyRequest", '<?xml-stylesheet href="https://example.invalid/blank.xsl"?><LapLlacePolicyRequest'), "unsafe"],
    [request.replace("<objective>", '<xi:include xmlns:xi="http://www.w3.org/2001/XInclude"/><objective>'), "schema"],
    [request.replace("<objective>", "<a>".repeat(15) + "</a>".repeat(15) + "<objective>"), "complexity"],
    [request.replace("<objective>", "<a/>".repeat(2_000) + "<objective>"), "complexity"],
    [request.replace("<objective>", "<objective>" + "é".repeat(130_990)), "size"],
    [request.replace("UTF-8", "UTF-16"), "encoding"],
  ]) {
    await assert.rejects(parseConsultantXml(xml), (error) => error instanceof ConsultantXmlError && error.code === code, code);
  }
  assert.throws(() => xmlUtf8(new Uint8Array([0xc3, 0x28])), { code: "encoding" });
});

test("derivation discards old approval and binds parameters to the current reference", async () => {
  const sealed = await sealConsultantRecord(record);
  const current = { ...reference, chainId: "11155111", policyRef: { ...reference.policyRef, activationEpoch: "2" } };
  const plan = await preparePolicyXmlImport(await parseConsultantXml(exportConsultantRecord(sealed)), current);
  assert.equal(plan.imported.referenceStatus, "changed");
  assert.equal(plan.imported.recordId, record.recordId);
  assert.equal(plan.imported.semanticSha256, sealed.digest);
  assert.match(plan.text, /EURf em 1000 bps/);
  assert.equal(plan.text.includes("fixture-candidate"), false);
  assert.equal(verifyImportedChanges(plan.parameters, config, candidate), true);
  assert.equal(verifyImportedChanges(plan.parameters, config, { ...candidate, usd: { ...candidate.usd, capBps: "1200" } }), false);
  assert.equal(verifyImportedChanges(plan.parameters, config, config), false);
});

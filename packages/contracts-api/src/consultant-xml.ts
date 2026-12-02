import { Ajv2020 } from "ajv/dist/2020.js";
import canonicalize from "canonicalize";
import { SaxesParser } from "saxes";
import schema from "../schemas/consultant-xml.schema.json" with { type: "json" };
import policy from "../schemas/policy.schema.json" with { type: "json" };
import { CONSULTANT_NAMESPACE, XML_MAX_BYTES, policyDeltas, type ConsultantRecord,
  type PolicyParameter, type PolicyRequest, type SealedRecord } from "./consultant-record.ts";
import { isPolicyConfig } from "./validation.ts";

const ajv = new Ajv2020({ strict: true, ownProperties: true });
ajv.addSchema([schema, policy]);
const validRecord = ajv.compile<ConsultantRecord>({ $ref: schema.$id + "#/$defs/record" });
const validRequest = ajv.compile<PolicyRequest>({ $ref: schema.$id + "#/$defs/request" });
export const isImportContext = ajv.compile<import("./consultant-record.ts").ImportContext>({ $ref: schema.$id + "#/$defs/imported" });
const validDigest = /^[0-9a-f]{64}$/;
const encoder = new TextEncoder();
type Node = { name: string; text: string; children: Node[]; list: boolean };
type Value = string | { [key: string]: Value } | readonly Value[];
type XmlProblem = "size" | "encoding" | "syntax" | "unsafe" | "complexity" | "schema" | "version" | "digest" | "domain";
export class ConsultantXmlError extends Error {
  readonly code: XmlProblem;
  constructor(code: XmlProblem) {
    super(code);
    this.code = code;
  }
}
const reject = (code: XmlProblem): never => { throw new ConsultantXmlError(code); };

export type ParsedConsultantXml =
  | { kind: "request"; payload: PolicyRequest; fileSha256: string; semanticSha256?: string }
  | { kind: "record"; payload: ConsultantRecord; fileSha256: string; semanticSha256: string };

export function xmlUtf8(bytes: Uint8Array) {
  if (bytes.length > XML_MAX_BYTES) reject("size");
  try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { return reject("encoding"); }
}

function document(xml: string) {
  // SAX handlers neither resolve external resources nor attach content to the DOM.
  const parser = new SaxesParser({ xmlns: true });
  const stack: Node[] = [];
  let root: Node | undefined;
  let count = 0;
  parser.on("xmldecl", ({ version, encoding }) => {
    if (version !== "1.0" || (encoding && encoding.toUpperCase() !== "UTF-8")) reject("encoding");
  });
  parser.on("doctype", () => reject("unsafe"));
  parser.on("processinginstruction", () => reject("unsafe"));
  parser.on("error", () => reject("syntax"));
  parser.on("opentag", (tag) => {
    if (++count > 2_000 || stack.length >= 16) reject("complexity");
    if (tag.uri !== CONSULTANT_NAMESPACE || tag.prefix) reject("schema");
    const attrs = tag.attributes;
    const keys = Object.keys(attrs);
    const list = attrs.list?.value === "true";
    const parent = stack.at(-1);
    if (parent ? keys.length !== (list ? 1 : 0) :
      keys.length !== 2 || attrs.xmlns?.value !== CONSULTANT_NAMESPACE || !Object.hasOwn(attrs, "schemaVersion")) reject("schema");
    if (!parent && attrs.schemaVersion.value !== "1") reject("version");
    const node = { name: tag.local, text: "", children: [], list };
    if (!parent) root = node;
    else parent.children.push(node);
    stack.push(node);
  });
  const append = (text: string) => {
    const node = stack.at(-1);
    if (node) node.text += text;
  };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", () => { stack.pop(); });
  parser.write(xml).close();
  return root ?? reject("syntax");
}

function children(node: Node): Record<string, Value> {
  if (node.list || node.text.trim()) reject("schema");
  const result: Record<string, Value> = Object.create(null);
  for (const child of node.children) {
    if (Object.hasOwn(result, child.name)) reject("schema");
    result[child.name] = toValue(child);
  }
  return result;
}

function toValue(node: Node): Value {
  if (node.list) {
    if (node.text.trim() || node.children.some(({ name }) => name !== "item")) reject("schema");
    return node.children.map(toValue);
  }
  return node.children.length ? children(node) : node.text;
}

function validParameters(parameters: readonly PolicyParameter[]) {
  return new Set(parameters.map(({ field }) => field)).size === parameters.length &&
    parameters.every(({ field, unit, value }) => {
      if (field.startsWith("jurisdiction.")) return unit === "boolean" && (value === "true" || value === "false");
      if (!/^(0|[1-9]\d{0,19})$/.test(value)) return false;
      return field.endsWith("capBps") ? unit === "bps" && BigInt(value) >= 1n && BigInt(value) <= 10_000n :
        unit === "seconds" && BigInt(value) < (1n << 64n);
    });
}

export function canonicalConsultantPayload(payload: ConsultantRecord | PolicyRequest): string {
  return canonicalize(payload) ?? reject("schema");
}

export async function sha256Text(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function recordsAgree(payload: ConsultantRecord) {
  if (Number.isNaN(Date.parse(payload.timestampUtc)) || new Date(payload.timestampUtc).toISOString() !== payload.timestampUtc) return false;
  if ((payload.eventType === "execution") !== (payload.execution.state !== "not-executed")) return false;
  if (payload.comparison && (payload.eventType !== "comparison" ||
      (payload.comparison.method === "eth_call") !== Boolean(payload.comparison.reference))) return false;
  if (!payload.candidate) return !payload.review && !payload.comparison;
  const { baseline, config, id, changes } = payload.candidate;
  return (!payload.review || payload.review.candidateId === id && payload.review.revision === payload.revision) &&
    isPolicyConfig(baseline) && isPolicyConfig(config) &&
    canonicalize(policyDeltas(baseline, config)) === canonicalize(changes);
}

function assertRecord(input: unknown): ConsultantRecord {
  if (!validRecord(input)) return reject("schema");
  if (!recordsAgree(input)) return reject("domain");
  return input;
}

export async function parseConsultantXml(xml: string): Promise<ParsedConsultantXml> {
  if (/\p{Cs}/u.test(xml)) reject("encoding");
  if (xml.length > XML_MAX_BYTES || encoder.encode(xml).length > XML_MAX_BYTES) reject("size");
  const root = document(xml);
  const { Payload, Integrity, ...other } = children(root);
  if (Object.keys(other).length) reject("schema");
  const fileSha256 = await sha256Text(xml);
  let semanticSha256: string | undefined;
  if (Integrity !== undefined) {
    if (typeof Integrity !== "object" || !("algorithm" in Integrity) || Object.keys(Integrity).length !== 2 ||
      Integrity.algorithm !== "JCS-SHA-256" || typeof Integrity.digest !== "string" || !validDigest.test(Integrity.digest)) reject("schema");
    semanticSha256 = (Integrity as { digest: string }).digest;
  }
  if (root.name === "LapLlaceAuditRecord") {
    const payload = assertRecord(Payload);
    if (!semanticSha256 || await sha256Text(canonicalConsultantPayload(payload)) !== semanticSha256) return reject("digest");
    return { kind: "record", payload, fileSha256, semanticSha256 };
  }
  if (root.name !== "LapLlacePolicyRequest" || !validRequest(Payload)) return reject("schema");
  if (!Payload.objective.trim() || !validParameters(Payload.parameters ?? [])) reject("domain");
  if (semanticSha256 && await sha256Text(canonicalConsultantPayload(Payload)) !== semanticSha256) reject("digest");
  return { kind: "request", payload: Payload, fileSha256, ...(semanticSha256 && { semanticSha256 }) };
}

const escaped: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\r": "&#13;" };
function element(name: string, value: Value, indent: string): string {
  if (typeof value === "string") {
    return indent + "<" + name + ">" + value.replace(/[&<>\r]/g, (char) => escaped[char]) + "</" + name + ">";
  }
  const list = Array.isArray(value);
  const entries: [string, Value][] = list ? value.map((item) => ["item", item]) : Object.entries(value);
  return indent + "<" + name + (list ? ' list="true"' : "") + ">\n" +
    entries.map(([key, entry]) => element(key, entry, indent + "  ")).join("\n") + "\n" + indent + "</" + name + ">";
}

export async function sealConsultantRecord(input: ConsultantRecord): Promise<SealedRecord> {
  const payload = assertRecord(structuredClone(input));
  return { payload, digest: await sha256Text(canonicalConsultantPayload(payload)) };
}

export function exportConsultantRecord({ payload, digest }: SealedRecord) {
  assertRecord(payload);
  if (!validDigest.test(digest)) reject("digest");
  return '<?xml version="1.0" encoding="UTF-8"?>\n<LapLlaceAuditRecord xmlns="' + CONSULTANT_NAMESPACE + '" schemaVersion="1">\n' +
    element("Payload", payload as unknown as Value, "  ") +
    "\n" + element("Integrity", { algorithm: "JCS-SHA-256", digest }, "  ") + "\n</LapLlaceAuditRecord>\n";
}

export function policyRequestExample(language: "pt-BR" | "en") {
  const payload: PolicyRequest = { schemaVersion: "1", language,
    objective: language === "en" ? "Set the EURf concentration limit to 10 percent." : "Defina o teto de concentração de EURf em 10%.",
    parameters: [{ field: "eur.capBps", unit: "bps", value: "1000" }] };
  return '<?xml version="1.0" encoding="UTF-8"?>\n<LapLlacePolicyRequest xmlns="' + CONSULTANT_NAMESPACE + '" schemaVersion="1">\n' +
    element("Payload", payload as unknown as Value, "  ") + "\n</LapLlacePolicyRequest>\n";
}

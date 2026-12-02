import { INTENT_MAX_BYTES, policyDeltas, type AuditReference, type ImportContext,
  type PolicyParameter } from "@lapllace/contracts-api/consultant-record";
import { ConsultantXmlError, sha256Text, type ParsedConsultantXml } from "@lapllace/contracts-api/consultant-xml";
import type { PolicyConfigJson } from "@lapllace/contracts-api";

function sameReference(from: AuditReference, current: AuditReference) {
  const same = (a?: string, b?: string) => a?.toLowerCase() === b?.toLowerCase();
  return from.chainId === current.chainId && from.origin === current.origin &&
    same(from.snapshot.manifestHash, current.snapshot.manifestHash) &&
    same(from.policyRef.configHash, current.policyRef.configHash) &&
    from.policyRef.activationEpoch === current.policyRef.activationEpoch &&
    (!from.market || same(from.market, current.market)) &&
    (!from.policyRegistry || same(from.policyRegistry, current.policyRegistry));
}

function describe(parameter: PolicyParameter) {
  const { field, unit, value } = parameter;
  if (unit === "boolean") {
    const [, from, to] = field.split(".");
    return (value === "true" ? "Autorize" : "Bloqueie") + " transferências da jurisdição " + from + " para a jurisdição " + to + ".";
  }
  const asset = field.startsWith("eur.") ? "EURf" : "USDf";
  const param = unit === "bps" ? "o limite de concentração de " : "a carência de ";
  return "Defina " + param + asset + " em " + value + " " + unit + ".";
}

export async function preparePolicyXmlImport(document: ParsedConsultantXml, current: AuditReference) {
  const from = document.payload.reference;
  const referenceStatus = from ? sameReference(from, current) ? "same" : "changed" : "unspecified";
  const parameters = document.kind === "request" ? document.payload.parameters ?? [] :
    (document.payload.candidate?.changes ?? []).map(({ field, unit, value }) => ({ field, unit, value }));
  if (!parameters.length && document.kind === "record") throw new ConsultantXmlError("domain");
  const text = document.kind === "request" ? [
    "Objetivo declarado: " + document.payload.objective,
    ...parameters.map(describe),
    ...(document.payload.context ? ["Contexto declarado (dados): " + document.payload.context] : []),
  ].join("\n") : parameters.map(describe).join("\n");
  if (new TextEncoder().encode(text).length > INTENT_MAX_BYTES) throw new ConsultantXmlError("size");
  const imported: ImportContext = {
    kind: document.kind, fileSha256: document.fileSha256, referenceStatus,
    ...(document.semanticSha256 && { semanticSha256: document.semanticSha256 }),
    ...(from && { declaredReference: from }),
    ...(document.kind === "record" && { recordId: document.payload.recordId }),
    ...(document.kind === "request" && document.payload.references?.length && {
      declaredReferences: await Promise.all(document.payload.references.map(async ({ id, locator }) =>
        ({ id, locatorSha256: await sha256Text(locator), status: "unverified" as const }))),
    }),
    inputs: parameters.map((parameter, i) => ({
      path: (document.kind === "request" ? "/Payload/parameters" : "/Payload/candidate/changes") +
        "/item[" + (i + 1) + "]/value",
      interpretation: "explicit-parameter", parameter,
    })),
  };
  return { text, parameters, imported };
}

export function verifyImportedChanges(parameters: readonly PolicyParameter[], baseline: PolicyConfigJson, candidate: PolicyConfigJson) {
  const changes = policyDeltas(baseline, candidate);
  return !parameters.length || changes.every((change) => parameters.some((parameter) =>
    change.field === parameter.field && change.unit === parameter.unit && change.value === parameter.value)) &&
    parameters.every(({ field, value }) => {
      if (field.startsWith("jurisdiction.")) {
        const [, from, to] = field.split(".");
        const bit = 1n << BigInt(4 * ("ABC".indexOf(from) + 1) + "ABC".indexOf(to) + 1);
        return String((BigInt(candidate.pairsMask) & bit) !== 0n) === value;
      }
      const [asset, key] = field.split(".") as ["eur" | "usd", "capBps" | "lockDurationSeconds"];
      return candidate[asset][key] === value;
    });
}

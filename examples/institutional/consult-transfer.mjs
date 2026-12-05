// Node.js 24. Run: node consult-transfer.mjs EURf blocked-jurisdiction
// Or import consultTransfer({ asset, recipientRole }) for a structured result.
import { pathToFileURL } from "node:url";

const production = "https://glinalab-hackaton-production.up.railway.app";
const assets = ["EURf", "USDf"];
const roles = ["approved", "not-approved", "blocked-jurisdiction", "concentration-target"];
const reasonCodes = [
  "ORIGIN_NOT_APPROVED",
  "RECIPIENT_NOT_APPROVED",
  "APPROVAL_EXPIRED",
  "WALLET_SUSPENDED_OR_UNLINKED",
  "JURISDICTION_BLOCKED",
  "LOCKUP_ACTIVE",
  "CONCENTRATION_LIMIT",
];
const decimal = (value) => typeof value === "string" && /^(0|[1-9][0-9]{0,77})$/.test(value);
const hash = (value) => typeof value === "string" && /^0x(?!0{64}$)[0-9a-f]{64}$/i.test(value);

function consultationUrl(origin, asset, recipientRole) {
  if (!assets.includes(asset) || !roles.includes(recipientRole)) {
    throw new TypeError("Select EURf/USDf and a supported demo recipient role.");
  }
  const base = new URL(origin);
  const loopback = ["http:", "https:"].includes(base.protocol) && ["127.0.0.1", "[::1]"].includes(base.hostname);
  if (base.username || base.password || base.pathname !== "/" || base.search || base.hash ||
      (base.origin !== production && !loopback)) {
    throw new TypeError("Use the production HTTPS origin or a loopback test origin.");
  }
  const url = new URL("/api/public/transfer", base.origin);
  url.search = new URLSearchParams({ asset, recipientRole }).toString();
  return url;
}

function observationBody(data, asset, recipientRole) {
  if (data?.schemaVersion !== "1" || data.action !== "TRANSFER" || data.mode !== "public-read" ||
      data.origin !== "eth_call" || data.chainId !== "11155111" || data.asset !== asset ||
      data.recipientRole !== recipientRole || data.amountAtoms !== "30000000" || !decimal(data.supplyAtoms)) return null;

  const { snapshot, policyRef, materialResult, administrativeResult } = data;
  if (!decimal(snapshot?.blockNumber) || !decimal(snapshot?.blockTimestamp) ||
      !hash(snapshot?.blockHash) || !hash(snapshot?.manifestHash) ||
      !hash(policyRef?.configHash) || !decimal(policyRef?.activationEpoch) ||
      typeof materialResult?.allowed !== "boolean" || !decimal(materialResult.failureMask) ||
      !decimal(materialResult.availableAt) || !decimal(materialResult.maxIncomingAtoms) ||
      !Array.isArray(materialResult.reasons) || typeof administrativeResult?.allowed !== "boolean") return null;

  const { allowed, failureMask, primaryReason, availableAt, maxIncomingAtoms, reasons } = materialResult;
  const mask = BigInt(failureMask);
  const expectedReasons = reasonCodes.filter((_, index) => (mask & (1n << BigInt(index))) !== 0n);
  const { allowed: executionAllowed, code } = administrativeResult;
  if (mask > 127n || allowed !== (mask === 0n) ||
      (allowed ? primaryReason !== null : !expectedReasons.includes(primaryReason)) ||
      reasons.length !== expectedReasons.length || !expectedReasons.every((reason) => reasons.includes(reason)) ||
      (allowed ? (executionAllowed ? code !== null : code !== "BALANCE_TOO_LOW") :
        executionAllowed || code !== "TRANSFER_RESTRICTED")) return null;

  return {
    schemaVersion: data.schemaVersion, action: data.action, mode: data.mode, origin: data.origin, chainId: data.chainId,
    asset, recipientRole, amountAtoms: data.amountAtoms, decimals: 6, supplyAtoms: data.supplyAtoms,
    snapshot: {
      blockNumber: snapshot.blockNumber, blockTimestamp: snapshot.blockTimestamp,
      blockHash: snapshot.blockHash, manifestHash: snapshot.manifestHash,
    },
    policyRef: { configHash: policyRef.configHash, activationEpoch: policyRef.activationEpoch },
    materialResult: { allowed, failureMask, primaryReason, reasons, availableAt, maxIncomingAtoms },
    administrativeResult: { allowed: executionAllowed, code },
    verdict: !allowed ? "blocked" : executionAllowed ? "allowed" : "execution-blocked",
  };
}

export async function consultTransfer({ asset = "EURf", recipientRole = "blocked-jurisdiction", origin = production } = {}) {
  const url = consultationUrl(origin, asset, recipientRole);
  let httpStatus;
  const source = { endpoint: url.href };
  const signal = AbortSignal.timeout(8_000);
  try {
    const response = await fetch(url, {
      method: "GET", headers: { accept: "application/json" }, redirect: "error", credentials: "omit", signal,
    });
    httpStatus = response.status;
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return httpStatus === 503
        ? { kind: "unavailable", httpStatus, source }
        : { kind: "http-error", httpStatus, source };
    }

    const data = await response.json().catch((error) => {
      if (signal.aborted) throw error;
      return null;
    });
    const observation = response.status === 200 && observationBody(data, asset, recipientRole);
    return observation
      ? { kind: "observation", httpStatus, source, ...observation }
      : { kind: "invalid-response", httpStatus, source };
  } catch {
    return { kind: signal.aborted ? "timeout" : "transport-error", httpStatus: httpStatus ?? null, source };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , asset, recipientRole, ...extra] = process.argv;
  try {
    if (extra.length) throw new TypeError("Usage: node consult-transfer.mjs [asset] [recipientRole]");
    const result = await consultTransfer({ asset, recipientRole });
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    if (result.kind !== "observation") process.exitCode = 2;
  } catch (error) {
    process.stderr.write(JSON.stringify({ kind: "invalid-input", message: error.message }) + "\n");
    process.exitCode = 1;
  }
}

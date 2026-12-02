import { createHash } from "node:crypto";
import { custom, http } from "viem";
import { withSepoliaReadFallback } from "./sepolia-read-fallback.ts";
import { readOperatorFile } from "./operator-file.ts";
import { parseG1Json } from "./verify-g1-manifest.ts";

const fileLimit = 1024 * 1024;

function fields(value: unknown, keys: readonly string[]) {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || !keys.every((key) => Object.hasOwn(value, key))) {
    throw new Error("Invalid G1 host configuration fields");
  }
  return value as Record<string, unknown>;
}

function uint256(value: unknown) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,77})$/.test(value)) throw new Error("Invalid G1 limit");
  const number = BigInt(value);
  if (number >= 1n << 256n) throw new Error("Invalid G1 limit");
  return number;
}

export function readConfiguration(path: string, expectedConfigSha256?: string) {
  const bytes = readOperatorFile(path, 16384, { privateFile: expectedConfigSha256 !== undefined });
  if (expectedConfigSha256 !== undefined && createHash("sha256").update(bytes).digest("hex") !== expectedConfigSha256) {
    throw new Error("Host configuration digest mismatch");
  }
  const config = fields(parseG1Json(bytes), [
    "schemaVersion", "catalogPath", "manifestPath", "manifestSha256", "volumeId", "limits",
  ]);
  const { catalogPath, manifestPath, manifestSha256, volumeId } = config;
  if (config.schemaVersion !== "1" || typeof catalogPath !== "string" || typeof manifestPath !== "string" ||
      typeof manifestSha256 !== "string" || !/^[a-fA-F0-9]{64}$/.test(manifestSha256) ||
      typeof volumeId !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(volumeId)) throw new Error("Invalid G1 host configuration");

  const input = fields(config.limits, [
    "maxGas", "maxFeePerGas", "maxPriorityFeePerGas", "maxCostWei", "maxAmountAtoms", "maxActions", "windowMs",
  ]);
  const fees = {
    maxGas: uint256(input.maxGas), maxFeePerGas: uint256(input.maxFeePerGas),
    maxPriorityFeePerGas: uint256(input.maxPriorityFeePerGas), maxCostWei: uint256(input.maxCostWei),
  };
  const maxAmountAtoms = uint256(input.maxAmountAtoms);
  const { maxActions, windowMs } = input;
  if (fees.maxGas === 0n || fees.maxFeePerGas === 0n || fees.maxCostWei === 0n || maxAmountAtoms === 0n ||
      fees.maxPriorityFeePerGas > fees.maxFeePerGas || typeof maxActions !== "number" ||
      !Number.isSafeInteger(maxActions) || maxActions <= 0 || typeof windowMs !== "number" ||
      !Number.isSafeInteger(windowMs) || windowMs <= 0) throw new Error("Invalid G1 host limits");

  return {
    volumeId, expectedSha256: manifestSha256, fees, maxAmountAtoms, maxActions, windowMs,
    manifestBytes: readOperatorFile(manifestPath, fileLimit), privateCatalog: parseG1Json(readOperatorFile(catalogPath, fileLimit)),
  };
}

function httpsTransport(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new Error("Invalid G1 RPC transport");
  return http(url.href, { retryCount: 0, timeout: 5000, fetchOptions: { redirect: "error" } });
}

export function rpcTransport(value: string, fallbackUrl?: string) {
  const primary = httpsTransport(value);
  if (!fallbackUrl || fallbackUrl === value) return primary;
  const fallback = httpsTransport(fallbackUrl);
  return (config: Parameters<typeof primary>[0]) => custom({
    request: withSepoliaReadFallback(primary(config).request, fallback(config).request),
  }, { retryCount: 0 })(config);
}

import { createHash } from "node:crypto";
import type { Hex } from "viem";
import type { SepoliaMarketBinding } from "../../../chain/src/market-local.ts";
import { readOperatorFile } from "../session/operator-file.ts";
import { normalizeScenarioAddress } from "../session/real-pool.ts";
import { parseG1Json } from "../session/verify-g1-manifest.ts";

export function exactRecord(value: unknown, keys: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || !keys.every((key) => Object.hasOwn(value, key))) {
    throw new Error("Invalid Market configuration");
  }
  return value as Record<string, unknown>;
}

function hash(value: unknown): Hex {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(value) || /^0x0+$/.test(value)) throw new Error("Invalid hash");
  return `0x${value.slice(2).toLowerCase()}`;
}

function target(value: unknown) {
  const input = exactRecord(value, ["address", "codeHash"]);
  return { address: normalizeScenarioAddress(input.address), codeHash: hash(input.codeHash) };
}

export function readMarketLensBinding(path: string, expectedSha256: string, binding: SepoliaMarketBinding) {
  const bytes = readOperatorFile(path, 2048);
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== expectedSha256.toLowerCase()) throw new Error("Lens configuration digest mismatch");
  const input = exactRecord(parseG1Json(bytes), ["schemaVersion", "chainId", "marketManifestHash", "market", "lens"]);
  if (input.schemaVersion !== "1" || input.chainId !== binding.chainId ||
      hash(input.marketManifestHash) !== binding.manifestHash || normalizeScenarioAddress(input.market) !== binding.market.address) {
    throw new Error("Lens configuration does not match Market");
  }
  const lens = target(input.lens);
  if ([binding.market, binding.policyRegistry, binding.eligibilityRegistry, ...Object.values(binding.tokens)]
    .some(({ address }) => lens.address === address)) throw new Error("Lens overlaps a Market target");
  return lens;
}

export function marketPositiveInteger(value: unknown, max = (1n << 256n) - 1n) {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,77}$/.test(value)) throw new Error("Invalid Market limit");
  const parsed = BigInt(value);
  if (parsed > max) throw new Error("Market limit too large");
  return parsed;
}

export function parseMarketManifest(bytes: Uint8Array, expectedSha256: string): SepoliaMarketBinding {
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== expectedSha256.toLowerCase()) throw new Error("Market manifest digest mismatch");
  const input = exactRecord(parseG1Json(bytes), [
    "schemaVersion", "chainId", "instanceId", "blockNumber", "blockHash", "targets", "actors", "treasury", "controllers", "groups", "expectedPolicy",
  ]);
  const { instanceId } = input;
  if (input.schemaVersion !== "1" || input.chainId !== "11155111" ||
      typeof instanceId !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(instanceId)) throw new Error("Invalid Market instance");
  const targets = exactRecord(input.targets, ["Market", "EURf", "USDf", "eligibilityRegistry", "policyRegistry"]);
  const actors = exactRecord(input.actors, ["seller", "buyer"]);
  const groups = exactRecord(input.groups, ["seller", "buyer", "treasury"]);
  const controllers = exactRecord(input.controllers, ["administrator", "proposer"]);
  const policy = exactRecord(input.expectedPolicy, ["configHash", "activationEpoch"]);
  const binding: SepoliaMarketBinding = {
    instanceId, chainId: "11155111", manifestHash: `0x${digest}`,
    deploymentBlock: marketPositiveInteger(input.blockNumber, (1n << 64n) - 2n), deploymentBlockHash: hash(input.blockHash),
    market: target(targets.Market), policyRegistry: target(targets.policyRegistry), eligibilityRegistry: target(targets.eligibilityRegistry),
    tokens: { EURf: target(targets.EURf), USDf: target(targets.USDf) },
    actors: { seller: normalizeScenarioAddress(actors.seller), buyer: normalizeScenarioAddress(actors.buyer) },
    treasury: normalizeScenarioAddress(input.treasury),
    controllers: { administrator: normalizeScenarioAddress(controllers.administrator), proposer: normalizeScenarioAddress(controllers.proposer) },
    groups: { seller: hash(groups.seller), buyer: hash(groups.buyer), treasury: hash(groups.treasury) },
    expectedPolicy: {
      configHash: hash(policy.configHash), activationEpoch: String(marketPositiveInteger(policy.activationEpoch, (1n << 64n) - 1n)),
    },
  };
  const resources = [
    ...Object.values(binding.actors), binding.treasury, binding.market.address, binding.tokens.EURf.address,
    binding.tokens.USDf.address, binding.policyRegistry.address, binding.eligibilityRegistry.address,
  ];
  if (new Set(resources).size !== resources.length || Object.values(binding.controllers).some((address) => resources.includes(address)) ||
      new Set(Object.values(binding.groups)).size !== 3) throw new Error("Market roles overlap");
  return binding;
}

import { createHash } from "node:crypto";
import { versions } from "node:process";
import { TextDecoder } from "node:util";
import { ASSETS, ATOM_SCALE, RECIPIENT_ROLES, SCHEMA_VERSION, SEPOLIA_CHAIN_ID, TOKEN_DECIMALS } from "@lapllace/contracts-api";
import type { Address, Asset, Hash32, RecipientRole } from "@lapllace/contracts-api";
import { BaseError, BlockNotFoundError, createPublicClient, keccak256 } from "viem";
import type { Transport } from "viem";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "../../../chain/src/abi/transfer.ts";
import type { createPreflightPost } from "../transfer/preflight-post.ts";
import { normalizeScenarioAddress } from "./real-pool.ts";
import type { validateRealPoolCatalog } from "./real-pool.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("G1 manifest verification is server-only");

const roles = [...ASSETS, "eligibilityRegistry", "policyRegistry"] as const;
const maxUint64 = (1n << 64n) - 1n;
const g1Supply = 1_000n * ATOM_SCALE;

type Catalog = ReturnType<typeof validateRealPoolCatalog>;
type CatalogInstance = Catalog["readyInstances"][number];
type VerifiedManifest = NonNullable<Parameters<typeof createPreflightPost>[0]>["verifiedManifest"];
type Targets = VerifiedManifest["instances"][number]["targets"];
type ManifestInstance = { instanceId: string; targets: Targets };
type FailureCode =
  | "DIGEST_MISMATCH" | "INVALID_MANIFEST" | "CATALOG_MISMATCH"
  | "WRONG_CHAIN" | "SNAPSHOT_UNAVAILABLE" | "RPC_UNAVAILABLE" | "SEED_MISMATCH";

const failure = (code: FailureCode) => ({ ok: false as const, code });
const sameHex = (actual: string, expected: string) => actual.toLowerCase() === expected.toLowerCase();

function strictFields(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== keys.length || !keys.every((key) => Object.hasOwn(input, key))) {
    throw new Error("Invalid G1 manifest fields");
  }
  return input as Record<string, unknown>;
}

// JSON.parse validates the grammar first. This pass rejects repeated object
// keys (also escaped spellings) instead of accepting the last value silently.
function rejectDuplicateKeys(json: string) {
  const objects: (Set<string> | null)[] = [];
  const colon = /\s*:/y;
  for (const match of json.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\]]/g)) {
    const [token] = match;
    if (token === "{") objects.push(new Set());
    else if (token === "[") objects.push(null);
    else if (token === "}" || token === "]") objects.pop();
    else {
      colon.lastIndex = match.index + token.length;
      const current = objects.at(-1);
      if (current && colon.test(json)) {
        const key = JSON.parse(token) as string;
        if (current.has(key)) throw new Error("Duplicate G1 manifest field");
        current.add(key);
      }
    }
  }
}

function hash32(input: unknown): Hash32 {
  if (typeof input !== "string" || !/^0x(?!0{64}$)[0-9a-fA-F]{64}$/.test(input)) {
    throw new Error("Invalid G1 manifest hash");
  }
  return ("0x" + input.slice(2).toLowerCase()) as Hash32;
}

export function parseG1Json(bytes: Uint8Array): unknown {
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const value: unknown = JSON.parse(text);
  rejectDuplicateKeys(text);
  return value;
}

function parseManifest(bytes: Uint8Array) {
  const manifest = strictFields(parseG1Json(bytes), ["schemaVersion", "chainId", "blockNumber", "blockHash", "instances"]);
  if (manifest.schemaVersion !== SCHEMA_VERSION || manifest.chainId !== SEPOLIA_CHAIN_ID ||
      typeof manifest.blockNumber !== "string" || !/^(0|[1-9][0-9]{0,19})$/.test(manifest.blockNumber) ||
      !Array.isArray(manifest.instances) || !manifest.instances.length) throw new Error("Invalid G1 manifest");
  const blockNumber = BigInt(manifest.blockNumber);
  if (blockNumber >= maxUint64) throw new Error("G1 manifest block has no valid successor height");

  const ids = new Set<string>();
  const instances: ManifestInstance[] = manifest.instances.map((input: unknown) => {
    const { instanceId, targets } = strictFields(input, ["instanceId", "targets"]);
    if (typeof instanceId !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(instanceId) || ids.has(instanceId)) {
      throw new Error("Invalid or repeated G1 manifest instance");
    }
    ids.add(instanceId);
    const targetValues = strictFields(targets, roles);
    const parsedTargets = Object.fromEntries(roles.map((role) => {
      const { address, codeHash } = strictFields(targetValues[role], ["address", "codeHash"]);
      return [role, Object.freeze({ address: normalizeScenarioAddress(address), codeHash: hash32(codeHash) })];
    })) as Targets;
    return { instanceId, targets: Object.freeze(parsedTargets) };
  });
  return { blockNumber, blockHash: hash32(manifest.blockHash), instances };
}

async function verifySeed(
  client: ReturnType<typeof createPublicClient>,
  targets: Targets,
  instance: CatalogInstance,
  at: { blockHash: Hash32; requireCanonical: true },
) {
  const codeMatches = await Promise.all(roles.map(async (role) => {
    const { address, codeHash } = targets[role];
    const code = await client.getCode({ address, ...at });
    return Boolean(code && sameHex(keccak256(code), codeHash));
  }));
  if (!codeMatches.every(Boolean)) return false;

  const eligibility = { address: targets.eligibilityRegistry.address, abi: eligibilityRegistryAbi, ...at };
  const policy = { address: targets.policyRegistry.address, abi: policyRegistryAbi, ...at };
  const accounts = [instance.accounts.sender, ...RECIPIENT_ROLES.map((role) => instance.accounts.recipients[role])];
  async function tokenMatches(asset: Asset) {
    const token = { address: targets[asset].address, abi: restrictedCurrencyAbi, ...at };
    const [currency, symbol, decimals, fixedSupply, totalSupply, eligibilityAddress, policyAddress] = await Promise.all([
      client.readContract({ ...token, functionName: "asset" }),
      client.readContract({ ...token, functionName: "symbol" }),
      client.readContract({ ...token, functionName: "decimals" }),
      client.readContract({ ...token, functionName: "fixedSupply" }),
      client.readContract({ ...token, functionName: "totalSupply" }),
      client.readContract({ ...token, functionName: "eligibilityRegistry" }),
      client.readContract({ ...token, functionName: "policyRegistry" }),
    ]);
    return currency === (asset === "EURf" ? 0 : 1) && symbol === asset && decimals === Number(TOKEN_DECIMALS) &&
      fixedSupply === g1Supply && totalSupply === fixedSupply && sameHex(eligibilityAddress, eligibility.address) &&
      sameHex(policyAddress, policy.address);
  }

  const [administrator, proposer, active, tokens, wallets] = await Promise.all([
    client.readContract({ ...eligibility, functionName: "administrator" }),
    client.readContract({ ...policy, functionName: "proposer" }),
    client.readContract({ ...policy, functionName: "activePolicy" }),
    Promise.all(ASSETS.map(tokenMatches)),
    Promise.all(accounts.map(async ({ address, groupId }) => {
      const wallet = await client.readContract({ ...eligibility, functionName: "walletState", args: [address] });
      return wallet.epoch > 0n && sameHex(wallet.groupId, groupId);
    })),
  ]);
  return sameHex(administrator, instance.controllers.eligibilityAdministrator) &&
    sameHex(proposer, instance.controllers.policyProposer) &&
    sameHex(active.configHash, instance.expectedPolicy.configHash) &&
    String(active.activationEpoch) === instance.expectedPolicy.activationEpoch &&
    tokens.every(Boolean) && wallets.every(Boolean);
}

/** Bootstrap only. The operator supplies the digest after S02 checks seed receipts and balances. */
export async function verifyG1Manifest(
  catalog: Catalog,
  manifestBytes: Uint8Array,
  expectedSha256: string,
  transport: Transport,
) {
  const bytes = Uint8Array.from(manifestBytes);
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (!/^(?:0x)?[0-9a-fA-F]{64}$/.test(expectedSha256) ||
      expectedSha256.replace(/^0x/, "").toLowerCase() !== digest) return failure("DIGEST_MISMATCH");

  let manifest: ReturnType<typeof parseManifest>;
  try {
    manifest = parseManifest(bytes);
  } catch {
    return failure("INVALID_MANIFEST");
  }

  if (catalog.chainId !== SEPOLIA_CHAIN_ID) return failure("CATALOG_MISMATCH");
  const byId = new Map(catalog.readyInstances.map((instance) => [instance.instanceId, instance]));
  const prepared = manifest.instances.map(({ instanceId, targets }) => ({ instanceId, targets, instance: byId.get(instanceId) }));
  const verified: VerifiedManifest["instances"][number][] = [];
  for (const { instanceId, targets, instance } of prepared) {
    if (!instance || instance.scenario !== "transfer" || instance.status !== "ready" ||
        roles.some((role) => targets[role].address !== instance.contracts[role])) return failure("CATALOG_MISMATCH");
    const recipients = Object.fromEntries(RECIPIENT_ROLES.map((role) => [
      role, instance.accounts.recipients[role].address,
    ])) as Record<RecipientRole, Address>;
    verified.push(Object.freeze({ instanceId, targets, sender: instance.accounts.sender.address, recipients: Object.freeze(recipients) }));
  }

  const { blockNumber, blockHash } = manifest;
  try {
    const client = createPublicClient({ transport, cacheTime: 0, ccipRead: false });
    if (await client.getChainId() !== Number(SEPOLIA_CHAIN_ID)) return failure("WRONG_CHAIN");
    const block = await client.getBlock({ blockNumber });
    if (block.number !== blockNumber || !block.hash || !sameHex(block.hash, blockHash) || typeof block.timestamp !== "bigint") {
      return failure("SNAPSHOT_UNAVAILABLE");
    }
    const child = await client.getBlock({ blockNumber: blockNumber + 1n });
    if (child.number !== blockNumber + 1n || !child.hash || sameHex(child.hash, blockHash) || !sameHex(child.parentHash, blockHash)) {
      return failure("SNAPSHOT_UNAVAILABLE");
    }

    const at = { blockHash, requireCanonical: true } as const;
    for (const { targets, instance } of prepared) {
      if (!instance || !await verifySeed(client, targets, instance, at)) return failure("SEED_MISMATCH");
    }
    const canonical = await client.getBlock({ blockNumber });
    if (canonical.number !== blockNumber || !canonical.hash || !sameHex(canonical.hash, blockHash) ||
        canonical.timestamp !== block.timestamp) return failure("SNAPSHOT_UNAVAILABLE");
  } catch (error) {
    const missingBlock = error instanceof BaseError && error.walk((cause) => cause instanceof BlockNotFoundError);
    return failure(missingBlock ? "SNAPSHOT_UNAVAILABLE" : "RPC_UNAVAILABLE");
  }

  const verifiedManifest: VerifiedManifest = Object.freeze({
    chainId: SEPOLIA_CHAIN_ID,
    manifestHash: ("0x" + digest) as Hash32,
    instances: Object.freeze(verified),
  });
  return { ok: true as const, verifiedManifest };
}

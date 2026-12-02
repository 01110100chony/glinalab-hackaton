import { ASSETS, RECIPIENT_ROLES } from "@lapllace/contracts-api";
import type { Asset, RecipientRole } from "@lapllace/contracts-api";
import type { Transport } from "viem";
import { createTransferPreflight } from "../../../chain/src/transfer-preflight.ts";
import { transferObservation } from "../transfer/preflight-post.ts";
import { readConfiguration, rpcTransport } from "./g1-configuration.ts";
import { validateRealPoolCatalog } from "./real-pool.ts";
import { verifyG1Manifest } from "./verify-g1-manifest.ts";

type Source = {
  manifestBytes: Uint8Array;
  privateCatalog: unknown;
  expectedSha256: string;
  transport: Transport;
  instanceId: string;
};

async function openReference(load: () => Source) {
  const { manifestBytes, privateCatalog, expectedSha256, transport, instanceId } = load();
  const catalog = validateRealPoolCatalog(privateCatalog);
  const verified = await verifyG1Manifest(catalog, manifestBytes, expectedSha256, transport);
  if (!verified.ok) throw new Error("Reference manifest unavailable");
  const { manifestHash, instances } = verified.verifiedManifest;
  const reference = instances.find((instance) => instance.instanceId === instanceId);
  const instance = catalog.readyInstances.find((entry) => entry.instanceId === instanceId);
  if (!reference || !instance) throw new Error("Reference instance unavailable");
  return { accounts: instance.accounts,
    read: createTransferPreflight(transport, { kind: "sepolia", authorized: true }, { ...reference, manifestHash }) };
}

// The eight fixed queries share bounded RPC work across visitors. Each answer
// identifies its own canonical snapshot and has no lease or execution capability.
export function createPublicConsultation(load: () => Source) {
  let reference: ReturnType<typeof openReference> | undefined;
  let retryAfter = 0;
  const cache = new Map<string, { expires: number; value: Promise<Awaited<ReturnType<typeof query>>> }>();
  async function query(asset: Asset, recipientRole: RecipientRole) {
    try {
      if (Date.now() < retryAfter) return null;
      reference ??= openReference(load).catch((error: unknown) => {
        reference = undefined;
        retryAfter = Date.now() + 15_000;
        throw error;
      });
      const { read, accounts } = await reference;
      const result = await read({ action: "TRANSFER", args: { asset, recipientRole, amountAtoms: "30000000" } });
      if (!result.ok || result.sender.groupId.toLowerCase() !== accounts.sender.groupId ||
        result.recipient.groupId.toLowerCase() !== accounts.recipients[recipientRole].groupId) return null;
      const observation = transferObservation(result);
      return observation ? { mode: "public-read" as const, ...observation } : null;
    } catch {
      return null;
    }
  }
  return async (request: Request) => {
    const params = new URL(request.url).searchParams;
    const asset = ASSETS.find((value) => value === params.get("asset"));
    const role = RECIPIENT_ROLES.find((value) => value === params.get("recipientRole"));
    const headers = { "Cache-Control": "no-store" };
    if (!asset || !role || params.size !== 2) return Response.json({ code: "INVALID_INPUT" }, { status: 400, headers });
    const key = asset + "/" + role;
    let entry = cache.get(key);
    if (!entry || entry.expires <= Date.now()) {
      const value = query(asset, role);
      const next = { expires: Infinity, value };
      cache.set(key, next);
      void value.then(() => { next.expires = Date.now() + 15_000; });
      entry = next;
    }
    const result = await entry.value;
    return result ? Response.json(result, { headers }) :
      Response.json({ code: "SNAPSHOT_UNAVAILABLE" }, { status: 503, headers });
  };
}

export const publicConsultation = createPublicConsultation(() => {
  const instanceId = process.env.LAPLACE_G1_PUBLIC_REFERENCE;
  if (!instanceId) throw new Error("Public reference disabled");
  return {
    ...readConfiguration(process.env.LAPLACE_G1_CONFIG_PATH ?? ""),
    transport: rpcTransport(process.env.LAPLACE_G1_RPC_URL ?? "", process.env.LAPLACE_SEPOLIA_READ_FALLBACK_URL),
    instanceId,
  };
});

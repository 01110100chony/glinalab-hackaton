import { createPublicClient } from "viem";
import type { Address, Hash, Transport } from "viem";
import { rpcTransport } from "../session/g1-configuration.ts";
import { createReserveMonitor } from "./pilot.ts";
import { createViemReserveReader } from "./pilot-reader.ts";

type Environment = Readonly<Record<string, string | undefined>>;
const headers = { "Cache-Control": "no-store" };

export function createReservePilotGet(env: Environment = process.env, testTransport?: Transport) {
  const monitor = (() => {
    const chain = env.LAPLACE_RESERVE_PILOT_CHAIN_ID;
    const target = env.LAPLACE_RESERVE_PILOT_ADDRESS;
    const codeHash = env.LAPLACE_RESERVE_PILOT_RUNTIME_HASH;
    const custodian = env.LAPLACE_RESERVE_PILOT_CUSTODIAN;
    const minter = env.LAPLACE_RESERVE_PILOT_MINTER;
    if ((chain !== "31337" && chain !== "11155111") || !target || !custodian || !minter ||
        !codeHash || !/^0x(?!0{64}$)[0-9a-f]{64}$/i.test(codeHash)) return null;
    try {
      const transport = rpcTransport(env.LAPLACE_RESERVE_PILOT_RPC_URL ?? "");
      const client = createPublicClient({ transport: testTransport ?? transport, cacheTime: 0, ccipRead: false });
      return createReserveMonitor({ chainId: Number(chain), target: target as Address, custodian: custodian as Address, minter: minter as Address },
        createViemReserveReader(client, codeHash as Hash));
    } catch {
      return null;
    }
  })();

  return async (request: Request) => {
    if (new URL(request.url).search) return Response.json({ code: "INVALID_INPUT" }, { status: 400, headers });
    if (monitor) {
      try {
        const snapshot = await monitor.snapshot();
        return Response.json(snapshot, { headers });
      } catch {
        // Keep transport and binding diagnostics on the operator side.
      }
    }
    return Response.json({ code: "SNAPSHOT_UNAVAILABLE" }, { status: 503, headers });
  };
}

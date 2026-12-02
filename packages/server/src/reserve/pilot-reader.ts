import { versions } from "node:process";
import { keccak256 } from "viem";
import type { Hash, PublicClient } from "viem";
import { backedPilotTokenAbi } from "../../../chain/src/abi/backed-pilot.ts";
import type { ReserveReader } from "./pilot.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Reserve pilot reader is server-only");

/** The host supplies the approved runtime hash. All calls in a
 * projection use the same EIP-1898 reference, with no fallback to latest. */
export function createViemReserveReader(client: PublicClient, codeHash: Hash): ReserveReader {
  const unavailable = () => new Error("Reserve pilot contract unavailable");
  const block = async (number?: bigint) => {
    const { number: height, hash, timestamp } = await client.getBlock(number === undefined ? { blockTag: "latest" } : { blockNumber: number });
    if (height === null || hash === null) throw unavailable();
    return { number: height, hash, timestamp };
  };
  return {
    getChainId: () => client.getChainId(),
    head: () => block(),
    atNumber: block,
    async read(address, pinned) {
      const contract = { address, abi: backedPilotTokenAbi, ...pinned };
      const [code, attestation, totalSupply, mintPaused, custodian, minter] = await Promise.all([
        client.getCode({ address, ...pinned }),
        client.readContract({ ...contract, functionName: "attestation" }),
        client.readContract({ ...contract, functionName: "totalSupply" }),
        client.readContract({ ...contract, functionName: "mintPaused" }),
        client.readContract({ ...contract, functionName: "custodian" }),
        client.readContract({ ...contract, functionName: "minter" }),
      ]);
      if (!code || keccak256(code).toLowerCase() !== codeHash.toLowerCase()) throw unavailable();
      const [coverageAtoms, observedAt, validUntil, nonce] = attestation;
      if (nonce === 0n && (coverageAtoms !== 0n || observedAt !== 0n || validUntil !== 0n)) throw unavailable();
      return { attestation: nonce === 0n ? null : { coverageAtoms, observedAt, validUntil, nonce }, totalSupply, mintPaused, custodian, minter };
    },
  };
}

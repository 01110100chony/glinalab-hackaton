import { versions } from "node:process";
import type { Address, Hash } from "viem";

if (!versions.node || typeof window !== "undefined") throw new Error("Reserve pilot is server-only");

export type ReserveAttestation = Readonly<{
  coverageAtoms: bigint; observedAt: bigint; validUntil: bigint; nonce: bigint;
}>;
type Block = Readonly<{ number: bigint; hash: Hash; timestamp: bigint }>;
type PinnedBlock = Readonly<{ blockHash: Hash; requireCanonical: true }>;
type ReserveState = Readonly<{
  attestation: ReserveAttestation | null;
  totalSupply: bigint;
  mintPaused: boolean;
  custodian: Address;
  minter: Address;
}>;

/** Controller-owned read adapter. Map the absent attestation to null at the ABI boundary. */
export type ReserveReader = Readonly<{
  getChainId(): Promise<number>;
  head(): Promise<Block>;
  atNumber(number: bigint): Promise<Block>;
  read(target: Address, block: PinnedBlock): Promise<ReserveState>;
}>;
type Binding = Readonly<{ chainId: number; target: Address; custodian: Address; minter: Address }>;

const same = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
const isAddress = (address: string) => /^0x(?!0{40}$)[0-9a-f]{40}$/i.test(address);
const isHash = (hash: string) => /^0x(?!0{64}$)[0-9a-f]{64}$/i.test(hash);
const uint = (value: bigint, bits: bigint) => value >= 0n && value < 1n << bits;
const invalid = () => new Error("Reserve pilot snapshot or proposal unavailable");

function validAttestation(value: ReserveAttestation) {
  return uint(value.coverageAtoms, 256n) && uint(value.nonce, 64n) && value.nonce > 0n &&
    uint(value.observedAt, 64n) && value.observedAt > 0n && uint(value.validUntil, 64n) && value.observedAt < value.validUntil;
}

function project(attestation: ReserveAttestation | null, totalSupply: bigint, timestamp: bigint, mintPaused: boolean) {
  const coverageAtoms = attestation?.coverageAtoms ?? null;
  const headroomAtoms = coverageAtoms !== null && coverageAtoms > totalSupply ? coverageAtoms - totalSupply : 0n;
  const automaticGuard = !attestation ? "MISSING" : timestamp >= attestation.validUntil ? "EXPIRED" :
    attestation.coverageAtoms < totalSupply ? "INSUFFICIENT" : "CLEAR";
  return {
    attestation: attestation && {
      coverageAtoms: String(attestation.coverageAtoms), observedAt: String(attestation.observedAt),
      validUntil: String(attestation.validUntil), nonce: String(attestation.nonce),
    },
    totalSupplyAtoms: String(totalSupply), coverageAtoms: coverageAtoms === null ? null : String(coverageAtoms),
    headroomAtoms: String(headroomAtoms), mintCapacityAtoms: String(!mintPaused && automaticGuard === "CLEAR" ? headroomAtoms : 0n),
    manualPause: mintPaused, automaticGuard,
  };
}

export function createReserveMonitor(input: Binding, reader: ReserveReader) {
  const binding = Object.freeze({ ...input });
  if (!Number.isSafeInteger(binding.chainId) || binding.chainId <= 0 ||
      ![binding.target, binding.custodian, binding.minter].every(isAddress) ||
      new Set([binding.target, binding.custodian, binding.minter].map((address) => address.toLowerCase())).size !== 3) throw invalid();

  async function observe() {
    if (await reader.getChainId() !== binding.chainId) throw invalid();
    const head = await reader.head();
    if (!isHash(head.hash) || !uint(head.number, 64n) || !uint(head.timestamp, 64n)) throw invalid();
    const state = await reader.read(binding.target, { blockHash: head.hash, requireCanonical: true });
    const canonical = await reader.atNumber(head.number);
    if (canonical.number !== head.number || !same(canonical.hash, head.hash) || canonical.timestamp !== head.timestamp ||
        !same(binding.custodian, state.custodian) || !same(binding.minter, state.minter) || !uint(state.totalSupply, 256n) ||
        state.attestation && (!validAttestation(state.attestation) || state.attestation.observedAt > head.timestamp)) throw invalid();
    return { head, state };
  }

  return {
    binding,
    observe,
    async snapshot() {
      const { head, state } = await observe();
      return {
        origin: "eth_call" as const, chainId: String(binding.chainId), target: binding.target,
        snapshot: { blockNumber: String(head.number), blockHash: head.hash, blockTimestamp: String(head.timestamp) },
        custodian: state.custodian, minter: state.minter,
        ...project(state.attestation, state.totalSupply, head.timestamp, state.mintPaused),
      };
    },
  };
}

/** Only the authorized local operator can supply an implementation. The result
 * is a submission acknowledgement, never an attestation observation or receipt.
 */
export interface LocalAttestationOperator {
  readonly account: Address;
  submit(input: Readonly<{ chainId: 31337; target: Address; candidate: ReserveAttestation; expectedBlockHash: Hash }>): Promise<Hash>;
}

export function createLocalCustodianService(monitor: ReturnType<typeof createReserveMonitor>, operator: LocalAttestationOperator) {
  const { binding } = monitor;
  const authorized = () => binding.chainId === 31337 && same(operator.account, binding.custodian);
  if (!authorized()) throw invalid();

  async function compare(input: ReserveAttestation) {
    const candidate = Object.freeze({ ...input });
    const { head, state } = await monitor.observe();
    if (!validAttestation(candidate) || candidate.observedAt <= (state.attestation?.observedAt ?? 0n) ||
        candidate.observedAt > head.timestamp || candidate.validUntil <= head.timestamp ||
        candidate.nonce !== (state.attestation?.nonce ?? 0n) + 1n) throw invalid();
    return { candidate, head, state };
  }

  return {
    async prepare(input: ReserveAttestation) {
      const { head, state, candidate } = await compare(input);
      return { candidate, expectedBlockHash: head.hash,
        before: project(state.attestation, state.totalSupply, head.timestamp, state.mintPaused),
        proposed: project(candidate, state.totalSupply, head.timestamp, state.mintPaused) };
    },
    async publish(input: ReserveAttestation, expectedBlockHash: Hash) {
      const { head, candidate } = await compare(input);
      if (!authorized() || !same(head.hash, expectedBlockHash)) throw invalid();
      const txHash = await operator.submit({ chainId: 31337, target: binding.target, candidate, expectedBlockHash: head.hash });
      if (!isHash(txHash)) throw invalid();
      return { status: "submitted" as const, txHash };
    },
  };
}

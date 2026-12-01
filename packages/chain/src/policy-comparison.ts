import { keccak256 } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import type { PolicyConfigJson } from "@lapllace/contracts-api";
import { marketLensAbi } from "./abi/lens.ts";
import { configHash } from "./policy-hash.ts";

export type PolicyCase = Readonly<{ offerId: string; proposalId: string }>;
export type LensTarget = Readonly<{ address: Address; codeHash: Hex }>;

const administrativeCodes = [null, "OFFER_TERMINAL", "PROPOSAL_TERMINAL", "POLICY_CHANGED", "ELIGIBILITY_CHANGED", "ECONOMIC_WINDOW_CHANGED"] as const;
const materialCodes = [null, "ALLOWANCE_TOO_LOW", "TRANSFER_RESTRICTED", "BALANCE_TOO_LOW"] as const;
const equal = (value: string, expected: string) => value.toLowerCase() === expected.toLowerCase();
const unavailable = () => new Error("Unverified policy comparison snapshot");

export async function comparePolicyCases(client: PublicClient, binding: {
  chainId: string; lens: LensTarget; market: Address; registry: Address;
  seller: Address; buyer: Address;
}, point: {
  pinned: { blockHash: Hex; requireCanonical: true };
  ref: { blockNumber: string; blockTimestamp: string };
  policyRef: { configHash: Hex; activationEpoch: string };
  read: (name: string, args: readonly bigint[]) => Promise<unknown>;
}, candidate: PolicyConfigJson, cases: readonly PolicyCase[]) {
  const lens = { address: binding.lens.address, abi: marketLensAbi, ...point.pinned } as const;
  const [runtime, market] = await Promise.all([
    client.getCode({ address: lens.address, ...point.pinned }),
    client.readContract({ ...lens, functionName: "market" }),
  ]);
  if (!runtime || !equal(keccak256(runtime), binding.lens.codeHash) || !equal(market, binding.market)) throw unavailable();
  const candidateHash = configHash(BigInt(binding.chainId), binding.registry, candidate);
  const asset = ({ capBps, lockDurationSeconds }: PolicyConfigJson["eur"]) => ({
    maxConcentrationBps: Number(capBps), lockDurationSeconds: BigInt(lockDurationSeconds),
  });
  const candidateConfig = {
    formatVersion: Number(candidate.formatVersion), eur: asset(candidate.eur), usd: asset(candidate.usd),
    allowedPairsMask: Number(candidate.pairsMask),
  };
  const compare = (offerId: bigint, proposalId: bigint) =>
    client.readContract({ ...lens, functionName: "compareTrade", args: [candidateConfig, offerId, proposalId] });
  type Preview = Awaited<ReturnType<typeof compare>>[number];
  const project = (observation: Preview, expectedHash: Hex) => {
    const { materialAllowed, failure, failedStep, administrativeCode, requiresReconsent, decision } = observation;
    if (!equal(observation.evaluatedConfigHash, expectedHash) ||
        !equal(observation.observedActive.configHash, point.policyRef.configHash) ||
        String(observation.observedActive.activationEpoch) !== point.policyRef.activationEpoch ||
        String(observation.blockNumber) !== point.ref.blockNumber || String(observation.blockTimestamp) !== point.ref.blockTimestamp ||
        administrativeCodes[administrativeCode] === undefined || materialCodes[failure] === undefined ||
        (materialAllowed ? failure !== 0 || failedStep !== 255 : failure === 0 || failedStep > 2)) throw unavailable();
    return {
      material: {
        allowed: materialAllowed, code: materialCodes[failure], failedStep: materialAllowed ? null : failedStep,
        availableAtoms: String(observation.availableAtoms), requiredAtoms: String(observation.requiredAtoms),
        failureMask: String(decision.failureMask), primaryFailure: decision.primaryFailure,
        availableAt: String(decision.availableAt), maxIncomingAtoms: String(decision.maxIncomingAtoms),
      },
      administrative: { code: administrativeCodes[administrativeCode], requiresReconsent },
    };
  };
  const offers = new Map<string, Promise<unknown>>();
  const results = await Promise.all(cases.map(async (item) => {
    const { offerId, proposalId } = item;
    let offer = offers.get(offerId);
    if (!offer) {
      offer = point.read("getOffer", [BigInt(offerId)]);
      offers.set(offerId, offer);
    }
    const [offerResult, proposal] = await Promise.all([
      offer, point.read("getProposal", [BigInt(offerId), BigInt(proposalId)]),
    ]) as [{ id: bigint; seller: Address }, { id: bigint; offerId: bigint; buyer: Address }];
    if (String(offerResult.id) !== offerId || String(proposal.id) !== proposalId || String(proposal.offerId) !== offerId ||
        !equal(offerResult.seller, binding.seller) || !equal(proposal.buyer, binding.buyer)) throw unavailable();
    const [active, next] = await compare(BigInt(offerId), BigInt(proposalId));
    const legs = (preview: Preview) => preview.steps.map(({ asset, from, to, amount }) => ({ asset, from, to, amountAtoms: String(amount) }));
    const steps = legs(active);
    if (JSON.stringify(steps) !== JSON.stringify(legs(next))) throw unavailable();
    const current = project(active, point.policyRef.configHash);
    const compared = project(next, candidateHash);
    return { ...item, steps, active: current, candidate: compared,
      materialChanged: JSON.stringify(current.material) !== JSON.stringify(compared.material) };
  }));
  return {
    candidateHash, cases: results,
    affectedOfferIds: [...new Set(results.filter((item) => item.materialChanged).map(({ offerId }) => offerId))],
    reconsentOfferIds: [...new Set(results.filter((item) => item.candidate.administrative.requiresReconsent).map(({ offerId }) => offerId))],
  };
}

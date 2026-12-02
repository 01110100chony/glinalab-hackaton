import { parseEventLogs } from "viem";
import type { Address, Hash, PublicClient } from "viem";
import type { DemoAction } from "@lapllace/contracts-api";
import { marketAbi } from "../../../chain/src/abi/market.ts";
import type { Rehearsal, RehearsalStep } from "../session/rehearsal.ts";

type Inclusion = { hash: Hash; blockHash: Hash; blockNumber: bigint };
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const invalid = () => new Error("Canonical rehearsal evidence unavailable");

export async function verifyMarketRehearsal(
  client: PublicClient, profile: Rehearsal, step: RehearsalStep, input: DemoAction,
  market: Address, evidence: (step: number) => Inclusion | null | undefined,
) {
  const proposal = profile.steps[1]?.action;
  const acceptance = profile.steps[4]?.action;
  const predecessors = profile.steps.slice(0, step.number - 1);
  await Promise.all(predecessors.map(async (previous) => {
    const proven = evidence(previous.number);
    if (!proven) throw invalid();
    const [receipt, block, child] = await Promise.all([
      client.getTransactionReceipt({ hash: proven.hash }),
      client.getBlock({ blockNumber: proven.blockNumber }),
      client.getBlock({ blockNumber: proven.blockNumber + 1n }),
    ]);
    if (!receipt || receipt.status !== "success" ||
        !same(receipt.transactionHash, proven.hash) || !same(receipt.blockHash, proven.blockHash) ||
        receipt.blockNumber !== proven.blockNumber || !same(receipt.from, previous.sender) ||
        !receipt.to || !same(receipt.to, previous.target) || block.hash !== proven.blockHash ||
        block.number !== proven.blockNumber || child.number !== proven.blockNumber + 1n || child.parentHash !== proven.blockHash ||
        !block.transactions[receipt.transactionIndex] || !same(block.transactions[receipt.transactionIndex], proven.hash)) throw invalid();
    const logs = receipt.logs.filter((log) => same(log.address, market));
    if (previous.number === 1) {
      const events = parseEventLogs({ abi: marketAbi, eventName: "OfferCreated", logs, strict: true });
      if (proposal?.action !== "CREATE_PROPOSAL" || events.length !== 1 ||
          events[0].args.offerId !== BigInt(proposal.args.offerId) || !same(events[0].args.seller, previous.sender)) throw invalid();
    }
    if (previous.number === 2) {
      const events = parseEventLogs({ abi: marketAbi, eventName: "ProposalCreated", logs, strict: true });
      if (events.length !== 1 || !same(events[0].args.buyer, previous.sender) ||
          proposal?.action !== "CREATE_PROPOSAL" || events[0].args.offerId !== BigInt(proposal.args.offerId) ||
          acceptance?.action === "ACCEPT_PROPOSAL" && events[0].args.proposalId !== BigInt(acceptance.args.proposalId)) throw invalid();
    }
  }));
  if (input.action !== "ACCEPT_PROPOSAL") return;
  const point = await client.getBlock({ blockTag: "latest" });
  if (!point.hash) throw invalid();
  const observed = await client.readContract({
    address: market, abi: marketAbi, functionName: "getProposal",
    args: [BigInt(input.args.offerId), BigInt(input.args.proposalId)],
    blockHash: point.hash, requireCanonical: true,
  });
  const current = await client.getBlock({ blockNumber: point.number });
  if (current.hash !== point.hash || observed.id !== BigInt(input.args.proposalId) || observed.offerId !== BigInt(input.args.offerId) ||
      !same(observed.buyer, profile.steps[1].sender) || observed.bidRateMicros !== 1_078_000n ||
      observed.terms.totalBuyerAtoms !== 32_340_000n || !same(observed.terms.termsHash, input.args.expectedTermsHash)) throw invalid();
}

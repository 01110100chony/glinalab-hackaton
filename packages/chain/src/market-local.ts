import { versions } from "node:process";
import type { ApiError, Asset, DemoAction, PolicyConfigJson, PolicyRefJson } from "@lapllace/contracts-api";
import { isDemoAction, isPolicyConfig } from "@lapllace/contracts-api/validation";
import {
  BaseError, ContractFunctionRevertedError, createPublicClient, decodeEventLog, encodeFunctionData, keccak256,
} from "viem";
import type { Abi, AbiEvent, Address, Hex, Transport } from "viem";
import { marketAbi } from "./abi/market.ts";
import { eligibilityRegistryAbi, policyRegistryAbi, restrictedCurrencyAbi } from "./abi/transfer.ts";
import { comparePolicyCases } from "./policy-comparison.ts";
import type { LensTarget, PolicyCase } from "./policy-comparison.ts";
import { configHash } from "./policy-hash.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Market adapter is server-only");

export type MarketActor = "seller" | "buyer";
export type MarketAction = Exclude<DemoAction, { action: "TRANSFER" }>;
type Target = Readonly<{ address: Address; codeHash: Hex }>;
export type LocalMarketBinding = Readonly<{
  chainId: "31337";
  instanceId: string;
  manifestHash: Hex;
  deploymentBlock: bigint;
  market: Target;
  policyRegistry: Target;
  tokens: Readonly<Record<Asset, Target>>;
  actors: Readonly<Record<MarketActor, Address>>;
  treasury: Address;
}>;
export type SepoliaMarketBinding = Omit<LocalMarketBinding, "chainId"> & Readonly<{
  chainId: "11155111";
  deploymentBlockHash: Hex;
  eligibilityRegistry: Target;
  controllers: Readonly<{ administrator: Address; proposer: Address }>;
  groups: Readonly<Record<MarketActor | "treasury", Hex>>;
  expectedPolicy: PolicyRefJson;
}>;
export type MarketBinding = LocalMarketBinding | SepoliaMarketBinding;
export type MarketPosition = Readonly<{ blockNumber: bigint; logIndex: number }>;
export type MarketCursor = Readonly<{ blockNumber: bigint; blockHash: Hex; position: MarketPosition }>;
const pageSize = 20;
const windowsPerBatch = 4;
const batchesPerPage = 4;
const bookMemoTtlMs = 60_000;
const bookMemoSize = 4;

type PinnedBlock = { blockHash: Hex; requireCanonical: true };
type SnapshotRead = (functionName: string, args?: readonly unknown[]) => Promise<unknown>;

const offerStates = ["OPEN", "SETTLED", "CANCELLED", "EXPIRED"] as const;
const proposalStates = ["LIVE", "WITHDRAWN", "REJECTED", "SETTLED", "EXPIRED", "STALE_POLICY", "INVALIDATED_BY_OFFER_STATE"] as const;
const eventNames = new Set([
  "OfferCreated", "ProposalCreated", "OfferCancelled", "ProposalWithdrawn", "ProposalRejected", "TradeSettled",
]);
const denialCodes: Readonly<Record<string, ApiError["code"]>> = {
  InvalidAmount: "INVALID_INPUT", InvalidExpiry: "INVALID_INPUT", UnknownOffer: "INVALID_INPUT", UnknownProposal: "INVALID_INPUT",
  TermsChanged: "INVALID_INPUT", ZeroGrossQuote: "INVALID_INPUT",
  Unauthorized: "NOT_AUTHORIZED", SameGroup: "NOT_AUTHORIZED", BuyerUnlinked: "PARTY_NOT_APPROVED",
  ParticipantUnlinked: "PARTY_NOT_APPROVED", PolicyChanged: "POLICY_CHANGED", EligibilityChanged: "ELIGIBILITY_CHANGED",
  EconomicWindowChanged: "ECONOMIC_WINDOW_CHANGED", OfferTerminal: "OFFER_TERMINAL", ProposalTerminal: "PROPOSAL_TERMINAL",
  BalanceTooLow: "BALANCE_TOO_LOW", AllowanceTooLow: "ALLOWANCE_TOO_LOW",
  ERC20InsufficientBalance: "BALANCE_TOO_LOW", ERC20InsufficientAllowance: "ALLOWANCE_TOO_LOW",
};
const policyCodes = [
  "SNAPSHOT_UNAVAILABLE", "PARTY_NOT_APPROVED", "PARTY_NOT_APPROVED", "PARTY_NOT_APPROVED",
  "APPROVAL_EXPIRED", "JURISDICTION_BLOCKED", "LOCKUP_ACTIVE", "CONCENTRATION_LIMIT",
] as const;

const policy = ({ configHash, activationEpoch }: PolicyRefJson) => ({ configHash, activationEpoch: BigInt(activationEpoch) });
const hexEqual = (value: unknown, expected: string) => typeof value === "string" && value.toLowerCase() === expected.toLowerCase();
const addressPattern = /^0x(?!0{40}$)[0-9a-f]{40}$/i;
const hashPattern = /^0x(?!0{64}$)[0-9a-f]{64}$/i;
const decimal = (value: unknown) => {
  if (typeof value !== "bigint" || value < 0n) throw new Error("Invalid C21 quantity");
  return String(value);
};
const tuple = (value: unknown) => {
  if (typeof value !== "object" || !value || Array.isArray(value)) throw new Error("Invalid C21 tuple");
  return value as Record<string, unknown>;
};
function jsonValue(value: unknown): unknown {
  if (typeof value === "bigint") return String(value);
  if (Array.isArray(value)) return value.map(jsonValue);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([field, element]) => [field, jsonValue(element)]));
  }
  return value;
}
const unavailable = () => new Error("Local Market snapshot unavailable");

export function createLocalMarketAdapter(transport: Transport, input: MarketBinding, scanBlocks: 32n | 512n = 32n) {
  const binding = structuredClone(input);
  const abi: Abi = marketAbi;
  const assets = [binding.tokens.EURf, binding.tokens.USDf];
  const real = binding.chainId === "11155111" ? binding : undefined;
  const contracts = [binding.market, binding.policyRegistry, ...assets, ...(real ? [real.eligibilityRegistry] : [])];
  const resources = [...contracts.map(({ address }) => address), ...Object.values(binding.actors), binding.treasury];
  if ((binding.chainId !== "31337" && !real) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(binding.instanceId) ||
      !hashPattern.test(binding.manifestHash) || binding.deploymentBlock < 0n ||
      resources.some((address) => !addressPattern.test(address)) ||
      new Set(resources.map((address) => address.toLowerCase())).size !== resources.length ||
      contracts.some(({ codeHash }) => !hashPattern.test(codeHash))) throw unavailable();

  const marketEvents = abi.filter((item): item is AbiEvent => item.type === "event" && eventNames.has(item.name));
  if (marketEvents.length !== eventNames.size || new Set(marketEvents.map(({ name }) => name)).size !== eventNames.size) throw unavailable();
  const client = createPublicClient({ transport, cacheTime: 0, ccipRead: false });
  const bookMemo = new Map<Hex, {
    expiresAt: number;
    policy: ReturnType<typeof verifySnapshot>;
    balances?: ReturnType<typeof readBookBalances>;
  }>();

  async function checkBoundSeed() {
    if (!real) return;
    const block = await client.getBlock({ blockNumber: real.deploymentBlock });
    if (block.number !== real.deploymentBlock || !hexEqual(block.hash, real.deploymentBlockHash)) throw unavailable();
  }

  function plan(input: unknown, actor: MarketActor) {
    if (!isDemoAction(input) || input.action === "TRANSFER") return { ok: false as const, code: "INVALID_INPUT" as const };
    const sender = binding.actors[actor];
    const requiredActor = input.action === "APPROVE_SPEND" ? (input.args.asset === "EURf" ? "seller" : "buyer") :
      input.action === "CREATE_PROPOSAL" || input.action === "WITHDRAW_PROPOSAL" ? "buyer" : "seller";
    if (!sender || actor !== requiredActor) return { ok: false as const, code: "NOT_AUTHORIZED" as const };

    const invocation = (functionName: string, args: readonly unknown[]) => ({ functionName, args, abi, target: binding.market.address });
    const call = (() => {
      switch (input.action) {
        case "APPROVE_SPEND": return {
          functionName: "approve", args: [binding.market.address, BigInt(input.args.amountAtoms)],
          abi: restrictedCurrencyAbi as Abi, target: binding.tokens[input.args.asset].address,
        };
        case "CREATE_OFFER": return invocation("createOffer", [
          BigInt(input.args.baseAmountAtoms), BigInt(input.args.expiresAt), policy(input.args.expectedPolicy),
        ]);
        case "CREATE_PROPOSAL": return invocation("createProposal", [
          BigInt(input.args.offerId), BigInt(input.args.bidRateMicros), BigInt(input.args.requestedExpiresAt), policy(input.args.expectedPolicy),
        ]);
        case "WITHDRAW_PROPOSAL": return invocation("withdrawProposal", [BigInt(input.args.offerId), BigInt(input.args.proposalId)]);
        case "REJECT_PROPOSAL": return invocation("rejectProposal", [BigInt(input.args.offerId), BigInt(input.args.proposalId)]);
        case "CANCEL_OFFER": return invocation("cancelOffer", [BigInt(input.args.offerId)]);
        case "ACCEPT_PROPOSAL": return invocation("acceptProposal", [
          BigInt(input.args.offerId), BigInt(input.args.proposalId), policy(input.args.expectedPolicy), input.args.expectedTermsHash,
        ]);
      }
    })();
    return { ok: true as const, sender, ...call, data: encodeFunctionData(call) };
  }

  async function verifySnapshot(pinned: PinnedBlock, read: SnapshotRead) {
    const [base, quote, treasury, policyAddress, active] = await Promise.all([
      read("baseToken"), read("quoteToken"), read("treasury"), read("policyRegistry"),
      client.readContract({ abi: policyRegistryAbi, address: binding.policyRegistry.address, functionName: "activePolicy", ...pinned }),
      ...contracts.map(async ({ address, codeHash }) => {
        const code = await client.getCode({ address, ...pinned });
        if (!code || !hexEqual(keccak256(code), codeHash)) throw unavailable();
      }),
    ]);
    if (!hexEqual(base, binding.tokens.EURf.address) || !hexEqual(quote, binding.tokens.USDf.address) ||
        !hexEqual(treasury, binding.treasury) || !hexEqual(policyAddress, binding.policyRegistry.address) ||
        !hashPattern.test(active.configHash) || active.activationEpoch <= 0n) throw unavailable();
    if (real) {
      const registry = { abi: eligibilityRegistryAbi, address: real.eligibilityRegistry.address, ...pinned };
      const policy = { abi: policyRegistryAbi, address: real.policyRegistry.address, ...pinned };
      const [eligibility, administrator, proposer] = await Promise.all([
        read("eligibilityRegistry"),
        client.readContract({ ...registry, functionName: "administrator" }),
        client.readContract({ ...policy, functionName: "proposer" }),
        ...assets.map(async ({ address }, index) => {
          const token = { abi: restrictedCurrencyAbi, address, ...pinned };
          const [kind, decimals, supply, fixed, linkedRegistry, linkedPolicy] = await Promise.all([
            client.readContract({ ...token, functionName: "asset" }),
            client.readContract({ ...token, functionName: "decimals" }),
            client.readContract({ ...token, functionName: "totalSupply" }),
            client.readContract({ ...token, functionName: "fixedSupply" }),
            client.readContract({ ...token, functionName: "eligibilityRegistry" }),
            client.readContract({ ...token, functionName: "policyRegistry" }),
          ]);
          if (kind !== index || decimals !== 6 || supply === 0n || supply !== fixed ||
              !hexEqual(linkedRegistry, registry.address) || !hexEqual(linkedPolicy, policy.address)) throw unavailable();
        }),
        ...(["seller", "buyer", "treasury"] as const).map(async (role) => {
          const address = role === "treasury" ? real.treasury : real.actors[role];
          const state = await client.readContract({ ...registry, functionName: "walletState", args: [address] });
          if (state.epoch <= 0n || !hexEqual(state.groupId, real.groups[role])) throw unavailable();
        }),
      ]);
      if (!hexEqual(eligibility, registry.address) || !hexEqual(administrator, real.controllers.administrator) ||
          !hexEqual(proposer, real.controllers.proposer)) throw unavailable();
    }
    return { configHash: active.configHash, activationEpoch: String(active.activationEpoch) };
  }

  async function snapshot(at?: bigint, expectedHash?: Hex, forBook = false) {
    const position = at === undefined ? { blockTag: "latest" } as const : { blockNumber: at };
    const checkChain = async () => {
      if (await client.getChainId() !== Number(binding.chainId)) throw unavailable();
    };
    // Book pages can fetch the block and chain ID side by side. Every page still
    // observes chain and block and checks the canonical block again before returning.
    const [, block] = forBook ? await Promise.all([checkChain(), client.getBlock(position)]) :
      [await checkChain(), await client.getBlock(position)] as const;
    const { number: height, hash: blockHash } = block;
    if (height === null || height < binding.deploymentBlock || !blockHash ||
        (at !== undefined && height !== at) || (expectedHash && !hexEqual(blockHash, expectedHash))) throw unavailable();
    const pinned = { blockHash, requireCanonical: true } as const;
    const read = (functionName: string, args?: readonly unknown[]) =>
      client.readContract({ abi, address: binding.market.address, functionName, args, ...pinned });
    let memo = forBook ? bookMemo.get(pinned.blockHash) : undefined;
    if (forBook && (!memo || memo.expiresAt <= Date.now())) {
      const entry = { expiresAt: Date.now() + bookMemoTtlMs, policy: verifySnapshot(pinned, read) };
      bookMemo.delete(pinned.blockHash);
      if (bookMemo.size >= bookMemoSize) bookMemo.delete(bookMemo.keys().next().value!);
      bookMemo.set(pinned.blockHash, entry);
      void entry.policy.catch(() => {
        if (bookMemo.get(pinned.blockHash) === entry) bookMemo.delete(pinned.blockHash);
      });
      memo = entry;
    }
    const policyRef = await (memo?.policy ?? verifySnapshot(pinned, read));
    const canonical = async () => {
      const current = await client.getBlock({ blockNumber: height });
      if (current.number !== height || !hexEqual(current.hash, blockHash)) throw unavailable();
      if (real && height !== real.deploymentBlock) await checkBoundSeed();
    };
    return {
      read, pinned, canonical, height,
      policyRef, memo,
      ref: { blockNumber: String(height), blockHash, blockTimestamp: String(block.timestamp), manifestHash: binding.manifestHash },
    };
  }

  async function readBookBalances(pinned: PinnedBlock) {
    const balances = async (account: Address) => Object.fromEntries(await Promise.all(Object.entries(binding.tokens).map(async ([asset, token]) => {
      const call = { address: token.address, abi: restrictedCurrencyAbi, ...pinned };
      const [balance, allowance] = await Promise.all([
        client.readContract({ ...call, functionName: "balanceOf", args: [account] }),
        client.readContract({ ...call, functionName: "allowance", args: [account, binding.market.address] }),
      ]);
      return [asset, { balanceAtoms: String(balance), allowanceAtoms: String(allowance) }];
    })));
    const [seller, buyer] = await Promise.all([balances(binding.actors.seller), balances(binding.actors.buyer)]);
    return { seller, buyer };
  }

  return {
    plan,
    checkBoundSeed,
    async readPolicyReference() {
      const point = await snapshot();
      const [active, ref] = await client.readContract({
        abi: policyRegistryAbi, address: binding.policyRegistry.address, functionName: "activePolicyConfig", ...point.pinned,
      });
      const asset = (value: typeof active.eur) => ({
        capBps: String(value.maxConcentrationBps), lockDurationSeconds: String(value.lockDurationSeconds),
      });
      const baseline = { formatVersion: String(active.formatVersion), eur: asset(active.eur), usd: asset(active.usd),
        pairsMask: String(active.allowedPairsMask) };
      if (!isPolicyConfig(baseline) || !hexEqual(ref.configHash, point.policyRef.configHash) ||
          String(ref.activationEpoch) !== point.policyRef.activationEpoch ||
          !hexEqual(configHash(BigInt(binding.chainId), binding.policyRegistry.address, baseline), ref.configHash)) throw unavailable();
      await point.canonical();
      const contracts: { market?: Address; policyRegistry?: Address } = {
        market: binding.market.address, policyRegistry: binding.policyRegistry.address,
      };
      return { baseline, reference: { origin: "eth_call" as const, chainId: binding.chainId,
        snapshot: point.ref, policyRef: point.policyRef, ...contracts } };
    },
    async policyImpact(lens: LensTarget, candidate: PolicyConfigJson, cases: readonly PolicyCase[]) {
      const point = await snapshot();
      const report = await comparePolicyCases(client, {
        chainId: binding.chainId, market: binding.market.address, registry: binding.policyRegistry.address,
        lens, ...binding.actors,
      }, point, candidate, cases);
      await point.canonical();
      return { origin: "eth_call" as const, chainId: binding.chainId, snapshot: point.ref, policyRef: point.policyRef, ...report };
    },
    async verify() {
      const point = await snapshot(real?.deploymentBlock, real?.deploymentBlockHash);
      if (real) {
        const child = await client.getBlock({ blockNumber: point.height + 1n });
        if (child.number !== point.height + 1n || !child.hash || !hexEqual(child.parentHash, point.ref.blockHash) ||
            !hexEqual(point.policyRef.configHash, real.expectedPolicy.configHash) ||
            point.policyRef.activationEpoch !== real.expectedPolicy.activationEpoch) throw unavailable();
      }
      await point.canonical();
    },

    async preflight(input: unknown, actor: MarketActor, maxAmountAtoms?: bigint, evaluation = false) {
      const call = plan(input, actor);
      if (!call.ok) return call;
      const point = await snapshot();
      const evidence = { origin: "eth_call" as const, chainId: binding.chainId, snapshot: point.ref, policyRef: point.policyRef };
      try {
        if (evaluation && isDemoAction(input) && (input.action === "CREATE_OFFER" || input.action === "CREATE_PROPOSAL")) {
          const expiry = input.action === "CREATE_OFFER" ? input.args.expiresAt : input.args.requestedExpiresAt;
          if (BigInt(expiry) > BigInt(decimal(await point.read("economicWindowEnd")))) {
            await point.canonical();
            return { ok: false as const, code: "ECONOMIC_WINDOW_CHANGED" as const, ...evidence };
          }
        }
        if (maxAmountAtoms !== undefined && isDemoAction(input) &&
            ("amountAtoms" in input.args && BigInt(input.args.amountAtoms) > maxAmountAtoms ||
             "baseAmountAtoms" in input.args && BigInt(input.args.baseAmountAtoms) > maxAmountAtoms)) {
          await point.canonical();
          return { ok: false as const, code: "NOT_AUTHORIZED" as const, ...evidence, contractError: "MARKET_AMOUNT_LIMIT" };
        }
        if (real && isDemoAction(input) && "offerId" in input.args) {
          const offerId = BigInt(input.args.offerId);
          const offer = tuple(await point.read("getOffer", [offerId]));
          const proposal = "proposalId" in input.args ?
            tuple(await point.read("getProposal", [offerId, BigInt(input.args.proposalId)])) : undefined;
          if (offer.id !== offerId || !hexEqual(offer.seller, binding.actors.seller) ||
              !hexEqual(offer.baseToken, binding.tokens.EURf.address) || !hexEqual(offer.quoteToken, binding.tokens.USDf.address) ||
              (proposal && (proposal.offerId !== offerId || !hexEqual(proposal.buyer, binding.actors.buyer)))) {
            await point.canonical();
            return { ok: false as const, code: "NOT_AUTHORIZED" as const, ...evidence };
          }
          const exceeds = maxAmountAtoms !== undefined &&
            ((input.action === "CREATE_PROPOSAL" || input.action === "ACCEPT_PROPOSAL") &&
              BigInt(decimal(offer.baseAmountAtoms)) > maxAmountAtoms ||
              input.action === "ACCEPT_PROPOSAL" && proposal !== undefined &&
              BigInt(decimal(tuple(proposal.terms).totalBuyerAtoms)) > maxAmountAtoms);
          if (exceeds) {
            await point.canonical();
            return { ok: false as const, code: "NOT_AUTHORIZED" as const, ...evidence, contractError: "MARKET_AMOUNT_LIMIT" };
          }
        }
        const result = await client.simulateContract({
          abi: call.abi, address: call.target, account: call.sender,
          functionName: call.functionName, args: call.args, ...point.pinned,
        });
        await point.canonical();
        if (call.functionName === "approve" && result.result !== true) throw unavailable();
        return { ok: true as const, ...evidence };
      } catch (error) {
        const revert = error instanceof BaseError ? error.walk((cause) => cause instanceof ContractFunctionRevertedError) : null;
        if (!(revert instanceof ContractFunctionRevertedError) || !revert.data?.errorName) throw error;
        await point.canonical();
        const { errorName, args } = revert.data;
        const violation = errorName === "SettlementPolicyDenied" && args ? policyCodes[Number(args[1])] : undefined;
        return {
          ok: false as const, code: violation ?? denialCodes[errorName] ?? "SNAPSHOT_UNAVAILABLE",
          ...evidence, contractError: revert.data.errorName,
        };
      }
    },

    async readBook(cursor?: MarketCursor, at?: { from: bigint; to: bigint }) {
      const point = await snapshot(cursor?.blockNumber ?? at?.to, cursor?.blockHash, true);
      const position = cursor?.position ?? { blockNumber: at?.from ?? binding.deploymentBlock, logIndex: 0 };
      const from = position.blockNumber;
      if (from < binding.deploymentBlock || from > point.height || position.logIndex < 0) throw unavailable();
      // The first page can read these balances while the bounded log windows are scanned.
      const balances = point.memo?.balances ?? readBookBalances(point.pinned);
      if (point.memo && !point.memo.balances) {
        const memo = point.memo;
        memo.balances = balances;
        void balances.catch(() => { memo.balances = undefined; });
      }
      const seenBlocks = new Map<bigint, Hex>();
      const offers = new Set<string>();
      const proposals = new Map<string, string>();
      const history = [];
      async function readWindow(start: bigint, end: bigint) {
        const logs = await client.getLogs({
          address: binding.market.address, events: marketEvents, fromBlock: start, toBlock: end, strict: true,
        });
        const ordered = logs.map((log) => {
          if (log.removed || log.blockNumber === null || !log.blockHash || !log.transactionHash ||
              log.logIndex === null || log.logIndex < 0 || log.blockNumber < start || log.blockNumber > end ||
              !hashPattern.test(log.blockHash) || !hashPattern.test(log.transactionHash) ||
              !hexEqual(log.address, binding.market.address)) throw unavailable();
          return { ...log, blockNumber: log.blockNumber, blockHash: log.blockHash, transactionHash: log.transactionHash, logIndex: log.logIndex };
        }).filter((log) => log.blockNumber > from || log.logIndex >= position.logIndex)
          .sort((a, b) => a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1);
        if (ordered.some((log, index) => log.blockNumber === ordered[index - 1]?.blockNumber &&
            log.logIndex === ordered[index - 1].logIndex)) throw unavailable();
        return ordered.slice(0, pageSize + 1);
      }

      const inOrder: Awaited<ReturnType<typeof readWindow>> = [];
      let scanFrom = from;
      for (let batch = 0; batch < batchesPerPage && scanFrom <= point.height && inOrder.length <= pageSize; batch++) {
        const windows = [];
        for (let window = 0; window < windowsPerBatch && scanFrom <= point.height; window++) {
          const end = scanFrom + scanBlocks - 1n;
          const to = end < point.height ? end : point.height;
          windows.push(readWindow(scanFrom, to));
          scanFrom = to + 1n;
        }
        for (const logs of await Promise.all(windows)) {
          inOrder.push(...logs.slice(0, pageSize + 1 - inOrder.length));
        }
      }
      const firstExcluded = inOrder[pageSize];
      const next = firstExcluded ? { blockNumber: firstExcluded.blockNumber, logIndex: firstExcluded.logIndex } :
        scanFrom <= point.height ? { blockNumber: scanFrom, logIndex: 0 } : null;
      for (const log of inOrder.slice(0, pageSize)) {
        const { eventName, args } = decodeEventLog({ abi: marketEvents, topics: log.topics, data: log.data, strict: true });
        const fields = tuple(args);
        if ((fields.seller !== undefined && !hexEqual(fields.seller, binding.actors.seller)) ||
            (fields.buyer !== undefined && !hexEqual(fields.buyer, binding.actors.buyer)) ||
            (fields.treasury !== undefined && !hexEqual(fields.treasury, binding.treasury))) throw unavailable();
        const offerId = decimal(fields.offerId);
        const previous = seenBlocks.get(log.blockNumber);
        if (previous && !hexEqual(previous, log.blockHash)) throw unavailable();
        seenBlocks.set(log.blockNumber, log.blockHash);
        offers.add(offerId);
        if (fields.proposalId !== undefined) {
          const proposalId = decimal(fields.proposalId);
          if (proposals.has(proposalId) && proposals.get(proposalId) !== offerId) throw unavailable();
          proposals.set(proposalId, offerId);
        }
        history.push({
          event: eventName, details: jsonValue(fields), blockNumber: String(log.blockNumber),
          blockHash: log.blockHash, txHash: log.transactionHash, logIndex: String(log.logIndex),
        });
      }

      const readOffer = async (id: string) => {
        const args = [BigInt(id)];
        const [offer, status] = await Promise.all([point.read("getOffer", args), point.read("offerStatus", args)]);
        const data = tuple(offer);
        const state = offerStates[Number(status)];
        if (decimal(data.id) !== id || !state || !hexEqual(data.seller, binding.actors.seller) ||
            !hexEqual(data.baseToken, binding.tokens.EURf.address) || !hexEqual(data.quoteToken, binding.tokens.USDf.address)) throw unavailable();
        return { id, state, data: jsonValue(data) };
      };
      const readProposal = async ([id, offerId]: [string, string]) => {
        const args = [BigInt(offerId), BigInt(id)];
        const [proposal, status] = await Promise.all([point.read("getProposal", args), point.read("proposalStatus", args)]);
        const data = tuple(proposal);
        const terms = tuple(data.terms);
        const state = proposalStates[Number(status)];
        if (decimal(data.id) !== id || decimal(data.offerId) !== offerId || !state ||
            !hexEqual(data.buyer, binding.actors.buyer) || typeof terms.termsHash !== "string" || !hashPattern.test(terms.termsHash)) {
          throw unavailable();
        }
        return { id, offerId, state, data: jsonValue(data) };
      };
      const [observedOffers, observedProposals, observedBalances] = await Promise.all([
        Promise.all(Array.from(offers, readOffer)), Promise.all(Array.from(proposals, readProposal)),
        balances,
      ]);
      // Validate log provenance and the shared read snapshot before returning anything.
      for (const [blockNumber, hash] of seenBlocks) {
        const canonical = await client.getBlock({ blockNumber });
        if (canonical.number !== blockNumber || !hexEqual(canonical.hash, hash)) throw unavailable();
      }
      await point.canonical();
      return {
        origin: "eth_call" as const, chainId: binding.chainId, snapshot: point.ref,
        policyRef: point.policyRef, next,
        offers: observedOffers, proposals: observedProposals, history, balances: observedBalances,
      };
    },
  };
}

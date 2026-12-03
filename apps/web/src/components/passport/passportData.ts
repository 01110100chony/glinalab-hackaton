import { decodeErrorResult, decodeEventLog, decodeFunctionData, erc20Abi } from "viem";
import { marketAbi } from "../../../../../packages/chain/src/abi/market.ts";
import { restrictedCurrencyAbi } from "../../../../../packages/chain/src/abi/transfer.ts";
import { configHash as computeConfigHash } from "../../../../../packages/chain/src/policy-hash.ts";
import g1Closeout from "../../../../../docs/evidence/g1-0712-closeout.json" with { type: "json" };
import negative from "../../../../../docs/evidence/g1-negative-0712-public2-preview.json" with { type: "json" };
import snapshot from "./passport-0712.snapshot.json" with { type: "json" };
import { G1_PASSPORT_HASH, G2_PASSPORT_HASH, type PassportId } from "./passportLinks.ts";
import {
  type Hex, type Log, type MinedReceipt, type Movement, type PassportModel,
  type Receipt, type SettlementPassport, type TransferPassport,
  sameHex, settlementTotal,
} from "./passportModel.ts";

const DOCUMENTARY_SHA = "69b17f55cbc2818ec44ab5a6a3cb1740088dd7ea";
const CHAIN = "11155111" as const;
const REPO = "https://github.com/01110100chony/glinalab-hackaton/blob/" + DOCUMENTARY_SHA + "/";
const LOT = { label: "Escopo versionado do lote 0712", href: REPO + "docs/operations/preview-07-12.json" };
const CLOSEOUT = { label: "Fechamento D09", href: REPO + "docs/evidence/d09-closeout.md" };
const G2_REPORT = { label: "Relato da jornada G2 e saldos", href: REPO + "docs/evidence/preview-07-12.md#g2--mercado" };
const G2_GAS = { label: "Cinco recibos G2 e gás", href: REPO + "docs/evidence/s02-gas.md#e11--aceite-g2-do-lote-0712" };
const G1_RECORD = { label: "Registro G1 e saldos por bloco", href: REPO + "docs/evidence/g1-0712-closeout.json" };
const NEGATIVE_RECORD = { label: "Prévia G1 sem assinatura", href: REPO + "docs/evidence/g1-negative-0712-public2-preview.json" };

type RawReceipt = (typeof snapshot.receipts)[keyof typeof snapshot.receipts];
type Archived = (typeof snapshot.archives)[keyof typeof snapshot.archives];

function check(condition: unknown, field: string): asserts condition {
  if (!condition) throw new Error("Invalid 0712 passport snapshot: " + field);
}

function hex(value: string, bytes?: number): Hex {
  check(/^0x(?:[0-9a-f]{2})*$/i.test(value) && (bytes === undefined || value.length === 2 + bytes * 2), "hex");
  return value as Hex;
}

function decimal(value: string) {
  check(/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(value), "RPC quantity");
  return BigInt(value).toString();
}

function readReceipt(raw: RawReceipt): Receipt {
  check(raw.status === "0x1", "receipt status");
  return {
    transactionHash: hex(raw.transactionHash, 32), blockHash: hex(raw.blockHash, 32),
    blockNumber: decimal(raw.blockNumber), transactionIndex: decimal(raw.transactionIndex),
    gasUsed: decimal(raw.gasUsed), status: raw.status,
    from: hex(raw.from, 20), to: hex(raw.to, 20),
    logs: raw.logs.map(({ logIndex, address, topics, data }) => {
      const [signature, ...args] = topics;
      check(signature, "event signature");
      return {
        logIndex: decimal(logIndex), address: hex(address, 20), data: hex(data),
        topics: [hex(signature, 32), ...args.map((topic) => hex(topic, 32))],
      };
    }),
  };
}

function readMined(raw: RawReceipt): MinedReceipt {
  check("parentBlockHash" in raw && Number.isFinite(Date.parse(raw.minedAt)), "canonical block");
  return { ...readReceipt(raw), parentBlockHash: hex(raw.parentBlockHash, 32), minedAt: raw.minedAt, input: hex(raw.input) };
}

function readPolicy(
  archived: Archived,
  receipt: MinedReceipt,
  binding: "acceptance-calldata" | "block-boundaries",
): TransferPassport["policy"] {
  const { config, ref } = archived.receiptPolicy;
  const { config: parentConfig, ref: parentRef } = archived.parentPolicy;
  check(JSON.stringify(config) === JSON.stringify(parentConfig) &&
    JSON.stringify(ref) === JSON.stringify(parentRef), "pinned policy points");
  const policyRegistry = hex(archived.policyRegistry, 20);
  const configHash = hex(ref.configHash, 32);
  const assetPolicy = ({ maxConcentrationBps, lockDurationSeconds }: typeof config.eur) =>
    ({ capBps: String(maxConcentrationBps), lockDurationSeconds });
  const computed = computeConfigHash(BigInt(CHAIN), policyRegistry, {
    formatVersion: "1", eur: assetPolicy(config.eur), usd: assetPolicy(config.usd), pairsMask: String(config.allowedPairsMask),
  });
  check(config.formatVersion === 1, "policy configuration version");
  check(sameHex(computed, configHash), "policy configuration digest");
  return {
    binding, ref: { configHash, activationEpoch: ref.activationEpoch }, config, policyRegistry,
    eligibilityRegistry: hex(archived.eligibilityRegistry, 20), parentBlockHash: receipt.parentBlockHash,
    blockHash: receipt.blockHash, observation: snapshot.archiveObservation,
  };
}

function toMovement(
  log: Log, id: Movement["id"], asset: Movement["asset"], from: Movement["from"], to: Movement["to"],
  expected: { token: Hex; from: Hex; to: Hex; value: bigint },
): Movement {
  const transfer = decodeEventLog({ ...log, abi: erc20Abi, eventName: "Transfer", topics: [...log.topics] });
  check(sameHex(log.address, expected.token) && sameHex(transfer.args.from, expected.from) &&
    sameHex(transfer.args.to, expected.to) && transfer.args.value === expected.value &&
    transfer.args.value > 0n, "Transfer matches its movement");
  return {
    id, asset, from, to, fromAddress: transfer.args.from, toAddress: transfer.args.to,
    atoms: transfer.args.value.toString(), log,
  };
}

const confirmedCommon = {
  chainId: CHAIN, documentarySha: DOCUMENTARY_SHA,
  receiptObservations: snapshot.receiptObservations,
  assetObservation: { provider: snapshot.assetRead.provider, observedAt: snapshot.assetRead.observedAt },
};

function readSettlement(): SettlementPassport {
  const receipt = readMined(snapshot.receipts.g2);
  const [base, net, fee, settlementLog] = receipt.logs;
  const { assetRead, archives } = snapshot;
  const baseToken = hex(assetRead.baseToken, 20);
  const quoteToken = hex(assetRead.quoteToken, 20);
  check(receipt.transactionHash === G2_PASSPORT_HASH && receipt.logs.length === 4 &&
    base && net && fee && settlementLog && sameHex(settlementLog.address, receipt.to) &&
    Number(base.logIndex) < Number(net.logIndex) && Number(net.logIndex) < Number(fee.logIndex) &&
    Number(fee.logIndex) < Number(settlementLog.logIndex), "G2 receipt and log order");
  check(assetRead.eurSymbol === "EURf" && assetRead.usdSymbol === "USDf" &&
    assetRead.eurDecimals === 6 && assetRead.usdDecimals === 6 && baseToken !== quoteToken, "G2 token bindings");
  const { args: event } = decodeEventLog({
    ...settlementLog, abi: marketAbi, eventName: "TradeSettled", topics: [...settlementLog.topics],
  });
  const { seller, buyer, treasury, termsHash, offerId, proposalId, baseAmountAtoms, sellerNetAtoms, treasuryAtoms } = event;
  check(sameHex(assetRead.treasury, treasury) && sameHex(receipt.from, seller) &&
    new Set([seller, buyer, treasury].map((party) => party.toLowerCase())).size === 3, "G2 parties");
  const movements = [
    toMovement(base, "base", "EURf", "seller", "buyer", { token: baseToken, from: seller, to: buyer, value: baseAmountAtoms }),
    toMovement(net, "seller-net", "USDf", "buyer", "seller", { token: quoteToken, from: buyer, to: seller, value: sellerNetAtoms }),
    toMovement(fee, "treasury", "USDf", "buyer", "treasury", { token: quoteToken, from: buyer, to: treasury, value: treasuryAtoms }),
  ] as const;
  const totalQuoteAtoms = settlementTotal(movements[1].atoms, movements[2].atoms);
  const policy = readPolicy(archives.g2, receipt, "acceptance-calldata");
  const acceptance = decodeFunctionData({ abi: marketAbi, data: receipt.input });
  check(acceptance.functionName === "acceptProposal" && acceptance.args[0] === offerId &&
    acceptance.args[1] === proposalId && sameHex(acceptance.args[3], termsHash) &&
    sameHex(acceptance.args[2].configHash, policy.ref.configHash) &&
    acceptance.args[2].activationEpoch.toString() === policy.ref.activationEpoch, "acceptance calldata and Registry");
  const proposalArchive = archives.g2.receiptProposal;
  const proposalReceipt = readMined(snapshot.receipts.proposal);
  const proposalInput = decodeFunctionData({ abi: marketAbi, data: proposalReceipt.input });
  const { terms } = proposalArchive;
  check(proposalInput.functionName === "createProposal" && proposalInput.args[0] === offerId &&
    proposalInput.args[1].toString() === proposalArchive.bidRateMicros &&
    sameHex(proposalInput.args[3].configHash, policy.ref.configHash) &&
    proposalInput.args[3].activationEpoch.toString() === policy.ref.activationEpoch &&
    proposalArchive.id === proposalId.toString() && proposalArchive.offerId === offerId.toString() &&
    sameHex(proposalArchive.buyer, buyer) && sameHex(proposalArchive.consentedPolicyRef.configHash, policy.ref.configHash) &&
    proposalArchive.consentedPolicyRef.activationEpoch === policy.ref.activationEpoch &&
    sameHex(terms.termsHash, termsHash) && terms.sellerNetAtoms === movements[1].atoms &&
    terms.totalBuyerAtoms === totalQuoteAtoms && terms.grossQuoteAtoms === totalQuoteAtoms &&
    settlementTotal(terms.spreadAtoms, terms.penaltyAtoms) === movements[2].atoms,
  "accepted proposal and conserved quote amount");

  const offerReceipt = readReceipt(snapshot.receipts.offer);
  const eurApproval = readReceipt(snapshot.receipts.approvalEur);
  const usdApproval = readReceipt(snapshot.receipts.approvalUsd);
  const offerLog = offerReceipt.logs[0];
  const proposalLog = proposalReceipt.logs[0];
  check(offerLog && proposalLog && sameHex(offerReceipt.to, receipt.to) &&
    sameHex(proposalReceipt.to, receipt.to) && sameHex(offerLog.address, receipt.to) &&
    sameHex(proposalLog.address, receipt.to), "market journey emitters");
  const offerEvent = decodeEventLog({ ...offerLog, abi: marketAbi, eventName: "OfferCreated", topics: [...offerLog.topics] }).args;
  const proposalEvent = decodeEventLog({ ...proposalLog, abi: marketAbi, eventName: "ProposalCreated", topics: [...proposalLog.topics] }).args;
  check(offerEvent.offerId === offerId && sameHex(offerEvent.seller, seller) &&
    proposalEvent.offerId === offerId && proposalEvent.proposalId === proposalId &&
    sameHex(proposalEvent.buyer, buyer), "offer and proposal events");
  for (const [approval, token, owner, atoms] of [
    [eurApproval, baseToken, seller, movements[0].atoms], [usdApproval, quoteToken, buyer, totalQuoteAtoms],
  ] as const) {
    const log = approval.logs[0];
    check(log && sameHex(log.address, token) && sameHex(approval.to, token), "Approval emitter");
    const { args } = decodeEventLog({ ...log, abi: erc20Abi, eventName: "Approval", topics: [...log.topics] });
    check(sameHex(args.owner, owner) && sameHex(args.spender, receipt.to) && args.value.toString() === atoms, "Approval amount and spender");
  }

  return {
    ...confirmedCommon, kind: "settlement", id: "g2-0712", amountAtoms: movements[0].atoms,
    evidence: { receipt: "cross-checked", economics: "cross-checked", policy: "transaction-bound", rules: "not-reconstructed" },
    policy, receipt, movements, totalQuoteAtoms, bidRateMicros: proposalArchive.bidRateMicros,
    spreadAtoms: terms.spreadAtoms, penaltyAtoms: terms.penaltyAtoms,
    offerId: offerId.toString(), proposalId: proposalId.toString(), termsHash, settlementLog,
    sequence: [
      { label: "Oferta", event: "OfferCreated", receipt: offerReceipt },
      { label: "Proposta", event: "ProposalCreated", receipt: proposalReceipt },
      { label: "Autorização EURf", event: "Approval", receipt: eurApproval },
      { label: "Autorização USDf", event: "Approval", receipt: usdApproval },
      { label: "Aceite e liquidação", event: "TradeSettled", receipt },
    ],
    sources: [G2_REPORT, G2_GAS, LOT,
      { label: "Teste de liquidação e atomicidade", href: REPO + "contracts/test/unit/MarketSettlement.t.sol" },
      { label: "Código do contrato Market", href: REPO + "contracts/src/market/Market.sol" },
      { label: "ABI do contrato Market", href: REPO + "packages/chain/src/abi/market.ts" },
    ],
  };
}

function readTransfer(): TransferPassport {
  const receipt = readMined(snapshot.receipts.g1);
  const closeout = g1Closeout.confirmed;
  const { g1: archive } = snapshot.archives;
  const [log] = receipt.logs;
  check(receipt.transactionHash === G1_PASSPORT_HASH && receipt.transactionHash === closeout.txHash &&
    sameHex(receipt.blockHash, hex(closeout.confirmed.blockHash, 32)) &&
    sameHex(receipt.parentBlockHash, hex(closeout.parentBlockHash, 32)) &&
    receipt.blockNumber === closeout.confirmed.blockNumber && receipt.gasUsed === closeout.gasUsed &&
    receipt.status === closeout.receiptStatus && receipt.logs.length === 1 && log && receipt.input === closeout.calldata,
  "G1 closeout and receipt");
  check(snapshot.assetRead.g1Symbol === "EURf" && snapshot.assetRead.g1Decimals === 6, "G1 token binding");
  const input = decodeFunctionData({ abi: erc20Abi, data: receipt.input });
  check(input.functionName === "transfer" && sameHex(input.args[0], hex(closeout.recipient, 20)) &&
    input.args[1].toString() === closeout.amountAtoms && sameHex(closeout.sender, receipt.from) &&
    sameHex(closeout.target, receipt.to), "G1 calldata");
  const movement = toMovement(log, "direct", "EURf", "sender", "recipient", {
    token: receipt.to, from: receipt.from, to: input.args[0], value: input.args[1],
  });
  const policy = readPolicy(archive, receipt, "block-boundaries");
  const { parentPreview, parentSender, receiptSender, parentRecipient, receiptRecipient, parentSupply, receiptSupply } = archive;
  check(parentPreview.failureMask === "0" && parentPreview.primaryFailure === 0 &&
    sameHex(parentPreview.configHash, policy.ref.configHash) &&
    parentPreview.activationEpoch === policy.ref.activationEpoch, "G1 block-parent preview");
  check(BigInt(parentSender) - BigInt(receiptSender) === BigInt(movement.atoms) &&
    BigInt(receiptRecipient) - BigInt(parentRecipient) === BigInt(movement.atoms) && parentSupply === receiptSupply &&
    parentSender === closeout.positionsBefore[0] && parentRecipient === closeout.positionsBefore[1] &&
    parentSupply === closeout.positionsBefore[4] && receiptSender === closeout.positionsAfter[0] &&
    receiptRecipient === closeout.positionsAfter[1] && receiptSupply === closeout.positionsAfter[4], "G1 positions");
  return {
    ...confirmedCommon, kind: "transfer", id: "g1-0712", amountAtoms: movement.atoms, policy, receipt,
    evidence: { receipt: "cross-checked", economics: "cross-checked", policy: "historical-read", rules: "not-reconstructed" },
    movements: [movement],
    positions: [
      { label: "Remetente", before: parentSender, after: receiptSender },
      { label: "Destinatário", before: parentRecipient, after: receiptRecipient },
      { label: "Oferta emitida", before: parentSupply, after: receiptSupply },
    ],
    parentPreview: {
      failureMask: parentPreview.failureMask, availableAt: parentPreview.availableAt, maxIncomingAtoms: parentPreview.maxIncomingAtoms,
    },
    sources: [G1_RECORD, CLOSEOUT, LOT,
      { label: "Teste das rotas de transferência", href: REPO + "contracts/test/unit/TransferRoutes.t.sol" },
      { label: "Código do token permissionado", href: REPO + "contracts/src/token/RestrictedCurrency.sol" },
      { label: "ABI do token permissionado", href: REPO + "packages/chain/src/abi/transfer.ts" },
    ],
  };
}

function readPreventive(): PassportModel {
  const returnData = hex(negative.simulation.negativeReturnData);
  const decoded = decodeErrorResult({ abi: restrictedCurrencyAbi, data: returnData });
  check(negative.status === "REVIEW_ONLY_UNSIGNED" && negative.chainId === CHAIN &&
    negative.simulation.negativeLogs === "0" && negative.simulation.negativeStatus === "0x0" &&
    decoded.errorName === "TransferRestricted" && decoded.args[0] === negative.expectedPolicy.primaryFailure &&
    decoded.args[0] === 3 && decoded.args[1].toString() === negative.expectedPolicy.failureMask &&
    decoded.args[2].toString() === negative.expectedPolicy.availableAt &&
    decoded.args[3].toString() === negative.expectedPolicy.maxIncomingAtoms, "preventive revert data");
  const blockHash = hex(negative.observedBlockHash, 32);
  return {
    kind: "preventive", id: "blocked-0712", chainId: CHAIN, receipt: null,
    documentarySha: DOCUMENTARY_SHA, amountAtoms: negative.transaction.amountAtoms,
    evidence: { receipt: "unavailable", economics: "unavailable", policy: "documented", rules: "simulated" },
    policy: {
      binding: "simulation", blockHash,
      ref: { configHash: hex(negative.expectedPolicy.configHash, 32), activationEpoch: negative.expectedPolicy.activationEpoch },
    },
    simulation: {
      blockNumber: negative.observedAtBlock, observedBlockTime: new Date(Number(negative.blockTimestamp) * 1000).toISOString(),
      contract: hex(negative.transaction.to, 20), returnData, failureMask: negative.expectedPolicy.failureMask,
      gasUsed: negative.simulation.negativeGasUsed, logCount: negative.simulation.negativeLogs,
    },
    sources: [NEGATIVE_RECORD, CLOSEOUT, LOT,
      { label: "Teste das regras de transferência", href: REPO + "contracts/test/unit/Rules.t.sol" },
    ],
  };
}

export function loadPassport(id: PassportId): PassportModel {
  check(snapshot.chainId === CHAIN && g1Closeout.chainId === CHAIN, "Sepolia chain ID");
  if (id === "g1-0712") return readTransfer();
  if (id === "blocked-0712") return readPreventive();
  return readSettlement();
}

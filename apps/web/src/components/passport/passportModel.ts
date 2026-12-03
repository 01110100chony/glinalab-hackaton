import type { Asset, UIntDec } from "@lapllace/contracts-api";
import type { SiteLocale } from "../i18n/messages.ts";
import { formatAtomsParts } from "../integration/atoms.ts";
import type { PassportId } from "./passportLinks.ts";

export type Hex = `0x${string}`;
export type EvidenceStatus =
  | "cross-checked"
  | "transaction-bound"
  | "historical-read"
  | "documented"
  | "simulated"
  | "not-reconstructed"
  | "unavailable";

export type Party = "seller" | "buyer" | "treasury" | "sender" | "recipient";
export const PARTY_LABELS: Record<Party, string> = {
  seller: "Vendedor", buyer: "Comprador", treasury: "Tesouraria",
  sender: "Remetente", recipient: "Destinatário",
};

export interface Observation {
  provider: string;
  observedAt: string;
}

export interface Source {
  label: string;
  href: string;
}

export interface Log {
  logIndex: UIntDec;
  address: Hex;
  topics: readonly [Hex, ...Hex[]];
  data: Hex;
}

export interface Receipt {
  transactionHash: Hex;
  blockHash: Hex;
  blockNumber: UIntDec;
  transactionIndex: UIntDec;
  status: "0x1";
  gasUsed: UIntDec;
  from: Hex;
  to: Hex;
  logs: readonly Log[];
}

export interface MinedReceipt extends Receipt {
  minedAt: string;
  input: Hex;
  parentBlockHash: Hex;
}

export type MovementId = "base" | "seller-net" | "treasury" | "direct";
export interface Movement {
  id: MovementId;
  asset: Asset;
  atoms: UIntDec;
  from: Party;
  to: Party;
  fromAddress: Hex;
  toAddress: Hex;
  log: Log;
}

interface Configuration {
  formatVersion: number;
  eur: { maxConcentrationBps: number; lockDurationSeconds: UIntDec };
  usd: { maxConcentrationBps: number; lockDurationSeconds: UIntDec };
  allowedPairsMask: number;
}

interface PolicyRef {
  configHash: Hex;
  activationEpoch: UIntDec;
}

type PolicyTrace =
  | {
      binding: "acceptance-calldata" | "block-boundaries";
      ref: PolicyRef;
      config: Configuration;
      policyRegistry: Hex;
      eligibilityRegistry: Hex;
      parentBlockHash: Hex;
      blockHash: Hex;
      observation: Observation;
    }
  | {
      binding: "simulation";
      ref: PolicyRef;
      blockHash: Hex;
    };

interface PassportBase {
  id: PassportId;
  chainId: "11155111";
  documentarySha: string;
  sources: readonly Source[];
  amountAtoms: UIntDec;
  evidence: Readonly<{
    receipt: EvidenceStatus;
    economics: EvidenceStatus;
    policy: EvidenceStatus;
    rules: EvidenceStatus;
  }>;
}

interface ConfirmedPassportBase extends PassportBase {
  receipt: MinedReceipt;
  receiptObservations: readonly Observation[];
  assetObservation: Observation;
  policy: Extract<PolicyTrace, { config: Configuration }>;
}

export interface SettlementPassport extends ConfirmedPassportBase {
  kind: "settlement";
  id: "g2-0712";
  movements: readonly [Movement, Movement, Movement];
  totalQuoteAtoms: UIntDec;
  bidRateMicros: UIntDec;
  spreadAtoms: UIntDec;
  penaltyAtoms: UIntDec;
  offerId: UIntDec;
  proposalId: UIntDec;
  termsHash: Hex;
  settlementLog: Log;
  sequence: readonly { label: string; event: string; receipt: Receipt }[];
}

export interface TransferPassport extends ConfirmedPassportBase {
  kind: "transfer";
  id: "g1-0712";
  movements: readonly [Movement];
  positions: readonly { label: string; before: UIntDec; after: UIntDec }[];
  parentPreview: { failureMask: UIntDec; availableAt: UIntDec; maxIncomingAtoms: UIntDec };
}

export interface PreventivePassport extends PassportBase {
  kind: "preventive";
  id: "blocked-0712";
  receipt: null;
  policy: Extract<PolicyTrace, { binding: "simulation" }>;
  simulation: {
    contract: Hex;
    blockNumber: UIntDec;
    observedBlockTime: string;
    failureMask: UIntDec;
    returnData: Hex;
    gasUsed: UIntDec;
    logCount: UIntDec;
  };
}

export type ConfirmedPassport = SettlementPassport | TransferPassport;
export type PassportModel = ConfirmedPassport | PreventivePassport;

export function formatPassportAtoms(atoms: UIntDec, locale: SiteLocale) {
  const amount = formatAtomsParts(atoms, locale);
  return amount.compactFraction === "00" ? amount.whole : amount.compact;
}

export function settlementTotal(sellerNet: UIntDec, treasury: UIntDec): UIntDec {
  return (BigInt(sellerNet) + BigInt(treasury)).toString();
}

export function sameHex(value: unknown, expected: Hex) {
  return typeof value === "string" && value.toLowerCase() === expected.toLowerCase();
}

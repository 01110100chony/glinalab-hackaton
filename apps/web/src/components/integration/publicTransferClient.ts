import {
  RULE_FAILURE,
  SEPOLIA_CHAIN_ID,
  type Asset,
  type RecipientRole,
  type UIntDec,
} from "@lapllace/contracts-api";
import {
  computeCapAtoms,
  formatAtomsParts,
  formatBrasiliaTimestamp,
  formatBpsPercent,
  formatConcentrationRatioBps,
  isCanonicalUintDec,
} from "./atoms.ts";
import { getErrorCatalogEntry } from "./errorCatalog.ts";
import type { ConcentrationMeterProps } from "../transfer/ConcentrationIndicator.tsx";
import type { CompactRuleRow } from "../transfer/RuleVerdict.tsx";

export const PUBLIC_DEMO_AMOUNT_ATOMS: UIntDec = "30000000";
export const PUBLIC_JOURNAL_KEY = "lapllace-i10-public-attempt-v1";
export const SEPOLIA_EXPLORER_TX_BASE = "https://sepolia.etherscan.io/tx/";
export const SEPOLIA_POLICY_DEPLOY_TX =
  "0xfe49e9407dd5304a0b7152658e125a1ce094a21c39488344fe96838742f73b96";
export const SEPOLIA_REGISTRY_DEPLOY_TX =
  "0xbfa4b3c567c9677f25270402a8a080112e63e220df0bb737457b7751e233fe97";

const HASH_PATTERN = /^0x[\da-f]{64}$/i;

export interface PublicAttemptRecord {
  id: string;
  scope: "transfer";
  txHash?: string;
  asset?: Asset;
  recipientRole?: RecipientRole;
  amountAtoms?: UIntDec;
  createdAtEpoch?: UIntDec;
  lastStatus?: "CREATED" | "SIGNED" | "BROADCAST" | "MINED_SUCCESS" | "MINED_REVERT" | "UNKNOWN";
  recoverable?: boolean;
}

export const TRANSFER_SCOPE_HEADER = "X-Lapllace-Action-Scope" as const;
export const TRANSFER_ACTION_SCOPE = "transfer" as const;

export interface ParsedPartySnapshot {
  groupId: string | null;
  balanceAtoms: UIntDec | null;
  groupBalanceAtoms: UIntDec | null;
}

export interface ParsedTransferRead {
  ownLease: boolean;
  requestId: string | null;
  origin: "eth_call";
  chainId: string;
  asset: Asset;
  recipientRole: RecipientRole;
  amountAtoms: UIntDec;
  allowed: boolean;
  materialAllowed: boolean;
  administrativeAllowed: boolean;
  primaryReason: string | null;
  administrativeCode: string | null;
  failureMask: number | null;
  availableAt: UIntDec | null;
  maxIncomingAtoms: UIntDec | null;
  snapshot: {
    blockNumber: UIntDec;
    blockHash: string;
    manifestHash: string;
    blockTimestamp: UIntDec | null;
  };
  policyRef: {
    configHash: string;
    activationEpoch: UIntDec;
    capBps: UIntDec | null;
  };
  sender: ParsedPartySnapshot | null;
  recipient: ParsedPartySnapshot | null;
  supplyAtoms: UIntDec | null;
  raw: Record<string, unknown>;
}

export type ParsedSessionResult =
  | { ok: true; source: "real"; scenario: "transfer"; expiresAt: UIntDec | null }
  | { ok: false; reason: "synthetic" | "invalid" };

export type ParsedReceiptResult =
  | {
      state: "mined";
      status: "success" | "reverted";
      txHash: string;
      blockNumber: UIntDec;
      blockHash: string;
      raw: Record<string, unknown>;
    }
  | {
      state: "pending";
      txHash: string | null;
      statusLabel: string | null;
      raw: Record<string, unknown>;
    }
  | {
      state: "invalid";
    };

export function isValidHexHash(value: unknown): value is string {
  return typeof value === "string" && HASH_PATTERN.test(value);
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readOptionalUintDec(value: unknown): UIntDec | null {
  if (typeof value === "string" && isCanonicalUintDec(value)) return value;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return String(value);
  }
  return null;
}

function parsePartySnapshot(value: unknown): ParsedPartySnapshot | null {
  if (!isObjectRecord(value)) return null;
  const groupId = typeof value.groupId === "string" ? value.groupId : null;
  const balanceAtoms = readOptionalUintDec(value.balanceAtoms);
  const groupBalanceAtoms = readOptionalUintDec(value.groupBalanceAtoms);
  if (!groupId && !balanceAtoms && !groupBalanceAtoms) return null;
  return { groupId, balanceAtoms, groupBalanceAtoms };
}

export function parseTransferReadResponse(
  raw: unknown,
  expected: {
    ownLease: boolean;
    asset: Asset;
    recipientRole: RecipientRole;
    amountAtoms: UIntDec;
  },
): ParsedTransferRead | null {
  if (!isObjectRecord(raw)) return null;
  if (raw.origin !== "eth_call") return null;
  if (raw.chainId !== SEPOLIA_CHAIN_ID) return null;
  if (raw.asset !== expected.asset) return null;
  if (raw.recipientRole !== expected.recipientRole) return null;
  if (raw.amountAtoms !== expected.amountAtoms) return null;

  if (expected.ownLease) {
    if (raw.mode !== undefined) return null;
    if (typeof raw.requestId !== "string" || raw.requestId.trim().length === 0) return null;
  } else {
    if (raw.mode !== "public-read") return null;
  }

  const snapshot = raw.snapshot;
  const policyRef = raw.policyRef;
  const materialResult = raw.materialResult;
  const administrativeResult = raw.administrativeResult;

  if (
    !isObjectRecord(snapshot) ||
    !isObjectRecord(policyRef) ||
    !isObjectRecord(materialResult) ||
    !isObjectRecord(administrativeResult)
  ) {
    return null;
  }

  const blockNumber = readOptionalUintDec(snapshot.blockNumber);
  const activationEpoch = readOptionalUintDec(policyRef.activationEpoch);
  if (
    !blockNumber ||
    !activationEpoch ||
    !isValidHexHash(snapshot.blockHash) ||
    !isValidHexHash(snapshot.manifestHash) ||
    !isValidHexHash(policyRef.configHash)
  ) {
    return null;
  }

  if (
    typeof materialResult.allowed !== "boolean" ||
    typeof administrativeResult.allowed !== "boolean"
  ) {
    return null;
  }

  const primaryReason =
    typeof materialResult.primaryReason === "string" && materialResult.primaryReason.length > 0
      ? materialResult.primaryReason
      : null;
  const administrativeCode =
    typeof administrativeResult.code === "string" && administrativeResult.code.length > 0
      ? administrativeResult.code
      : null;
  const failureMask =
    typeof materialResult.failureMask === "number" && Number.isInteger(materialResult.failureMask)
      ? materialResult.failureMask
      : null;

  return {
    ownLease: expected.ownLease,
    requestId: typeof raw.requestId === "string" ? raw.requestId : null,
    origin: "eth_call",
    chainId: raw.chainId,
    asset: expected.asset,
    recipientRole: expected.recipientRole,
    amountAtoms: expected.amountAtoms,
    allowed: materialResult.allowed && administrativeResult.allowed,
    materialAllowed: materialResult.allowed,
    administrativeAllowed: administrativeResult.allowed,
    primaryReason,
    administrativeCode,
    failureMask,
    availableAt: readOptionalUintDec(materialResult.availableAt),
    maxIncomingAtoms: readOptionalUintDec(materialResult.maxIncomingAtoms),
    snapshot: {
      blockNumber,
      blockHash: snapshot.blockHash,
      manifestHash: snapshot.manifestHash,
      blockTimestamp: readOptionalUintDec(snapshot.blockTimestamp),
    },
    policyRef: {
      configHash: policyRef.configHash,
      activationEpoch,
      capBps: readOptionalUintDec(policyRef.capBps),
    },
    sender: parsePartySnapshot(raw.sender),
    recipient: parsePartySnapshot(raw.recipient),
    supplyAtoms: readOptionalUintDec(raw.supplyAtoms),
    raw,
  };
}

export function parseDemoSessionResponse(raw: unknown): ParsedSessionResult {
  if (!isObjectRecord(raw)) return { ok: false, reason: "invalid" };
  if (raw.source === "synthetic") return { ok: false, reason: "synthetic" };
  if (raw.source !== "real" || raw.scenario !== "transfer") {
    return { ok: false, reason: "invalid" };
  }
  return {
    ok: true,
    source: "real",
    scenario: "transfer",
    expiresAt: readOptionalUintDec(raw.expiresAt),
  };
}

export function parseReceiptResponse(
  raw: unknown,
  expectedTxHash: string | null = null,
): ParsedReceiptResult {
  if (!isObjectRecord(raw)) return { state: "invalid" };

  const discoveredHash = isValidHexHash(raw.txHash) ? raw.txHash : null;
  if (expectedTxHash && discoveredHash && discoveredHash !== expectedTxHash) {
    return { state: "invalid" };
  }

  const receipt = raw.receipt;
  if (isObjectRecord(receipt)) {
    const blockNumber = readOptionalUintDec(receipt.blockNumber);
    if (
      discoveredHash &&
      receipt.origin === "receipt" &&
      blockNumber &&
      isValidHexHash(receipt.blockHash) &&
      (receipt.status === "success" || receipt.status === "reverted")
    ) {
      return {
        state: "mined",
        status: receipt.status,
        txHash: discoveredHash,
        blockNumber,
        blockHash: receipt.blockHash,
        raw,
      };
    }
  }

  return {
    state: "pending",
    txHash: discoveredHash ?? expectedTxHash,
    statusLabel: typeof raw.status === "string" ? raw.status : null,
    raw,
  };
}

export function derivePublicConcentration(
  read: ParsedTransferRead,
  recipientLabel: string,
): ConcentrationMeterProps | null {
  const beforeAtoms = read.recipient?.groupBalanceAtoms;
  const supplyAtoms = read.supplyAtoms;
  if (!beforeAtoms || !supplyAtoms || BigInt(supplyAtoms) === 0n) {
    return null;
  }

  const capBps = read.policyRef.capBps ?? "2500";
  const afterAtoms = (BigInt(beforeAtoms) + BigInt(read.amountAtoms)).toString();
  const capAtoms = computeCapAtoms(supplyAtoms, capBps);
  const exceedsCap =
    BigInt(afterAtoms) > capAtoms || read.primaryReason === "CONCENTRATION_LIMIT";

  return {
    groupLabel: read.recipient?.groupId
      ? `Grupo de destino (${read.recipient.groupId})`
      : `Grupo de destino · ${recipientLabel}`,
    beforePercentBps: formatConcentrationRatioBps(beforeAtoms, supplyAtoms),
    afterPercentBps: formatConcentrationRatioBps(afterAtoms, supplyAtoms),
    capBps,
    exceedsCap,
    known: true,
  };
}

export function buildPublicRuleRows(read: ParsedTransferRead): CompactRuleRow[] {
  const mask = read.failureMask;
  const reason = read.primaryReason ?? read.administrativeCode;

  if (read.allowed) {
    return [
      { id: "eligibility", label: "Participantes", status: "Habilitados", passed: true },
      { id: "jurisdiction", label: "Jurisdição", status: "Rota permitida", passed: true },
      { id: "lockup", label: "Carência", status: "Cumprida", passed: true },
      { id: "concentration", label: "Concentração", status: "Dentro do limite", passed: true },
    ];
  }

  const eligibilityFailed =
    mask !== null
      ? (mask &
          (RULE_FAILURE.origin_not_approved |
            RULE_FAILURE.recipient_not_approved |
            RULE_FAILURE.approval_expired)) !==
        0
      : reason === "PARTY_NOT_APPROVED" || reason === "APPROVAL_EXPIRED";

  const jurisdictionFailed =
    mask !== null ? (mask & RULE_FAILURE.jurisdiction) !== 0 : reason === "JURISDICTION_BLOCKED";

  const lockupFailed =
    mask !== null ? (mask & RULE_FAILURE.lockup) !== 0 : reason === "LOCKUP_ACTIVE";

  const concentrationFailed =
    mask !== null
      ? (mask & RULE_FAILURE.concentration) !== 0
      : reason === "CONCENTRATION_LIMIT";

  const unknownReason =
    !eligibilityFailed && !jurisdictionFailed && !lockupFailed && !concentrationFailed;

  const capPercentLabel = read.policyRef.capBps ? formatBpsPercent(read.policyRef.capBps) : "teto";

  return [
    {
      id: "eligibility",
      label: "Participantes",
      status: eligibilityFailed
        ? "Sem aprovação vigente"
        : unknownReason
          ? "Verificar evidência"
          : "Habilitados",
      passed: !eligibilityFailed && !unknownReason,
    },
    {
      id: "jurisdiction",
      label: "Jurisdição",
      status: jurisdictionFailed ? "Rota bloqueada" : "Permitida",
      passed: !jurisdictionFailed,
    },
    {
      id: "lockup",
      label: "Carência",
      status: lockupFailed
        ? read.availableAt
          ? `Até ${formatBrasiliaTimestamp(read.availableAt)}`
          : "Carência ativa"
        : "Cumprida",
      passed: !lockupFailed,
    },
    {
      id: "concentration",
      label: "Concentração",
      status: concentrationFailed ? `Acima do ${capPercentLabel}` : "Dentro do limite",
      passed: !concentrationFailed,
    },
  ];
}

export function describePublicReason(read: ParsedTransferRead): {
  title: string;
  description: string;
} {
  const code = read.primaryReason ?? read.administrativeCode;
  if (code === "CONCENTRATION_LIMIT") {
    if (read.maxIncomingAtoms && isCanonicalUintDec(read.maxIncomingAtoms)) {
      const maxParts = formatAtomsParts(read.maxIncomingAtoms);
      return {
        title: "Limite do grupo excedido.",
        description: `Esta quantidade ultrapassa o limite de concentração. Reduza o valor para até ${maxParts.compact} ${read.asset} ou escolha outro destinatário.`,
      };
    }
    return {
      title: "Limite do grupo excedido.",
      description: "Esta quantidade ultrapassa o limite de concentração. Reduza o valor ou escolha outro destinatário.",
    };
  }

  if (code === "LOCKUP_ACTIVE") {
    if (read.availableAt && read.snapshot.blockTimestamp) {
      const diffSec = Number(BigInt(read.availableAt) - BigInt(read.snapshot.blockTimestamp));
      if (Number.isFinite(diffSec) && diffSec > 0) {
        const days = Math.ceil(diffSec / 86400);
        return {
          title: "Carência em andamento.",
          description: `Aguarde mais ${days === 1 ? "1 dia" : `${days} dias`} para transferir (liberação em ${formatBrasiliaTimestamp(read.availableAt)}).`,
        };
      }
    }
    return {
      title: "Carência em andamento.",
      description: read.availableAt
        ? `Aguarde o fim da carência em ${formatBrasiliaTimestamp(read.availableAt)}.`
        : "O prazo mínimo de carência ainda não foi concluído.",
    };
  }

  if (code === "PARTY_NOT_APPROVED") {
    return {
      title: "Participante sem aprovação.",
      description: "A carteira destinatária precisa de aprovação no registro de elegibilidade.",
    };
  }

  const entry = getErrorCatalogEntry(code);
  return {
    title: entry.title,
    description: entry.message,
  };
}

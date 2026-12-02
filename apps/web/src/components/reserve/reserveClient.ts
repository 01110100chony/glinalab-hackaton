import type { UIntDec } from "@lapllace/contracts-api";
import { isCanonicalUintDec } from "../integration/atoms.ts";
import { isValidHexHash } from "../integration/publicTransferClient.ts";

export type ReserveAutomaticGuard = "MISSING" | "EXPIRED" | "INSUFFICIENT" | "CLEAR";

export interface ReserveAttestationData {
  coverageAtoms: UIntDec;
  observedAt: UIntDec;
  validUntil: UIntDec;
  nonce: UIntDec;
}

export interface ReservePilotSnapshot {
  sourceKind: "eth_call" | "local-reference";
  originLabel: string;
  chainId: string;
  target: string;
  snapshot: {
    blockNumber: UIntDec;
    blockHash: string;
    blockTimestamp: UIntDec;
  };
  custodian: string;
  minter: string;
  attestation: ReserveAttestationData | null;
  totalSupplyAtoms: UIntDec;
  coverageAtoms: UIntDec | null;
  headroomAtoms: UIntDec;
  mintCapacityAtoms: UIntDec;
  manualPause: boolean;
  automaticGuard: ReserveAutomaticGuard;
}

export type ReservePilotFetchOutcome =
  | { ok: true; data: ReservePilotSnapshot }
  | { ok: false; status: number; code: string; message: string };

const ADDRESS_RE = /^0x[0-9a-f]{40}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readDec(value: unknown): UIntDec | null {
  if (typeof value === "string" && isCanonicalUintDec(value)) return value;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return String(value);
  return null;
}

export function parseReservePilotResponse(raw: unknown): ReservePilotSnapshot | null {
  if (!isRecord(raw) || raw.origin !== "eth_call") return null;
  if (
    typeof raw.chainId !== "string" ||
    typeof raw.target !== "string" ||
    !ADDRESS_RE.test(raw.target) ||
    typeof raw.custodian !== "string" ||
    !ADDRESS_RE.test(raw.custodian) ||
    typeof raw.minter !== "string" ||
    !ADDRESS_RE.test(raw.minter) ||
    typeof raw.manualPause !== "boolean" ||
    !["MISSING", "EXPIRED", "INSUFFICIENT", "CLEAR"].includes(String(raw.automaticGuard))
  ) {
    return null;
  }

  if (!isRecord(raw.snapshot)) return null;
  const blockNumber = readDec(raw.snapshot.blockNumber);
  const blockTimestamp = readDec(raw.snapshot.blockTimestamp);
  if (!blockNumber || !blockTimestamp || !isValidHexHash(raw.snapshot.blockHash)) return null;

  const totalSupplyAtoms = readDec(raw.totalSupplyAtoms);
  const headroomAtoms = readDec(raw.headroomAtoms);
  const mintCapacityAtoms = readDec(raw.mintCapacityAtoms);
  const coverageAtoms = raw.coverageAtoms === null ? null : readDec(raw.coverageAtoms);
  if (!totalSupplyAtoms || !headroomAtoms || !mintCapacityAtoms) return null;
  if (raw.coverageAtoms !== null && coverageAtoms === null) return null;

  let attestation: ReserveAttestationData | null = null;
  if (raw.attestation !== null) {
    if (!isRecord(raw.attestation)) return null;
    const cov = readDec(raw.attestation.coverageAtoms);
    const observedAt = readDec(raw.attestation.observedAt);
    const validUntil = readDec(raw.attestation.validUntil);
    const nonce = readDec(raw.attestation.nonce);
    if (!cov || !observedAt || !validUntil || !nonce) return null;
    attestation = { coverageAtoms: cov, observedAt, validUntil, nonce };
  }

  return {
    sourceKind: "eth_call",
    originLabel: "Leitura canônica única do piloto (eth_call)",
    chainId: raw.chainId,
    target: raw.target,
    snapshot: {
      blockNumber,
      blockHash: raw.snapshot.blockHash,
      blockTimestamp,
    },
    custodian: raw.custodian,
    minter: raw.minter,
    attestation,
    totalSupplyAtoms,
    coverageAtoms,
    headroomAtoms,
    mintCapacityAtoms,
    manualPause: raw.manualPause,
    automaticGuard: raw.automaticGuard as ReserveAutomaticGuard,
  };
}

export async function fetchReservePilot(
  fetcher: typeof fetch = fetch,
): Promise<ReservePilotFetchOutcome> {
  try {
    const response = await fetcher("/api/reserve-pilot", { cache: "no-store" });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const code = isRecord(body) && typeof body.code === "string" ? body.code : "SNAPSHOT_UNAVAILABLE";
      const message =
        isRecord(body) && typeof body.message === "string"
          ? body.message
          : "Piloto de lastro indisponível ou sem configuração ativa neste ambiente.";
      return { ok: false, status: response.status, code, message };
    }
    const parsed = parseReservePilotResponse(body);
    if (!parsed) {
      return {
        ok: false,
        status: 502,
        code: "SNAPSHOT_UNAVAILABLE",
        message: "Leitura do piloto de lastro fora do contrato v1.",
      };
    }
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      status: 503,
      code: "SNAPSHOT_UNAVAILABLE",
      message: "Não foi possível consultar o monitor de lastro.",
    };
  }
}

export interface LocalReserveScenarioPreset {
  id:
    | "clear-margin"
    | "insufficient-denied"
    | "expired-attestation"
    | "missing-attestation"
    | "manual-pause"
    | "resumed-after-observation";
  label: string;
  summary: string;
  data: ReservePilotSnapshot;
}

const TARGET_ADDR = "0x3333333333333333333333333333333333333333";
const CUSTODIAN_ADDR = "0x4444444444444444444444444444444444444444";
const MINTER_ADDR = "0x5555555555555555555555555555555555555555";

export const LOCAL_RESERVE_SCENARIOS: ReadonlyArray<LocalReserveScenarioPreset> = [
  {
    id: "clear-margin",
    label: "Cobertura suficiente (60 / 100 PILOT)",
    summary: "Emissão autorizada dentro da margem restante de 40,00 PILOT.",
    data: {
      sourceKind: "local-reference",
      originLabel: "Cenário local rotulado · Piloto Anvil de referência",
      chainId: "31337",
      target: TARGET_ADDR,
      snapshot: {
        blockNumber: "210",
        blockHash: `0x${"61".repeat(32)}`,
        blockTimestamp: "1796016000",
      },
      custodian: CUSTODIAN_ADDR,
      minter: MINTER_ADDR,
      attestation: {
        coverageAtoms: "100000000",
        observedAt: "1796015400",
        validUntil: "1796102400",
        nonce: "1",
      },
      totalSupplyAtoms: "60000000",
      coverageAtoms: "100000000",
      headroomAtoms: "40000000",
      mintCapacityAtoms: "40000000",
      manualPause: false,
      automaticGuard: "CLEAR",
    },
  },
  {
    id: "insufficient-denied",
    label: "Queda de cobertura · Recusa automática",
    summary:
      "Lastro caiu para 50,00 PILOT abaixo da oferta de 60,00 PILOT; novo mint recusado automaticamente sem alterar a supply.",
    data: {
      sourceKind: "local-reference",
      originLabel: "Cenário local rotulado · Piloto Anvil de referência",
      chainId: "31337",
      target: TARGET_ADDR,
      snapshot: {
        blockNumber: "214",
        blockHash: `0x${"62".repeat(32)}`,
        blockTimestamp: "1796019000",
      },
      custodian: CUSTODIAN_ADDR,
      minter: MINTER_ADDR,
      attestation: {
        coverageAtoms: "50000000",
        observedAt: "1796018700",
        validUntil: "1796102400",
        nonce: "2",
      },
      totalSupplyAtoms: "60000000",
      coverageAtoms: "50000000",
      headroomAtoms: "0",
      mintCapacityAtoms: "0",
      manualPause: false,
      automaticGuard: "INSUFFICIENT",
    },
  },
  {
    id: "expired-attestation",
    label: "Atestação expirada",
    summary: "Atestação venceu antes do bloco atual; emissão bloqueada até nova observação.",
    data: {
      sourceKind: "local-reference",
      originLabel: "Cenário local rotulado · Piloto Anvil de referência",
      chainId: "31337",
      target: TARGET_ADDR,
      snapshot: {
        blockNumber: "240",
        blockHash: `0x${"63".repeat(32)}`,
        blockTimestamp: "1796105000",
      },
      custodian: CUSTODIAN_ADDR,
      minter: MINTER_ADDR,
      attestation: {
        coverageAtoms: "100000000",
        observedAt: "1796015400",
        validUntil: "1796102400",
        nonce: "1",
      },
      totalSupplyAtoms: "60000000",
      coverageAtoms: "100000000",
      headroomAtoms: "40000000",
      mintCapacityAtoms: "0",
      manualPause: false,
      automaticGuard: "EXPIRED",
    },
  },
  {
    id: "missing-attestation",
    label: "Atestação ausente",
    summary: "Contrato inicial ainda sem declaração publicada pelo custodiante.",
    data: {
      sourceKind: "local-reference",
      originLabel: "Cenário local rotulado · Piloto Anvil de referência",
      chainId: "31337",
      target: TARGET_ADDR,
      snapshot: {
        blockNumber: "201",
        blockHash: `0x${"64".repeat(32)}`,
        blockTimestamp: "1796012000",
      },
      custodian: CUSTODIAN_ADDR,
      minter: MINTER_ADDR,
      attestation: null,
      totalSupplyAtoms: "0",
      coverageAtoms: null,
      headroomAtoms: "0",
      mintCapacityAtoms: "0",
      manualPause: false,
      automaticGuard: "MISSING",
    },
  },
  {
    id: "manual-pause",
    label: "Pausa administrativa ativa",
    summary:
      "Cobertura em dia (100,00 PILOT), porém o administrador acionou a pausa manual. Capacidade efetiva zerada.",
    data: {
      sourceKind: "local-reference",
      originLabel: "Cenário local rotulado · Piloto Anvil de referência",
      chainId: "31337",
      target: TARGET_ADDR,
      snapshot: {
        blockNumber: "212",
        blockHash: `0x${"65".repeat(32)}`,
        blockTimestamp: "1796017200",
      },
      custodian: CUSTODIAN_ADDR,
      minter: MINTER_ADDR,
      attestation: {
        coverageAtoms: "100000000",
        observedAt: "1796015400",
        validUntil: "1796102400",
        nonce: "1",
      },
      totalSupplyAtoms: "60000000",
      coverageAtoms: "100000000",
      headroomAtoms: "40000000",
      mintCapacityAtoms: "0",
      manualPause: true,
      automaticGuard: "CLEAR",
    },
  },
  {
    id: "resumed-after-observation",
    label: "Retomada após nova observação (90 / 100 PILOT)",
    summary:
      "Custodiante publicou novo atestado (nonce 3) e a emissão atingiu 90,00 PILOT com 10,00 PILOT de margem.",
    data: {
      sourceKind: "local-reference",
      originLabel: "Cenário local rotulado · Piloto Anvil de referência",
      chainId: "31337",
      target: TARGET_ADDR,
      snapshot: {
        blockNumber: "225",
        blockHash: `0x${"66".repeat(32)}`,
        blockTimestamp: "1796023000",
      },
      custodian: CUSTODIAN_ADDR,
      minter: MINTER_ADDR,
      attestation: {
        coverageAtoms: "100000000",
        observedAt: "1796022600",
        validUntil: "1796109000",
        nonce: "3",
      },
      totalSupplyAtoms: "90000000",
      coverageAtoms: "100000000",
      headroomAtoms: "10000000",
      mintCapacityAtoms: "10000000",
      manualPause: false,
      automaticGuard: "CLEAR",
    },
  },
];

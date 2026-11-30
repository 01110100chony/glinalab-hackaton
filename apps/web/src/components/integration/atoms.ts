import { ATOM_SCALE, BPS_SCALE, type UIntDec } from "@lapllace/contracts-api";

const DECIMAL_INPUT_PATTERN = /^(\d+)(?:[.,](\d{1,6}))?$/;
const CANONICAL_UINT_PATTERN = /^(0|[1-9][0-9]*)$/;

export interface FormattedAtomParts {
  whole: string;
  mainFraction: string;
  microFraction: string;
  full: string;
}

export type ParseAtomsResult =
  | { ok: true; atoms: UIntDec }
  | { ok: false; reason: string };

export function isCanonicalUintDec(value: string): boolean {
  return CANONICAL_UINT_PATTERN.test(value);
}

/**
 * Converts a user-entered decimal string (up to 6 decimal places, comma or dot)
 * to a canonical decimal integer string in 10^-6 atoms without using floats.
 */
export function parseDecimalToAtoms(raw: string): ParseAtomsResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: "Informe uma quantidade positiva com até 6 casas decimais." };
  }

  const normalized = trimmed.replace(/\s+/g, "");
  const match = DECIMAL_INPUT_PATTERN.exec(normalized);
  if (!match) {
    return {
      ok: false,
      reason: "Formato inválido. Use apenas dígitos e até 6 casas decimais (ex.: 30 ou 30,500000).",
    };
  }

  const wholePart = BigInt(match[1]);
  const fracRaw = match[2] ?? "";
  const fracPadded = fracRaw.padEnd(6, "0");
  const totalAtoms = wholePart * ATOM_SCALE + BigInt(fracPadded);

  if (totalAtoms <= 0n) {
    return { ok: false, reason: "A quantidade deve ser maior que zero." };
  }

  return { ok: true, atoms: totalAtoms.toString() };
}

function groupThousandsPtBr(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatAtomsParts(atoms: UIntDec): FormattedAtomParts {
  if (!isCanonicalUintDec(atoms)) {
    return { whole: "0", mainFraction: "00", microFraction: "0000", full: "0,000000" };
  }
  const value = BigInt(atoms);
  const whole = groupThousandsPtBr((value / ATOM_SCALE).toString());
  const remainder = (value % ATOM_SCALE).toString().padStart(6, "0");
  const mainFraction = remainder.slice(0, 2);
  const microFraction = remainder.slice(2, 6);
  return {
    whole,
    mainFraction,
    microFraction,
    full: `${whole},${mainFraction}${microFraction}`,
  };
}

export function formatBpsPercent(bps: UIntDec): string {
  if (!isCanonicalUintDec(bps)) return "0,00%";
  const value = BigInt(bps);
  const whole = (value / 100n).toString();
  const hundredths = (value % 100n).toString().padStart(2, "0");
  return `${whole},${hundredths}%`;
}

export function formatConcentrationRatioBps(balanceAtoms: UIntDec, supplyAtoms: UIntDec): UIntDec {
  if (!isCanonicalUintDec(balanceAtoms) || !isCanonicalUintDec(supplyAtoms)) return "0";
  const supply = BigInt(supplyAtoms);
  if (supply === 0n) return "0";
  const bps = (BigInt(balanceAtoms) * BPS_SCALE) / supply;
  return bps.toString();
}

/**
 * Mirrors floor(fixedSupply * capBps / 10_000) in BigInt for fixture presentation.
 * Real execution and authoritative checks stay in Solidity contracts.
 */
export function computeCapAtoms(fixedSupplyAtoms: UIntDec, capBps: UIntDec): bigint {
  const supply = BigInt(fixedSupplyAtoms);
  const bps = BigInt(capBps);
  return (supply / BPS_SCALE) * bps + ((supply % BPS_SCALE) * bps) / BPS_SCALE;
}

export function formatDurationPtBr(seconds: UIntDec): string {
  if (!isCanonicalUintDec(seconds)) return "0 s";
  const sec = BigInt(seconds);
  const days = sec / 86_400n;
  const formattedSeconds = groupThousandsPtBr(sec.toString());
  if (days >= 1n && sec % 86_400n === 0n) {
    return `${days.toString()} ${days === 1n ? "dia" : "dias"} (${formattedSeconds} s)`;
  }
  return `${formattedSeconds} s`;
}

export function formatBrasiliaTimestamp(epochSeconds: UIntDec): string {
  if (!isCanonicalUintDec(epochSeconds)) return "—";
  const ms = Number(BigInt(epochSeconds) * 1000n);
  if (!Number.isSafeInteger(ms)) return `${epochSeconds} s`;
  const formatter = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${formatter.format(new Date(ms))} BRT`;
}

export interface JurisdictionCell {
  fromCode: number;
  toCode: number;
  fromLabel: string;
  toLabel: string;
  allowed: boolean;
}

const JURISDICTION_LABELS = ["0 · Desconhecida", "1 · Jurisdição A", "2 · Jurisdição B", "3 · Jurisdição C"] as const;

export function decodePairsMask(pairsMask: UIntDec): JurisdictionCell[] {
  const mask = isCanonicalUintDec(pairsMask) ? BigInt(pairsMask) : 0n;
  const cells: JurisdictionCell[] = [];
  for (let fromCode = 0; fromCode < 4; fromCode += 1) {
    for (let toCode = 0; toCode < 4; toCode += 1) {
      const bit = BigInt(fromCode * 4 + toCode);
      const allowed = fromCode !== 0 && toCode !== 0 && ((mask >> bit) & 1n) === 1n;
      cells.push({
        fromCode,
        toCode,
        fromLabel: JURISDICTION_LABELS[fromCode],
        toLabel: JURISDICTION_LABELS[toCode],
        allowed,
      });
    }
  }
  return cells;
}

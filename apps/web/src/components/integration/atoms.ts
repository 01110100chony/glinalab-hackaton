import type { SiteLocale } from "../i18n/messages";
import { ATOM_SCALE, BPS_SCALE, type UIntDec } from "@lapllace/contracts-api";

const DECIMAL_INPUT_PATTERN = /^(\d+)(?:[.,](\d{1,6}))?$/;
const CANONICAL_UINT_PATTERN = /^(0|[1-9][0-9]*)$/;

export interface FormattedAtomParts {
  whole: string;
  mainFraction: string;
  microFraction: string;
  compactFraction: string;
  compact: string;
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
      reason: "Use apenas dígitos e até 6 casas decimais (ex.: 30 ou 20,000001).",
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

export function decimalSeparator(locale: SiteLocale) {
  return locale === "en" ? "." : ",";
}

function groupThousands(digits: string, locale: SiteLocale): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, locale === "en" ? "," : ".");
}

/**
 * Formats integer atoms (10^-6) for display without floats.
 * Compact form strips trailing zeros down to 2 decimals ("150,000000" -> "150,00")
 * while preserving every significant micro-decimal ("20,000001" stays "20,000001").
 */
export function formatAtomsParts(atoms: UIntDec, locale: SiteLocale = "pt-BR"): FormattedAtomParts {
  const mark = decimalSeparator(locale);
  if (!isCanonicalUintDec(atoms)) {
    return {
      whole: "0",
      mainFraction: "00",
      microFraction: "0000",
      compactFraction: "00",
      compact: "0" + mark + "00",
      full: "0" + mark + "000000",
    };
  }
  const value = BigInt(atoms);
  const whole = groupThousands((value / ATOM_SCALE).toString(), locale);
  const remainder = (value % ATOM_SCALE).toString().padStart(6, "0");
  const mainFraction = remainder.slice(0, 2);
  const microFraction = remainder.slice(2, 6);
  const trimmed = remainder.replace(/0+$/, "");
  const compactFraction = trimmed.length <= 2 ? mainFraction : trimmed;
  return {
    whole,
    mainFraction,
    microFraction,
    compactFraction,
    compact: `${whole}${mark}${compactFraction}`,
    full: `${whole}${mark}${mainFraction}${microFraction}`,
  };
}

export function formatAtomsInput(atoms: UIntDec, locale: SiteLocale = "pt-BR"): string {
  const mark = decimalSeparator(locale);
  if (!isCanonicalUintDec(atoms)) return "0" + mark + "00";
  const value = BigInt(atoms);
  const whole = (value / ATOM_SCALE).toString();
  const remainder = (value % ATOM_SCALE).toString().padStart(6, "0");
  const trimmed = remainder.replace(/0+$/, "");
  const frac = trimmed.length <= 2 ? remainder.slice(0, 2) : trimmed;
  return `${whole}${mark}${frac}`;
}

export function formatBpsPercent(bps: UIntDec, locale: SiteLocale = "pt-BR"): string {
  const mark = decimalSeparator(locale);
  if (!isCanonicalUintDec(bps)) return "0" + mark + "00%";
  const value = BigInt(bps);
  const whole = (value / 100n).toString();
  const hundredths = (value % 100n).toString().padStart(2, "0");
  return hundredths === "00" ? `${whole}%` : `${whole}${mark}${hundredths}%`;
}

export function formatConcentrationRatioBps(balanceAtoms: UIntDec, supplyAtoms: UIntDec): UIntDec {
  if (!isCanonicalUintDec(balanceAtoms) || !isCanonicalUintDec(supplyAtoms)) return "0";
  const supply = BigInt(supplyAtoms);
  if (supply === 0n) return "0";
  const bps = (BigInt(balanceAtoms) * BPS_SCALE) / supply;
  return bps.toString();
}

export function formatRatioPercentExact(numeratorAtoms: UIntDec, supplyAtoms: UIntDec): string {
  if (!isCanonicalUintDec(numeratorAtoms) || !isCanonicalUintDec(supplyAtoms)) return "0%";
  const supply = BigInt(supplyAtoms);
  if (supply === 0n) return "0%";
  // Scale to 10^-2 percent (basis points) using integer division
  const bps = (BigInt(numeratorAtoms) * BPS_SCALE) / supply;
  return formatBpsPercent(bps.toString());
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

export function formatDurationPtBr(seconds: UIntDec, locale: SiteLocale = "pt-BR"): string {
  if (!isCanonicalUintDec(seconds)) return "0 s";
  const sec = BigInt(seconds);
  const days = sec / 86_400n;
  const formattedSeconds = groupThousands(sec.toString(), locale);
  if (days >= 1n && sec % 86_400n === 0n) {
    const unit = locale === "en" ? (days === 1n ? "day" : "days") : (days === 1n ? "dia" : "dias");
    return `${days.toString()} ${unit} (${formattedSeconds} s)`;
  }
  return `${formattedSeconds} s`;
}

export function formatBrasiliaTimestamp(epochSeconds: UIntDec, locale: SiteLocale = "pt-BR"): string {
  if (!isCanonicalUintDec(epochSeconds)) return "—";
  const ms = Number(BigInt(epochSeconds) * 1000n);
  if (!Number.isSafeInteger(ms)) return `${epochSeconds} s`;
  const formatter = new Intl.DateTimeFormat(locale, {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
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

const JURISDICTION_LABELS = [
  "0 · Desconhecida",
  "1 · Jurisdição A",
  "2 · Jurisdição B",
  "3 · Jurisdição C",
] as const;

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

export function abbreviateHex(hex: string | null | undefined, head = 10, tail = 8): string {
  if (!hex) return "Indisponível";
  if (hex.length <= head + tail + 3) return hex;
  return `${hex.slice(0, head)}…${hex.slice(-tail)}`;
}

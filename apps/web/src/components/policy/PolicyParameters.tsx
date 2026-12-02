"use client";

import type { SiteLocale } from "../i18n/messages";
import { useLocale } from "../i18n/LocaleProvider";
import { useId, type ReactElement } from "react";
import type { PolicyConfigJson } from "@lapllace/contracts-api";
import { decodePairsMask, formatBpsPercent, formatDurationPtBr } from "../integration/atoms";
import styles from "./PolicyStudio.module.css";

const assets = [["eur", "EURf"], ["usd", "USDf"]] as const;
const jurisdictions = ["", "A", "B", "C"];
const presets = [[0, "Sem carência"], [7, "7 dias"], [14, "14 dias"], [30, "30 dias"]] as const;

export type PolicyChangeField = "eur.capBps" | "usd.capBps" | "eur.lockDurationSeconds" | "usd.lockDurationSeconds" | "pairsMask";

export function policyChanges(baseline: PolicyConfigJson, candidate: PolicyConfigJson, locale: SiteLocale = "pt-BR") {
  const changes: { field: PolicyChangeField; label: string; before: string; after: string; effect: string }[] = [];
  for (const [key, asset] of assets) {
    const previous = baseline[key];
    const proposed = candidate[key];
    if (previous.capBps !== proposed.capBps) {
      const after = formatBpsPercent(proposed.capBps, locale);
      changes.push({ field: `${key}.capBps`, label: `Concentração por grupo · ${asset}`,
        before: formatBpsPercent(previous.capBps, locale), after,
        effect: `Cada grupo poderá concentrar até ${after} da oferta fixa de ${asset}.` });
    }
    if (previous.lockDurationSeconds !== proposed.lockDurationSeconds) {
      const after = shortDuration(proposed.lockDurationSeconds, locale);
      changes.push({ field: `${key}.lockDurationSeconds`, label: `Carência · ${asset}`,
        before: shortDuration(previous.lockDurationSeconds, locale), after,
        effect: proposed.lockDurationSeconds === "0" ? `A transferência de ${asset} ficará sem carência.` :
          `O grupo remetente deverá cumprir ${after} de carência para transferir ${asset}.` });
    }
  }
  const before = BigInt(baseline.pairsMask);
  const after = BigInt(candidate.pairsMask);
  const changed = before ^ after;
  for (const cell of decodePairsMask(candidate.pairsMask)) {
    if (!cell.fromCode || !cell.toCode) continue;
    const bit = 1n << BigInt(4 * cell.fromCode + cell.toCode);
    if (!(changed & bit)) continue;
    const route = `${jurisdictions[cell.fromCode]} → ${jurisdictions[cell.toCode]}`;
    changes.push({ field: "pairsMask", label: `Jurisdições · ${route}`, before: cell.allowed ? "Bloqueada" : "Permitida",
      after: cell.allowed ? "Permitida" : "Bloqueada", effect: `Altera o sentido ${route}.` });
  }
  return changes;
}

function shortDuration(seconds: string, locale: SiteLocale) {
  return formatDurationPtBr(seconds, locale).split(" (")[0];
}

export function PolicyParameters({ baseline, candidate, update, disabled, focusFields }: {
  baseline: PolicyConfigJson;
  candidate: PolicyConfigJson;
  update: (next: PolicyConfigJson) => void;
  disabled?: boolean;
  focusFields?: ReadonlySet<PolicyChangeField>;
}) {
  const { t } = useLocale();
  const id = useId();
  const controls = assets.flatMap<{ field: PolicyChangeField; element: ReactElement }>(([key, asset]) => {
    const cap = Number(candidate[key].capBps) / 100;
    const setCap = (value: number) => {
      const bps = Math.round(value * 100);
      if (Number.isFinite(bps) && bps >= 1 && bps <= 10_000) {
        update({ ...candidate, [key]: { ...candidate[key], capBps: String(bps) } });
      }
    };
    const setLock = (seconds: string) => {
      if (/^(?:0|[1-9]\d{0,19})$/.test(seconds) && BigInt(seconds) < (1n << 64n)) {
        update({ ...candidate, [key]: { ...candidate[key], lockDurationSeconds: seconds } });
      }
    };
    return [
      { field: `${key}.capBps` as const, element: (
        <div className={styles.controlGroup} key={`${key}-cap`}>
          <label className={styles.controlLabel} htmlFor={`${id}-${key}-cap`}>{t("Limite por grupo ·") + " "}{t(asset)}</label>
          <div className={styles.sliderRow}>
            <input id={`${id}-${key}-cap`} type="range" min={0.01} max={100} step={0.01} value={cap}
              className={styles.rangeInput} data-testid={`policy-${key}-cap-slider`} onChange={(event) => setCap(event.target.valueAsNumber)} />
            <label className={styles.unitInput}>
              <span className="visually-hidden">{t("Percentual máximo") + " "}{t(asset)}</span>
              <input className={styles.numberBox} type="number" min={0.01} max={100} step={0.01} value={cap}
                onChange={(event) => setCap(event.target.valueAsNumber)} />
              <span aria-hidden="true">%</span>
            </label>
          </div>
        </div>
      ) },
      { field: `${key}.lockDurationSeconds` as const, element: (
        <div className={styles.controlGroup} key={`${key}-lock`}>
          <label className={styles.controlLabel} htmlFor={`${id}-${key}-lock`}>{t("Carência ·") + " "}{t(asset)}</label>
          <div className={styles.presetRow}>
            {presets.map(([days, label]) => {
              const seconds = String(days * 86_400);
              return <button type="button" key={seconds} className={styles.presetBtn}
                aria-pressed={candidate[key].lockDurationSeconds === seconds} onClick={() => setLock(seconds)}>{t(label)}</button>;
            })}
          </div>
          <div className={styles.unitInput}>
            <input id={`${id}-${key}-lock`} className={`${styles.numberBox} ${styles.durationInput}`} type="text"
              inputMode="numeric" size={9} value={candidate[key].lockDurationSeconds}
              onChange={(event) => setLock(event.target.value.replace(/^0+(?=\d)/, ""))} />
            <span>{t("segundos")}</span>
          </div>
        </div>
      ) },
    ];
  });
  const directional = decodePairsMask(candidate.pairsMask).filter((cell) => cell.fromCode && cell.toCode);
  const original = BigInt(baseline.pairsMask);
  controls.push({ field: "pairsMask", element: (
    <div className={styles.controlGroup} key="routes">
      <p className={styles.controlLabel}>{t("Rotas permitidas por sentido")}</p>
      <table className={styles.matrix} data-testid="jurisdiction-matrix">
        <thead><tr><th scope="col">{t("Origem → destino")}</th>{jurisdictions.slice(1).map((key) => <th key={key} scope="col">{t(key)}</th>)}</tr></thead>
        <tbody>
          {jurisdictions.slice(1).map((from, index) => (
            <tr key={from}>
              <th scope="row">{t("Jurisdição") + " "}{t(from)}</th>
              {directional.filter(({ fromCode }) => fromCode === index + 1).map(({ fromCode, toCode, allowed }) => {
                const bit = 1n << BigInt(fromCode * 4 + toCode);
                const mask = BigInt(candidate.pairsMask);
                const edited = ((mask ^ original) & bit) !== 0n;
                return <td key={toCode}><button type="button" aria-label={t(`Permitir ${from} para ${jurisdictions[toCode]}`)}
                  aria-pressed={allowed} className={`${styles.matrixToggle} ${edited ? styles.cellChanged : ""}`}
                  onClick={() => update({ ...candidate, pairsMask: (mask ^ bit).toString() })}>
                  <span aria-hidden="true">{allowed ? "✓" : "—"}</span>
                </button></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) });

  const render = (fields: typeof controls) => fields.map(({ element }) => element);
  const visible = focusFields?.size ? controls.filter(({ field }) => focusFields.has(field)) : controls;
  const other = controls.filter((control) => !visible.includes(control));
  return (
    <fieldset className={styles.parameterFields} disabled={disabled}>
      <legend className="visually-hidden">{t("Parâmetros da candidata")}</legend>
      {render(visible)}
      {other.length > 0 && <details className={styles.disclosure}>
        <summary>{t("Demais parâmetros")}</summary>
        {render(other)}
      </details>}
    </fieldset>
  );
}

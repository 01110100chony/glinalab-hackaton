"use client";

import type { UIntDec } from "@lapllace/contracts-api";
import { formatBpsPercent, isCanonicalUintDec } from "../integration/atoms";
import styles from "./ConcentrationIndicator.module.css";

export interface ConcentrationMeterProps {
  groupLabel: string;
  beforePercentBps: UIntDec;
  afterPercentBps: UIntDec;
  capBps: UIntDec;
  exceedsCap: boolean;
  known?: boolean;
}

export function ConcentrationIndicator({
  groupLabel,
  beforePercentBps,
  afterPercentBps,
  capBps,
  exceedsCap,
  known = true,
}: ConcentrationMeterProps) {
  if (
    !known ||
    !isCanonicalUintDec(beforePercentBps) ||
    !isCanonicalUintDec(afterPercentBps) ||
    !isCanonicalUintDec(capBps)
  ) {
    return (
      <p className={styles.unavailableNote} data-testid="concentration-unavailable">
        Projeção de concentração indisponível nesta consulta.
      </p>
    );
  }

  const beforePct = Number(beforePercentBps) / 100;
  const afterPct = Number(afterPercentBps) / 100;
  const capPct = Number(capBps) / 100;

  // Dynamic declared scale: never clips projections silently above 30%
  const rawMax = Math.max(30, capPct + 5, afterPct);
  const scalePct = Math.min(100, Math.max(30, Math.ceil(rawMax / 5) * 5));

  const beforeLeft = Math.min(100, Math.max(0, (beforePct / scalePct) * 100));
  const afterWidth = Math.min(100, Math.max(0, (afterPct / scalePct) * 100));
  const limitLeft = Math.min(100, Math.max(0, (capPct / scalePct) * 100));

  const beforeText = formatBpsPercent(beforePercentBps);
  const afterText = formatBpsPercent(afterPercentBps);
  const capText = formatBpsPercent(capBps);
  const scaleText = `${scalePct}%`;

  return (
    <div className={styles.root} data-testid="concentration-indicator" data-build-layer="leaf">
      <div className={styles.header}>
        <span>{groupLabel}</span>
        <strong
          className={`${styles.values} ${exceedsCap ? styles.valuesBlocked : ""} tabular-nums`}
          data-testid="concentration-summary"
        >
          {beforeText} → {afterText}
        </strong>
      </div>

      <div
        className={styles.track}
        role="img"
        aria-label={`Concentração do grupo: atual ${beforeText}, após envio ${afterText}, limite máximo ${capText}, escala declarada até ${scaleText}.`}
      >
        <div
          className={`${styles.fill} ${exceedsCap ? styles.fillBlocked : ""}`}
          style={{ width: `${afterWidth}%` }}
        />
        <div className={styles.beforeMark} style={{ left: `${beforeLeft}%` }} aria-hidden="true" />
        <div className={styles.limitMark} style={{ left: `${limitLeft}%` }} aria-hidden="true" />
      </div>

      <div className={`${styles.scaleRow} tabular-nums`}>
        <span>0%</span>
        <span>
          Limite {capText} · escala até {scaleText}
        </span>
      </div>
    </div>
  );
}

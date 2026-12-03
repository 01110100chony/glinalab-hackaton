"use client";

import { useLocale } from "../i18n/LocaleProvider";
import type { ReactNode } from "react";
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CheckIcon,
  ChevronDownIcon,
  FileSearchIcon,
  InfoIcon,
  RotateCcwIcon,
  XCircleIcon,
} from "../ui/Icons";
import { ConcentrationIndicator, type ConcentrationMeterProps } from "./ConcentrationIndicator";
import styles from "./RuleVerdict.module.css";

export type VerdictKind =
  | "idle"
  | "checking"
  | "allowed"
  | "blocked"
  | "stale"
  | "unavailable"
  | "pending"
  | "confirmed"
  | "reverted";

export interface CompactRuleRow {
  id: string;
  label: string;
  status: string;
  passed: boolean;
  state?: "pass" | "fail" | "pending";
}

interface RuleVerdictProps {
  kind: VerdictKind;
  headingLeft?: string;
  headingRight: string;
  title: string;
  description: string;
  guidance?: string;
  statusMeta?: string;
  asStatusRegion?: boolean;
  correction?: {
    label: string;
    onClick: () => void;
    tone?: "danger" | "warn";
  } | null;
  primaryAction?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    testId?: string;
  } | null;
  secondaryAction?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    testId?: string;
  } | null;
  secondaryLink?: {
    label: string;
    href: string;
  } | null;
  concentration?: ConcentrationMeterProps | null;
  rules?: ReadonlyArray<CompactRuleRow>;
  rulesSummaryLabel?: string;
  onOpenEvidence?: () => void;
  evidenceDisabled?: boolean;
  evidenceLabel?: string;
  extraFooter?: ReactNode;
  buildLayers?: boolean;
}

export function RuleVerdict({
  kind,
  headingLeft = "Verificação de regras",
  headingRight,
  title,
  description,
  guidance,
  statusMeta,
  asStatusRegion = false,
  correction,
  primaryAction,
  secondaryAction,
  secondaryLink,
  concentration,
  rules,
  rulesSummaryLabel = "Ver as quatro regras",
  onOpenEvidence,
  evidenceDisabled = false,
  evidenceLabel = "Ver evidência da consulta",
  extraFooter,
  buildLayers = true,
}: RuleVerdictProps) {
  const { t } = useLocale();
  const isDanger = kind === "blocked" || kind === "reverted";
  const isWarn = kind === "stale" || kind === "unavailable" || kind === "pending";
  const isNeutral = kind === "idle" || kind === "checking";

  const iconClass = isDanger
    ? styles.iconDanger
    : isWarn
      ? styles.iconWarn
      : isNeutral
        ? styles.iconNeutral
        : styles.iconCircle;

  const titleClass = isDanger
    ? `${styles.title} ${styles.titleDanger}`
    : isWarn
      ? `${styles.title} ${styles.titleWarn}`
      : styles.title;

  const renderIcon = () => {
    if (kind === "allowed" || kind === "confirmed") return <CheckIcon size={18} />;
    if (kind === "blocked" || kind === "reverted") return <XCircleIcon size={18} />;
    if (kind === "stale" || kind === "checking") return <RotateCcwIcon size={16} />;
    if (kind === "unavailable" || kind === "pending") return <AlertTriangleIcon size={17} />;
    return <InfoIcon size={17} />;
  };

  const layerAttr = (kindName: "frame" | "text" | "leaf") => (buildLayers ? kindName : undefined);

  return (
    <aside
      className={styles.verdict}
      aria-label={t(headingLeft)}
      data-testid="rule-verdict"
      data-verdict-kind={kind}
      data-build-layer={layerAttr("frame")}
      data-build-connect={buildLayers ? "2" : undefined}
    >
      <div className={styles.topRow}>
        <span>{t(headingLeft)}</span>
        <span>{t(headingRight)}</span>
      </div>

      <div className={styles.statusBlock}>
        <div className={`${styles.iconCircle} ${iconClass}`} aria-hidden="true">
          {renderIcon()}
        </div>

        <div
          role={asStatusRegion ? "status" : undefined}
          aria-live={asStatusRegion ? "polite" : undefined}
          aria-atomic={asStatusRegion ? "true" : undefined}
          data-testid="verdict-status-region"
        >
          <h2 className={titleClass} data-testid="verdict-title" data-build-layer={layerAttr("text")}>
            {t(title)}
          </h2>
          <p
            className={styles.description}
            data-testid="verdict-description"
            data-build-layer={layerAttr("text")}
          >
            {t(description)}
          </p>
          {guidance ? <p className={styles.description}>{t(guidance)}</p> : null}
          {statusMeta ? (
            <p className={styles.statusMeta} data-testid="verdict-meta">
              {t(statusMeta)}
            </p>
          ) : null}
        </div>

        {correction ? (
          <button
            type="button"
            className={`${styles.correctionBtn} ${correction.tone === "warn" ? styles.correctionBtnWarn : ""
              }`}
            onClick={correction.onClick}
            data-testid="verdict-correction-btn"
          >
            {t(correction.label)}
          </button>
        ) : null}

        {primaryAction || secondaryAction || secondaryLink ? (
          <div className={styles.actionGroup}>
            {primaryAction ? (
              <button
                type="button"
                className={styles.primaryAction}
                onClick={primaryAction.onClick}
                disabled={primaryAction.disabled}
                data-testid={primaryAction.testId}
              >
                {t(primaryAction.label)}
              </button>
            ) : null}
            {secondaryAction ? (
              <button
                type="button"
                className={styles.secondaryAction}
                onClick={secondaryAction.onClick}
                disabled={secondaryAction.disabled}
                data-testid={secondaryAction.testId}
              >
                {t(secondaryAction.label)}
              </button>
            ) : null}
            {secondaryLink ? (
              <a
                href={secondaryLink.href}
                target="_blank"
                rel="noreferrer"
                className={styles.externalLink}
              >
                <span>{t(secondaryLink.label)}</span>
                <ArrowUpRightIcon size={14} />
              </a>
            ) : null}
          </div>
        ) : null}
      </div>

      {concentration ? (
        <div data-build-layer={layerAttr("leaf")}>
          <ConcentrationIndicator {...concentration} />
        </div>
      ) : null}

      {rules && rules.length > 0 ? (
        <details
          className={styles.rulesDisclosure}
          data-testid="rules-disclosure"
          data-build-layer={layerAttr("leaf")}
        >
          <summary className={styles.rulesSummary}>
            <span>{t(rulesSummaryLabel)}</span>
            <ChevronDownIcon size={15} className={styles.chevron} />
          </summary>
          <ul className={styles.rulesList}>
            {rules.map((rule) => {
              const effectiveState = rule.state ?? (rule.passed ? "pass" : "fail");
              const statusClass =
                effectiveState === "pending"
                  ? styles.rulePending
                  : effectiveState === "pass"
                    ? styles.rulePass
                    : styles.ruleFail;
              return (
                <li key={rule.id} className={styles.ruleRow}>
                  <span className={styles.ruleLabel}>{t(rule.label)}</span>
                  <span className={statusClass}>{t(rule.status)}</span>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}

      {onOpenEvidence || extraFooter ? (
        <div className={styles.footerRow}>
          {onOpenEvidence ? (
            <button
              type="button"
              className={styles.evidenceBtn}
              onClick={onOpenEvidence}
              disabled={evidenceDisabled}
              data-testid="open-evidence-btn"
              data-build-layer={layerAttr("leaf")}
            >
              <FileSearchIcon size={15} />
              <span>{t(evidenceLabel)}</span>
              <ArrowUpRightIcon size={14} />
            </button>
          ) : null}
          {extraFooter}
        </div>
      ) : null}
    </aside>
  );
}

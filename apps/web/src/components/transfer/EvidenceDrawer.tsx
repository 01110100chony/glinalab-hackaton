"use client";

import Link from "next/link";
import { G1_PASSPORT_HASH, passportHref } from "../passport/passportLinks";
import { SEPOLIA_EXPLORER_TX_BASE } from "../integration/publicTransferClient";
import { useLocale } from "../i18n/LocaleProvider";
import { useCallback, useEffect, useId, useState } from "react";
import type { Asset, UIntDec } from "@lapllace/contracts-api";
import { formatAtomsParts, formatBrasiliaTimestamp } from "../integration/atoms";
import type { ActivityRecord } from "../integration/transferGateway";
import { ArrowUpRightIcon, ChevronDownIcon, CloseIcon, CopyIcon } from "../ui/Icons";
import { useModalDialog } from "../ui/useModalDialog";
import type { CompactRuleRow } from "./RuleVerdict";
import styles from "./EvidenceDrawer.module.css";

export interface EvidenceViewModel {
  kicker: string;
  title: string;
  outcomeLabel: string;
  outcomeTone: "ok" | "warn" | "danger" | "info";
  asset: Asset;
  amountAtoms: UIntDec;
  senderDisplay: string;
  recipientDisplay: string;
  timestampDisplay: string;
  sourceLabel: string;
  networkLabel: string;
  note: string;
  explorerUrl?: string | null;
  explorerLabel?: string;
  rules?: ReadonlyArray<CompactRuleRow>;
  technicalFields: ReadonlyArray<{ label: string; value: string }>;
  rawPayload: Record<string, unknown>;
}

interface EvidenceDrawerProps {
  open: boolean;
  evidence: EvidenceViewModel | null;
  onClose: () => void;
}

export function evidenceFromActivityRecord(
  record: ActivityRecord,
  senderDisplay: string,
  networkLabel: string,
): EvidenceViewModel {
  const isExecution = record.kind === "EXECUTION" && record.executionSnapshot;
  const isFixture = record.mode === "development-fixture";

  const title = isExecution
    ? record.txState === "MINED_SUCCESS"
      ? isFixture
        ? "Resultado da simulação."
        : "Comprovante da transferência."
      : record.txState === "UNKNOWN"
        ? "Tentativa em reconciliação."
        : "Tentativa sem liquidação."
    : "Evidência da consulta.";

  const kicker = isExecution
    ? isFixture
      ? "Simulação local"
      : "Execução"
    : "Consulta de regras";

  const sourceLabel = isExecution
    ? isFixture
      ? "Simulação local (sem envio em rede)"
      : record.origin === "receipt"
        ? "Recibo confirmado em bloco"
        : "Registro da sessão"
    : isFixture
      ? "Simulação local (somente leitura)"
      : "Consulta on-chain (eth_call)";

  const technicalFields: Array<{ label: string; value: string }> = [
    { label: "Quantidade em atoms (10^-6)", value: record.amountAtoms },
    { label: "Origem técnica", value: record.origin },
    { label: "Época da política", value: record.preflightSnapshot.activationEpoch },
    { label: "Hash da política", value: record.preflightSnapshot.configHash ?? "Indisponível em simulação local" },
    { label: "Máscara de falhas (failureMask)", value: String(record.preflightSnapshot.failureMask) },
    { label: "ID da consulta", value: record.preflightSnapshot.requestId },
  ];

  if (record.executionSnapshot) {
    technicalFields.push(
      { label: "ID da execução", value: record.executionSnapshot.requestId },
      { label: "Chave de idempotência", value: record.executionSnapshot.idempotencyKey },
      { label: "Estado da transação", value: record.executionSnapshot.txState },
      { label: "Hash da transação", value: record.executionSnapshot.txHash ?? "Indisponível" },
      { label: "Bloco", value: record.executionSnapshot.blockNumber ?? "Indisponível" },
    );
  }

  return {
    kicker,
    title,
    outcomeLabel: record.outcomeLabel,
    outcomeTone: record.tone,
    asset: record.asset,
    amountAtoms: record.amountAtoms,
    senderDisplay,
    recipientDisplay: record.recipientDisplay,
    timestampDisplay: formatBrasiliaTimestamp(record.timestampEpoch),
    sourceLabel,
    networkLabel: isFixture ? "Não conectada (simulação local)" : networkLabel,
    note: isExecution
      ? record.executionSnapshot?.explanationSource ?? record.summary
      : isFixture
        ? "Esta consulta valida as regras localmente e não transmite ativos."
        : "Esta consulta foi executada em leitura e não transmite ativos.",
    explorerUrl: record.explorerUrl,
    explorerLabel: "Ver transação no explorador",
    rules: record.preflightSnapshot.rules.map((r) => ({
      id: r.id,
      label: r.name,
      status: r.summary,
      passed: r.passed,
    })),
    technicalFields,
    rawPayload: {
      kind: record.kind,
      origin: record.origin,
      mode: record.mode,
      txState: record.txState,
      action: record.preflightSnapshot.actionPayload,
      preflight: {
        requestId: record.preflightSnapshot.requestId,
        allowed: record.preflightSnapshot.allowed,
        failureMask: record.preflightSnapshot.failureMask,
        maxIncomingAtoms: record.preflightSnapshot.maxIncomingAtoms,
        activationEpoch: record.preflightSnapshot.activationEpoch,
        configHash: record.preflightSnapshot.configHash,
        primaryError: record.preflightSnapshot.primaryError,
      },
      execution: record.executionSnapshot
        ? {
            requestId: record.executionSnapshot.requestId,
            idempotencyKey: record.executionSnapshot.idempotencyKey,
            txState: record.executionSnapshot.txState,
            txHash: record.executionSnapshot.txHash,
            blockNumber: record.executionSnapshot.blockNumber,
            error: record.executionSnapshot.error,
          }
        : null,
    },
  };
}

export function EvidenceDrawer({ open, evidence, onClose }: EvidenceDrawerProps) {
  const { locale, t } = useLocale();
  const titleId = useId();
  const [copied, setCopied] = useState(false);

  const handleClose = useCallback(() => {
    setCopied(false);
    onClose();
  }, [onClose]);

  const dialogRef = useModalDialog({ open: open && evidence !== null, onClose: handleClose });

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const jsonPayload = evidence ? JSON.stringify(evidence.rawPayload, null, 2) : "";

  async function handleCopy() {
    if (!jsonPayload) return;
    try {
      await navigator.clipboard.writeText(jsonPayload);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const parts = evidence ? formatAtomsParts(evidence.amountAtoms, locale) : null;
  const outcomeClass =
    evidence?.outcomeTone === "ok"
      ? styles.outcomeOk
      : evidence?.outcomeTone === "danger"
        ? styles.outcomeDanger
        : evidence?.outcomeTone === "warn"
          ? styles.outcomeWarn
          : "";

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-testid="evidence-drawer"
    >
      {evidence && parts ? (
        <>
          <div className={styles.header}>
            <div>
              <p className={styles.kicker}>{t(evidence.kicker)}</p>
              <h2 id={titleId} className={styles.title}>
                {t(evidence.title)}
              </h2>
            </div>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={() => dialogRef.current?.close("close")}
              aria-label={t("Fechar painel de evidência")}
              data-testid="close-evidence-btn"
            >
              <CloseIcon size={16} />
            </button>
          </div>

          <div className={styles.body}>
            <div className={styles.amountHero}>
              <div className={`${styles.amountDisplay} tabular-nums`}>
                {t(parts.compact)}
                <span className={styles.amountUnit}>{t(evidence.asset)}</span>
              </div>
              <p className={`${styles.exactLine} tabular-nums`}>{t("Valor exato:") + " "}{t(parts.full)} {t(evidence.asset)}
              </p>
            </div>

            <dl className={styles.definitionList}>
              <div className={styles.defRow}>
                <dt>{t("De")}</dt>
                <dd>{t(evidence.senderDisplay)}</dd>
              </div>
              <div className={styles.defRow}>
                <dt>{t("Para")}</dt>
                <dd>{t(evidence.recipientDisplay)}</dd>
              </div>
              <div className={styles.defRow}>
                <dt>{t("Resultado")}</dt>
                <dd className={outcomeClass}>{t(evidence.outcomeLabel)}</dd>
              </div>
              <div className={styles.defRow}>
                <dt>{t("Horário")}</dt>
                <dd className="tabular-nums">{t(evidence.timestampDisplay)}</dd>
              </div>
              <div className={styles.defRow}>
                <dt>{t("Fonte")}</dt>
                <dd>{t(evidence.sourceLabel)}</dd>
              </div>
              <div className={styles.defRow}>
                <dt>{t("Rede")}</dt>
                <dd>{t(evidence.networkLabel)}</dd>
              </div>
              {evidence.explorerUrl ? (
                <div className={styles.defRow}>
                  <dt>{t("Explorador")}</dt>
                  <dd>
                    <a
                      href={evidence.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.explorerLink}
                    >
                      <span>{t(evidence.explorerLabel) ?? t("Ver na Sepolia")}</span>
                      <ArrowUpRightIcon size={13} />
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>

            {evidence.explorerUrl?.toLowerCase() === SEPOLIA_EXPLORER_TX_BASE + G1_PASSPORT_HASH && (
              <Link href={passportHref("g1-0712")} prefetch={false} className={styles.explorerLink}>
                {t("Abrir passaporte deste comprovante")}
              </Link>
            )}

            {evidence.rules && evidence.rules.length > 0 ? (
              <details className={styles.disclosure}>
                <summary className={styles.disclosureSummary}>
                  <span>{t("Regras avaliadas")}</span>
                  <ChevronDownIcon size={15} className={styles.chevron} />
                </summary>
                <div className={styles.disclosureBody}>
                  <ul className={styles.ruleList}>
                    {evidence.rules.map((rule) => (
                      <li key={rule.id} className={styles.ruleItem}>
                        <span className={styles.ruleItemLabel}>{t(rule.label)}</span>
                        <span className={rule.passed ? styles.outcomeOk : styles.outcomeDanger}>
                          {t(rule.status)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            ) : null}

            <details className={styles.disclosure} open>
              <summary className={styles.disclosureSummary}>
                <span>{t("Detalhes técnicos")}</span>
                <ChevronDownIcon size={15} className={styles.chevron} />
              </summary>
              <div className={styles.disclosureBody}>
                <dl className={styles.techGrid}>
                  {evidence.technicalFields.map((field) => (
                    <div key={field.label} className={styles.techItem}>
                      <dt>{t(field.label)}</dt>
                      <dd>{t(field.value)}</dd>
                    </div>
                  ))}
                </dl>

                <button
                  type="button"
                  className={styles.copyBtn}
                  onClick={handleCopy}
                  data-testid="copy-evidence-json-btn"
                >
                  <CopyIcon size={14} />
                  <span>{copied ? t("JSON copiado") : t("Copiar JSON técnico")}</span>
                </button>

                <pre className={styles.jsonBlock}>
                  <code>{t(jsonPayload)}</code>
                </pre>
              </div>
            </details>

            <p className={styles.note}>{t(evidence.note)}</p>
          </div>

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.doneBtn}
              onClick={() => dialogRef.current?.close("done")}
            >{t("Fechar")}</button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}

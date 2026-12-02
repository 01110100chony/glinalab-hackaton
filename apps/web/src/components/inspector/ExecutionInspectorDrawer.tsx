"use client";

import { useLocale } from "../i18n/LocaleProvider";
import type {
  projectSettlementEvidence,
  projectTransactionEvidence,
  projectTransferEvidence,
} from "@lapllace/contracts-api/execution-evidence";
import { abbreviateHex, formatAtomsParts } from "../integration/atoms";
import { SEPOLIA_EXPLORER_TX_BASE } from "../integration/publicTransferClient";
import { ArrowUpRightIcon, CloseIcon } from "../ui/Icons";
import { useModalDialog } from "../ui/useModalDialog";
import styles from "./ExecutionInspectorDrawer.module.css";

export type ProjectedTransferEvidence = ReturnType<typeof projectTransferEvidence>;
export type ProjectedTransactionEvidence = ReturnType<typeof projectTransactionEvidence>;
export type ProjectedSettlementEvidence = ReturnType<typeof projectSettlementEvidence>;

export interface ExecutionInspectorData {
  title: string;
  subtitle?: string;
  transfer?: ProjectedTransferEvidence | null;
  transaction?: ProjectedTransactionEvidence | null;
  settlement?: ProjectedSettlementEvidence | null;
}

interface ExecutionInspectorDrawerProps {
  open: boolean;
  data: ExecutionInspectorData | null;
  onClose: () => void;
}

const RULE_LABELS: Record<string, string> = {
  approval: "Participantes",
  lockup: "Carência mínima",
  concentration: "Limite por grupo",
  jurisdiction: "Jurisdição",
};

const ROLE_LABELS: Record<string, string> = {
  seller: "Vendedor",
  buyer: "Comprador",
  treasury: "Tesouraria",
};

const MODE_LABELS: Record<string, string> = {
  observed: "Observado em rede",
  fixture: "Simulação local",
  replay: "Reprodução verificada",
  eth_call: "Consulta on-chain (eth_call)",
};

export function ExecutionInspectorDrawer({
  open,
  data,
  onClose,
}: ExecutionInspectorDrawerProps) {
  const { locale, t } = useLocale();
  const dialogRef = useModalDialog({
    open: open && data !== null,
    onClose: () => onClose(),
  });

  if (!open || !data) return null;

  const { transfer, transaction, settlement } = data;
  const chainId = transfer?.source.chainId ?? settlement?.source.chainId ?? null;
  const explorerHref =
    chainId === "11155111" && transaction?.txHash
      ? `${SEPOLIA_EXPLORER_TX_BASE}${transaction.txHash}`
      : null;

  const txStatus = transaction?.status ?? null;
  const stepOrder = ["CREATED", "SIGNED", "BROADCAST", "TERMINAL"] as const;
  const activeStepIdx =
    txStatus === "CREATED"
      ? 0
      : txStatus === "SIGNED"
        ? 1
        : txStatus === "BROADCAST" || txStatus === "UNKNOWN"
          ? 2
          : txStatus === "MINED_SUCCESS" || txStatus === "MINED_REVERT"
            ? 3
            : -1;

  return (
    <dialog
      ref={dialogRef}
      className={`${styles.drawer} panel-enter`}
      aria-labelledby="execution-inspector-title"
      data-testid="execution-inspector-drawer"
    >
        <div className={styles.header}>
          <div>
            <p className={styles.kicker}>{t("Inspetor de fluxo e evidência")}</p>
            <h2 id="execution-inspector-title" className={styles.title}>
              {t(data.title)}
            </h2>
            {data.subtitle ? <p className={styles.note}>{t(data.subtitle)}</p> : null}
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label={t("Fechar inspetor de fluxo")}
            data-testid="close-inspector-btn"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className={styles.body}>
          {transfer ? (
            <section className={styles.block} aria-label={t("Decisão das quatro regras")}>
              <div className={styles.blockHeader}>
                <h3 className={styles.blockTitle}>{t("Avaliação das quatro regras")}</h3>
                <span
                  className={`${styles.badge} ${
                    transfer.evaluator.result === null
                      ? styles.badgeInfo
                      : transfer.evaluator.result.allowed
                        ? styles.badgeOk
                        : styles.badgeDanger
                  }`}
                >
                  {transfer.evaluator.result === null
                    ? t("A verificar")
                    : transfer.evaluator.result.allowed
                      ? t("Permitida na consulta")
                      : t("Impedida por regra")}
                </span>
              </div>

              <div className={styles.ruleGrid}>
                {transfer.evaluator.rules.map((item) => (
                  <div key={item.rule} className={styles.ruleCard}>
                    <span className={styles.ruleName}>{t(RULE_LABELS[item.rule]) ?? t(item.rule)}</span>
                    <span
                      className={
                        item.status === "SATISFIED"
                          ? styles.ruleStateOk
                          : item.status === "VIOLATED"
                            ? styles.ruleStateFail
                            : styles.ruleStatePending
                      }
                    >
                      {item.status === "SATISFIED"
                        ? "Atendida"
                        : item.status === "VIOLATED"
                          ? "Impedida"
                          : t("A verificar")}
                    </span>
                  </div>
                ))}
              </div>

              <dl className={styles.metaGrid}>
                <div className={styles.metaItem}>
                  <dt>{t("Origem da leitura")}</dt>
                  <dd>{t(MODE_LABELS[transfer.source.origin]) ?? t(transfer.source.origin)}</dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>{t("Quantidade avaliada")}</dt>
                  <dd className="tabular-nums">
                    {t(formatAtomsParts(transfer.amountAtoms, locale).full)} {t(transfer.asset)}
                  </dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>{t("Bloco e política")}</dt>
                  <dd className="tabular-nums">{t("Bloco") + " "}{t(transfer.source.snapshot.blockNumber)}{" " + t("· versão")}{" "}
                    {t(transfer.source.policyRef.activationEpoch)}
                  </dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>{t("Verificação administrativa")}</dt>
                  <dd>{transfer.simulation.allowed ? "Autorizada" : t(transfer.simulation.code) ?? t("Recusada")}</dd>
                </div>
              </dl>
            </section>
          ) : null}

          {settlement ? (
            <section className={styles.block} aria-label={t("Plano e evento de liquidação atômica")}>
              <div className={styles.blockHeader}>
                <h3 className={styles.blockTitle}>{t("Liquidação atômica · Oferta #")}{t(settlement.offerId)}{" " + t("/ Proposta #")}{t(settlement.proposalId)}
                </h3>
                <span
                  className={`${styles.badge} ${
                    settlement.event ? styles.badgeOk : styles.badgeInfo
                  }`}
                >
                  {settlement.event ? t("Confirmada em TradeSettled") : t("Plano pré-execução")}
                </span>
              </div>

              <div className={styles.legsList}>
                {settlement.plan.legs.map((leg, idx) => (
                  <div key={`${leg.from}-${leg.to}-${idx}`} className={styles.legItem}>
                    <span>
                      {t(ROLE_LABELS[leg.from]) ?? t(leg.from)} → {t(ROLE_LABELS[leg.to]) ?? t(leg.to)}
                    </span>
                    <strong className="tabular-nums">
                      {t(formatAtomsParts(leg.amountAtoms, locale).full)} {t(leg.asset)}
                    </strong>
                  </div>
                ))}
              </div>

              <dl className={styles.metaGrid}>
                <div className={styles.metaItem}>
                  <dt>{t("Origem do plano")}</dt>
                  <dd>{t(MODE_LABELS[settlement.source.origin]) ?? t(settlement.source.origin)}</dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>termsHash</dt>
                  <dd className="mono-tech">{t(abbreviateHex(settlement.termsHash, 10, 8))}</dd>
                </div>
                {settlement.event ? (
                  <>
                    <div className={styles.metaItem}>
                      <dt>{t("Evento observado")}</dt>
                      <dd className="tabular-nums">{t("TradeSettled · bloco") + " "}{t(settlement.event.blockNumber)} (log #{t(settlement.event.logIndex)})
                      </dd>
                    </div>
                    <div className={styles.metaItem}>
                      <dt>{t("Transação do evento")}</dt>
                      <dd className="mono-tech">{t(abbreviateHex(settlement.event.txHash, 10, 8))}</dd>
                    </div>
                  </>
                ) : null}
              </dl>
            </section>
          ) : null}

          {transaction ? (
            <section className={styles.block} aria-label={t("Monitor de execução da tentativa")}>
              <div className={styles.blockHeader}>
                <h3 className={styles.blockTitle}>{t("Monitor de execução")}</h3>
                <span
                  className={`${styles.badge} ${
                    transaction.receipt?.status === "success"
                      ? styles.badgeOk
                      : transaction.receipt?.status === "reverted"
                        ? styles.badgeDanger
                        : styles.badgeWarn
                  }`}
                >
                  {transaction.receipt?.status === "success"
                    ? t("Recibo confirmado")
                    : transaction.receipt?.status === "reverted"
                      ? t("Recibo revertido")
                      : transaction.status === "UNKNOWN"
                        ? t("Reconciliação pendente")
                        : t("Em andamento")}
                </span>
              </div>

              <div className={styles.stepTrack} aria-label={t("Etapas observadas da transação")}>
                {stepOrder.map((step, idx) => {
                  const label =
                    step === "CREATED"
                      ? "Intenção"
                      : step === "SIGNED"
                        ? "Assinada"
                        : step === "BROADCAST"
                          ? txStatus === "UNKNOWN"
                            ? "Pendente"
                            : "Enviada"
                          : transaction.receipt?.status === "reverted"
                            ? "Revertida"
                            : "Recibo";
                  const cls =
                    idx < activeStepIdx
                      ? styles.stepPillDone
                      : idx === activeStepIdx
                        ? transaction.receipt?.status === "reverted"
                          ? styles.stepPillDanger
                          : txStatus === "UNKNOWN"
                            ? styles.stepPillWarn
                            : idx === 3
                              ? styles.stepPillDone
                              : styles.stepPillActive
                        : "";
                  return (
                    <span key={step} className={`${styles.stepPill} ${cls}`}>
                      {t(label)}
                    </span>
                  );
                })}
              </div>

              <dl className={styles.metaGrid}>
                <div className={styles.metaItem}>
                  <dt>{t("Modo observado")}</dt>
                  <dd>{t(MODE_LABELS[transaction.mode]) ?? t(transaction.mode)}</dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>{t("Identificador")}</dt>
                  <dd className="mono-tech">{t(transaction.requestId)}</dd>
                </div>
                {transaction.txHash ? (
                  <div className={styles.metaItem}>
                    <dt>{t("Hash da transação")}</dt>
                    <dd className="mono-tech">{t(abbreviateHex(transaction.txHash, 10, 8))}</dd>
                  </div>
                ) : null}
                {transaction.receipt ? (
                  <div className={styles.metaItem}>
                    <dt>{t("Bloco do recibo")}</dt>
                    <dd className="tabular-nums">{t("Bloco") + " "}{t(transaction.receipt.blockNumber)}</dd>
                  </div>
                ) : null}
              </dl>

              {explorerHref ? (
                <a
                  href={explorerHref}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.externalLink}
                >
                  <span>{t("Abrir transação na Sepolia")}</span>
                  <ArrowUpRightIcon size={14} />
                </a>
              ) : null}
            </section>
          ) : (
            <section className={styles.block}>
              <h3 className={styles.blockTitle}>{t("Monitor de execução")}</h3>
              <p className={styles.note}>{t("Nenhuma transação foi enviada para esta consulta. O monitor passa a acompanhar o ciclo completo após a confirmação explícita.")}</p>
            </section>
          )}

          <details className={styles.rawDisclosure}>
            <summary className={styles.rawSummary}>{t("Detalhes técnicos da verificação (JSON v1)")}</summary>
            <pre className={`${styles.rawPre} mono-tech`}>
              {t(JSON.stringify({ transfer, settlement, transaction }, null, 2))}
            </pre>
          </details>
        </div>
    </dialog>
  );
}

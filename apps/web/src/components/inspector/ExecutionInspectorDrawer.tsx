"use client";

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
            <p className={styles.kicker}>Inspetor de fluxo e evidência</p>
            <h2 id="execution-inspector-title" className={styles.title}>
              {data.title}
            </h2>
            {data.subtitle ? <p className={styles.note}>{data.subtitle}</p> : null}
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Fechar inspetor de fluxo"
            data-testid="close-inspector-btn"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className={styles.body}>
          {transfer ? (
            <section className={styles.block} aria-label="Decisão das quatro regras">
              <div className={styles.blockHeader}>
                <h3 className={styles.blockTitle}>Avaliação das quatro regras</h3>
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
                    ? "A verificar"
                    : transfer.evaluator.result.allowed
                      ? "Permitida na consulta"
                      : "Impedida por regra"}
                </span>
              </div>

              <div className={styles.ruleGrid}>
                {transfer.evaluator.rules.map((item) => (
                  <div key={item.rule} className={styles.ruleCard}>
                    <span className={styles.ruleName}>{RULE_LABELS[item.rule] ?? item.rule}</span>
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
                          : "A verificar"}
                    </span>
                  </div>
                ))}
              </div>

              <dl className={styles.metaGrid}>
                <div className={styles.metaItem}>
                  <dt>Origem da leitura</dt>
                  <dd>{MODE_LABELS[transfer.source.origin] ?? transfer.source.origin}</dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>Quantidade avaliada</dt>
                  <dd className="tabular-nums">
                    {formatAtomsParts(transfer.amountAtoms).full} {transfer.asset}
                  </dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>Bloco e política</dt>
                  <dd className="tabular-nums">
                    Bloco {transfer.source.snapshot.blockNumber} · versão{" "}
                    {transfer.source.policyRef.activationEpoch}
                  </dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>Verificação administrativa</dt>
                  <dd>{transfer.simulation.allowed ? "Autorizada" : transfer.simulation.code ?? "Recusada"}</dd>
                </div>
              </dl>
            </section>
          ) : null}

          {settlement ? (
            <section className={styles.block} aria-label="Plano e evento de liquidação atômica">
              <div className={styles.blockHeader}>
                <h3 className={styles.blockTitle}>
                  Liquidação atômica · Oferta #{settlement.offerId} / Proposta #{settlement.proposalId}
                </h3>
                <span
                  className={`${styles.badge} ${
                    settlement.event ? styles.badgeOk : styles.badgeInfo
                  }`}
                >
                  {settlement.event ? "Confirmada em TradeSettled" : "Plano pré-execução"}
                </span>
              </div>

              <div className={styles.legsList}>
                {settlement.plan.legs.map((leg, idx) => (
                  <div key={`${leg.from}-${leg.to}-${idx}`} className={styles.legItem}>
                    <span>
                      {ROLE_LABELS[leg.from] ?? leg.from} → {ROLE_LABELS[leg.to] ?? leg.to}
                    </span>
                    <strong className="tabular-nums">
                      {formatAtomsParts(leg.amountAtoms).full} {leg.asset}
                    </strong>
                  </div>
                ))}
              </div>

              <dl className={styles.metaGrid}>
                <div className={styles.metaItem}>
                  <dt>Origem do plano</dt>
                  <dd>{MODE_LABELS[settlement.source.origin] ?? settlement.source.origin}</dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>termsHash</dt>
                  <dd className="mono-tech">{abbreviateHex(settlement.termsHash, 10, 8)}</dd>
                </div>
                {settlement.event ? (
                  <>
                    <div className={styles.metaItem}>
                      <dt>Evento observado</dt>
                      <dd className="tabular-nums">
                        TradeSettled · bloco {settlement.event.blockNumber} (log #{settlement.event.logIndex})
                      </dd>
                    </div>
                    <div className={styles.metaItem}>
                      <dt>Transação do evento</dt>
                      <dd className="mono-tech">{abbreviateHex(settlement.event.txHash, 10, 8)}</dd>
                    </div>
                  </>
                ) : null}
              </dl>
            </section>
          ) : null}

          {transaction ? (
            <section className={styles.block} aria-label="Monitor de execução da tentativa">
              <div className={styles.blockHeader}>
                <h3 className={styles.blockTitle}>Monitor de execução</h3>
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
                    ? "Recibo confirmado"
                    : transaction.receipt?.status === "reverted"
                      ? "Recibo revertido"
                      : transaction.status === "UNKNOWN"
                        ? "Reconciliação pendente"
                        : "Em andamento"}
                </span>
              </div>

              <div className={styles.stepTrack} aria-label="Etapas observadas da transação">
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
                      {label}
                    </span>
                  );
                })}
              </div>

              <dl className={styles.metaGrid}>
                <div className={styles.metaItem}>
                  <dt>Modo observado</dt>
                  <dd>{MODE_LABELS[transaction.mode] ?? transaction.mode}</dd>
                </div>
                <div className={styles.metaItem}>
                  <dt>Identificador</dt>
                  <dd className="mono-tech">{transaction.requestId}</dd>
                </div>
                {transaction.txHash ? (
                  <div className={styles.metaItem}>
                    <dt>Hash da transação</dt>
                    <dd className="mono-tech">{abbreviateHex(transaction.txHash, 10, 8)}</dd>
                  </div>
                ) : null}
                {transaction.receipt ? (
                  <div className={styles.metaItem}>
                    <dt>Bloco do recibo</dt>
                    <dd className="tabular-nums">Bloco {transaction.receipt.blockNumber}</dd>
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
                  <span>Abrir transação na Sepolia</span>
                  <ArrowUpRightIcon size={14} />
                </a>
              ) : null}
            </section>
          ) : (
            <section className={styles.block}>
              <h3 className={styles.blockTitle}>Monitor de execução</h3>
              <p className={styles.note}>
                Nenhuma transação foi enviada para esta consulta. O monitor passa a acompanhar o
                ciclo completo após a confirmação explícita.
              </p>
            </section>
          )}

          <details className={styles.rawDisclosure}>
            <summary className={styles.rawSummary}>Detalhes técnicos da verificação (JSON v1)</summary>
            <pre className={`${styles.rawPre} mono-tech`}>
              {JSON.stringify({ transfer, settlement, transaction }, null, 2)}
            </pre>
          </details>
        </div>
    </dialog>
  );
}

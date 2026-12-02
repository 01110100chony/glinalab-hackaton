"use client";

import type { ProjectedSettlementEvidence } from "../inspector/ExecutionInspectorDrawer";
import { I20_SEPOLIA_EVIDENCE } from "../evidence/evidenceCatalog";
import { formatAtomsParts } from "../integration/atoms";
import { SEPOLIA_EXPLORER_TX_BASE } from "../integration/publicTransferClient";
import { ArrowRightIcon, ArrowUpRightIcon, GitCompareArrowsIcon } from "../ui/Icons";
import styles from "./SettlementVisualizer.module.css";

interface SettlementVisualizerProps {
  mode: "live" | "historical";
  projection?: ProjectedSettlementEvidence | null;
  offerState?: string | null;
  proposalState?: string | null;
  onInspect?: () => void;
}

const ROLE_PT: Record<string, string> = {
  seller: "Vendedor",
  buyer: "Comprador",
  treasury: "Tesouraria",
};

const FLOW_STAGES = ["Oferta", "Proposta", "Revisão", "Aceite e liquidação", "Evidência"] as const;

export function SettlementVisualizer({
  mode,
  projection,
  offerState,
  proposalState,
  onInspect,
}: SettlementVisualizerProps) {
  if (mode === "historical") {
    return (
      <section
        className={styles.card}
        aria-label="Visualizador de liquidação atômica (referência Sepolia)"
        data-testid="settlement-visualizer"
        data-settlement-mode="historical"
        data-build-layer="frame"
        data-build-connect="2"
      >
        <div className={styles.header}>
          <div>
            <p className={styles.kicker}>Referência verificada na Sepolia · fora do livro ao vivo</p>
            <h2 className={styles.title}>Liquidação atômica em três parcelas</h2>
            <p className={styles.subtitle}>
              Registro histórico confirmado na Sepolia (candidato {I20_SEPOLIA_EVIDENCE.candidate}).
              Aceite e transferência das três parcelas ocorreram na mesma transação com evento{" "}
              <code>TradeSettled</code>.
            </p>
          </div>
          <span className={`${styles.originBadge} ${styles.originConfirmed}`}>
            Sepolia confirmada · Oferta #{I20_SEPOLIA_EVIDENCE.offerId}
          </span>
        </div>

        <div className={styles.flowStrip} aria-label="Etapas concluídas na rodada verificada">
          {FLOW_STAGES.map((stage) => (
            <span key={stage} className={`${styles.flowStep} ${styles.flowStepDone}`}>
              {stage}
            </span>
          ))}
        </div>

        <div className={styles.atomicGroup} data-testid="settlement-atomic-legs">
          <div className={styles.atomicHeader}>
            <span>Conjunto atômico único · tudo ou nada</span>
            <span>3 transferências simultâneas</span>
          </div>
          {I20_SEPOLIA_EVIDENCE.legs.map((leg) => (
            <div key={`${leg.from}-${leg.to}-${leg.asset}`} className={styles.legRow}>
              <span className={styles.legRoute}>
                <span className={styles.legParty}>{leg.from}</span>
                <ArrowRightIcon size={13} />
                <span className={styles.legParty}>{leg.to}</span>
              </span>
              <strong className={`${styles.legAmount} tabular-nums`}>
                {formatAtomsParts(leg.amountAtoms).compact} {leg.asset}
              </strong>
            </div>
          ))}
        </div>

        <ol className={styles.receiptsList} aria-label="Cinco recibos confirmados na Sepolia">
          {I20_SEPOLIA_EVIDENCE.receipts.map((receipt, index) => (
            <li key={receipt.hash} className={styles.receiptItem}>
              <span>
                {index + 1}. {receipt.label} · Bloco {Number(receipt.block).toLocaleString("pt-BR")}
              </span>
              <a
                href={`${SEPOLIA_EXPLORER_TX_BASE}${receipt.hash}`}
                target="_blank"
                rel="noreferrer"
                className={styles.link}
              >
                <span>Ver recibo</span>
                <ArrowUpRightIcon size={13} />
              </a>
            </li>
          ))}
        </ol>

        <p className={styles.note}>
          Aprovação de gasto (ERC-20) mantém seu próprio recibo separado da liquidação. Ativos
          inteiramente fictícios em testnet.
        </p>
      </section>
    );
  }

  const isSettled = Boolean(projection?.event) || proposalState === "SETTLED";
  const stageIndex = isSettled ? 4 : projection ? 2 : offerState === "OPEN" ? 1 : 0;

  return (
    <section
      className={styles.card}
      aria-label="Visualizador de liquidação atômica"
      data-testid="settlement-visualizer"
      data-settlement-mode="live"
      data-build-layer="frame"
      data-build-connect="2"
    >
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Liquidação atômica · conjunto único</p>
          <h2 className={styles.title}>
            {projection
              ? `Oferta #${projection.offerId} · Proposta #${projection.proposalId}`
              : "Selecione uma oferta com proposta"}
          </h2>
          <p className={styles.subtitle}>
            {isSettled
              ? "As três parcelas foram liquidadas na mesma transação com evento TradeSettled confirmado."
              : "Quando aceita, a negociação movimenta ativo, líquido e taxas em uma única transação indivisível."}
          </p>
        </div>
        <span className={`${styles.originBadge} ${isSettled ? styles.originConfirmed : ""}`}>
          {isSettled ? "Confirmada em TradeSettled" : "Plano pré-execução"}
        </span>
      </div>

      <div className={styles.flowStrip} aria-label="Etapas da negociação">
        {FLOW_STAGES.map((stage, idx) => (
          <span
            key={stage}
            className={`${styles.flowStep} ${
              idx < stageIndex
                ? styles.flowStepDone
                : idx === stageIndex
                  ? isSettled
                    ? styles.flowStepDone
                    : styles.flowStepActive
                  : ""
            }`}
          >
            {stage}
          </span>
        ))}
      </div>

      {projection ? (
        <div className={styles.atomicGroup} data-testid="settlement-atomic-legs">
          <div className={styles.atomicHeader}>
            <span>Conjunto atômico · falha em qualquer parcela reverte tudo</span>
            <span>3 parcelas</span>
          </div>
          {projection.plan.legs.map((leg, idx) => (
            <div key={`${leg.from}-${leg.to}-${idx}`} className={styles.legRow}>
              <span className={styles.legRoute}>
                <span className={styles.legParty}>{ROLE_PT[leg.from] ?? leg.from}</span>
                <ArrowRightIcon size={13} />
                <span className={styles.legParty}>{ROLE_PT[leg.to] ?? leg.to}</span>
              </span>
              <strong className={`${styles.legAmount} tabular-nums`}>
                {formatAtomsParts(leg.amountAtoms).full} {leg.asset}
              </strong>
            </div>
          ))}
        </div>
      ) : (
        <p className={styles.note}>
          Nenhuma proposta selecionada para projetar as três parcelas de liquidação.
        </p>
      )}

      <div className={styles.footerRow}>
        <p className={styles.note}>
          Autorização de gasto é etapa separada e não realiza a transferência.
        </p>
        {projection && onInspect ? (
          <button
            type="button"
            className={styles.inspectBtn}
            onClick={onInspect}
            data-testid="market-inspect-settlement-btn"
          >
            <GitCompareArrowsIcon size={14} />
            <span>Inspecionar liquidação</span>
          </button>
        ) : null}
      </div>
    </section>
  );
}

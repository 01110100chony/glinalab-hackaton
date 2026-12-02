"use client";

import { useLocale } from "../i18n/LocaleProvider";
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
  const { locale, t } = useLocale();
  if (mode === "historical") {
    return (
      <section
        className={styles.card}
        aria-label={t("Visualizador de liquidação atômica (referência Sepolia)")}
        data-testid="settlement-visualizer"
        data-settlement-mode="historical"
        data-build-layer="frame"
        data-build-connect="2"
      >
        <div className={styles.header}>
          <div>
            <p className={styles.kicker}>{t("Referência verificada na Sepolia · fora do livro ao vivo")}</p>
            <h2 className={styles.title}>{t("Liquidação atômica em três parcelas")}</h2>
            <p className={styles.subtitle}>{t("Registro histórico confirmado na Sepolia (candidato") + " "}{t(I20_SEPOLIA_EVIDENCE.candidate)}{t("). Aceite e transferência das três parcelas ocorreram na mesma transação com evento")}{" "}
              <code>TradeSettled</code>.
            </p>
          </div>
          <span className={`${styles.originBadge} ${styles.originConfirmed}`}>{t("Sepolia confirmada · Oferta #")}{t(I20_SEPOLIA_EVIDENCE.offerId)}
          </span>
        </div>

        <div className={styles.flowStrip} aria-label={t("Etapas concluídas na rodada verificada")}>
          {FLOW_STAGES.map((stage) => (
            <span key={stage} className={`${styles.flowStep} ${styles.flowStepDone}`}>
              {t(stage)}
            </span>
          ))}
        </div>

        <div className={styles.atomicGroup} data-testid="settlement-atomic-legs">
          <div className={styles.atomicHeader}>
            <span>{t("Conjunto atômico único · tudo ou nada")}</span>
            <span>{t("3 transferências simultâneas")}</span>
          </div>
          {I20_SEPOLIA_EVIDENCE.legs.map((leg) => (
            <div key={`${leg.from}-${leg.to}-${leg.asset}`} className={styles.legRow}>
              <span className={styles.legRoute}>
                <span className={styles.legParty}>{t(leg.from)}</span>
                <ArrowRightIcon size={13} />
                <span className={styles.legParty}>{t(leg.to)}</span>
              </span>
              <strong className={`${styles.legAmount} tabular-nums`}>
                {t(formatAtomsParts(leg.amountAtoms, locale).compact)} {t(leg.asset)}
              </strong>
            </div>
          ))}
        </div>

        <ol className={styles.receiptsList} aria-label={t("Cinco recibos confirmados na Sepolia")}>
          {I20_SEPOLIA_EVIDENCE.receipts.map((receipt, index) => (
            <li key={receipt.hash} className={styles.receiptItem}>
              <span>
                {index + 1}. {t(receipt.label)}{" " + t("· Bloco") + " "}{t(Number(receipt.block).toLocaleString(locale))}
              </span>
              <a
                href={`${SEPOLIA_EXPLORER_TX_BASE}${receipt.hash}`}
                target="_blank"
                rel="noreferrer"
                className={styles.link}
              >
                <span>{t("Ver recibo")}</span>
                <ArrowUpRightIcon size={13} />
              </a>
            </li>
          ))}
        </ol>

        <p className={styles.note}>{t("Aprovação de gasto (ERC-20) mantém seu próprio recibo separado da liquidação. Ativos inteiramente fictícios em testnet.")}</p>
      </section>
    );
  }

  const isSettled = Boolean(projection?.event) || proposalState === "SETTLED";
  const stageIndex = isSettled ? 4 : projection ? 2 : offerState === "OPEN" ? 1 : 0;

  return (
    <section
      className={styles.card}
      aria-label={t("Visualizador de liquidação atômica")}
      data-testid="settlement-visualizer"
      data-settlement-mode="live"
      data-build-layer="frame"
      data-build-connect="2"
    >
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>{t("Liquidação atômica · conjunto único")}</p>
          <h2 className={styles.title}>
            {projection
              ? t(`Oferta #${projection.offerId} · Proposta #${projection.proposalId}`)
              : t("Selecione uma oferta com proposta")}
          </h2>
          <p className={styles.subtitle}>
            {isSettled
              ? t("As três parcelas foram liquidadas na mesma transação com evento TradeSettled confirmado.")
              : t("Quando aceita, a negociação movimenta ativo, líquido e taxas em uma única transação indivisível.")}
          </p>
        </div>
        <span className={`${styles.originBadge} ${isSettled ? styles.originConfirmed : ""}`}>
          {isSettled ? t("Confirmada em TradeSettled") : t("Plano pré-execução")}
        </span>
      </div>

      <div className={styles.flowStrip} aria-label={t("Etapas da negociação")}>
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
            {t(stage)}
          </span>
        ))}
      </div>

      {projection ? (
        <div className={styles.atomicGroup} data-testid="settlement-atomic-legs">
          <div className={styles.atomicHeader}>
            <span>{t("Conjunto atômico · falha em qualquer parcela reverte tudo")}</span>
            <span>{t("3 parcelas")}</span>
          </div>
          {projection.plan.legs.map((leg, idx) => (
            <div key={`${leg.from}-${leg.to}-${idx}`} className={styles.legRow}>
              <span className={styles.legRoute}>
                <span className={styles.legParty}>{t(ROLE_PT[leg.from]) ?? t(leg.from)}</span>
                <ArrowRightIcon size={13} />
                <span className={styles.legParty}>{t(ROLE_PT[leg.to]) ?? t(leg.to)}</span>
              </span>
              <strong className={`${styles.legAmount} tabular-nums`}>
                {t(formatAtomsParts(leg.amountAtoms, locale).full)} {t(leg.asset)}
              </strong>
            </div>
          ))}
        </div>
      ) : (
        <p className={styles.note}>{t("Nenhuma proposta selecionada para projetar as três parcelas de liquidação.")}</p>
      )}

      <div className={styles.footerRow}>
        <p className={styles.note}>{t("Autorização de gasto é etapa separada e não realiza a transferência.")}</p>
        {projection && onInspect ? (
          <button
            type="button"
            className={styles.inspectBtn}
            onClick={onInspect}
            data-testid="market-inspect-settlement-btn"
          >
            <GitCompareArrowsIcon size={14} />
            <span>{t("Inspecionar liquidação")}</span>
          </button>
        ) : null}
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { passportHref } from "../passport/passportLinks";
import { useLocale } from "../i18n/LocaleProvider";
import { useState } from "react";
import institutionalResults from "../../../../../docs/evidence/institutional-results.json";
import { formatAtomsParts } from "../integration/atoms";
import { SEPOLIA_EXPLORER_TX_BASE } from "../integration/publicTransferClient";
import type { EvidenceViewModel } from "../transfer/EvidenceDrawer";
import type { ActivityRowItem } from "../transfer/SessionActivityTable";
import { ArrowUpRightIcon } from "../ui/Icons";
import {
  EVIDENCE_CATALOG,
  RAILWAY_HISTORICAL_CANDIDATE,
  type EvidenceCategory,
} from "./evidenceCatalog";
import styles from "./EvidenceCenter.module.css";

const institutionalDocs = "https://github.com/01110100chony/glinalab-hackaton/blob/beb0c319a1709850110958697c90f300f44fda6b/docs/evidence/";

interface EvidenceCenterProps {
  sessionRows?: ReadonlyArray<ActivityRowItem>;
  onSelectEvidence?: (evidence: EvidenceViewModel) => void;
}

const PROVENANCE_LEVELS = [
  {
    title: "Cenário ilustrativo",
    desc: "Exemplos locais de desenvolvimento sem envio em rede.",
  },
  {
    title: "Reprodução verificada",
    desc: "Replay determinístico sobre casos canônicos identificados.",
  },
  {
    title: "Execução local (Anvil 31337)",
    desc: "Execução completa em cadeia efêmera com contas de teste isoladas.",
  },
  {
    title: "Consulta ao contrato (eth_call)",
    desc: "Leitura verificada em bloco canônico sem alterar saldos ou consumo de taxa.",
  },
  {
    title: "Transação confirmada (Sepolia)",
    desc: "Transação minerada e validada por recibo on-chain com sucesso.",
  },
  {
    title: "Transação revertida (Sepolia)",
    desc: "Operação enviada e recusada pelo contrato; distinta de negativa preventiva na UI.",
  },
] as const;

export function EvidenceCenter({
  sessionRows = [],
  onSelectEvidence,
}: EvidenceCenterProps) {
  const { locale, t } = useLocale();
  const [filter, setFilter] = useState<EvidenceCategory>("all");

  const visibleItems =
    filter === "all"
      ? EVIDENCE_CATALOG
      : EVIDENCE_CATALOG.filter((item) => item.category === filter);

  return (
    <section
      className={styles.section}
      aria-label={t("Evidence Center — Proveniência e comprovações")}
      data-testid="evidence-center-section"
    >
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker} data-build-layer="text">{t("Análise e evidências · Evidence Center")}</p>
          <h1 className={styles.title} data-build-layer="text">{t("Evidências.")}</h1>
          <p className={styles.lead} data-build-layer="text">{t("Cada prova começa pelo que foi demonstrado e distingue claramente cenário ilustrativo, reprodução, execução local, consulta ao contrato e transação confirmada ou revertida.")}</p>
        </div>

        <div className={styles.candidateMeta} data-build-layer="leaf">{t("Ensaio histórico Railway ·") + " "}{RAILWAY_HISTORICAL_CANDIDATE}
        </div>
      </div>

      <nav className={styles.filterRow} aria-label={t("Passaportes históricos do lote 0712")}>
        <Link href={passportHref("g2-0712")} prefetch={false} className={styles.filterBtn}>{t("G2 · Passaporte da liquidação")}</Link>
        <Link href={passportHref("g1-0712")} prefetch={false} className={styles.filterBtn}>{t("G1 · Comprovante de transferência")}</Link>
        <Link href={passportHref("blocked-0712")} prefetch={false} className={styles.filterBtn}>{t("G1 · Bloqueio simulado")}</Link>
      </nav>

      <details className={styles.study} data-testid="institutional-study">
        <summary>{t("Comparar a liquidação com um ledger central")}</summary>
        <div className={styles.studyBody}>
          <p>
            {t("Uma exceção antes da gravação final no SQLite e um revert depois das três transferências em Foundry preservaram o estado em testes separados.")}
          </p>
          <p>
            <strong>{new Intl.NumberFormat(locale).format(Number(institutionalResults.lapllace.gasUsed))} gas</strong>
            {" "}{t("medidos no aceite histórico da Sepolia.")}
          </p>
          <div className={styles.filterRow}>
            <a className={styles.filterBtn} href={institutionalDocs + "institutional-benchmark.md"}>
              {t("Metodologia e roteiro de integração")}
            </a>
            <a className={styles.filterBtn} href={institutionalDocs + "institutional-results.json"}>
              {t("Resultados do experimento")}
            </a>
          </div>
        </div>
      </details>

      <div className={styles.legendGrid} aria-label={t("Níveis de proveniência dos dados")} data-build-layer="frame">
        {PROVENANCE_LEVELS.map((level) => (
          <div key={level.title} className={styles.legendCard}>
            <strong className={styles.legendTitle}>{t(level.title)}</strong>
            <span className={styles.legendDesc}>{t(level.desc)}</span>
          </div>
        ))}
      </div>

      {sessionRows.length > 0 ? (
        <div className={styles.sessionBox} data-testid="evidence-session-log">
          <h2 className={styles.cardTitle}>{t("Registros desta sessão (")}{sessionRows.length})
          </h2>
          <ul className={styles.sessionList}>
            {sessionRows.slice(0, 6).map((row) => (
              <li key={row.id} className={styles.sessionItem}>
                <span>
                  <strong>
                    {t(formatAtomsParts(row.amountAtoms, locale).compact)} {t(row.asset)}
                  </strong>{" "}
                  → {t(row.counterparty)} · {t(row.outcomeLabel)}
                </span>
                <div className={styles.filterRow}>
                  <span className="mono-tech">{t(row.sourceTag)}</span>
                  {onSelectEvidence ? (
                    <button
                      type="button"
                      className={styles.filterBtn}
                      onClick={() => onSelectEvidence(row.evidence)}
                    >{t("Inspecionar")}</button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className={styles.filterRow} role="group" aria-label={t("Filtrar comprovantes")}>
        {(
          [
            { id: "all", label: "Todas as origens" },
            { id: "sepolia", label: "Sepolia confirmada" },
            { id: "anvil", label: "Anvil local" },
            { id: "simulation", label: "Runtime público" },
            { id: "tests", label: "Suíte e invariantes" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`${styles.filterBtn} ${filter === tab.id ? styles.filterBtnActive : ""}`}
            aria-pressed={filter === tab.id}
            onClick={() => setFilter(tab.id)}
            data-testid={`evidence-filter-${tab.id}`}
          >
            {t(tab.label)}
          </button>
        ))}
      </div>

      <div className={styles.cardsGrid} data-build-layer="frame">
        {visibleItems.map((item) => {
          const badgeClass =
            item.category === "sepolia"
              ? styles.badgeSepolia
              : item.category === "anvil"
                ? styles.badgeAnvil
                : item.category === "simulation"
                  ? styles.badgeSimulation
                  : styles.badgeTests;

          return (
            <article key={item.id} className={styles.evidenceCard} data-testid={`evidence-card-${item.id}`}>
              <div className={styles.cardHeader}>
                <span className={badgeClass}>{t(item.provenanceLabel)}</span>
              </div>
              <h2 className={styles.cardTitle}>{t(item.title)}</h2>
              <dl className={styles.qaList}>
                <div className={styles.qaRow}>
                  <dt>{t("O que foi demonstrado")}</dt>
                  <dd>{t(item.demonstrated)}</dd>
                </div>
                <div className={styles.qaRow}>
                  <dt>{t("Onde foi executado")}</dt>
                  <dd>{t(item.executedWhere)}</dd>
                </div>
                <div className={styles.qaRow}>
                  <dt>{t("Qual é a prova")}</dt>
                  <dd>{t(item.proofSummary)}</dd>
                </div>
                <div className={styles.qaRow}>
                  <dt>{t("O que ainda é simulação")}</dt>
                  <dd>{t(item.simulationBoundary)}</dd>
                </div>
              </dl>
              {item.execution ? (
                <>
                  <h3 className={styles.legendTitle}>{t("Transferências do aceite")}</h3>
                  <ul className={styles.evidenceDetailList}>
                    {item.execution.legs.map((leg) => (
                      <li key={leg.to}>
                        <strong>{t(formatAtomsParts(leg.amountAtoms, locale).compact)} {t(leg.asset)}</strong>{" "}{t("de") + " "}{t(leg.from.toLowerCase())}{" " + t("para") + " "}{t(leg.to.toLowerCase())}
                      </li>
                    ))}
                  </ul>
                  <h3 className={styles.legendTitle}>{t("Recibos na ordem da operação")}</h3>
                  <ol className={styles.evidenceDetailList}>
                    {item.execution.receipts.map((receipt) => (
                      <li key={receipt.hash}>
                        <a className={styles.proofLink} href={`${SEPOLIA_EXPLORER_TX_BASE}${receipt.hash}`} target="_blank" rel="noreferrer">
                          {t(receipt.label)}
                        </a>{" "}{t("· Bloco") + " "}{t(Number(receipt.block).toLocaleString(locale))}
                      </li>
                    ))}
                  </ol>
                </>
              ) : null}
              {item.href && item.linkLabel ? (
                <a
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.proofLink}
                >
                  <span>{t(item.linkLabel)}</span>
                  <ArrowUpRightIcon size={14} />
                </a>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

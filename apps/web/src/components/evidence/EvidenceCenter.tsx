"use client";

import { useState } from "react";
import { formatAtomsParts } from "../integration/atoms";
import { SEPOLIA_EXPLORER_TX_BASE } from "../integration/publicTransferClient";
import type { EvidenceViewModel } from "../transfer/EvidenceDrawer";
import type { ActivityRowItem } from "../transfer/SessionActivityTable";
import { ArrowUpRightIcon } from "../ui/Icons";
import {
  EVIDENCE_CATALOG,
  RAILWAY_CANDIDATE_SHORT,
  type EvidenceCategory,
} from "./evidenceCatalog";
import styles from "./EvidenceCenter.module.css";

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
  const [filter, setFilter] = useState<EvidenceCategory>("all");

  const visibleItems =
    filter === "all"
      ? EVIDENCE_CATALOG
      : EVIDENCE_CATALOG.filter((item) => item.category === filter);

  return (
    <section
      className={styles.section}
      aria-label="Evidence Center — Proveniência e comprovações"
      data-testid="evidence-center-section"
    >
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker} data-build-layer="text">
            Análise e evidências · Evidence Center
          </p>
          <h1 className={styles.title} data-build-layer="text">
            Evidências.
          </h1>
          <p className={styles.lead} data-build-layer="text">
            Cada prova começa pelo que foi demonstrado e distingue claramente cenário ilustrativo,
            reprodução, execução local, consulta ao contrato e transação confirmada ou revertida.
          </p>
        </div>

        <div className={styles.candidateMeta} data-build-layer="leaf">
          Runtime Railway verificado · {RAILWAY_CANDIDATE_SHORT}
        </div>
      </div>

      <div className={styles.legendGrid} aria-label="Níveis de proveniência dos dados" data-build-layer="frame">
        {PROVENANCE_LEVELS.map((level) => (
          <div key={level.title} className={styles.legendCard}>
            <strong className={styles.legendTitle}>{level.title}</strong>
            <span className={styles.legendDesc}>{level.desc}</span>
          </div>
        ))}
      </div>

      {sessionRows.length > 0 ? (
        <div className={styles.sessionBox} data-testid="evidence-session-log">
          <h2 className={styles.cardTitle}>
            Registros desta sessão ({sessionRows.length})
          </h2>
          <ul className={styles.sessionList}>
            {sessionRows.slice(0, 6).map((row) => (
              <li key={row.id} className={styles.sessionItem}>
                <span>
                  <strong>
                    {formatAtomsParts(row.amountAtoms).compact} {row.asset}
                  </strong>{" "}
                  → {row.counterparty} · {row.outcomeLabel}
                </span>
                <div className={styles.filterRow}>
                  <span className="mono-tech">{row.sourceTag}</span>
                  {onSelectEvidence ? (
                    <button
                      type="button"
                      className={styles.filterBtn}
                      onClick={() => onSelectEvidence(row.evidence)}
                    >
                      Inspecionar
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className={styles.filterRow} role="group" aria-label="Filtrar comprovantes">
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
            {tab.label}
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
                <span className={badgeClass}>{item.provenanceLabel}</span>
              </div>
              <h2 className={styles.cardTitle}>{item.title}</h2>
              <dl className={styles.qaList}>
                <div className={styles.qaRow}>
                  <dt>O que foi demonstrado</dt>
                  <dd>{item.demonstrated}</dd>
                </div>
                <div className={styles.qaRow}>
                  <dt>Onde foi executado</dt>
                  <dd>{item.executedWhere}</dd>
                </div>
                <div className={styles.qaRow}>
                  <dt>Qual é a prova</dt>
                  <dd>{item.proofSummary}</dd>
                </div>
                <div className={styles.qaRow}>
                  <dt>O que ainda é simulação</dt>
                  <dd>{item.simulationBoundary}</dd>
                </div>
              </dl>
              {item.execution ? (
                <>
                  <h3 className={styles.legendTitle}>Transferências do aceite</h3>
                  <ul className={styles.evidenceDetailList}>
                    {item.execution.legs.map((leg) => (
                      <li key={leg.to}>
                        <strong>{formatAtomsParts(leg.amountAtoms).compact} {leg.asset}</strong>{" "}
                        de {leg.from.toLowerCase()} para {leg.to.toLowerCase()}
                      </li>
                    ))}
                  </ul>
                  <h3 className={styles.legendTitle}>Recibos na ordem da operação</h3>
                  <ol className={styles.evidenceDetailList}>
                    {item.execution.receipts.map((receipt) => (
                      <li key={receipt.hash}>
                        <a className={styles.proofLink} href={`${SEPOLIA_EXPLORER_TX_BASE}${receipt.hash}`} target="_blank" rel="noreferrer">
                          {receipt.label}
                        </a>{" "}
                        · Bloco {Number(receipt.block).toLocaleString("pt-BR")}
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
                  <span>{item.linkLabel}</span>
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

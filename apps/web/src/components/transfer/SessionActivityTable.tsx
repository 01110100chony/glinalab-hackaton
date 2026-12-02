"use client";

import { useMemo, useState } from "react";
import type { Asset, UIntDec } from "@lapllace/contracts-api";
import { formatAtomsParts, formatBrasiliaTimestamp } from "../integration/atoms";
import type { ActivityRecord } from "../integration/transferGateway";
import { ArrowUpRightIcon } from "../ui/Icons";
import { evidenceFromActivityRecord, type EvidenceViewModel } from "./EvidenceDrawer";
import styles from "./SessionActivityTable.module.css";

export interface ActivityRowItem {
  id: string;
  kind: "QUERY" | "TRANSFER";
  timestampDisplay: string;
  asset: Asset;
  amountAtoms: UIntDec;
  counterparty: string;
  outcomeLabel: string;
  tone: "ok" | "warn" | "danger" | "info";
  sourceTag: string;
  evidence: EvidenceViewModel;
}

interface SessionActivityTableProps {
  rows: ReadonlyArray<ActivityRowItem>;
  footnote: string;
  onSelectEvidence: (evidence: EvidenceViewModel) => void;
  onStartTransfer: () => void;
}

export function activityRowsFromRecords(
  records: ReadonlyArray<ActivityRecord>,
  senderDisplay: string,
  networkLabel: string,
): ActivityRowItem[] {
  return records.map((record) => ({
    id: record.id,
    kind: record.kind === "EXECUTION" ? "TRANSFER" : "QUERY",
    timestampDisplay: formatBrasiliaTimestamp(record.timestampEpoch),
    asset: record.asset,
    amountAtoms: record.amountAtoms,
    counterparty: record.recipientDisplay,
    outcomeLabel: record.outcomeLabel,
    tone: record.tone,
    sourceTag:
      record.mode === "development-fixture"
        ? record.kind === "EXECUTION"
          ? "Simulação"
          : "Consulta local"
        : record.origin === "receipt"
          ? "Recibo"
          : "eth_call",
    evidence: evidenceFromActivityRecord(record, senderDisplay, networkLabel),
  }));
}

type ActivityFilter = "ALL" | "TRANSFER" | "QUERY";

export function SessionActivityTable({
  rows,
  footnote,
  onSelectEvidence,
  onStartTransfer,
}: SessionActivityTableProps) {
  const [filter, setFilter] = useState<ActivityFilter>("ALL");

  const filtered = useMemo(() => {
    if (filter === "ALL") return rows;
    return rows.filter((row) => row.kind === filter);
  }, [filter, rows]);

  const transferCount = rows.filter((row) => row.kind === "TRANSFER").length;
  const queryCount = rows.filter((row) => row.kind === "QUERY").length;

  return (
    <section className={styles.section} aria-label="Registro de atividade" data-testid="activity-section">
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker} data-build-layer="text">
            Registro de operações
          </p>
          <h1 className={styles.title} data-build-layer="text">
            Atividade.
          </h1>
        </div>

        {rows.length > 0 ? (
          <div className={styles.filters} role="group" aria-label="Filtrar registros">
            <button
              type="button"
              className={`${styles.filterBtn} ${filter === "ALL" ? styles.filterBtnActive : ""}`}
              aria-pressed={filter === "ALL"}
              onClick={() => setFilter("ALL")}
            >
              Todos ({rows.length})
            </button>
            <button
              type="button"
              className={`${styles.filterBtn} ${filter === "TRANSFER" ? styles.filterBtnActive : ""}`}
              aria-pressed={filter === "TRANSFER"}
              onClick={() => setFilter("TRANSFER")}
            >
              Envios ({transferCount})
            </button>
            <button
              type="button"
              className={`${styles.filterBtn} ${filter === "QUERY" ? styles.filterBtnActive : ""}`}
              aria-pressed={filter === "QUERY"}
              onClick={() => setFilter("QUERY")}
            >
              Consultas ({queryCount})
            </button>
          </div>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <div className={styles.emptyState} data-testid="activity-empty" data-build-layer="frame">
          <h2 className={styles.emptyTitle} data-build-layer="text">
            Nenhuma transferência ainda.
          </h2>
          <p className={styles.emptyDesc} data-build-layer="text">
            Sua primeira operação aparecerá aqui. Consultas e envios ficam registrados separadamente,
            cada um com acesso à sua evidência.
          </p>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={onStartTransfer}
            data-testid="empty-new-transfer-btn"
            data-build-layer="leaf"
          >
            <span>Nova transferência</span>
            <ArrowUpRightIcon size={15} />
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className={styles.emptyState} data-build-layer="frame">
          <h2 className={styles.emptyTitle}>Nenhum registro neste filtro.</h2>
          <p className={styles.emptyDesc}>
            Altere o filtro acima para visualizar as demais consultas ou envios da sessão.
          </p>
        </div>
      ) : (
        <div className={styles.tableContainer} data-build-layer="frame">
          <table className={styles.table} data-testid="activity-table">
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                <th scope="col">Contraparte</th>
                <th scope="col" className={styles.numCol}>
                  Quantidade
                </th>
                <th scope="col">Status</th>
                <th scope="col">Horário</th>
                <th scope="col" className={styles.numCol}>
                  Evidência
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const parts = formatAtomsParts(row.amountAtoms);
                const dotClass =
                  row.tone === "ok"
                    ? styles.dotOk
                    : row.tone === "danger"
                      ? styles.dotDanger
                      : row.tone === "warn"
                        ? styles.dotWarn
                        : styles.dotInfo;
                const textClass =
                  row.tone === "ok"
                    ? styles.statusOk
                    : row.tone === "danger"
                      ? styles.statusDanger
                      : row.tone === "warn"
                        ? styles.statusWarn
                        : styles.statusInfo;

                return (
                  <tr key={row.id} data-activity-kind={row.kind}>
                    <td data-label="Tipo">
                      <div className={styles.kindCell}>
                        <span className={row.kind === "TRANSFER" ? styles.kindTransfer : styles.kindQuery}>
                          {row.kind === "TRANSFER" ? "Envio" : "Consulta"}
                        </span>
                        <span className={styles.metaSub}>{row.sourceTag}</span>
                      </div>
                    </td>
                    <td data-label="Contraparte">{row.counterparty}</td>
                    <td data-label="Quantidade" className={`${styles.amountCell} tabular-nums`}>
                      {parts.compact} {row.asset}
                    </td>
                    <td data-label="Status">
                      <span className={`${styles.statusCell} ${textClass}`}>
                        <span className={`${styles.dot} ${dotClass}`} aria-hidden="true" />
                        <span>{row.outcomeLabel}</span>
                      </span>
                    </td>
                    <td data-label="Horário" className={`${styles.metaSub} tabular-nums`}>
                      {row.timestampDisplay}
                    </td>
                    <td data-label="Evidência" className={styles.actionCell}>
                      <button
                        type="button"
                        className={styles.inspectBtn}
                        onClick={() => onSelectEvidence(row.evidence)}
                        data-testid={`inspect-activity-${row.id}`}
                      >
                        <span>Evidência</span>
                        <ArrowUpRightIcon size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className={styles.footnote}>{footnote}</p>
    </section>
  );
}

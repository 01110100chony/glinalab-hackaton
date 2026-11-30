"use client";

import { useState } from "react";
import { formatBrasiliaTimestamp } from "../integration/atoms";
import type { ActivityRecord } from "../integration/transferGateway";
import { FileSearchIcon } from "../ui/Icons";
import { MonetaryAmount } from "../ui/MonetaryAmount";
import { StatusPill } from "../ui/StatusPill";
import styles from "./SessionActivityTable.module.css";

type ActivityFilter = "ALL" | "EXECUTION" | "PREFLIGHT";

interface SessionActivityTableProps {
  records: ActivityRecord[];
  onInspectRecord: (record: ActivityRecord) => void;
  onStartTransfer?: () => void;
  compact?: boolean;
}

function getOriginLabel(record: ActivityRecord): string {
  switch (record.origin) {
    case "fixture":
      return record.kind === "PREFLIGHT" ? "Consulta · Simulação" : "Simulação local";
    case "eth_call":
      return "Leitura RPC (eth_call)";
    case "broadcast":
      return "Envio para rede";
    case "receipt":
      return "Recibo on-chain";
    case "replay":
      return "Replay auditado";
  }
}

export function SessionActivityTable({
  records,
  onInspectRecord,
  onStartTransfer,
  compact = false,
}: SessionActivityTableProps) {
  const [filter, setFilter] = useState<ActivityFilter>("ALL");

  const filtered =
    compact || filter === "ALL"
      ? records
      : records.filter((item) => item.kind === filter);
  const visibleRecords = compact ? filtered.slice(0, 5) : filtered;

  return (
    <div className={styles.wrapper} data-testid="session-activity-section">
      {!compact ? (
        <header className={styles.pageHeader}>
          <div>
            <h1 id="conteudo-principal" tabIndex={-1} className={styles.pageTitle}>
              Histórico operacional
            </h1>
            <p className={styles.pageLead}>
              Registro cronológico desta sessão, distinguindo consultas preventivas de envios executados.
            </p>
          </div>

          <div className={styles.filterGroup} role="group" aria-label="Filtrar registros">
            {(
              [
                { id: "ALL", label: "Todos" },
                { id: "EXECUTION", label: "Envios" },
                { id: "PREFLIGHT", label: "Consultas" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={filter === opt.id}
                className={`${styles.filterBtn} ${filter === opt.id ? styles.filterActive : ""}`}
                onClick={() => setFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </header>
      ) : null}

      <section
        aria-labelledby={compact ? "recent-activity-heading" : undefined}
        aria-label={compact ? undefined : "Tabela de operações da sessão"}
        className={styles.panel}
      >
        {compact ? (
          <div className={styles.compactHeader}>
            <h2 id="recent-activity-heading" className={styles.compactTitle}>
              Atividade recente nesta sessão
            </h2>
            <span className={`${styles.counter} tabular-nums`}>
              {records.length} {records.length === 1 ? "registro" : "registros"}
            </span>
          </div>
        ) : null}

        {visibleRecords.length === 0 ? (
          <div className={styles.emptyState} data-testid="activity-empty">
            <p className={styles.emptyTitle}>
              {records.length === 0
                ? "Nenhuma operação registrada nesta sessão"
                : "Nenhum registro corresponde ao filtro selecionado"}
            </p>
            <p className={styles.emptyDesc}>
              {records.length === 0
                ? "Consultas preventivas validam as quatro regras sem movimentar saldo; transferências confirmadas registram o ciclo completo aqui."
                : "Alterne o filtro acima para visualizar consultas preventivas ou envios."}
            </p>
            {records.length === 0 && onStartTransfer ? (
              <button
                type="button"
                className={styles.emptyCta}
                onClick={onStartTransfer}
              >
                Iniciar primeira transferência
              </button>
            ) : null}
          </div>
        ) : (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <caption className="visually-hidden">
                Registro cronológico de consultas preventivas e transferências da sessão atual
              </caption>
              <thead>
                <tr>
                  <th scope="col">Horário</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Contraparte</th>
                  <th scope="col" className={styles.alignEnd}>
                    Quantidade
                  </th>
                  <th scope="col">Estado</th>
                  <th scope="col">Origem</th>
                  <th scope="col" className={styles.alignEnd}>
                    Evidência
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((item) => (
                  <tr key={item.id} data-testid={`activity-row-${item.id}`}>
                    <td className={`${styles.timestampCell} tabular-nums`}>
                      {formatBrasiliaTimestamp(item.timestampEpoch)}
                    </td>
                    <td>
                      <span className={styles.kindMain}>
                        {item.kind === "PREFLIGHT" ? "Consulta preventiva" : "Transferência"}
                      </span>
                      <span className={styles.kindSub}>{item.summary}</span>
                    </td>
                    <td>
                      <span className={styles.recipientMain}>{item.recipientDisplay}</span>
                    </td>
                    <td className={styles.alignEnd}>
                      <MonetaryAmount atoms={item.amountAtoms} asset={item.asset} emphasize />
                    </td>
                    <td>
                      <div className={styles.outcomeCell}>
                        <StatusPill tone={item.tone} label={item.outcomeLabel} compact />
                        {item.errorCode ? (
                          <span className={styles.outcomeCode}>{item.errorCode}</span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <span className={styles.originText}>{getOriginLabel(item)}</span>
                    </td>
                    <td className={styles.alignEnd}>
                      <button
                        type="button"
                        className={styles.inspectBtn}
                        aria-label={`Inspecionar evidência da operação ${item.id}`}
                        onClick={() => onInspectRecord(item)}
                      >
                        <FileSearchIcon size={14} />
                        <span>Evidência</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

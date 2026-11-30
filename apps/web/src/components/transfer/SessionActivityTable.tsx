import { formatBrasiliaTimestamp } from "../integration/atoms";
import type { ActivityRecord } from "../integration/transferGateway";
import { FileSearchIcon } from "../ui/Icons";
import { MonetaryAmount } from "../ui/MonetaryAmount";
import { StatusPill } from "../ui/StatusPill";
import styles from "./SessionActivityTable.module.css";

interface SessionActivityTableProps {
  records: ActivityRecord[];
  onInspectRecord: (record: ActivityRecord) => void;
  compact?: boolean;
}

export function SessionActivityTable({
  records,
  onInspectRecord,
  compact = false,
}: SessionActivityTableProps) {
  const visibleRecords = compact ? records.slice(0, 6) : records;

  return (
    <section
      aria-labelledby="activity-table-heading"
      data-testid="session-activity-section"
      className={styles.panel}
    >
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Rastreabilidade da sessão</p>
          <h2 id="activity-table-heading" className={styles.title}>
            Histórico de consultas e execuções
          </h2>
        </div>
        <span className={`${styles.counter} tabular-nums`}>
          {records.length} {records.length === 1 ? "registro" : "registros"}
        </span>
      </div>

      {records.length === 0 ? (
        <div className={styles.emptyState} data-testid="activity-empty">
          <p>
            Nenhuma pré-verificação manual ou execução registrada nesta sessão até o momento.
          </p>
          <span>
            Consulte um cenário no formulário ou confirme uma operação permitida para auditar cada etapa separadamente.
          </span>
        </div>
      ) : (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <caption className="visually-hidden">
              Registro cronológico de pré-verificações e execuções simuladas na sessão U10 (origem explícita por linha)
            </caption>
            <thead>
              <tr>
                <th scope="col">Horário (BRT)</th>
                <th scope="col">Etapa / Origem</th>
                <th scope="col">Destinatário</th>
                <th scope="col" className={styles.alignEnd}>
                  Quantidade
                </th>
                <th scope="col">Resultado</th>
                <th scope="col" className={styles.alignEnd}>
                  Ação
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleRecords.map((item) => (
                <tr key={item.id} data-testid={`activity-row-${item.id}`}>
                  <td className="tabular-nums">
                    {formatBrasiliaTimestamp(item.timestampEpoch)}
                  </td>
                  <td>
                    <span className={styles.kindMain}>
                      {item.kind === "PREFLIGHT" ? "Consulta preventiva" : "Envio simulado"}
                    </span>
                    <span className={styles.kindSub}>
                      {item.txState} · {item.origin}
                    </span>
                  </td>
                  <td>
                    <span className={styles.recipientMain}>{item.recipientDisplay}</span>
                    <span className={styles.kindSub}>{item.summary}</span>
                  </td>
                  <td className={styles.alignEnd}>
                    <MonetaryAmount atoms={item.amountAtoms} asset={item.asset} emphasize />
                  </td>
                  <td>
                    <StatusPill tone={item.tone} label={item.outcomeLabel} compact />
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
  );
}

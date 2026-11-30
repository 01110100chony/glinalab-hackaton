import { formatBrasiliaTimestamp } from "../integration/atoms";
import type { ExecutionResponse, PreflightResponse } from "../integration/transferGateway";
import { FileSearchIcon } from "../ui/Icons";
import { StatusPill, type StatusTone } from "../ui/StatusPill";
import styles from "./TransactionLifecycle.module.css";

interface TransactionLifecycleProps {
  preflight: PreflightResponse | null;
  execution: ExecutionResponse | null;
  isSubmitting: boolean;
  confirmOpen: boolean;
  onReconcile: () => void;
  onInspectEvidence: () => void;
}

function getExecutionBadge(execution: ExecutionResponse | null, isSubmitting: boolean): {
  tone: StatusTone;
  label: string;
} {
  if (isSubmitting) return { tone: "info", label: "Enviando" };
  if (!execution) return { tone: "neutral", label: "Aguardando envio" };
  switch (execution.txState) {
    case "MINED_SUCCESS":
      return { tone: "ok", label: "Concluída (simulação)" };
    case "MINED_REVERT":
      return { tone: "danger", label: "Revertida" };
    case "UNKNOWN":
      return { tone: "warn", label: "Confirmação incerta" };
    case "BROADCAST":
    case "SIGNED":
    case "CREATED":
      return { tone: "info", label: "Em trânsito" };
  }
}

export function TransactionLifecycle({
  preflight,
  execution,
  isSubmitting,
  confirmOpen,
  onReconcile,
  onInspectEvidence,
}: TransactionLifecycleProps) {
  const badge = getExecutionBadge(execution, isSubmitting);

  const step1State = preflight ? (preflight.allowed ? "done" : "blocked") : "idle";
  const step2State = execution
    ? "done"
    : confirmOpen
      ? "active"
      : preflight?.allowed
        ? "ready"
        : "idle";
  const step3State = isSubmitting
    ? "active"
    : execution
      ? execution.txState === "CREATED" && execution.error?.code === "RPC_UNAVAILABLE"
        ? "blocked"
        : "done"
      : "idle";
  const step4State = !execution
    ? "idle"
    : execution.txState === "MINED_SUCCESS"
      ? "done"
      : execution.txState === "UNKNOWN"
        ? "warn"
        : "blocked";

  const steps = [
    { num: "1", title: "Consulta", state: step1State },
    { num: "2", title: "Confirmação", state: step2State },
    { num: "3", title: "Envio", state: step3State },
    { num: "4", title: "Resultado", state: step4State },
  ];

  return (
    <section
      aria-labelledby="lifecycle-heading"
      data-testid="transaction-lifecycle"
      className={styles.block}
    >
      <div className={styles.header}>
        <h3 id="lifecycle-heading" className={styles.title}>
          Ciclo da operação
        </h3>
        <StatusPill tone={badge.tone} label={badge.label} compact />
      </div>

      <ol className={styles.stepper} aria-label="Estágios da operação">
        {steps.map((step) => (
          <li key={step.num} className={`${styles.step} ${styles[`step_${step.state}`]}`}>
            <span className={`${styles.stepDot} tabular-nums`}>{step.num}</span>
            <span className={styles.stepTitle}>{step.title}</span>
          </li>
        ))}
      </ol>

      {execution ? (
        <div className={styles.outcomeBox} data-testid="execution-outcome">
          <div className={styles.outcomeTop}>
            <span className={styles.outcomeState}>
              Estado: <code>{execution.txState}</code>
            </span>
            <span className="tabular-nums">
              {formatBrasiliaTimestamp(execution.executedAtEpoch)}
            </span>
            <span>
              Saldos: <strong>{execution.balancesUpdated ? "Atualizados" : "Inalterados"}</strong>
            </span>
          </div>

          <p className={styles.outcomeText}>{execution.explanationSource}</p>

          {execution.error ? (
            <div className={styles.outcomeError}>
              <strong>
                <code>{execution.error.code}</code> · {execution.error.message}
              </strong>
              <p>{execution.error.action}</p>
            </div>
          ) : null}

          <div className={styles.outcomeActions}>
            {execution.txState === "UNKNOWN" ? (
              <button
                type="button"
                disabled={isSubmitting}
                className={styles.reconcileButton}
                onClick={onReconcile}
              >
                Reconciliar estado (sem reenviar)
              </button>
            ) : null}
            <button
              type="button"
              className={styles.evidenceButton}
              onClick={onInspectEvidence}
            >
              <FileSearchIcon size={14} />
              <span>Inspecionar evidências</span>
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

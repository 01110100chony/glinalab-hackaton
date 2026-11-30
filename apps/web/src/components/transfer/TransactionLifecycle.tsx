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
  if (isSubmitting) return { tone: "info", label: "Enviando (BROADCAST)" };
  if (!execution) return { tone: "neutral", label: "Sem execução enviada" };
  switch (execution.txState) {
    case "MINED_SUCCESS":
      return { tone: "ok", label: "Concluída (fixture)" };
    case "MINED_REVERT":
      return { tone: "danger", label: "Revertida (MINED_REVERT)" };
    case "UNKNOWN":
      return { tone: "warn", label: "Resultado desconhecido (UNKNOWN)" };
    case "BROADCAST":
    case "SIGNED":
    case "CREATED":
      return { tone: "info", label: `Em trânsito (${execution.txState})` };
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

  const step1State = preflight
    ? preflight.allowed
      ? "done"
      : "blocked"
    : "idle";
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
    {
      num: "1",
      title: "Pré-verificação",
      sub: preflight ? `Consulta ${preflight.requestId}` : "Aguardando consulta",
      state: step1State,
    },
    {
      num: "2",
      title: "Confirmação",
      sub: execution ? "Termos confirmados" : confirmOpen ? "Diálogo aberto" : "Revisão explícita",
      state: step2State,
    },
    {
      num: "3",
      title: "Envio",
      sub: isSubmitting
        ? "Submetendo na camada..."
        : execution
          ? `Idempotência ${execution.idempotencyKey}`
          : "Não enviado",
      state: step3State,
    },
    {
      num: "4",
      title: "Resultado",
      sub: execution ? execution.txState : "Pendente de envio",
      state: step4State,
    },
  ];

  return (
    <section
      aria-labelledby="lifecycle-heading"
      data-testid="transaction-lifecycle"
      className={styles.panel}
    >
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Transaction Lifecycle · Separação consulta vs. envio</p>
          <h2 id="lifecycle-heading" className={styles.title}>
            Ciclo da operação
          </h2>
        </div>
        <StatusPill tone={badge.tone} label={badge.label} />
      </div>

      <ol className={styles.stepper} aria-label="Estágios da operação">
        {steps.map((step) => (
          <li key={step.num} className={`${styles.step} ${styles[`step_${step.state}`]}`}>
            <span className={`${styles.stepNum} tabular-nums`}>{step.num}</span>
            <div className={styles.stepText}>
              <strong className={styles.stepTitle}>{step.title}</strong>
              <span className={styles.stepSub}>{step.sub}</span>
            </div>
          </li>
        ))}
      </ol>

      {execution ? (
        <div className={styles.outcomeCard} data-testid="execution-outcome">
          <div className={styles.outcomeMeta}>
            <span>
              Estado: <code className={styles.monoChip}>{execution.txState}</code>
            </span>
            <span className="tabular-nums">
              Horário: {formatBrasiliaTimestamp(execution.executedAtEpoch)}
            </span>
            <span>
              Saldos: <strong>{execution.balancesUpdated ? "Atualizados na sessão" : "Inalterados"}</strong>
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
              <FileSearchIcon size={15} />
              <span>Inspecionar evidências</span>
            </button>
          </div>
        </div>
      ) : (
        <p className={styles.idleNote}>
          Consultas preventivas não alteram saldos nem gravam transações. Ao confirmar uma operação elegível, o resultado e as evidências aparecem aqui.
        </p>
      )}
    </section>
  );
}

import type { Asset } from "@lapllace/contracts-api";
import { formatAtomsParts, formatBpsPercent } from "../integration/atoms";
import { ERROR_CATALOG } from "../integration/errorCatalog";
import type {
  CorrectiveSuggestion,
  PreflightResponse,
} from "../integration/transferGateway";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  FileSearchIcon,
  XCircleIcon,
} from "../ui/Icons";
import { StatusPill } from "../ui/StatusPill";
import styles from "./PolicyInspector.module.css";

interface PolicyInspectorProps {
  asset: Asset;
  preflight: PreflightResponse | null;
  isStale: boolean;
  isBusy: boolean;
  onApplyCorrection: (patch: CorrectiveSuggestion["patch"]) => void;
  onInspectEvidence: () => void;
}

function clampScalePercent(bpsString: string): number {
  const bps = Number(BigInt(bpsString));
  // Map 0..4000 bps (0%..40%) onto 0..100% bar width for crisp resolution around 15%..25% caps.
  const scaled = (bps / 4000) * 100;
  return Math.max(0, Math.min(100, scaled));
}

export function PolicyInspector({
  asset,
  preflight,
  isStale,
  isBusy,
  onApplyCorrection,
  onInspectEvidence,
}: PolicyInspectorProps) {
  if (!preflight) {
    return (
      <section aria-labelledby="inspector-heading" className={styles.panel}>
        <div className={styles.header}>
          <h2 id="inspector-heading" className={styles.title}>
            Pré-verificação das regras
          </h2>
          <StatusPill tone="neutral" label="Aguardando consulta" />
        </div>
        <p className={styles.emptyCopy}>
          Execute a pré-verificação para inspecionar elegibilidade, jurisdição, carência de 7 dias e concentração agregada antes do envio.
        </p>
      </section>
    );
  }

  const { allowed, primaryError, rules, concentration, correctiveSuggestion } = preflight;
  const isRpcOutage = primaryError?.code === "RPC_UNAVAILABLE";
  const verdictTone = isRpcOutage ? "warn" : allowed ? "ok" : "danger";
  const verdictLabel = isRpcOutage
    ? "Serviço indisponível"
    : allowed
      ? "Operação permitida"
      : "Operação bloqueada";

  const beforeWidth = clampScalePercent(concentration.beforePercentBps);
  const deltaWidth = Math.max(0, clampScalePercent(concentration.afterPercentBps) - beforeWidth);
  const capPosition = clampScalePercent(concentration.capBps);
  const errorDescriptor = primaryError ? ERROR_CATALOG[primaryError.code] : null;

  return (
    <section
      aria-labelledby="inspector-heading"
      data-testid="policy-inspector"
      className={styles.panel}
    >
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Policy Inspector · Consulta preventiva (sem envio)</p>
          <h2 id="inspector-heading" className={styles.title}>
            Pré-verificação das quatro regras
          </h2>
        </div>
        <div className={styles.headerPills}>
          {isStale ? <StatusPill tone="warn" label="Parâmetros alterados — reavalie" compact /> : null}
          <StatusPill tone={verdictTone} label={verdictLabel} />
        </div>
      </div>

      <div className={styles.metaStrip}>
        <span>
          Origem: <strong>Fixture S01</strong>
        </span>
        <span>
          Política: <strong>Epoch {preflight.activationEpoch}</strong>
        </span>
        <span className="tabular-nums">
          Requisição: <code>{preflight.requestId}</code>
        </span>
        <button
          type="button"
          className={styles.inlineLinkButton}
          onClick={onInspectEvidence}
        >
          <FileSearchIcon size={14} />
          <span>Ver detalhes técnicos</span>
        </button>
      </div>

      {primaryError && errorDescriptor ? (
        <div
          data-testid="block-explanation"
          className={`${styles.alertBox} ${errorDescriptor.severity === "warn" ? styles.alertWarn : styles.alertDanger}`}
        >
          <div className={styles.alertHeader}>
            <span className={styles.alertIcon}>
              {errorDescriptor.severity === "warn" ? (
                <AlertTriangleIcon size={18} />
              ) : (
                <XCircleIcon size={18} />
              )}
            </span>
            <div className={styles.alertHeadingGroup}>
              <div className={styles.alertTitleRow}>
                <strong className={styles.alertTitle}>{errorDescriptor.title}</strong>
                <code className={styles.errorCode}>{primaryError.code}</code>
              </div>
              <p className={styles.alertMessage}>{primaryError.message}</p>
            </div>
          </div>
          <p className={styles.alertActionText}>
            <strong>Próxima ação:</strong> {primaryError.action}
          </p>
          {correctiveSuggestion ? (
            <div className={styles.correctionRow}>
              <button
                type="button"
                disabled={isBusy}
                className={styles.correctionButton}
                onClick={() => onApplyCorrection(correctiveSuggestion.patch)}
              >
                {correctiveSuggestion.label}
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div data-testid="allowed-explanation" className={styles.allowedBanner}>
          <CheckCircleIcon size={18} />
          <div>
            <strong>Elegível na pré-verificação</strong>
            <p>
              Todas as quatro regras passam na fixture v1. Você já pode revisar os termos e concluir a transferência simulada.
            </p>
          </div>
        </div>
      )}

      {rules.length > 0 ? (
        <ul className={styles.rulesList} aria-label="Resultado detalhado das quatro regras">
          {rules.map((rule) => (
            <li
              key={rule.id}
              data-testid={`rule-row-${rule.id}`}
              className={`${styles.ruleCard} ${rule.passed ? styles.rulePassed : styles.ruleFailed}`}
            >
              <div className={styles.ruleTop}>
                <div className={styles.ruleTitleRow}>
                  <span className={rule.passed ? styles.iconOk : styles.iconFail}>
                    {rule.passed ? <CheckCircleIcon size={16} /> : <XCircleIcon size={16} />}
                  </span>
                  <h3 className={styles.ruleName}>{rule.name}</h3>
                </div>
                <StatusPill
                  tone={rule.passed ? "ok" : "danger"}
                  label={rule.passed ? "Atendida" : "Bloqueada"}
                  compact
                />
              </div>

              <p className={styles.ruleSummary}>{rule.summary}</p>
              <p className={styles.ruleDetail}>{rule.detail}</p>

              <dl className={styles.ruleFacts}>
                <div>
                  <dt>Limite</dt>
                  <dd className="tabular-nums">{rule.limitText}</dd>
                </div>
                <div>
                  <dt>Condição</dt>
                  <dd>{rule.conditionText}</dd>
                </div>
              </dl>

              {rule.id === "concentration" ? (
                <div className={styles.gaugeBlock} role="group" aria-label="Projeção de concentração do grupo">
                  <div className={styles.gaugeHeader}>
                    <span>
                      Grupo {concentration.recipientGroupId} ({concentration.recipientWalletsCount}{" "}
                      {concentration.recipientWalletsCount === 1 ? "carteira" : "carteiras"})
                    </span>
                    <span className="tabular-nums">
                      {formatBpsPercent(concentration.beforePercentBps)} →{" "}
                      <strong>{formatBpsPercent(concentration.afterPercentBps)}</strong> (teto{" "}
                      {formatBpsPercent(concentration.capBps)})
                    </span>
                  </div>

                  <div className={styles.gaugeTrack} aria-hidden="true">
                    <div
                      className={styles.gaugeExisting}
                      style={{ inlineSize: `${beforeWidth}%` }}
                    />
                    <div
                      className={`${styles.gaugeIncoming} ${concentration.exceedsCap ? styles.gaugeIncomingOver : ""}`}
                      style={{
                        insetInlineStart: `${beforeWidth}%`,
                        inlineSize: `${deltaWidth}%`,
                      }}
                    />
                    <div
                      className={styles.gaugeCapLine}
                      style={{ insetInlineStart: `${capPosition}%` }}
                    />
                  </div>

                  <div className={styles.gaugeLegend}>
                    <span className="tabular-nums">
                      Atual: {formatAtomsParts(concentration.beforeAtoms).full} {asset}
                      {concentration.walletBreakdownAtoms.length > 1
                        ? ` (${concentration.walletBreakdownAtoms
                            .map((w) => formatAtomsParts(w).full)
                            .join(" + ")})`
                        : ""}
                    </span>
                    <span className="tabular-nums">
                      Máximo adicional: {formatAtomsParts(concentration.maxAdditionalAtoms).full} {asset}
                    </span>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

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
      <section aria-labelledby="inspector-heading" className={styles.section}>
        <div className={styles.header}>
          <h2 id="inspector-heading" className={styles.title}>
            Verificação de compliance
          </h2>
          <StatusPill tone="neutral" label="Aguardando consulta" compact />
        </div>
        <p className={styles.emptyCopy}>
          Execute a pré-verificação para validar elegibilidade, jurisdição, carência e concentração antes do envio.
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
      className={styles.section}
    >
      <div className={styles.header}>
        <div>
          <h2 id="inspector-heading" className={styles.title}>
            Verificação de compliance
          </h2>
          <p className={styles.provenance}>
            Consulta preventiva · Política ativa (versão {preflight.activationEpoch})
          </p>
        </div>
        <div className={styles.headerPills}>
          {isStale ? <StatusPill tone="warn" label="Reavalie" compact /> : null}
          <StatusPill tone={verdictTone} label={verdictLabel} />
        </div>
      </div>

      {primaryError && errorDescriptor ? (
        <div
          data-testid="block-explanation"
          className={`${styles.alertBox} ${errorDescriptor.severity === "warn" ? styles.alertWarn : styles.alertDanger}`}
        >
          <div className={styles.alertTop}>
            <span className={styles.alertIcon}>
              {errorDescriptor.severity === "warn" ? (
                <AlertTriangleIcon size={17} />
              ) : (
                <XCircleIcon size={17} />
              )}
            </span>
            <div className={styles.alertBody}>
              <div className={styles.alertTitleRow}>
                <strong className={styles.alertTitle}>{errorDescriptor.title}</strong>
                <code className={styles.errorCode}>{primaryError.code}</code>
              </div>
              <p className={styles.alertMessage}>{primaryError.message}</p>
              <p className={styles.alertActionText}>{primaryError.action}</p>
            </div>
          </div>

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
        <div data-testid="allowed-explanation" className={styles.allowedLine}>
          <CheckCircleIcon size={16} />
          <span>As quatro regras passam na consulta preventiva. Pronta para revisão e envio.</span>
        </div>
      )}

      {rules.length > 0 ? (
        <ul className={styles.rulesList} aria-label="Regras verificadas">
          {rules.map((rule, index) => (
            <li
              key={rule.id}
              data-testid={`rule-row-${rule.id}`}
              className={styles.ruleRow}
            >
              <div className={styles.ruleTop}>
                <span className={rule.passed ? styles.iconOk : styles.iconFail}>
                  {rule.passed ? <CheckCircleIcon size={15} /> : <XCircleIcon size={15} />}
                </span>
                <span className={styles.ruleName}>
                  {index + 1}. {rule.name}
                </span>
                <span className={`${styles.ruleState} ${rule.passed ? styles.stateOk : styles.stateFail}`}>
                  {rule.passed ? "Atendida" : "Bloqueada"}
                </span>
              </div>

              <p className={styles.ruleSummary}>{rule.summary}</p>

              {!rule.passed || rule.id === "concentration" ? (
                <p className={styles.ruleDetail}>{rule.detail}</p>
              ) : null}

              {rule.id === "concentration" ? (
                <div className={styles.gaugeBlock} role="group" aria-label="Projeção de concentração do grupo">
                  <div className={styles.gaugeHeader}>
                    <span>
                      Grupo {concentration.recipientGroupId} ({concentration.recipientWalletsCount}{" "}
                      {concentration.recipientWalletsCount === 1 ? "carteira" : "carteiras"})
                    </span>
                    <span className="tabular-nums">
                      {formatBpsPercent(concentration.beforePercentBps)} →{" "}
                      <strong>{formatBpsPercent(concentration.afterPercentBps)}</strong> · teto{" "}
                      {formatBpsPercent(concentration.capBps)}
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
                      Restante: {formatAtomsParts(concentration.maxAdditionalAtoms).full} {asset}
                    </span>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className={styles.footerRow}>
        <span className={styles.allowanceNote}>
          Autorização de gasto (allowance) é independente da elegibilidade.
        </span>
        <button
          type="button"
          className={styles.detailsButton}
          onClick={onInspectEvidence}
        >
          <FileSearchIcon size={14} />
          <span>Detalhes técnicos</span>
        </button>
      </div>
    </section>
  );
}

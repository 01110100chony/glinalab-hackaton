"use client";

import { useLocale } from "../i18n/LocaleProvider";
import { useRef } from "react";
import { SectionAssemblyStage } from "../assembly/SectionAssemblyStage";
import { formatAtomsParts, formatDurationPtBr } from "../integration/atoms";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, GitCompareArrowsIcon, SlidersIcon } from "../ui/Icons";
import { describePolicyAlert, type PolicyIntentProvenance, type PolicyIntentStudyEntry } from "./policyIntentClient";
import { LOCAL_POLICY_ASSUMPTIONS, type PolicyImpactResult } from "./policyImpactClient";
import { policyBlockedMovement, policyConcentrationMargin, policyFailureReason } from "./policyImpactPresentation";
import { AuditRecordDetails } from "./AuditRecordDetails";
import { PolicyParameters, policyChanges } from "./PolicyParameters";
import { usePolicyWorkspace } from "./PolicyWorkspace";
import styles from "./PolicyStudio.module.css";

function Provenance({ label, value, status }: { label: string; value?: PolicyIntentProvenance; status?: string }) {
  const { t } = useLocale();
  if (!value) return null;
  const observed = status === "assessed" || status === "needs_review";
  return <div>
    <dt>{t(label)}</dt>
    <dd>{t(value.returned_model) || t(value.requested_model) || t("Modelo indisponível")}{!value.returned_model && value.requested_model ? t(" (solicitado)") : ""}</dd>
    <dd>{t(value.provider)} · {value.source_mode === "live" ? t("Chamada real") : value.source_mode === "replay" ? "Replay" : t("Origem indisponível")}
      {!observed ? t(" · Sem resultado utilizável") : ""}
      {Number.isFinite(value.latency_ms) ? t(` · ${value.latency_ms} ms`) : ""}</dd>
  </div>;
}

export function PolicyChangeSummary({ changes, verified = true }: { changes: ReturnType<typeof policyChanges>; verified?: boolean }) {
  const { t } = useLocale();
  const labelBefore = verified ? "Vigente na referência" : "Referência";
  if (!changes.length) return <p className={styles.metricDesc}>{t("Os parâmetros são iguais aos da referência.")}</p>;
  return (
    <ul className={styles.changeList}>
      {changes.map(({ label, before, after, effect }) => (
        <li className={styles.change} key={label}>
          <strong data-build-layer="text">{t(label)}</strong>
          <div className={styles.changeValues} aria-label={t(`${labelBefore}: ${before}. Proposto: ${after}.`)}>
            <span data-build-layer="leaf"><small>{t(labelBefore)}</small>{t(before)}</span>
            <ArrowRightIcon size={17} />
            <span data-build-layer="leaf"><small>{t("Proposto")}</small>{t(after)}</span>
          </div>
          <p>{t(effect)}</p>
        </li>
      ))}
    </ul>
  );
}

export function PolicyImpactPanel({ result }: { result: PolicyImpactResult }) {
  const { locale, t } = useLocale();
  const local = result.sourceKind === "local-reference";
  const offersWithEligibilityChange = new Set(result.cases
    .filter(({ active, candidate }) => active.material.allowed !== candidate.material.allowed)
    .map(({ offerId }) => offerId));
  return (
    <section className={styles.impactPanel} data-testid="policy-impact-panel" aria-label={t("Impacto sobre propostas")}>
      <div className={styles.impactHeader}>
        <GitCompareArrowsIcon size={20} />
        <div>
          <h3>{t("Impacto sobre propostas")}</h3>
          <p data-testid="policy-provenance">{t(result.originLabel)}{local ? t(" · Casos fictícios de EURf e rota A ↔ B") :
            t(` · Bloco ${result.snapshot.blockNumber} · ${result.cases.length} propostas consultadas`)}</p>
        </div>
      </div>
      {local && (
        <>
          <p className={styles.metricDesc}>{t("O cenário avalia concentração e carência em EURf e a jurisdição da rota A ↔ B. Alterações de USDf ou outras rotas ficam fora deste cálculo.")}</p>
          <details className={styles.disclosure}>
            <summary>{t("Premissas do cenário local")}</summary>
            <p className={styles.metricDesc}>{t("O cenário resume a cotação em um movimento ilustrativo em USDf.")}</p>
            <dl className={styles.techList}>
              <div><dt>{t("Oferta emitida de EURf")}</dt><dd>{formatAtomsParts(LOCAL_POLICY_ASSUMPTIONS.supplyAtoms, locale).compact} EURf</dd></div>
              <div><dt>{t("Saldo inicial do grupo comprador")}</dt><dd>{formatAtomsParts(LOCAL_POLICY_ASSUMPTIONS.buyerGroupAtoms, locale).compact} EURf</dd></div>
              <div><dt>{t("Tempo desde o início da carência")}</dt><dd>{formatDurationPtBr(LOCAL_POLICY_ASSUMPTIONS.holdingSeconds, locale)}</dd></div>
            </dl>
          </details>
        </>
      )}
      <dl className={styles.impactStats}>
        <div><dt>{t("Ofertas com mudança de elegibilidade")}</dt><dd data-testid="policy-affected-count">{offersWithEligibilityChange.size}</dd></div>
        <div><dt>{t("Ofertas que exigiriam novo consentimento")}</dt><dd data-testid="policy-reconsent-count">{result.reconsentOfferIds.length}</dd></div>
      </dl>
      <ul className={styles.caseList}>
        {result.cases.map((item) => (
          <li className={styles.impactCase} key={`${item.offerId}:${item.proposalId}`} data-testid={`policy-case-${item.offerId}`}>
            <strong>{t(item.label) ?? t(`Oferta #${item.offerId} · Proposta #${item.proposalId}`)}</strong>
            <dl className={styles.caseComparison}>
              {([
                ["Política de referência", item.active],
                ["Política candidata", item.candidate],
              ] as const).map(([label, side]) => {
                const { allowed } = side.material;
                const reason = policyFailureReason(side);
                const movement = policyBlockedMovement(side, item.steps);
                const margin = policyConcentrationMargin(side, item.steps);
                return (
                  <div key={label} className={styles.caseSide}>
                    <dt>{t(label)}</dt>
                    <dd className={allowed ? styles.statusOk : styles.statusDanger}>{t(allowed ? "Elegível" : "Bloqueada")}</dd>
                    {reason && <dd className={styles.caseReason}>{t(reason)}</dd>}
                    {movement && <dd className={styles.caseReason}>
                      {t("Movimento bloqueado")} {movement.number} · {formatAtomsParts(movement.atoms, locale).compact} {movement.asset}
                      {movement.from && movement.to && <> · {t(movement.from)} → {t(movement.to)}</>}
                    </dd>}
                    {margin && <dd className={styles.caseReason}>
                      {t("Margem do grupo destinatário")} · {formatAtomsParts(margin.atoms, locale).compact} {margin.asset}
                    </dd>}
                  </div>
                );
              })}
            </dl>
            {item.candidate.administrative.requiresReconsent && (
              <p className={styles.caseConsent}>{t("O consentimento anterior perderia a validade.")}</p>
            )}
            <details className={styles.disclosure}>
              <summary>{t("Dados do avaliador")}</summary>
              <dl className={styles.techList}>
                <div><dt>{t("Máscara da referência")}</dt><dd>{item.active.material.failureMask}</dd></div>
                <div><dt>{t("Máscara da candidata")}</dt><dd>{item.candidate.material.failureMask}</dd></div>
              </dl>
            </details>
          </li>
        ))}
      </ul>
      <p className={styles.metricDesc}>{t(result.postActivationNote)}</p>
    </section>
  );
}

export function PolicyProposalCard({ location, onOpenPolicies, visible = true }: {
  location: "home" | "policies"; onOpenPolicies?: () => void; visible?: boolean;
}) {
  const { locale, t } = useLocale();
  const workspace = usePolicyWorkspace();
  const card = useRef<HTMLElement>(null);
  const { entry, candidate, baseline, editing, edited, reviewed, stale, impact, error, busy } = workspace;
  if (!entry) return null;
  const { intent, reference } = entry;
  const proposed = Boolean(intent.candidate) || editing;
  const changes = policyChanges(baseline, candidate, locale);
  const stage = stale ? "Referência desatualizada" : impact ? (impact.sourceKind === "eth_call" ? "Comparada" : "Simulada") :
    reviewed ? "Revisada" : "Candidata em rascunho";
  const caption = proposed ? "O que vai mudar?" : "A análise precisa de atenção";
  const action = !proposed ? "Editar parâmetros" : "Revisar proposta";
  const hasImpactAction = reviewed && !editing && !stale;
  const Heading = location === "home" ? "h2" : "h3";
  const changedFields = intent.candidate ? new Set(policyChanges(baseline, intent.candidate.config, locale).map(({ field }) => field)) : undefined;

  function openReview() {
    workspace.setEditing(true);
    requestAnimationFrame(() => card.current?.querySelector<HTMLElement>("fieldset input, fieldset button")?.focus());
  }

  return (
    <article className={styles.proposal} aria-label={t("Candidata de política")} ref={card}>
      <SectionAssemblyStage section="policies" quiet className={styles.proposalStage}
        onceKey={`lapllace-policy-result-${intent.analysisId}`}
        active={visible && Boolean(intent.candidate) && intent.stage === "analysis" && !editing && !edited}>
        <div className={styles.proposalHeader} data-build-layer="text">
          <Heading>{t(caption)}</Heading>
          <span className={styles.stageLabel}>{reviewed && <CheckIcon size={14} />}{t(stage)}</span>
        </div>
        {proposed && <PolicyChangeSummary changes={changes} verified={!stale} />}
        {intent.alerts.length > 0 && (
          <ul className={styles.intentAlertBox} data-testid="policy-intent-alerts">
            {intent.alerts.map((alert, index) => <li key={`${alert.code}-${index}`}>{t(describePolicyAlert(alert))}</li>)}
          </ul>
        )}
        {edited && <p className={styles.intentAlertBox} role="status" data-testid="policy-intent-stale-warning">{t("A candidata foi editada. Confirme uma nova revisão para comparar.")}</p>}
        {error && (error.operation === "review" || error.operation === "compare") && (
          <p className={styles.intentAlertBox} role="alert" data-testid={error.operation === "compare" ? "policy-impact-unavailable" : "policy-review-error"}>{t(error.message)}</p>
        )}
        {editing && (
          <PolicyParameters baseline={baseline} candidate={candidate} update={workspace.editCandidate}
            disabled={busy !== null || stale} focusFields={changedFields} />
        )}
        <div className={styles.intentActions} data-build-layer={editing ? undefined : "leaf"}>
          {!stale && (editing ? <>
            <button type="button" className={styles.primaryBtn} disabled={busy !== null}
              data-testid="policy-intent-review-btn" onClick={() => void workspace.review()}>
              <CheckIcon size={16} />{busy === "review" ? t("Registrando revisão…") : t("Confirmar revisão")}
            </button>
            <button type="button" className={styles.textButton} onClick={() => workspace.setEditing(false)}>{t("Fechar edição")}</button>
          </> : hasImpactAction ? <>
            <button type="button" className={styles.primaryBtn} disabled={busy !== null}
              data-testid="policy-load-g3-local" onClick={workspace.simulate}>{t("Simulação local")}</button>
            <button type="button" className={styles.secondaryBtn} disabled={busy !== null}
              data-testid="policy-intent-compare-btn" onClick={() => void workspace.compare()}>
              <GitCompareArrowsIcon size={16} />{busy === "compare" ? t("Consultando impacto…") : t("Comparar propostas da sessão")}
            </button>
            <button type="button" className={styles.textButton} onClick={openReview}>
              <SlidersIcon size={15} />{t("Editar parâmetros")}</button>
          </> :
            <button type="button" className={styles.primaryBtn} disabled={busy !== null}
              onClick={openReview} data-testid="policy-review-expand">
              <SlidersIcon size={16} />{t(action)}
            </button>)}
          {location === "home" && onOpenPolicies && (
            <button type="button" className={styles.textButton} onClick={onOpenPolicies}>{t("Abrir em Políticas") + " "}<ArrowUpRightIcon size={15} />
            </button>
          )}
        </div>
        <p className={styles.metricDesc}>{t("Estudo consultivo. A candidata ainda não foi publicada.")}</p>
        <details className={styles.disclosure} data-testid="policy-intent-study-meta">
          <summary>{t("Referência, revisão e proveniência")}</summary>
          <dl className={styles.techList}>
            <div><dt>{t("Estudo")}</dt><dd>{t(intent.analysisId)}</dd></div>
            <div><dt>{t("Revisão")}</dt><dd data-testid="policy-study-revision">{intent.revision}</dd></div>
            <div><dt>{t("Referência")}</dt><dd>{t("Rede") + " "}{t(reference.chainId)}{" " + t("· bloco") + " "}{t(reference.snapshot.blockNumber)}{" " + t("· versão") + " "}{t(reference.policyRef.activationEpoch)}</dd></div>
            <div><dt>{t("Hash da referência")}</dt><dd>{t(reference.policyRef.configHash)}</dd></div>
            {intent.candidate && <div><dt>{t("Fingerprint da candidata registrada")}</dt><dd>{t(intent.candidate.fingerprint)}</dd></div>}
            {intent.generatedFingerprint && <div><dt>{t("Fingerprint da geração")}</dt><dd>{t(intent.generatedFingerprint)}</dd></div>}
            {intent.assessedFingerprint && <div><dt>{t("Fingerprint da avaliação")}</dt><dd>{t(intent.assessedFingerprint)}</dd></div>}
            <Provenance label={t("Geração")} value={intent.generation?.provenance} status={intent.generation?.status} />
            <Provenance label={t("Avaliação")} value={intent.assessment?.provenance} status={intent.assessment?.status} />
          </dl>
        </details>
      </SectionAssemblyStage>
      {impact && <PolicyImpactPanel result={impact} />}
      {workspace.audit.records
        .filter(({ payload }) => payload.analysisId === intent.analysisId).slice(0, 4)
        .map((record) => <AuditRecordDetails key={record.payload.recordId} record={record} />)}
    </article>
  );
}

export function PreviousProposal({ entry }: { entry: PolicyIntentStudyEntry }) {
  const { locale, t } = useLocale();
  return (
    <div className={styles.proposal}>
      <p className={styles.metricDesc}>{t("Estudo anterior · revisão") + " "}{entry.intent.revision}</p>
      {entry.intent.candidate && <PolicyChangeSummary changes={policyChanges(entry.intent.baseline, entry.intent.candidate.config, locale)} />}
    </div>
  );
}

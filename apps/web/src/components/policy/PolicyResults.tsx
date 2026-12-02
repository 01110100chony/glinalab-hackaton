"use client";

import { useRef } from "react";
import { SectionAssemblyStage } from "../assembly/SectionAssemblyStage";
import { formatAtomsParts } from "../integration/atoms";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, GitCompareArrowsIcon, SlidersIcon } from "../ui/Icons";
import { describePolicyAlert, type PolicyIntentProvenance, type PolicyIntentStudyEntry } from "./policyIntentClient";
import type { PolicyImpactResult } from "./policyImpactClient";
import { PolicyParameters, policyChanges } from "./PolicyParameters";
import { usePolicyWorkspace } from "./PolicyWorkspace";
import styles from "./PolicyStudio.module.css";

function Provenance({ label, value, status }: { label: string; value?: PolicyIntentProvenance; status?: string }) {
  if (!value) return null;
  const observed = status === "assessed" || status === "needs_review";
  return <div>
    <dt>{label}</dt>
    <dd>{value.returned_model || value.requested_model || "Modelo indisponível"}{!value.returned_model && value.requested_model ? " (solicitado)" : ""}</dd>
    <dd>{value.provider} · {value.source_mode === "live" ? "Chamada real" : value.source_mode === "replay" ? "Replay" : "Origem indisponível"}
      {!observed ? " · Sem resultado utilizável" : ""}
      {Number.isFinite(value.latency_ms) ? ` · ${value.latency_ms} ms` : ""}</dd>
  </div>;
}

export function PolicyChangeSummary({ changes, verified = true }: { changes: ReturnType<typeof policyChanges>; verified?: boolean }) {
  const labelBefore = verified ? "Vigente na referência" : "Referência";
  if (!changes.length) return <p className={styles.metricDesc}>Os parâmetros são iguais aos da referência.</p>;
  return (
    <ul className={styles.changeList}>
      {changes.map(({ label, before, after, effect }) => (
        <li className={styles.change} key={label}>
          <strong data-build-layer="text">{label}</strong>
          <div className={styles.changeValues} aria-label={`${labelBefore}: ${before}. Proposto: ${after}.`}>
            <span data-build-layer="leaf"><small>{labelBefore}</small>{before}</span>
            <ArrowRightIcon size={17} />
            <span data-build-layer="leaf"><small>Proposto</small>{after}</span>
          </div>
          <p>{effect}</p>
        </li>
      ))}
    </ul>
  );
}

export function PolicyImpactPanel({ result }: { result: PolicyImpactResult }) {
  const local = result.sourceKind === "local-reference";
  return (
    <section className={styles.impactPanel} data-testid="policy-impact-panel" aria-label="Impacto sobre propostas">
      <div className={styles.impactHeader}>
        <GitCompareArrowsIcon size={20} />
        <div>
          <h3>Impacto sobre propostas</h3>
          <p data-testid="policy-provenance">{result.originLabel}{local ? " · Casos fictícios de EURf e rota A ↔ B" :
            ` · Bloco ${result.snapshot.blockNumber} · ${result.cases.length} propostas consultadas`}</p>
        </div>
      </div>
      {local && <p className={styles.metricDesc}>O exemplo considera concentração e carência de EURf e a rota A ↔ B. Alterações de USDf ou outras rotas ficam fora deste cálculo.</p>}
      <dl className={styles.impactStats}>
        <div><dt>Perdem elegibilidade</dt><dd data-testid="policy-affected-count">{result.affectedOfferIds.length}</dd></div>
        <div><dt>Exigem novo consentimento</dt><dd data-testid="policy-reconsent-count">{result.reconsentOfferIds.length}</dd></div>
      </dl>
      <ul className={styles.caseList}>
        {result.cases.map((item) => {
          const previouslyAllowed = item.active.material.allowed;
          const allowed = item.candidate.material.allowed;
          const outcome = !allowed ? (previouslyAllowed ? "Bloqueada na candidata" : "Bloqueada nas duas políticas") :
            item.candidate.administrative.requiresReconsent ? "Elegível · exige reconsentimento" : "Elegível";
          const margin = item.candidate.material.maxIncomingAtoms;
          const failingAsset = item.steps[item.candidate.material.failedStep ?? 0]?.asset;
          return (
            <li className={styles.impactCase} key={`${item.offerId}:${item.proposalId}`} data-testid={`policy-case-${item.offerId}`}>
              <div>
                <strong>{item.label ?? `Oferta #${item.offerId} · Proposta #${item.proposalId}`}</strong>
                <span>{previouslyAllowed ? "Vigente: elegível" : "Vigente: bloqueada"}</span>
              </div>
              <div>
                <strong className={!allowed ? styles.statusDanger : styles.statusOk}>{outcome}</strong>
                <span>{failingAsset === 0 || failingAsset === 1 ?
                  `Margem: ${formatAtomsParts(margin).compact} ${failingAsset === 0 ? "EURf" : "USDf"} · ` : ""}
                  Máscara {item.candidate.material.failureMask}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <p className={styles.metricDesc}>{result.postActivationNote}</p>
    </section>
  );
}

export function PolicyProposalCard({ location, onOpenPolicies, visible = true }: {
  location: "home" | "policies"; onOpenPolicies?: () => void; visible?: boolean;
}) {
  const workspace = usePolicyWorkspace();
  const card = useRef<HTMLElement>(null);
  const { entry, candidate, baseline, editing, edited, reviewed, stale, impact, error, busy } = workspace;
  if (!entry) return null;
  const { intent, reference } = entry;
  const proposed = Boolean(intent.candidate) || editing;
  const changes = policyChanges(baseline, candidate);
  const stage = stale ? "Referência desatualizada" : impact ? (impact.sourceKind === "eth_call" ? "Comparada" : "Simulada") :
    reviewed ? "Revisada" : "Candidata em rascunho";
  const caption = proposed ? "O que vai mudar?" : "A análise precisa de atenção";
  const action = !proposed ? "Editar parâmetros" : "Revisar proposta";
  const hasImpactAction = reviewed && !editing && !stale;
  const Heading = location === "home" ? "h2" : "h3";
  const changedFields = intent.candidate ? new Set(policyChanges(baseline, intent.candidate.config).map(({ field }) => field)) : undefined;

  function openReview() {
    workspace.setEditing(true);
    requestAnimationFrame(() => card.current?.querySelector<HTMLElement>("fieldset input, fieldset button")?.focus());
  }

  return (
    <article className={styles.proposal} aria-label="Candidata de política" ref={card}>
      <SectionAssemblyStage section="policies" quiet className={styles.proposalStage}
        onceKey={`lapllace-policy-result-${intent.analysisId}`}
        active={visible && Boolean(intent.candidate) && intent.stage === "analysis" && !editing && !edited}>
        <div className={styles.proposalHeader} data-build-layer="text">
          <Heading>{caption}</Heading>
          <span className={styles.stageLabel}>{reviewed && <CheckIcon size={14} />}{stage}</span>
        </div>
        {proposed && <PolicyChangeSummary changes={changes} verified={!stale} />}
        {intent.alerts.length > 0 && (
          <ul className={styles.intentAlertBox} data-testid="policy-intent-alerts">
            {intent.alerts.map((alert, index) => <li key={`${alert.code}-${index}`}>{describePolicyAlert(alert)}</li>)}
          </ul>
        )}
        {edited && <p className={styles.intentAlertBox} role="status" data-testid="policy-intent-stale-warning">
          A candidata foi editada. Confirme uma nova revisão para comparar.
        </p>}
        {error && (error.operation === "review" || error.operation === "compare") && (
          <p className={styles.intentAlertBox} role="alert" data-testid={error.operation === "compare" ? "policy-impact-unavailable" : "policy-review-error"}>{error.message}</p>
        )}
        {editing && (
          <PolicyParameters baseline={baseline} candidate={candidate} update={workspace.editCandidate}
            disabled={busy !== null || stale} focusFields={changedFields} />
        )}
        <div className={styles.intentActions} data-build-layer={editing ? undefined : "leaf"}>
          {!stale && (editing ? <>
            <button type="button" className={styles.primaryBtn} disabled={busy !== null}
              data-testid="policy-intent-review-btn" onClick={() => void workspace.review()}>
              <CheckIcon size={16} />{busy === "review" ? "Registrando revisão…" : "Confirmar revisão"}
            </button>
            <button type="button" className={styles.textButton} onClick={() => workspace.setEditing(false)}>Fechar edição</button>
          </> : hasImpactAction ? <>
            <button type="button" className={styles.primaryBtn} disabled={busy !== null}
              data-testid="policy-intent-compare-btn" onClick={() => void workspace.compare()}>
              <GitCompareArrowsIcon size={16} />{busy === "compare" ? "Consultando impacto…" : "Ver impacto"}
            </button>
            <button type="button" className={styles.secondaryBtn} disabled={busy !== null}
              data-testid="policy-load-g3-local" onClick={workspace.simulate}>Simulação local</button>
            <button type="button" className={styles.textButton} onClick={openReview}>
              <SlidersIcon size={15} />Editar parâmetros
            </button>
          </> :
            <button type="button" className={styles.primaryBtn} disabled={busy !== null}
              onClick={openReview} data-testid="policy-review-expand">
              <SlidersIcon size={16} />{action}
            </button>)}
          {location === "home" && onOpenPolicies && (
            <button type="button" className={styles.textButton} onClick={onOpenPolicies}>
              Abrir em Políticas <ArrowUpRightIcon size={15} />
            </button>
          )}
        </div>
        <p className={styles.metricDesc}>Estudo consultivo. A candidata ainda não foi publicada.</p>
        <details className={styles.disclosure} data-testid="policy-intent-study-meta">
          <summary>Referência, revisão e proveniência</summary>
          <dl className={styles.techList}>
            <div><dt>Estudo</dt><dd>{intent.analysisId}</dd></div>
            <div><dt>Revisão</dt><dd data-testid="policy-study-revision">{intent.revision}</dd></div>
            <div><dt>Referência</dt><dd>Rede {reference.chainId} · bloco {reference.snapshot.blockNumber} · versão {reference.policyRef.activationEpoch}</dd></div>
            <div><dt>Hash da referência</dt><dd>{reference.policyRef.configHash}</dd></div>
            {intent.candidate && <div><dt>Fingerprint da candidata registrada</dt><dd>{intent.candidate.fingerprint}</dd></div>}
            {intent.generatedFingerprint && <div><dt>Fingerprint da geração</dt><dd>{intent.generatedFingerprint}</dd></div>}
            {intent.assessedFingerprint && <div><dt>Fingerprint da avaliação</dt><dd>{intent.assessedFingerprint}</dd></div>}
            <Provenance label="Geração" value={intent.generation?.provenance} status={intent.generation?.status} />
            <Provenance label="Avaliação" value={intent.assessment?.provenance} status={intent.assessment?.status} />
          </dl>
        </details>
      </SectionAssemblyStage>
      {impact && <PolicyImpactPanel result={impact} />}
    </article>
  );
}

export function PreviousProposal({ entry }: { entry: PolicyIntentStudyEntry }) {
  return (
    <div className={styles.proposal}>
      <p className={styles.metricDesc}>Estudo anterior · revisão {entry.intent.revision}</p>
      {entry.intent.candidate && <PolicyChangeSummary changes={policyChanges(entry.intent.baseline, entry.intent.candidate.config)} />}
    </div>
  );
}

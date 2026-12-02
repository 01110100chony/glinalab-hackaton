"use client";

import { useEffect, useId, useState } from "react";
import type { UIntDec } from "@lapllace/contracts-api";
import { resolveAssistantTurn } from "../assistant/assistantIntent";
import { decodePairsMask, formatBpsPercent, formatDurationPtBr } from "../integration/atoms";
import { ArrowUpRightIcon, HistoryIcon, RotateCcwIcon, SlidersIcon, SparklesIcon } from "../ui/Icons";
import { PolicyParameters, policyChanges } from "./PolicyParameters";
import { PolicyChangeSummary, PolicyImpactPanel, PolicyProposalCard } from "./PolicyResults";
import { policyExamples, usePolicyWorkspace } from "./PolicyWorkspace";
import { postPolicyReference } from "./policyIntentClient";
import styles from "./PolicyStudio.module.css";

interface PolicyStudioProps {
  activationEpoch: UIntDec;
  configHash: string | null;
  sourceLabel: string;
  footnote: string;
  deployedLinks?: ReadonlyArray<{ label: string; href: string }>;
}

export function PolicyStudio({ activationEpoch, configHash, sourceLabel, footnote, deployedLinks }: PolicyStudioProps) {
  const workspace = usePolicyWorkspace();
  const { mode, entry, baseline, candidate, busy, impact, error, history, intent, studyText, canonical, setCanonical } = workspace;
  const [showPrompt, setShowPrompt] = useState(false);
  const [clarification, setClarification] = useState("");
  const fieldId = useId();
  const promptOpen = !entry || showPrompt || workspace.stale;
  const changes = policyChanges(baseline, candidate);
  const openRoutes = decodePairsMask(baseline.pairsMask).filter(({ allowed }) => allowed);
  const activeRef = entry?.reference ?? canonical?.reference;
  const hasStudy = Boolean(entry);

  useEffect(() => {
    if (hasStudy) return;
    const controller = new AbortController();
    void postPolicyReference(AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then((snapshot) => { if (!controller.signal.aborted) setCanonical(snapshot); }).catch(() => undefined);
    return () => controller.abort();
  }, [hasStudy, setCanonical]);

  function analyze() {
    const text = intent.trim();
    if (!text) return;
    if (new TextEncoder().encode(text).length > 2_000) {
      setClarification("Envie uma intenção mais curta para análise.");
      return;
    }
    const turn = resolveAssistantTurn(text, null);
    if (turn.kind === "clarify") {
      setClarification(turn.text);
      return;
    }
    setClarification("");
    void workspace.analyze(text).then((outcome) => { if (outcome?.ok) setShowPrompt(false); });
  }

  function preset() {
    workspace.editCandidate({ ...baseline, eur: { ...baseline.eur, capBps: "1000", lockDurationSeconds: "604800" } });
  }

  return (
    <section className={styles.section} aria-label="Policy Studio e Política vigente" data-testid="policy-section">
      <header className={styles.headerRow}>
        <div>
          <h1 className={styles.title} data-build-layer="text">Políticas</h1>
          <p className={styles.lead} data-build-layer="text">Descreva uma mudança, revise a proposta e veja seu impacto.</p>
        </div>
        <div className={styles.segmented} role="group" aria-label="Modo do Policy Studio">
          <button type="button" aria-pressed={mode === "intelligent"} data-testid="policy-mode-intelligent"
            className={styles.segBtn} onClick={() => workspace.setMode("intelligent")}>
            <SparklesIcon size={15} />Inteligente
          </button>
          <button type="button" aria-pressed={mode === "manual"} data-testid="policy-mode-manual"
            className={styles.segBtn} onClick={() => workspace.setMode("manual")}>
            <SlidersIcon size={15} />Editar parâmetros
          </button>
        </div>
      </header>

      <details className={styles.reference} data-testid="policy-technical-disclosure" data-build-layer="leaf">
        <summary>
          <strong>{activeRef && !workspace.stale ? "Política de referência verificada" : "Política de referência"}</strong>
          <span>EURf {formatBpsPercent(baseline.eur.capBps)} · USDf {formatBpsPercent(baseline.usd.capBps)}</span>
        </summary>
        <dl className={styles.techList}>
          <div><dt>Origem</dt><dd>{activeRef ? `Leitura de contrato · Rede ${activeRef.chainId} · Bloco ${activeRef.snapshot.blockNumber}` : sourceLabel}</dd></div>
          <div><dt>Versão</dt><dd>{activeRef?.policyRef.activationEpoch ?? activationEpoch}</dd></div>
          <div><dt>Máscara de jurisdições</dt><dd>{baseline.pairsMask}</dd></div>
          <div><dt>Carência</dt><dd>EURf {formatDurationPtBr(baseline.eur.lockDurationSeconds)} · USDf {formatDurationPtBr(baseline.usd.lockDurationSeconds)}</dd></div>
          <div><dt>Rotas autorizadas</dt><dd>{openRoutes.length ? openRoutes.map(({ fromCode, toCode }) =>
            `${" ABC"[fromCode]} → ${" ABC"[toCode]}`).join(", ") : "Nenhuma"}</dd></div>
          {(activeRef?.policyRef.configHash ?? configHash) && <div><dt>Hash da política</dt><dd>{activeRef?.policyRef.configHash ?? configHash}</dd></div>}
        </dl>
      </details>

      {mode === "intelligent" ? (
        <div className={styles.intelligentPanel} data-testid="policy-intelligent-panel">
          <section className={styles.intentSection}>
            <div className={styles.colHeading}>
              <h2 className={styles.subTitle} data-build-layer="text">Que regra você quer mudar?</h2>
              <button type="button" className={styles.textButton} disabled={busy !== null}
                data-testid="policy-intent-history-btn" onClick={() => void workspace.loadHistory()}>
                <HistoryIcon size={16} />{busy === "history" ? "Carregando…" : "Histórico"}
              </button>
            </div>
            {promptOpen ? (
              <form className={styles.intentForm} onSubmit={(event) => { event.preventDefault(); analyze(); }}>
                <label htmlFor={fieldId} className="visually-hidden">Que regra você quer mudar?</label>
                <textarea id={fieldId} data-testid="policy-intent-input" rows={2} value={intent} maxLength={800}
                  disabled={busy !== null} placeholder={policyExamples[0] + "…"} className={styles.intentTextarea}
                  onChange={(event) => { workspace.setIntent(event.target.value); setClarification(""); }} />
                <div className={styles.presetRow}>
                  {policyExamples.map((example, index) => <button type="button" key={example} className={styles.presetBtn}
                    data-testid={`policy-intent-example-${index}`} disabled={busy !== null}
                    onClick={() => { workspace.setIntent(example); setClarification(""); }}>
                    {["EURf a 10%", "Carência de 14 dias", "Autorizar A → C"][index]}
                  </button>)}
                </div>
                {clarification && <p role="alert" className={styles.intentAlertBox}>{clarification}</p>}
                <div className={styles.intentActions}>
                  <button type="submit" className={styles.primaryBtn} data-testid="policy-intent-analyze-btn" disabled={!intent.trim() || busy !== null}>
                    <SparklesIcon size={15} />{busy === "analyze" ? "Analisando mudança…" : "Analisar mudança"}
                  </button>
                  {busy === "analyze" && <button type="button" className={styles.textButton} onClick={workspace.stopAnalysis}>Interromper</button>}
                </div>
              </form>
            ) : (
              <div className={styles.savedIntent}>
                <p>{studyText || "Estudo recuperado do histórico. A intenção digitada fica nesta navegação."}</p>
                <button type="button" className={styles.textButton} onClick={() => setShowPrompt(true)}>Analisar outra mudança</button>
              </div>
            )}
            {error && (error.operation === "analyze" || error.operation === "history") && (
              <p role="alert" className={styles.intentAlertBox} data-testid="policy-intent-error">{error.message}</p>
            )}
            {history && <div className={styles.history} data-testid="policy-intent-history-list">
              <strong>Estudos deste navegador</strong>
              {!history.length ? <p>Nenhum estudo registrado.</p> : <ul>
                {history.map((item) => <li key={item.intent.analysisId}>
                  <button type="button" className={styles.textButton} disabled={busy !== null}
                    onClick={() => { workspace.selectStudy(item); setShowPrompt(false); }}>
                    Estudo {item.intent.analysisId.slice(0, 8)} · revisão {item.intent.revision}
                  </button>
                </li>)}
              </ul>}
            </div>}
          </section>
          <PolicyProposalCard location="policies" />
        </div>
      ) : (
        <div className={styles.manualPanel} data-build-layer="frame">
          <div className={styles.colHeading}>
            <h2 className={styles.subTitle}>Parâmetros da candidata</h2>
            <div className={styles.presetRow}>
              <button type="button" className={styles.presetBtn} disabled={busy !== null} data-testid="policy-preset-mixed" onClick={preset}>
                Exemplo · EURf a 10%
              </button>
              <button type="button" className={styles.textButton} disabled={busy !== null} data-testid="policy-reset-btn"
                onClick={() => workspace.editCandidate(baseline)}><RotateCcwIcon size={15} />Restaurar referência</button>
            </div>
          </div>
          {entry ? <p className={styles.metricDesc}>As edições aparecem também no estudo em Início.</p> : null}
          <PolicyParameters baseline={baseline} candidate={candidate} update={workspace.editCandidate} disabled={busy !== null} />
          <PolicyChangeSummary changes={changes} verified={Boolean(activeRef && !workspace.stale)} />
          <div className={styles.intentActions}>
            {entry && !workspace.reviewed ? (
              <button type="button" className={styles.primaryBtn} disabled={busy !== null}
                onClick={() => { workspace.setMode("intelligent"); workspace.setEditing(!workspace.stale); }}>Revisar proposta</button>
            ) : <>
              <button type="button" className={styles.primaryBtn} data-testid="policy-run-impact-btn" disabled={busy !== null}
                onClick={() => void workspace.compare()}>{busy === "compare" ? "Consultando…" : "Ver impacto"}</button>
              <button type="button" className={styles.secondaryBtn} data-testid="policy-load-g3-local" disabled={busy !== null}
                onClick={workspace.simulate}>Simulação local</button>
            </>}
          </div>
          {error?.operation === "compare" && <p role="alert" className={styles.intentAlertBox} data-testid="policy-impact-unavailable">{error.message}</p>}
          {impact && <PolicyImpactPanel result={impact} />}
        </div>
      )}

      {deployedLinks?.length ? <details className={styles.disclosure}>
        <summary>Contratos e evidências</summary>
        <ul className={styles.linksRow}>{deployedLinks.map(({ label, href }) => <li key={href}>
          <a className={styles.textButton} href={href} target="_blank" rel="noreferrer">{label}<ArrowUpRightIcon size={14} /></a>
        </li>)}</ul>
        <p className={styles.metricDesc}>{footnote}</p>
      </details> : null}
    </section>
  );
}

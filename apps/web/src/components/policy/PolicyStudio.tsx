"use client";

import Link from "next/link";
import { PASSPORT_CASE_LABELS, passportHref, type PassportId } from "../passport/passportLinks";
import { useLocale } from "../i18n/LocaleProvider";
import { useEffect, useId, useRef, useState } from "react";
import type { UIntDec } from "@lapllace/contracts-api";
import { resolveAssistantTurn } from "../assistant/assistantIntent";
import { decodePairsMask, formatBpsPercent, formatDurationPtBr } from "../integration/atoms";
import { ArrowUpRightIcon, HistoryIcon, RotateCcwIcon, SlidersIcon, SparklesIcon } from "../ui/Icons";
import { AuditWorkbench } from "./AuditWorkbench";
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
  passportStudy?: PassportId;
}

export function PolicyStudio({ activationEpoch, configHash, sourceLabel, footnote, deployedLinks, passportStudy }: PolicyStudioProps) {
  const { locale, t } = useLocale();
  const workspace = usePolicyWorkspace();
  const { mode, entry, baseline, candidate, busy, impact, error, history, intent, studyText, canonical, setCanonical } = workspace;
  const [showPrompt, setShowPrompt] = useState(false);
  const [clarification, setClarification] = useState("");
  const manualHeading = useRef<HTMLHeadingElement>(null);
  const fieldId = useId();
  const promptOpen = !entry || showPrompt || workspace.stale;
  const changes = policyChanges(baseline, candidate, locale);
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
    workspace.editCandidate({ ...baseline, eur: { ...baseline.eur, capBps: "1000" } });
  }

  return (
    <section className={styles.section} aria-label={t("Policy Studio e Política vigente")} data-testid="policy-section">
      <header className={styles.headerRow}>
        <div>
          <h1 className={styles.title} data-build-layer="text">{t("Políticas")}</h1>
          <p className={styles.lead} data-build-layer="text">{t("Antecipe o efeito de uma regra sobre as propostas. Descreva a mudança para a IA, revise a candidata e compare os resultados.")}</p>
        </div>
        <div className={styles.segmented} role="group" aria-label={t("Modo do Policy Studio")}>
          <button type="button" aria-pressed={mode === "intelligent"} data-testid="policy-mode-intelligent"
            className={styles.segBtn} onClick={() => workspace.setMode("intelligent")}>
            <SparklesIcon size={15} />{t("Assistida por IA")}</button>
          <button type="button" aria-pressed={mode === "manual"} data-testid="policy-mode-manual" disabled={busy !== null}
            className={styles.segBtn} onClick={workspace.openManualEditor}>
            <SlidersIcon size={15} />{t("Editar parâmetros")}</button>
        </div>
      </header>

      {passportStudy && <aside className={styles.studyContext} data-testid="passport-study-context">
        <p><strong>{t("Estudo de política independente")}</strong> · {t(PASSPORT_CASE_LABELS[passportStudy])}</p>
        <p>{t("A candidata fica em estudo, sem publicação. A simulação é local e a operação histórica conserva sua política original.")}</p>
        <div className={styles.presetRow}>
          <button type="button" className={styles.presetBtn} disabled={busy !== null} onClick={() => {
            workspace.setMode("intelligent");
            workspace.setIntent(t(policyExamples[0]));
            setShowPrompt(true);
          }}>{t("Usar sugestão de teto de 10%")}</button>
          <Link className={styles.textButton} href={passportHref(passportStudy)} prefetch={false}>{t("Voltar ao passaporte")}</Link>
        </div>
      </aside>}

      <details className={styles.reference} data-testid="policy-technical-disclosure" data-build-layer="leaf">
        <summary>
          <strong>{activeRef && !workspace.stale ? t("Política de referência verificada") : t("Política de referência")}</strong>
          <span>EURf {t(formatBpsPercent(baseline.eur.capBps, locale))} · USDf {t(formatBpsPercent(baseline.usd.capBps, locale))}</span>
        </summary>
        <dl className={styles.techList}>
          <div><dt>{t("Origem")}</dt><dd>{activeRef ? t(`Leitura de contrato · Rede ${activeRef.chainId} · Bloco ${activeRef.snapshot.blockNumber}`) : t(sourceLabel)}</dd></div>
          <div><dt>{t("Versão")}</dt><dd>{t(activeRef?.policyRef.activationEpoch) ?? t(activationEpoch)}</dd></div>
          <div><dt>{t("Máscara de jurisdições")}</dt><dd>{t(baseline.pairsMask)}</dd></div>
          <div><dt>{t("Carência")}</dt><dd>EURf {t(formatDurationPtBr(baseline.eur.lockDurationSeconds, locale))} · USDf {t(formatDurationPtBr(baseline.usd.lockDurationSeconds, locale))}</dd></div>
          <div><dt>{t("Rotas autorizadas")}</dt><dd>{openRoutes.length ? t(openRoutes.map(({ fromCode, toCode }) =>
            `${" ABC"[fromCode]} → ${" ABC"[toCode]}`).join(", ")) : "Nenhuma"}</dd></div>
          {(activeRef?.policyRef.configHash ?? configHash) && <div><dt>{t("Hash da política")}</dt><dd>{t(activeRef?.policyRef.configHash) ?? t(configHash)}</dd></div>}
        </dl>
      </details>

      <AuditWorkbench />

      {mode === "intelligent" ? (
        <div className={styles.intelligentPanel} data-testid="policy-intelligent-panel">
          <section className={styles.intentSection}>
            <div className={styles.colHeading}>
              <h2 className={styles.subTitle} data-build-layer="text">{t("Que regra você quer mudar?")}</h2>
              <button type="button" className={styles.textButton} disabled={busy !== null}
                data-testid="policy-intent-history-btn" onClick={() => void workspace.loadHistory()}>
                <HistoryIcon size={16} />{busy === "history" ? t("Carregando…") : t("Histórico")}
              </button>
            </div>
            {promptOpen ? (
              <form className={styles.intentForm} onSubmit={(event) => { event.preventDefault(); analyze(); }}>
                <label htmlFor={fieldId} className="visually-hidden">{t("Que regra você quer mudar?")}</label>
                <textarea id={fieldId} data-testid="policy-intent-input" rows={2} value={intent} maxLength={800}
                  disabled={busy !== null} placeholder={t(policyExamples[0]) + "…"} className={styles.intentTextarea}
                  onChange={(event) => { workspace.setIntent(event.target.value); setClarification(""); }} />
                <div className={styles.presetRow}>
                  {policyExamples.map((example, index) => <button type="button" key={example} className={styles.presetBtn}
                    data-testid={`policy-intent-example-${index}`} disabled={busy !== null}
                    onClick={() => { workspace.setIntent(t(example)); setClarification(""); }}>
                    {t(["EURf a 10%", "Carência de 14 dias", "Autorizar A → C"][index])}
                  </button>)}
                </div>
                {clarification && <p role="alert" className={styles.intentAlertBox}>{t(clarification)}</p>}
                <div className={styles.intentActions}>
                  <button type="submit" className={styles.primaryBtn} data-testid="policy-intent-analyze-btn" disabled={!intent.trim() || busy !== null}>
                    <SparklesIcon size={15} />{busy === "analyze" ? t("Analisando mudança…") : t("Analisar mudança")}
                  </button>
                  {busy === "analyze" && <button type="button" className={styles.textButton} onClick={workspace.stopAnalysis}>{t("Interromper")}</button>}
                </div>
              </form>
            ) : (
              <div className={styles.savedIntent}>
                <p>{studyText || t("Estudo recuperado do histórico. A intenção digitada fica nesta navegação.")}</p>
                <button type="button" className={styles.textButton} onClick={() => setShowPrompt(true)}>{t("Analisar outra mudança")}</button>
              </div>
            )}
            {error && (error.operation === "analyze" || error.operation === "history") && (
              <p role="alert" className={styles.intentAlertBox} data-testid="policy-intent-error">{t(error.message)}</p>
            )}
            {!entry?.intent.candidate && (error?.operation === "analyze" || entry?.intent.alerts.some(({ code }) => code === "GENERATION_UNAVAILABLE")) && (
              <button type="button" className={styles.secondaryBtn} disabled={busy !== null} onClick={() => {
                workspace.openManualEditor();
                requestAnimationFrame(() => manualHeading.current?.focus());
              }}>
                {t("Continuar sem IA")}
              </button>
            )}
            {history && <div className={styles.history} data-testid="policy-intent-history-list">
              <strong>{t("Estudos deste navegador")}</strong>
              {!history.length ? <p>{t("Nenhum estudo registrado.")}</p> : <ul>
                {history.map((item) => <li key={item.intent.analysisId}>
                  <button type="button" className={styles.textButton} disabled={busy !== null}
                    onClick={() => { workspace.selectStudy(item); setShowPrompt(false); }}>{t("Estudo") + " "}{t(item.intent.analysisId.slice(0, 8))}{" " + t("· revisão") + " "}{item.intent.revision}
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
            <h2 className={styles.subTitle} ref={manualHeading} tabIndex={-1}>{t("Parâmetros da candidata")}</h2>
            <div className={styles.presetRow}>
              <button type="button" className={styles.presetBtn} disabled={busy !== null} data-testid="policy-preset-mixed" onClick={preset}>{t("Exemplo · EURf a 10%")}</button>
              <button type="button" className={styles.textButton} disabled={busy !== null} data-testid="policy-reset-btn"
                onClick={() => workspace.editCandidate(baseline)}><RotateCcwIcon size={15} />{t("Restaurar referência")}</button>
            </div>
          </div>
          {entry ? <p className={styles.metricDesc}>{t("As edições aparecem também no estudo em Início.")}</p> : null}
          <PolicyParameters baseline={baseline} candidate={candidate} update={workspace.editCandidate} disabled={busy !== null} />
          <PolicyChangeSummary changes={changes} verified={Boolean(activeRef && !workspace.stale)} />
          <div className={styles.intentActions}>
            {entry && !workspace.reviewed ? (
              <button type="button" className={styles.primaryBtn} disabled={busy !== null}
                onClick={() => { workspace.setMode("intelligent"); workspace.setEditing(!workspace.stale); }}>{t("Revisar proposta")}</button>
            ) : <>
              <button type="button" className={styles.primaryBtn} data-testid="policy-load-g3-local" disabled={busy !== null}
                onClick={workspace.simulate}>{t("Simulação local")}</button>
              <button type="button" className={styles.secondaryBtn} data-testid="policy-run-impact-btn" disabled={busy !== null}
                onClick={() => void workspace.compare()}>{busy === "compare" ? t("Consultando…") : t("Comparar propostas da sessão")}</button>
            </>}
          </div>
          {error?.operation === "compare" && <p role="alert" className={styles.intentAlertBox} data-testid="policy-impact-unavailable">{t(error.message)}</p>}
          {impact && <PolicyImpactPanel result={impact} />}
        </div>
      )}

      {deployedLinks?.length ? <details className={styles.disclosure}>
        <summary>{t("Contratos e evidências")}</summary>
        <ul className={styles.linksRow}>{deployedLinks.map(({ label, href }) => <li key={href}>
          <a className={styles.textButton} href={href} target="_blank" rel="noreferrer">{t(label)}<ArrowUpRightIcon size={14} /></a>
        </li>)}</ul>
        <p className={styles.metricDesc}>{t(footnote)}</p>
      </details> : null}
    </section>
  );
}

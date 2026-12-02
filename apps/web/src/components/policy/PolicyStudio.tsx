"use client";

import { useMemo, useState } from "react";
import type { PolicyConfigJson, UIntDec } from "@lapllace/contracts-api";
import { decodePairsMask, formatAtomsParts, formatBpsPercent, formatDurationPtBr } from "../integration/atoms";
import { ArrowRightIcon, ArrowUpRightIcon, ChevronDownIcon, SparklesIcon } from "../ui/Icons";
import {
  postPolicyImpact,
  simulateLocalPolicyScenario,
  type PolicyImpactResult,
} from "./policyImpactClient";
import {
  describePolicyAlert,
  postPolicyIntentAnalyze,
  postPolicyIntentCompare,
  postPolicyIntentHistory,
  postPolicyIntentReview,
  samePolicyConfig,
  type PolicyIntentError,
  type PolicyIntentStudy,
  type PolicyIntentStudyEntry,
} from "./policyIntentClient";
import styles from "./PolicyStudio.module.css";

interface PolicyStudioProps {
  activePolicy: PolicyConfigJson;
  activationEpoch: UIntDec;
  configHash: string | null;
  sourceLabel: string;
  footnote: string;
  deployedLinks?: ReadonlyArray<{ label: string; href: string }>;
  defaultCases?: ReadonlyArray<{ offerId: UIntDec; proposalId: UIntDec }>;
}

const HEADERS = ["0 · Desc.", "1 · A", "2 · B", "3 · C"] as const;
const ROW_LABELS = [
  "0 · Desconhecida",
  "1 · Jurisdição A",
  "2 · Jurisdição B",
  "3 · Jurisdição C",
] as const;

const LOCK_PRESETS = [
  { label: "Sem carência", seconds: "0" },
  { label: "7 dias", seconds: "604800" },
  { label: "14 dias", seconds: "1209600" },
  { label: "30 dias", seconds: "2592000" },
] as const;

function togglePairBit(maskStr: string, fromCode: number, toCode: number): string {
  const bit = BigInt(fromCode * 4 + toCode);
  const current = BigInt(maskStr);
  const next = current ^ (1n << bit);
  return next.toString();
}

const INTENT_EXAMPLES = [
  "Reduzir o teto de concentração de EURf para 10%",
  "Ampliar a carência rígida de EURf para 14 dias",
  "Autorizar transferências da Jurisdição A para a Jurisdição C",
] as const;

export function PolicyStudio({
  activePolicy,
  activationEpoch,
  configHash,
  sourceLabel,
  footnote,
  deployedLinks,
  defaultCases = [
    { offerId: "1", proposalId: "1" },
    { offerId: "2", proposalId: "2" },
  ],
}: PolicyStudioProps) {
  const [studioMode, setStudioMode] = useState<"manual" | "intelligent">("manual");

  // Local draft changes never dispatch network calls automatically.
  const [candidate, setCandidate] = useState<PolicyConfigJson>(() => ({
    formatVersion: "1",
    eur: { capBps: "1000", lockDurationSeconds: activePolicy.eur.lockDurationSeconds },
    usd: { ...activePolicy.usd },
    pairsMask: activePolicy.pairsMask,
  }));

  const [busy, setBusy] = useState(false);
  const [liveError, setLiveError] = useState<{ status: number; message: string } | null>(null);
  const [impact, setImpact] = useState<PolicyImpactResult | null>(null);
  const [evaluatedCandidate, setEvaluatedCandidate] = useState<PolicyConfigJson | null>(null);

  // Intelligent mode state (credential strictly in-memory, never persisted or placed in history)
  const [intentText, setIntentText] = useState<string>(INTENT_EXAMPLES[0]);
  const [evaluatorToken, setEvaluatorToken] = useState<string>("");
  const [intentStageBusy, setIntentStageBusy] = useState<"analyze" | "review" | "compare" | "history" | null>(null);
  const [intentError, setIntentError] = useState<PolicyIntentError | null>(null);
  const [activeStudy, setActiveStudy] = useState<PolicyIntentStudy | null>(null);
  const [studyHistory, setStudyHistory] = useState<ReadonlyArray<PolicyIntentStudyEntry>>([]);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);

  const editedAfterStudy = useMemo(() => {
    if (!activeStudy?.candidate) return false;
    return !samePolicyConfig(candidate, activeStudy.candidate.config);
  }, [activeStudy, candidate]);

  const hasUnevaluatedChanges = useMemo(() => {
    if (!evaluatedCandidate) return true;
    return !samePolicyConfig(candidate, evaluatedCandidate);
  }, [candidate, evaluatedCandidate]);

  const activeCells = useMemo(() => decodePairsMask(activePolicy.pairsMask), [activePolicy.pairsMask]);
  const candidateCells = useMemo(() => decodePairsMask(candidate.pairsMask), [candidate.pairsMask]);

  const rows = [0, 1, 2, 3].map((fromCode) =>
    candidateCells.filter((cell) => cell.fromCode === fromCode),
  );

  const eurCapActiveLabel = formatBpsPercent(activePolicy.eur.capBps);
  const usdCapActiveLabel = formatBpsPercent(activePolicy.usd.capBps);
  const eurCapCandidatePct = Number(BigInt(candidate.eur.capBps)) / 100;
  const usdCapCandidatePct = Number(BigInt(candidate.usd.capBps)) / 100;
  const lockLabel = formatDurationPtBr(activePolicy.eur.lockDurationSeconds).split(" (")[0];

  const parameterChanges = useMemo(() => {
    const diffs: string[] = [];
    if (candidate.eur.capBps !== activePolicy.eur.capBps) {
      diffs.push(
        `Concentração EURf: ${formatBpsPercent(activePolicy.eur.capBps)} → ${formatBpsPercent(candidate.eur.capBps)}`,
      );
    }
    if (candidate.usd.capBps !== activePolicy.usd.capBps) {
      diffs.push(
        `Concentração USDf: ${formatBpsPercent(activePolicy.usd.capBps)} → ${formatBpsPercent(candidate.usd.capBps)}`,
      );
    }
    if (candidate.eur.lockDurationSeconds !== activePolicy.eur.lockDurationSeconds) {
      diffs.push(
        `Carência EURf: ${formatDurationPtBr(activePolicy.eur.lockDurationSeconds).split(" (")[0]} → ${formatDurationPtBr(candidate.eur.lockDurationSeconds).split(" (")[0]}`,
      );
    }
    if (candidate.pairsMask !== activePolicy.pairsMask) {
      diffs.push(`Matriz direcional atualizada (máscara ${candidate.pairsMask})`);
    }
    return diffs;
  }, [activePolicy, candidate]);

  async function handleRunImpact() {
    setBusy(true);
    setLiveError(null);
    const outcome = await postPolicyImpact(candidate, defaultCases);
    setBusy(false);

    if (!outcome.ok) {
      setLiveError({ status: outcome.status, message: outcome.message });
      return;
    }
    setImpact(outcome.result);
    setEvaluatedCandidate(candidate);
  }

  function handleLoadLocalScenario() {
    setLiveError(null);
    setImpact(simulateLocalPolicyScenario(activePolicy, candidate));
    setEvaluatedCandidate(candidate);
  }

  async function handleAnalyzeIntent() {
    setIntentStageBusy("analyze");
    setIntentError(null);
    const outcome = await postPolicyIntentAnalyze(intentText, evaluatorToken);
    setIntentStageBusy(null);
    if (!outcome.ok) {
      setIntentError(outcome);
      return;
    }
    setActiveStudy(outcome.intent);
    if (outcome.intent.candidate?.config) {
      setCandidate(outcome.intent.candidate.config);
    }
  }

  async function handleReviewStudy() {
    setIntentStageBusy("review");
    setIntentError(null);
    const existing = activeStudy
      ? { analysisId: activeStudy.analysisId, revision: activeStudy.revision }
      : undefined;
    const outcome = await postPolicyIntentReview(candidate, evaluatorToken, existing);
    setIntentStageBusy(null);
    if (!outcome.ok) {
      setIntentError(outcome);
      return;
    }
    setActiveStudy(outcome.intent);
    if (outcome.intent.candidate?.config) {
      setCandidate(outcome.intent.candidate.config);
    }
  }

  async function handleCompareReviewedStudy() {
    if (!activeStudy || activeStudy.stage !== "reviewed" || editedAfterStudy) return;
    setIntentStageBusy("compare");
    setIntentError(null);
    setLiveError(null);
    const outcome = await postPolicyIntentCompare(
      activeStudy.analysisId,
      activeStudy.revision,
      defaultCases,
      evaluatorToken,
    );
    setIntentStageBusy(null);
    if (!outcome.ok) {
      setIntentError(outcome);
      return;
    }
    setImpact(outcome.result);
    setEvaluatedCandidate(candidate);
  }

  async function handleLoadHistory() {
    setIntentStageBusy("history");
    setIntentError(null);
    const outcome = await postPolicyIntentHistory(evaluatorToken);
    setIntentStageBusy(null);
    if (!outcome.ok) {
      setIntentError(outcome);
      return;
    }
    setStudyHistory(outcome.studies);
    setHistoryOpen(true);
  }

  return (
    <section
      className={styles.section}
      aria-label="Policy Studio e Política vigente"
      data-testid="policy-section"
    >
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker} data-build-layer="text">
            Governança · Policy Studio
          </p>
          <h1 className={styles.title} data-build-layer="text">
            Regras claras.
          </h1>
          <p className={styles.lead} data-build-layer="text">
            Compare uma política candidata contra a versão vigente antes da revisão humana. Separe
            quais propostas podem continuar mediante novo consentimento daquelas que são bloqueadas.
          </p>
        </div>
        <div className={styles.modeControlWrap}>
          <div className={styles.segmented} role="group" aria-label="Modo do Policy Studio">
            <button
              type="button"
              className={`${styles.segBtn} ${studioMode === "manual" ? styles.segBtnActive : ""}`}
              aria-pressed={studioMode === "manual"}
              onClick={() => setStudioMode("manual")}
              data-testid="policy-mode-manual"
            >
              Manual
            </button>
            <button
              type="button"
              className={`${styles.segBtn} ${studioMode === "intelligent" ? styles.segBtnActive : ""}`}
              aria-pressed={studioMode === "intelligent"}
              onClick={() => setStudioMode("intelligent")}
              data-testid="policy-mode-intelligent"
            >
              <SparklesIcon size={14} />
              <span>Inteligente</span>
            </button>
          </div>
          <p className={styles.sourceMeta}>{sourceLabel}</p>
        </div>
      </div>

      {studioMode === "intelligent" ? (
        <div
          className={styles.intelligentPanel}
          data-testid="policy-intelligent-panel"
          data-build-layer="frame"
        >
          <div className={styles.colHeading}>
            <div>
              <span className={styles.kicker}>Assistência consultiva · revisão humana obrigatória</span>
              <h2 className={styles.subTitle}>Descreva a mudança desejada em português</h2>
            </div>
            <div className={styles.presetRow}>
              <button
                type="button"
                className={styles.presetBtn}
                disabled={intentStageBusy !== null}
                onClick={() => void handleLoadHistory()}
                data-testid="policy-intent-history-btn"
              >
                {intentStageBusy === "history" ? "Carregando…" : "Histórico da sessão"}
              </button>
            </div>
          </div>

          <div className={styles.stageRow} aria-label="Etapas do modo Inteligente">
            <span className={`${styles.stageChip} ${styles.stageChipActive}`}>1. Intenção</span>
            <span
              className={`${styles.stageChip} ${
                intentStageBusy === "analyze" || activeStudy ? styles.stageChipActive : ""
              }`}
            >
              2. Extração e validação
            </span>
            <span
              className={`${styles.stageChip} ${
                activeStudy?.stage === "reviewed" && !editedAfterStudy
                  ? styles.stageChipDone
                  : activeStudy
                    ? styles.stageChipWarn
                    : ""
              }`}
            >
              3. Revisão humana
            </span>
            <span
              className={`${styles.stageChip} ${
                impact && !hasUnevaluatedChanges ? styles.stageChipDone : ""
              }`}
            >
              4. Comparação
            </span>
          </div>

          <div className={styles.presetRow} aria-label="Exemplos sintéticos de intenção">
            {INTENT_EXAMPLES.map((example, idx) => (
              <button
                key={example}
                type="button"
                className={styles.presetBtn}
                onClick={() => setIntentText(example)}
                data-testid={`policy-intent-example-${idx}`}
              >
                {example}
              </button>
            ))}
          </div>

          <div className={styles.intentFieldsGrid}>
            <div className={styles.intentField}>
              <label htmlFor="policy-intent-textarea" className={styles.controlLabel}>
                Intenção sintética
              </label>
              <textarea
                id="policy-intent-textarea"
                rows={2}
                value={intentText}
                onChange={(e) => setIntentText(e.target.value)}
                className={styles.intentTextarea}
                data-testid="policy-intent-input"
              />
            </div>

            <div className={styles.intentField}>
              <label htmlFor="policy-intent-token" className={styles.controlLabel}>
                Credencial do avaliador (apenas em memória)
              </label>
              <input
                id="policy-intent-token"
                type="password"
                autoComplete="off"
                placeholder="Token Bearer autorizado"
                value={evaluatorToken}
                onChange={(e) => setEvaluatorToken(e.target.value)}
                className={styles.intentTokenInput}
                data-testid="policy-intent-token"
              />
              <span className={styles.metricDesc}>
                Nunca salva em armazenamento local nem exibida no histórico.
              </span>
            </div>
          </div>

          <div className={styles.intentActions}>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={intentStageBusy !== null || !intentText.trim()}
              onClick={() => void handleAnalyzeIntent()}
              data-testid="policy-intent-analyze-btn"
            >
              <SparklesIcon size={15} />
              <span>{intentStageBusy === "analyze" ? "Analisando intenção…" : "Analisar intenção"}</span>
            </button>

            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={intentStageBusy !== null}
              onClick={() => void handleReviewStudy()}
              data-testid="policy-intent-review-btn"
            >
              {intentStageBusy === "review" ? "Registrando revisão…" : "Confirmar revisão humana"}
            </button>

            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={
                intentStageBusy !== null ||
                !activeStudy ||
                activeStudy.stage !== "reviewed" ||
                editedAfterStudy
              }
              onClick={() => void handleCompareReviewedStudy()}
              data-testid="policy-intent-compare-btn"
            >
              {intentStageBusy === "compare" ? "Comparando…" : "Comparar proposta revisada"}
            </button>
          </div>

          {intentError ? (
            <div className={styles.intentAlertBox} role="alert" data-testid="policy-intent-error">
              <strong className={styles.statusWarn}>{intentError.message}</strong>
              <button
                type="button"
                className={styles.presetBtn}
                onClick={() => setStudioMode("manual")}
              >
                Continuar no modo Manual
              </button>
            </div>
          ) : null}

          {editedAfterStudy ? (
            <div
              className={styles.intentAlertBox}
              role="status"
              data-testid="policy-intent-stale-warning"
            >
              <strong className={styles.statusWarn}>
                Candidata editada manualmente após a análise. A avaliação anterior não cobre esta
                versão — clique em “Confirmar revisão humana” antes de comparar.
              </strong>
            </div>
          ) : null}

          {activeStudy ? (
            <div className={styles.studySummary} data-testid="policy-intent-study-meta">
              <div className={styles.studyMetaRow}>
                <span>
                  <strong>Estágio:</strong>{" "}
                  {activeStudy.stage === "reviewed"
                    ? `Revisada (rev. ${activeStudy.revision})`
                    : `Análise inicial (rev. ${activeStudy.revision})`}
                </span>
                {activeStudy.generation?.provenance ? (
                  <span className="mono-tech">
                    Geração: {activeStudy.generation.provenance.provider} ·{" "}
                    {activeStudy.generation.provenance.model}
                  </span>
                ) : null}
                {activeStudy.assessment?.provenance ? (
                  <span className="mono-tech">
                    Avaliação: {activeStudy.assessment.provenance.provider} ·{" "}
                    {activeStudy.assessment.provenance.model}
                    {activeStudy.assessment.route ? ` (${activeStudy.assessment.route})` : ""}
                  </span>
                ) : null}
              </div>

              {activeStudy.alerts.length > 0 ? (
                <ul className={styles.diffList} data-testid="policy-intent-alerts">
                  {activeStudy.alerts.map((alert, idx) => (
                    <li key={`${alert.code}-${idx}`}>{describePolicyAlert(alert)}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {historyOpen ? (
            <div className={styles.studySummary} data-testid="policy-intent-history-list">
              <strong className={styles.controlLabel}>
                Histórico sanitizado da sessão ({studyHistory.length})
              </strong>
              {studyHistory.length === 0 ? (
                <p className={styles.metricDesc}>Nenhum estudo registrado nesta sessão.</p>
              ) : (
                <ul className={styles.diffList}>
                  {studyHistory.map((entry) => (
                    <li key={`${entry.intent.analysisId}-${entry.intent.revision}`}>
                      Estudo {entry.intent.analysisId.slice(0, 8)} · estágio {entry.intent.stage} ·
                      revisão {entry.intent.revision}
                      {entry.intent.candidate ? (
                        <>
                          {" "}
                          <button
                            type="button"
                            className={styles.presetBtn}
                            onClick={() => {
                              setActiveStudy(entry.intent);
                              setCandidate(entry.intent.candidate!.config);
                            }}
                          >
                            Carregar no formulário
                          </button>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={styles.activeSummaryStrip}>
        <div className={styles.metricItem}>
          <span className={styles.kicker}>Concentração vigente</span>
          <strong className={`${styles.metricValue} tabular-nums`}>{eurCapActiveLabel}</strong>
          <p className={styles.metricDesc}>
            Teto por grupo sobre a oferta fixa (EURf {eurCapActiveLabel} · USDf {usdCapActiveLabel}).
          </p>
        </div>

        <div className={styles.metricItem}>
          <span className={styles.kicker}>Carência vigente</span>
          <strong className={`${styles.metricValue} tabular-nums`}>{lockLabel}</strong>
          <p className={styles.metricDesc}>
            Prazo rígido após habilitação; taxas do mercado não antecipam a carência.
          </p>
        </div>

        <div className={styles.metricItem}>
          <span className={styles.kicker}>Rotas autorizadas</span>
          <strong className={styles.metricValue}>A ↔ B</strong>
          <p className={styles.metricDesc}>
            Transferências entre A e B autorizadas na versão {activationEpoch}; jurisdição C bloqueada.
          </p>
        </div>
      </div>

      <div className={styles.workbench}>
        <div className={styles.editorCol} data-build-layer="frame" data-build-connect="1">
          <div className={styles.colHeading}>
            <h2 className={styles.subTitle}>Proposta de política candidata</h2>
            <div className={styles.presetRow}>
              <button
                type="button"
                className={styles.presetBtn}
                onClick={() => {
                  setCandidate({
                    formatVersion: "1",
                    eur: { capBps: "1000", lockDurationSeconds: "604800" },
                    usd: { ...activePolicy.usd },
                    pairsMask: activePolicy.pairsMask,
                  });
                }}
                data-testid="policy-preset-mixed"
              >
                Cenário de referência (25% → 10%)
              </button>
              <button
                type="button"
                className={styles.presetBtn}
                onClick={() => setCandidate({ ...activePolicy })}
                data-testid="policy-reset-btn"
              >
                Restaurar vigente
              </button>
            </div>
          </div>

          <div className={styles.reviewSummaryBox} data-build-layer="leaf">
            <div className={styles.colHeading}>
              <strong className={styles.controlLabel}>
                {hasUnevaluatedChanges
                  ? "Alterações locais ainda não avaliadas"
                  : "Candidata sincronizada com a última simulação"}
              </strong>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={busy}
                onClick={() => void handleRunImpact()}
                data-testid="policy-run-impact-btn"
              >
                <span>{busy ? "Consultando impacto…" : "Executar simulação de impacto"}</span>
                <ArrowRightIcon size={15} />
              </button>
            </div>
            {parameterChanges.length === 0 ? (
              <p className={styles.metricDesc}>
                Candidata idêntica à política vigente. Ajuste concentração, carência ou rotas abaixo.
              </p>
            ) : (
              <ul className={styles.diffList}>
                {parameterChanges.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>

          <div className={styles.controlGroup}>
            <div className={styles.controlHeader}>
              <label htmlFor="policy-eur-cap-slider" className={styles.controlLabel}>
                Limite de concentração · EURf
              </label>
              <span className={styles.controlDelta}>
                {eurCapActiveLabel} → {formatBpsPercent(candidate.eur.capBps)}
              </span>
            </div>
            <div className={styles.sliderRow}>
              <input
                id="policy-eur-cap-slider"
                type="range"
                min={2}
                max={50}
                step={1}
                value={eurCapCandidatePct}
                onChange={(e) => {
                  const bps = String(Math.round(Number(e.target.value) * 100));
                  setCandidate((prev) => ({
                    ...prev,
                    eur: { ...prev.eur, capBps: bps },
                  }));
                }}
                className={styles.rangeInput}
                data-testid="policy-eur-cap-slider"
              />
              <input
                aria-label="Percentual máximo EURf"
                type="number"
                min={2}
                max={50}
                step={1}
                value={eurCapCandidatePct}
                onChange={(e) => {
                  const val = Math.min(50, Math.max(2, Number(e.target.value) || 2));
                  setCandidate((prev) => ({
                    ...prev,
                    eur: { ...prev.eur, capBps: String(Math.round(val * 100)) },
                  }));
                }}
                className={styles.numberBox}
              />
            </div>
          </div>

          <div className={styles.controlGroup}>
            <div className={styles.controlHeader}>
              <label htmlFor="policy-usd-cap-slider" className={styles.controlLabel}>
                Limite de concentração · USDf
              </label>
              <span className={styles.controlDelta}>
                {usdCapActiveLabel} → {formatBpsPercent(candidate.usd.capBps)}
              </span>
            </div>
            <div className={styles.sliderRow}>
              <input
                id="policy-usd-cap-slider"
                type="range"
                min={2}
                max={50}
                step={1}
                value={usdCapCandidatePct}
                onChange={(e) => {
                  const bps = String(Math.round(Number(e.target.value) * 100));
                  setCandidate((prev) => ({
                    ...prev,
                    usd: { ...prev.usd, capBps: bps },
                  }));
                }}
                className={styles.rangeInput}
              />
              <input
                aria-label="Percentual máximo USDf"
                type="number"
                min={2}
                max={50}
                step={1}
                value={usdCapCandidatePct}
                onChange={(e) => {
                  const val = Math.min(50, Math.max(2, Number(e.target.value) || 2));
                  setCandidate((prev) => ({
                    ...prev,
                    usd: { ...prev.usd, capBps: String(Math.round(val * 100)) },
                  }));
                }}
                className={styles.numberBox}
              />
            </div>
          </div>

          <div className={styles.controlGroup}>
            <div className={styles.controlHeader}>
              <span className={styles.controlLabel}>Duração da carência · EURf</span>
              <span className={styles.controlDelta}>
                {formatDurationPtBr(candidate.eur.lockDurationSeconds).split(" (")[0]}
              </span>
            </div>
            <div className={styles.segmented} role="group" aria-label="Selecionar carência candidata">
              {LOCK_PRESETS.map((preset) => (
                <button
                  key={preset.seconds}
                  type="button"
                  className={`${styles.segBtn} ${
                    candidate.eur.lockDurationSeconds === preset.seconds ? styles.segBtnActive : ""
                  }`}
                  aria-pressed={candidate.eur.lockDurationSeconds === preset.seconds}
                  onClick={() =>
                    setCandidate((prev) => ({
                      ...prev,
                      eur: { ...prev.eur, lockDurationSeconds: preset.seconds },
                    }))
                  }
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.controlGroup}>
            <div className={styles.controlHeader}>
              <span className={styles.controlLabel}>Matriz direcional de jurisdições (origem → destino)</span>
              <span className={styles.controlDelta}>Máscara {candidate.pairsMask}</span>
            </div>
            <div className={styles.matrixWrap}>
              <table className={styles.matrix} data-testid="jurisdiction-matrix">
                <thead>
                  <tr>
                    <th scope="col">Origem \ Destino</th>
                    {HEADERS.map((col) => (
                      <th key={col} scope="col">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((rowCells, fromIndex) => (
                    <tr key={ROW_LABELS[fromIndex]}>
                      <th scope="row">{ROW_LABELS[fromIndex]}</th>
                      {rowCells.map((cell) => {
                        const activeCell = activeCells.find(
                          (a) => a.fromCode === cell.fromCode && a.toCode === cell.toCode,
                        );
                        const changed = activeCell ? activeCell.allowed !== cell.allowed : false;
                        return (
                          <td key={`${cell.fromCode}-${cell.toCode}`}>
                            <button
                              type="button"
                              className={`${styles.matrixToggle} ${
                                cell.allowed ? styles.cellAllowed : styles.cellBlocked
                              } ${changed ? styles.cellChanged : ""}`}
                              aria-pressed={cell.allowed}
                              onClick={() =>
                                setCandidate((prev) => ({
                                  ...prev,
                                  pairsMask: togglePairBit(prev.pairsMask, cell.fromCode, cell.toCode),
                                }))
                              }
                            >
                              {cell.allowed ? "✓ Permitida" : "— Bloqueada"}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

        </div>

        <div
          className={styles.impactCol}
          aria-live="polite"
          data-testid="policy-impact-panel"
          data-build-layer="frame"
          data-build-connect="2"
        >
          <div className={styles.colHeading}>
            <h2 className={styles.subTitle}>Impacto sobre propostas abertas</h2>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={handleLoadLocalScenario}
              data-testid="policy-load-g3-local"
            >
              Explorar exemplo · Simulação local
            </button>
          </div>

          {liveError ? (
            <div className={styles.reviewSummaryBox} role="status" data-testid="policy-impact-unavailable">
              <strong className={styles.statusWarn}>Comparação on-chain indisponível neste momento.</strong>
              <p className={styles.metricDesc}>{liveError.message}</p>
              <p className={styles.metricDesc}>
                Nenhuma simulação foi inventada. Você pode explorar o{" "}
                <strong>Cenário local rotulado</strong> ao lado usando exatamente os parâmetros
                editados acima.
              </p>
            </div>
          ) : null}

          {!impact ? (
            <div className={styles.reviewSummaryBox}>
              <strong className={styles.controlLabel}>Nenhuma simulação executada ainda.</strong>
              <p className={styles.metricDesc}>
                Edições nos controles locais não enviam chamadas ao backend. Clique em{" "}
                <strong>Executar simulação de impacto</strong> para avaliar contra a base verificada
                ou use o botão <strong>Cenário local rotulado</strong>.
              </p>
            </div>
          ) : (
            <>
              <div className={styles.provenanceBar} data-testid="policy-provenance">
                <span>
                  <strong>{impact.originLabel}</strong> · Bloco {impact.snapshot.blockNumber}
                </span>
                <span className="mono-tech">Revisão humana obrigatória</span>
              </div>

              <div className={styles.summaryCounters}>
                <div className={`${styles.counterCard} ${styles.counterDanger}`}>
                  <span className={styles.kicker}>Perdem elegibilidade</span>
                  <strong
                    className={`${styles.counterValue} tabular-nums`}
                    data-testid="policy-affected-count"
                  >
                    {impact.affectedOfferIds.length}
                  </strong>
                  <span className={styles.metricDesc}>
                    {impact.affectedOfferIds.length > 0
                      ? `Ofertas afetadas: #${impact.affectedOfferIds.join(", #")}`
                      : "Nenhuma oferta bloqueada na candidata"}
                  </span>
                </div>

                <div className={`${styles.counterCard} ${styles.counterWarn}`}>
                  <span className={styles.kicker}>Exigem novo consentimento</span>
                  <strong
                    className={`${styles.counterValue} tabular-nums`}
                    data-testid="policy-reconsent-count"
                  >
                    {impact.reconsentOfferIds.length}
                  </strong>
                  <span className={styles.metricDesc}>
                    {impact.reconsentOfferIds.length > 0
                      ? `Ofertas com termos a renovar: #${impact.reconsentOfferIds.join(", #")}`
                      : "Consentimento atual mantido"}
                  </span>
                </div>
              </div>

              <div className={styles.caseList}>
                {impact.cases.map((item) => {
                  const maxAtoms = formatAtomsParts(item.candidate.material.maxIncomingAtoms).compact;
                  return (
                    <article
                      key={`${item.offerId}:${item.proposalId}`}
                      className={styles.caseCard}
                      data-testid={`policy-case-${item.offerId}`}
                    >
                      <div className={styles.caseHeader}>
                        <strong className={styles.controlLabel}>
                          {item.label ?? `Oferta #${item.offerId} · Proposta #${item.proposalId}`}
                        </strong>
                        <span
                          className={
                            item.materialChanged
                              ? styles.statusDanger
                              : item.candidate.administrative.requiresReconsent
                                ? styles.statusWarn
                                : styles.statusOk
                          }
                        >
                          {item.materialChanged
                            ? "Bloqueada na candidata"
                            : item.candidate.administrative.requiresReconsent
                              ? "Elegível · exige reconsentimento"
                              : "Sem impacto material"}
                        </span>
                      </div>

                      <div className={styles.caseComparisonGrid}>
                        <div className={styles.sideBox}>
                          <span className={styles.kicker}>Política vigente</span>
                          <span className={item.active.material.allowed ? styles.statusOk : styles.statusDanger}>
                            {item.active.material.allowed ? "Elegível" : "Bloqueada"}
                          </span>
                          <span className={styles.metricDesc}>
                            Margem: {formatAtomsParts(item.active.material.maxIncomingAtoms).compact} EURf
                          </span>
                        </div>

                        <div className={styles.sideBox}>
                          <span className={styles.kicker}>Política candidata</span>
                          <span
                            className={item.candidate.material.allowed ? styles.statusOk : styles.statusDanger}
                          >
                            {item.candidate.material.allowed
                              ? "Elegível"
                              : "Bloqueada por concentração ou regra"}
                          </span>
                          <span className={styles.metricDesc}>
                            Margem candidata: {maxAtoms} EURf · Máscara {item.candidate.material.failureMask}
                          </span>
                          <span className={styles.metricDesc}>
                            Novo consentimento:{" "}
                            {item.candidate.administrative.requiresReconsent ? "Sim" : "Não"}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <p className={styles.advisoryNote}>
                <strong>Consulta consultiva (somente leitura):</strong> {impact.postActivationNote}{" "}
                Nenhuma política é publicada ou ativada a partir deste relatório.
              </p>
            </>
          )}
        </div>
      </div>

      <div className={styles.principlesGrid}>
        <div>
          <h2 className={styles.subTitle}>Quem pode continuar? Quem precisa aceitar novos termos?</h2>
          <p className={styles.metricDesc}>
            Uma proposta pequena pode continuar dentro das quatro regras financeiras na nova política e,
            ainda assim, exigir nova proposta assinada após ativação da política atualizada.
          </p>
        </div>

        <div>
          <h2 className={styles.subTitle}>Separação de papéis na governança</h2>
          <p className={styles.metricDesc}>
            Este módulo não possui chave de ativação. Revisão e publicação exigem atores separados no
            piloto de governança e base esperada validada em contrato.
          </p>
        </div>
      </div>

      {deployedLinks && deployedLinks.length > 0 ? (
        <div className={styles.linksRow} aria-label="Evidências públicas na Sepolia">
          {deployedLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className={styles.proofLink}
            >
              <span>{link.label}</span>
              <ArrowUpRightIcon size={14} />
            </a>
          ))}
        </div>
      ) : null}

      <details className={styles.disclosure} data-testid="policy-technical-disclosure">
        <summary className={styles.disclosureSummary}>
          <span>Parâmetros técnicos da política vigente</span>
          <ChevronDownIcon size={15} className={styles.chevron} />
        </summary>
        <dl className={styles.techList}>
          <div className={styles.techItem}>
            <dt>Versão do formato</dt>
            <dd>v{activePolicy.formatVersion}</dd>
          </div>
          <div className={styles.techItem}>
            <dt>Versão (epoch) vigente</dt>
            <dd>{activationEpoch}</dd>
          </div>
          <div className={styles.techItem}>
            <dt>allowedPairsMask</dt>
            <dd>{activePolicy.pairsMask}</dd>
          </div>
          <div className={styles.techItem}>
            <dt>EURf capBps / carência</dt>
            <dd>
              {activePolicy.eur.capBps} bps / {activePolicy.eur.lockDurationSeconds} s
            </dd>
          </div>
          <div className={styles.techItem}>
            <dt>USDf capBps / carência</dt>
            <dd>
              {activePolicy.usd.capBps} bps / {activePolicy.usd.lockDurationSeconds} s
            </dd>
          </div>
          <div className={styles.techItem}>
            <dt>Hash de configuração (configHash)</dt>
            <dd>{configHash ?? "Indisponível em simulação local"}</dd>
          </div>
        </dl>
      </details>

      <p className={styles.sourceMeta}>{footnote}</p>
    </section>
  );
}

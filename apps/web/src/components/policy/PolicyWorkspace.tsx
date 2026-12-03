"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type SetStateAction } from "react";
import type { PolicyConfigJson, UIntDec } from "@lapllace/contracts-api";
import { fetchFullMarketBook } from "../market/MarketGateway";
import { postPolicyImpact, simulateLocalPolicyScenario, type PolicyImpactResult } from "./policyImpactClient";
import {
  postPolicyXmlInterpret, postPolicyIntentAnalyze, postPolicyIntentCompare, postPolicyIntentHistory, postPolicyIntentReview, samePolicyConfig,
  type PolicyIntentReference, type PolicyIntentStudyEntry,
} from "./policyIntentClient";

import { useLocale } from "../i18n/LocaleProvider";
import { useConsultantAudit } from "./useConsultantAudit";
import { policyEvent, type AuditEvent } from "./consultantAudit";

export const policyExamples = [
  "Para EURf, proponha limitar a concentração total de cada grupo a 10%, sem modificar as demais regras.",
  "Aumentar a carência de EURf para 14 dias",
  "Autorizar transferências da jurisdição A para a jurisdição C",
] as const;

type Operation = "analyze" | "review" | "compare" | "history";
type Witness = { offerId: UIntDec; proposalId: UIntDec };
type Issue = { message: string; operation: Operation; stale?: boolean };

function usePolicyState(fallback: PolicyConfigJson, fixtureCases?: readonly Witness[]) {
  const { locale } = useLocale();
  const audit = useConsultantAudit();
  const [mode, setMode] = useState<"manual" | "intelligent">("intelligent");
  const [intent, setIntent] = useState("");
  const [studyText, setStudyText] = useState("");
  const [entry, setEntry] = useState<PolicyIntentStudyEntry | null>(null);
  const [canonical, setCanonical] = useState<{ reference: PolicyIntentReference; baseline: PolicyConfigJson } | null>(null);
  const [override, setOverride] = useState<PolicyConfigJson | null>(null);
  const [editing, setEditing] = useState(false);
  const [impact, setImpact] = useState<PolicyImpactResult | null>(null);
  const [error, setError] = useState<Issue | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<Operation | null>(null);
  const [history, setHistory] = useState<readonly PolicyIntentStudyEntry[] | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const baseline = entry?.intent.baseline ?? canonical?.baseline ?? fallback;
  const original = entry?.intent.candidate?.config;
  const candidate = override ?? original ?? baseline;
  const edited = Boolean(original && override);
  const reviewed = entry?.intent.stage === "reviewed" && Boolean(original) && !edited && !stale;

  function selectStudy(value: PolicyIntentStudyEntry, text = "") {
    setEntry(value);
    setStudyText(text);
    setIntent(text);
    setOverride(null);
    setEditing(false);
    setImpact(null);
    setError(null);
    setStale(false);
    setMode("intelligent");
  }

  function editCandidate(change: SetStateAction<PolicyConfigJson>) {
    if (request.current) return;
    const next = typeof change === "function" ? change(candidate) : change;
    if (samePolicyConfig(next, candidate)) return;
    setOverride(next);
    setImpact(null);
    setError(null);
  }

  function openManualEditor() {
    if (request.current) return;
    if (entry && !original) {
      setCanonical({ reference: entry.reference, baseline: entry.intent.baseline });
      setEntry(null);
      setStudyText("");
      setEditing(false);
      setStale(false);
      setError(null);
    }
    setMode("manual");
  }

  async function run<T>(operation: Operation, action: (signal: AbortSignal) => Promise<T>, cancel?: AbortSignal) {
    if (request.current) return;
    const controller = new AbortController();
    const signal = cancel ? AbortSignal.any([cancel, controller.signal]) : controller.signal;
    request.current = controller;
    setBusy(operation);
    setError(null);
    try {
      return await action(signal);
    } catch {
      if (!signal.aborted) setError({ operation, message: "A consulta não foi concluída. Tente novamente." });
      if (operation === "review" || operation === "compare") {
        await auditStudy(operation === "review" ? "review" : "comparison", signal.aborted ? "cancelled" : "failed");
      }
    } finally {
      request.current = null;
      setBusy(null);
    }
  }

  function stopAnalysis() {
    if (busy === "analyze") request.current?.abort();
  }

  function analyze(text: string, cancel?: AbortSignal, origin: AuditEvent["origin"] = "editor") {
    return run("analyze", async (signal) => {
      const input = { language: locale, origin, eventType: "proposal" as const,
        text };
      try {
        const outcome = origin === "xml"
          ? await postPolicyXmlInterpret(text, signal)
          : await postPolicyIntentAnalyze(text, fetch, signal);
        signal.throwIfAborted();
        if (!outcome.ok) {
          setError({ operation: "analyze", message: outcome.message });
          await audit.record(policyEvent({ ...input, status: outcome.kind === "invalid-input" ? "failed" : "unavailable", note: outcome.detailsReason ?? outcome.kind }));
          return outcome;
        }
        const status = outcome.intent.candidate ? "completed" :
          outcome.intent.alerts.some(({ code }) => code === "GENERATION_UNAVAILABLE") ? "unavailable" : "clarification";
        selectStudy(outcome, origin === "xml" ? "" : text);
        await audit.record(policyEvent({ ...input, entry: outcome, status, imported: outcome.imported }));
        return outcome;
      } catch (cause) {
        await audit.record(policyEvent({ ...input, status: signal.aborted ? "cancelled" : "failed" }));
        throw cause;
      }
    }, cancel);
  }

  const recordedStudy = audit.records.find(({ payload }) =>
    entry && payload.analysisId === entry.intent.analysisId && payload.eventType === "proposal");
  const studyOrigin = recordedStudy?.payload.origin ?? "editor";
  const imported = recordedStudy?.payload.import;
  const auditStudy = (eventType: "review" | "comparison", status: AuditEvent["status"],
    extras: Pick<Parameters<typeof policyEvent>[0], "impact" | "note" | "edited"> = {},
    study = entry) => audit.record(policyEvent({
      language: locale, eventType, status, origin: studyOrigin, entry: study,
      ...extras, ...(imported && { imported }),
      ...(!study && { manualConfig: { baseline, config: candidate } }),
    }));

  function review() {
    if (stale) return;
    const previous = entry ? { analysisId: entry.intent.analysisId, revision: entry.intent.revision } : undefined;
    return run("review", async () => {
      const outcome = await postPolicyIntentReview(candidate, previous);
      if (!outcome.ok) {
        const changed = outcome.kind === "policy-changed" || outcome.kind === "review-mismatch";
        setStale(changed);
        setError({ operation: "review", message: outcome.message, stale: changed });
        await auditStudy("review", "failed", { note: outcome.kind });
        return;
      }
      selectStudy(outcome, studyText || intent);
      await auditStudy("review", "completed", { edited }, outcome);
    });
  }

  function compare() {
    if (entry && !reviewed) return;
    return run("compare", async (signal) => {
      let cases = fixtureCases;
      if (!cases) {
        const outcome = await fetchFullMarketBook(fetch, { signal });
        if (!outcome.ok || !outcome.book.session) {
          setError({ operation: "compare", message: !outcome.ok && outcome.status !== 401
            ? outcome.message : "A comparação on-chain precisa de um papel no Mercado neste navegador. Você também pode usar o cenário local." });
          await auditStudy("comparison", "unavailable", { note: "market-session-unavailable" });
          return;
        }
        const book = outcome.book;
        if (entry && (entry.reference.policyRef.configHash !== book.policyRef.configHash ||
            entry.reference.policyRef.activationEpoch !== book.policyRef.activationEpoch ||
            entry.reference.snapshot.manifestHash !== book.snapshot.manifestHash)) {
          setError({ operation: "compare", message: "O livro usa outra referência. Analise de novo com esta sessão de Mercado ou explore a candidata no cenário local." });
          await auditStudy("comparison", "failed", { note: "market-reference-mismatch" });
          return;
        }
        const open = new Set(book.offers.filter(({ state }) => state === "OPEN").map(({ id }) => id));
        cases = book.proposals.filter(({ state, offerId }) => state === "LIVE" && open.has(offerId))
          .slice(0, 12).map(({ offerId, id }) => ({ offerId, proposalId: id }));
      }
      if (!cases.length) {
        setError({ operation: "compare", message: "O livro desta sessão não tem propostas abertas para comparar. Use o cenário local para conferir o exemplo." });
        await auditStudy("comparison", "unavailable", { note: "no-open-cases" });
        return;
      }
      const outcome = entry
        ? await postPolicyIntentCompare(entry.intent.analysisId, entry.intent.revision, cases)
        : await postPolicyImpact(candidate, cases);
      if (outcome.ok) {
        setImpact(outcome.result);
        await auditStudy("comparison", "completed", { impact: outcome.result });
      }
      else {
        const changed = "kind" in outcome && (outcome.kind === "policy-changed" || outcome.kind === "review-mismatch");
        setStale(changed);
        setError({ operation: "compare", message: outcome.message, stale: changed });
        await auditStudy("comparison", "unavailable", { note: outcome.code });
      }
    });
  }

  function simulate() {
    if (request.current || (entry && !reviewed)) return;
    setError(null);
    const result = simulateLocalPolicyScenario(baseline, candidate);
    setImpact(result);
    void auditStudy("comparison", "completed", { impact: result });
  }

  function loadHistory() {
    return run("history", async () => {
      const outcome = await postPolicyIntentHistory();
      if (outcome.ok) setHistory(outcome.studies);
      else setError({ operation: "history", message: outcome.message });
    });
  }

  return {
    mode, setMode, intent, setIntent, studyText, entry, selectStudy, baseline, candidate, editCandidate, openManualEditor, canonical, setCanonical,
    editing, setEditing, edited, reviewed, stale, error, busy, impact, history,
    analyze, stopAnalysis, review, compare, simulate, loadHistory, audit,
  };
}

const PolicyWorkspaceContext = createContext<ReturnType<typeof usePolicyState> | null>(null);

export function PolicyWorkspaceProvider({ baseline, fixtureCases, children }: {
  baseline: PolicyConfigJson; fixtureCases?: readonly Witness[]; children: ReactNode;
}) {
  return <PolicyWorkspaceContext.Provider value={usePolicyState(baseline, fixtureCases)}>{children}</PolicyWorkspaceContext.Provider>;
}

export function usePolicyWorkspace() {
  const workspace = useContext(PolicyWorkspaceContext);
  if (!workspace) throw new Error("Policy workspace provider is required");
  return workspace;
}

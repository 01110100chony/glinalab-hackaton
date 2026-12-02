"use client";

import { useLocale } from "../i18n/LocaleProvider";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  CHAT_HISTORY_LIMIT, CHAT_HISTORY_TEXT_LIMIT, CHAT_QUESTION_LIMIT, type ChatTurn, type ProjectAnswer, type ProjectChatLanguage,
} from "../../../../../packages/decision/project-assistant-contract.ts";
import { SectionAssemblyStage } from "../assembly/SectionAssemblyStage";
import type { LapLaceAssemblyHandle } from "../assembly/LapLaceAssembly";
import { PolicyProposalCard, PreviousProposal } from "../policy/PolicyResults";
import { answerEvent } from "../policy/consultantAudit";
import { AuditRecordDetails } from "../policy/AuditRecordDetails";
import { AuditWorkbench } from "../policy/AuditWorkbench";
import type { SealedRecord } from "@lapllace/contracts-api/consultant-record";
import type { PolicyIntentStudyEntry } from "../policy/policyIntentClient";
import { usePolicyWorkspace } from "../policy/PolicyWorkspace";
import type { WorkspaceSection } from "../shell/AppShell";
import { ArrowRightIcon, ArrowUpIcon, BookOpenIcon, ConversationIcon, RotateCcwIcon, ShieldCheckIcon, SlidersIcon, StopIcon } from "../ui/Icons";
import { resolveAssistantTurn } from "./assistantIntent";
import { askProject, visibleChatText } from "./projectChatClient";
import { ProjectCitations, ProjectKnowledgeBase } from "./ProjectSources";
import styles from "./ProjectAssistant.module.css";

const suggestions = [
  ["Explique o projeto em 30 segundos", ConversationIcon],
  ["Como as regras protegem uma negociação?", ShieldCheckIcon],
  ["O que já foi demonstrado?", BookOpenIcon],
  ["Reduzir a concentração de EURf para 10%", SlidersIcon],
] as const;

type Reply =
  | { kind: "answer"; answer: ProjectAnswer }
  | { kind: "note"; text: string; error?: boolean; manual?: boolean }
  | { kind: "study"; study: PolicyIntentStudyEntry };
type Exchange = { id: number; question: string; language: ProjectChatLanguage; reply?: Reply; audit?: SealedRecord | null };
type Progress = "search" | "generating" | "policy";

const replyNotes = {
  unavailable: "A geração está indisponível. Este resumo veio da base do projeto.",
  quota: "A cota da conversa foi atingida. A base continua disponível.",
  busy: "O modelo está respondendo a outra pergunta. Este resumo veio da base.",
};
const destinations = { market: "Mercado", transfer: "Transferir", policies: "Políticas", activity: "Atividade", evidence: "Evidências" };

export function ProjectAssistant({ active, onNavigate }: { active: boolean; onNavigate: (section: WorkspaceSection) => void }) {
  const { locale, t } = useLocale();
  const workspace = usePolicyWorkspace();
  const [value, setValue] = useState("");
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [pendingPolicy, setPendingPolicy] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [partial, setPartial] = useState("");
  const [announce, setAnnounce] = useState("");
  const [atEnd, setAtEnd] = useState(true);
  const assembly = useRef<LapLaceAssemblyHandle | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const composing = useRef(false);
  const thread = useRef<HTMLDivElement | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const follow = useRef(true);
  const scrollOffset = useRef(0);
  const nextId = useRef(0);
  const composerId = useId();
  const hasConversation = exchanges.length > 0;

  useEffect(() => () => inflight.current?.abort(), []);
  useLayoutEffect(() => {
    if (active && thread.current) thread.current.scrollTop = follow.current ? thread.current.scrollHeight : scrollOffset.current;
  }, [active, exchanges, partial, progress]);

  function scrollToLatest() {
    follow.current = true;
    setAtEnd(true);
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
    field.current?.focus();
  }

  function openPolicies(manual = false) {
    workspace.setMode(manual ? "manual" : "intelligent");
    onNavigate("policies");
  }

  async function send() {
    const question = value.trim();
    if (!question || inflight.current) return;
    const turn = resolveAssistantTurn(question, pendingPolicy);
    const controller = new AbortController();
    inflight.current = controller;
    assembly.current?.skip();
    follow.current = true;
    setAtEnd(true);
    setValue("");
    setPartial("");
    setAnnounce("");
    const id = ++nextId.current;
    const activeStudy = workspace.entry;
    setExchanges((old) => [...old.map((exchange) =>
      activeStudy && exchange.reply?.kind === "study" && exchange.reply.study.intent.analysisId === activeStudy.intent.analysisId
        ? { ...exchange, reply: { kind: "study" as const, study: activeStudy } } : exchange), { id, question, language: locale }]);
    field.current?.focus({ preventScroll: true });
    const finish = (reply: Reply, audit?: SealedRecord | null) => {
      setExchanges((old) => old.map((exchange) => exchange.id === id ? { ...exchange, reply, audit } : exchange));
      setAnnounce(reply.kind === "study" ? "Análise de política disponível para revisão." :
        reply.kind === "answer" ? "Resposta disponível. As fontes podem ser abertas na conversa." : reply.text);
    };
    try {
      if (turn.kind === "clarify") {
        setPendingPolicy(turn.intent);
        const text = t(turn.text);
        const record = await workspace.audit.record(answerEvent(locale, question, text, "clarification"));
        finish({ kind: "note", text: turn.text }, record);
        return;
      }
      if (turn.kind === "policy") {
        setProgress("policy");
        const outcome = await workspace.analyze(turn.intent, controller.signal, "conversation");
        controller.signal.throwIfAborted();
        if (outcome?.ok) {
          setPendingPolicy(outcome.intent.assessment?.route === "clarify" ||
            outcome.intent.alerts.some(({ code }) => ["MISSING_FIELD", "MISSING_UNIT", "INVALID_DIRECTION"].includes(code)) ? turn.intent : null);
          finish({ kind: "study", study: outcome });
        } else {
          finish({ kind: "note", text: outcome?.message ?? "A análise de política não foi concluída. Você pode tentar novamente ou editar os parâmetros.",
            error: true, manual: true });
        }
        return;
      }
      const history: ChatTurn[] = exchanges.flatMap(({ question, reply }) => reply?.kind === "answer" ? [
        { role: "user" as const, text: question.slice(0, CHAT_HISTORY_TEXT_LIMIT) },
        { role: "assistant" as const, text: reply.answer.text.slice(0, CHAT_HISTORY_TEXT_LIMIT) },
      ] : []).slice(-CHAT_HISTORY_LIMIT);
      setProgress("search");
      const answer = await askProject(question, locale, history, controller.signal, (event) => {
        if (event.type === "generating") setProgress("generating");
        else setPartial((current) => current + event.text);
      });
      controller.signal.throwIfAborted();
      const record = await workspace.audit.record(answerEvent(locale, question, answer, "completed", history));
      finish({ kind: "answer", answer }, record);
    } catch {
      if (controller.signal.aborted) {
        const text = "Resposta interrompida. Você pode editar a pergunta e enviá-la novamente.";
        const record = turn.kind === "question" ? await workspace.audit.record(answerEvent(locale, question, t(text), "cancelled")) : null;
        finish({ kind: "note", text }, record);
        setValue((current) => current || question);
      } else {
        const text = "A resposta não foi concluída. Tente novamente ou consulte a Base do projeto.";
        const record = turn.kind === "question" ? await workspace.audit.record(answerEvent(locale, question, t(text), "failed")) : null;
        finish({ kind: "note", text, error: true }, record);
        setValue((current) => current || question);
      }
    } finally {
      inflight.current = null;
      setPartial("");
      setProgress(null);
    }
  }

  if (!active) return null;
  return (
      <SectionAssemblyStage section="home" ref={assembly} active={!hasConversation} className={styles.stage}>
        <section className={styles.workspace} aria-labelledby="project-assistant-title" data-testid="project-assistant">
          <div className={styles.tools}>
            <span><ConversationIcon size={17} />{t("Assistente do projeto")}</span>
            <div>
              <ProjectKnowledgeBase />
              {!hasConversation && <button type="button" className={styles.replay} onClick={() => assembly.current?.replay()}>
                <RotateCcwIcon size={15} />{t("Rever montagem")}</button>}
            </div>
          </div>

          <AuditWorkbench onProposed={(study) => {
            assembly.current?.skip();
            const id = ++nextId.current;
            setExchanges((old) => [...old, { id, language: locale, question: "Importar XML", reply: { kind: "study", study } }]);
          }} />

          {!hasConversation ? (
            <header className={styles.welcome}>
              <h1 id="project-assistant-title" data-build-layer="text">{t("Entenda o projeto.")}<br /><em>{t("Experimente uma regra.")}</em></h1>
              <p className={styles.definition} data-build-layer="text">{t("Um mercado permissionado de ativos fictícios, com regras de transferência e negociação verificáveis.")}</p>
              <p className={styles.introduction}>{t("Pergunte sobre o LapLlace, consulte as evidências ou descreva uma mudança de política.")}</p>
            </header>
          ) : (
            <div className={styles.threadArea}>
              <h1 id="project-assistant-title" className="visually-hidden">{t("Conversa com o LapLlace")}</h1>
              <div className={styles.thread} ref={thread} tabIndex={0} role="region" aria-label={t("Mensagens da conversa")}
                onScroll={(event) => {
                  const pane = event.currentTarget;
                  const end = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 52;
                  follow.current = end;
                  scrollOffset.current = pane.scrollTop;
                  setAtEnd(end);
                }}>
                <ol className={styles.messages}>
                  {exchanges.map(({ id, question, language, reply, audit }) => (
                    <li className={styles.exchange} key={id}>
                      <p className={styles.userMessage}><span className="visually-hidden">{t("Você.") + " "}</span>{question === "Importar XML" && reply?.kind === "study" ? t(question) : question}</p>
                      <div className={styles.response}>
                        <p className={styles.assistantLabel}><ConversationIcon size={17} />LapLlace</p>
                        {reply?.kind === "answer" && <>
                          <p className={styles.answerText} lang={language}>{reply.answer.text}</p>
                          <ProjectCitations ids={reply.answer.sources} />
                          {reply.answer.destination && <button type="button" className={styles.inlineLink}
                            onClick={() => onNavigate(reply.answer.destination!)}>{t(destinations[reply.answer.destination])}<ArrowRightIcon size={15} /></button>}
                          <p className={styles.answerMeta}>
                            {reply.answer.note ? t(replyNotes[reply.answer.note]) : reply.answer.mode === "live" ?
                              t(`${reply.answer.returnedModel || reply.answer.requestedModel || "Modelo"}${!reply.answer.returnedModel && reply.answer.requestedModel ? " (solicitado)" : ""} · Geração real`) :
                              reply.answer.mode === "read" ? t("Leitura direta da referência") : t("Base do projeto")}
                          </p>
                        </>}
                        {reply?.kind === "note" && <>
                          <p className={reply.error ? styles.error : styles.answerText}>{t(reply.text)}</p>
                          {reply.manual && <button type="button" className={styles.inlineLink} onClick={() => openPolicies(true)}>{t("Editar parâmetros em Políticas") + " "}<ArrowRightIcon size={14} />
                          </button>}
                        </>}
                        {reply?.kind === "study" && (reply.study.intent.analysisId === workspace.entry?.intent.analysisId
                          ? <PolicyProposalCard location="home" onOpenPolicies={() => openPolicies()} />
                          : <PreviousProposal entry={reply.study} />)}
                        {audit && <AuditRecordDetails record={audit} />}
                        {!reply && (
                          partial ? <p className={styles.answerText} lang={language} data-testid="project-partial-answer">{visibleChatText(partial)}</p> :
                            <p className={styles.progress}><span aria-hidden="true" />
                              {progress === "policy" ? t("Conferindo a intenção e a política de referência…") :
                                progress === "generating" ? t("Gerando a resposta…") : t("Consultando a base…")}
                            </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
              {!atEnd && <button type="button" className={styles.jump} onClick={scrollToLatest}>{t("Ir para as últimas mensagens") + " "}<ArrowRightIcon size={14} /></button>}
            </div>
          )}

          <div className={styles.composeArea}>
            {!hasConversation && <div className={styles.suggestions} aria-label={t("Sugestões para preencher a mensagem")} data-build-layer="leaf" data-build-priority="2">
              {suggestions.map(([label, Icon]) => <button key={label} type="button" className={styles.suggestion}
                title={t("Preencher mensagem")} onClick={() => { setValue(t(label)); field.current?.focus(); }}>
                <Icon size={17} /><span>{t(label)}</span><ArrowRightIcon size={15} className={styles.suggestionArrow} />
              </button>)}
            </div>}
            <form className={styles.composer} data-build-layer={hasConversation ? undefined : "leaf"} data-build-priority="1"
              onSubmit={(event) => { event.preventDefault(); void send(); }}>
              <label htmlFor={composerId} className="visually-hidden">{t("Mensagem para o assistente")}</label>
              <textarea ref={field} id={composerId} rows={2} value={value} maxLength={CHAT_QUESTION_LIMIT}
                placeholder={t("Pergunte sobre o projeto ou descreva uma mudança de regra…")}
                onChange={(event) => setValue(event.target.value)}
                onCompositionStart={() => { composing.current = true; }}
                onCompositionEnd={() => { composing.current = false; }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !composing.current && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                    event.preventDefault();
                    void send();
                  }
                }} />
              {progress ? <button key="stop" type="button" className={styles.send} onClick={(event) => {
                event.preventDefault();
                inflight.current?.abort();
                field.current?.focus({ preventScroll: true });
              }}>
                <StopIcon size={17} /><span>{t("Interromper")}</span>
              </button> : <button key="send" type="submit" className={styles.send} disabled={!value.trim()}>
                <ArrowUpIcon size={19} /><span>{t("Enviar")}</span>
              </button>}
            </form>
            <div className={styles.composerMeta}>
              <span>{hasConversation ? t("Digite Enter para enviar · Shift+Enter para nova linha") : t("As sugestões preenchem o campo. Você envia quando quiser.")}</span>
              <span>{t("Use exemplos fictícios")}</span>
            </div>
          </div>
          <div className="visually-hidden" role="status" aria-atomic="true">
            {progress === "search" ? t("Consultando a base.") : progress === "generating" ? t("Gerando a resposta.") :
              progress === "policy" ? t("Analisando a política.") : t(announce)}
          </div>
        </section>
      </SectionAssemblyStage>
  );
}

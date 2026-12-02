"use client";

import { useId, useState } from "react";
import { XML_MAX_BYTES } from "@lapllace/contracts-api/consultant-record";
import { ConsultantXmlError, parseConsultantXml, policyRequestExample, xmlUtf8,
  type ParsedConsultantXml } from "@lapllace/contracts-api/consultant-xml";
import { useLocale } from "../i18n/LocaleProvider";
import { usePolicyWorkspace } from "./PolicyWorkspace";
import { AuditRecordDetails } from "./AuditRecordDetails";
import type { PolicyIntentStudyEntry } from "./policyIntentClient";
import styles from "./ConsultantAudit.module.css";

const problems: Record<ConsultantXmlError["code"], string> = {
  size: "O XML excede o tamanho permitido para esta ação.",
  encoding: "Use um documento XML 1.0 em UTF-8.",
  syntax: "O XML está malformado.",
  unsafe: "O formato não aceita DTD nem instruções de processamento.",
  complexity: "O XML excede 16 níveis ou 2.000 elementos.",
  schema: "O documento contém campos desconhecidos, duplicados ou inválidos.",
  version: "Esta versão de XML não é suportada.",
  digest: "O digest do conteúdo não confere.",
  domain: "O documento não contém uma alteração de política compatível.",
};

function explain(cause: unknown) {
  return cause instanceof ConsultantXmlError ? problems[cause.code] : problems.syntax;
}

export function AuditWorkbench({ onProposed }: { onProposed?: (entry: PolicyIntentStudyEntry) => void }) {
  const { t, locale } = useLocale();
  const workspace = usePolicyWorkspace();
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParsedConsultantXml | null>(null);
  const [problem, setProblem] = useState("");
  const [validating, setValidating] = useState(false);
  const field = useId();
  const fileField = useId();
  const help = useId();
  const busy = validating || workspace.busy !== null;

  function replace(xml: string) {
    setParsed(null);
    if (xml.length > XML_MAX_BYTES || new TextEncoder().encode(xml).length > XML_MAX_BYTES) {
      setText("");
      setProblem(problems.size);
      return;
    }
    setText(xml);
    setProblem("");
  }

  async function verify(xml: string) {
    setParsed(null);
    setProblem("");
    setValidating(true);
    try { setParsed(await parseConsultantXml(xml)); }
    catch (cause) { setProblem(explain(cause)); }
    finally { setValidating(false); }
  }

  async function chooseFile(file: File) {
    setParsed(null);
    setProblem("");
    setValidating(true);
    try {
      if (file.size > XML_MAX_BYTES) throw new ConsultantXmlError("size");
      const xml = xmlUtf8(new Uint8Array(await file.arrayBuffer()));
      setText(xml);
      setParsed(await parseConsultantXml(xml));
    } catch (cause) {
      setText("");
      setProblem(explain(cause));
    } finally { setValidating(false); }
  }

  function interpret() {
    if (busy || !parsed) return;
    setProblem("");
    void workspace.analyze(text, undefined, "xml").then((result) => {
      if (!result?.ok) {
        if (result) setProblem(result.detailsReason?.startsWith("XML_")
          ? problems[result.detailsReason.slice(4).toLowerCase() as ConsultantXmlError["code"]] ?? problems.schema
          : "O consultor não concluiu a interpretação. Confira a disponibilidade e tente novamente.");
        return;
      }
      onProposed?.(result);
    });
  }

  const payload = parsed?.payload;
  const derivable = parsed?.kind === "request" || Boolean(parsed?.payload.candidate?.changes.length);
  return <div className={styles.workbench}>
    <details className={styles.disclosure} data-testid="consultant-xml-import">
      <summary>{t("Importar XML")}</summary>
      <div className={styles.content}>
        <p id={help}>{t("Cole ou selecione XML LapLlace v1. A verificação local não chama IA.")}</p>
        <label htmlFor={field}>{t("Documento XML")}</label>
        <textarea id={field} aria-describedby={help} value={text} rows={5} spellCheck={false}
          disabled={busy} onChange={(event) => replace(event.target.value)} />
        <label htmlFor={fileField}>{t("Arquivo XML")}</label>
        <input type="file" id={fileField} accept=".xml,application/xml,text/xml" disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) void chooseFile(file);
            event.currentTarget.value = "";
          }} />
        <div className={styles.actions}>
          <button type="button" className={styles.button} disabled={busy} onClick={() => {
            const xml = policyRequestExample(locale);
            replace(xml);
            void verify(xml);
          }}>{t("Carregar exemplo")}</button>
          <button type="button" className={styles.button} disabled={busy || !text} onClick={() => void verify(text)}>
            {t("Verificar XML")}
          </button>
        </div>
        {problem && <p role="alert" className={styles.problem}>{t(problem)}</p>}
        {parsed && <div data-testid="consultant-xml-verified" className={styles.verified}>
          <p role="status">{t("Estrutura válida")} · {parsed.semanticSha256 ? t("Digest conferido") : t("Sem digest declarado")} · {t("Autoria não autenticada")}</p>
          {parsed.kind === "request" ? <>
            <p lang={parsed.payload.language} className={styles.response}>{parsed.payload.objective}</p>
            {parsed.payload.parameters?.map(({ field, unit, value }) => <p key={field}><code>{field}</code> · {value} {unit}</p>)}
            {parsed.payload.references?.length ? <p>{t("Referências declaradas e não verificadas")} · {parsed.payload.references.map(({ id }) => id).join(", ")}</p> : null}
          </> : <>
            <p>{t("Registro importado")} · <code>{parsed.payload.recordId}</code> · {t("Revisão")} {parsed.payload.revision}</p>
            <p>{t("A revisão e a execução declaradas pertencem ao histórico importado.")}</p>
            <p>{t(parsed.payload.review?.state === "explicit" ? "Revisão declarada" : "Sem revisão explícita")} · {t(parsed.payload.execution.state === "not-executed" ? "Sem transação" : "Execução declarada")}</p>
            {parsed.payload.execution.state !== "not-executed" && <p><code>{parsed.payload.execution.txHash}</code> · {t("Bloco")} {parsed.payload.execution.blockNumber}</p>}
            {parsed.payload.response && <p lang={parsed.payload.language} className={styles.response}>{parsed.payload.response}</p>}
            {parsed.payload.candidate?.changes.map(({ field, before, value, unit }) => (
              <p key={field}><code>{field}</code> · {before} → {value} {unit}</p>
            ))}
          </>}
          {payload?.reference && <p>{t("Referência declarada")} · {t("Rede")} {payload.reference.chainId} · {t("Bloco")} {payload.reference.snapshot.blockNumber} · {t("Versão")} {payload.reference.policyRef.activationEpoch}</p>}
          {derivable && <button type="button" className={styles.primary} disabled={busy} onClick={interpret}>
            {t("Interpretar e propor regra")}
          </button>}
          {workspace.busy === "analyze" && <button type="button" className={styles.button} onClick={workspace.stopAnalysis}>{t("Cancelar")}</button>}
        </div>}
      </div>
    </details>
    {workspace.audit.records.length > 0 && <details className={styles.disclosure}>
      <summary>{t("Histórico de registros auditáveis")}</summary>
      <div className={styles.content}>{workspace.audit.records.map((record) => (
        <AuditRecordDetails key={record.payload.recordId} record={record} />
      ))}</div>
    </details>}
    {workspace.audit.auditFailed && <p role="alert" className={styles.problem}>{t("Um registro auditável não pôde ser gerado nesta sessão.")}</p>}
  </div>;
}

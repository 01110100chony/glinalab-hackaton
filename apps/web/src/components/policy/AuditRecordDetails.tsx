"use client";

import { useState } from "react";
import type { ImportContext, SealedRecord } from "@lapllace/contracts-api/consultant-record";
import { exportConsultantRecord } from "@lapllace/contracts-api/consultant-xml";
import { useLocale } from "../i18n/LocaleProvider";
import styles from "./ConsultantAudit.module.css";

const names = {
  answer: "Resposta", proposal: "Proposta", review: "Revisão", comparison: "Comparação", execution: "Execução",
};
const states = {
  completed: "Concluído", clarification: "Esclarecimento necessário", unavailable: "Indisponível",
  failed: "Falhou", cancelled: "Cancelado",
};

export function AuditTransformation({ source, candidate }: {
  source: ImportContext; candidate: SealedRecord["payload"]["candidate"];
}) {
  const { t } = useLocale();
  const declared = source.declaredReference;
  return (
    <div className={styles.content}>
      {source.referenceStatus === "changed" && <p role="status">{t("A referência do XML diverge. A análise usou a política vigente do ambiente.")}</p>}
      {declared && <p>{t("Referência declarada")} · {t("Rede")} {declared.chainId} · {t("Bloco")} {declared.snapshot.blockNumber} · {t("Versão")} {declared.policyRef.activationEpoch}</p>}
      {source.declaredReferences?.length ? <p>{t("Referências declaradas e não verificadas")} · {source.declaredReferences.map(({ id }) => id).join(", ")}</p> : null}
      {source.inputs.map(({ path, interpretation, parameter }) => {
        const delta = candidate?.changes.find(({ field }) => parameter?.field === field);
        return <div className={styles.mapping} key={path + (parameter?.field ?? "")}>
          <code>{path}</code>
          <span>{interpretation === "explicit-parameter" ? t("Parâmetro declarado") : t("Objetivo interpretado")}</span>
          {parameter && <strong>{parameter.field} · {delta ? delta.before + " → " + delta.value : parameter.value} {parameter.unit}</strong>}
        </div>;
      })}
    </div>
  );
}

export function AuditRecordDetails({ record }: { record: SealedRecord }) {
  const { t } = useLocale();
  const [showXml, setShowXml] = useState(false);
  const { payload, digest } = record;
  const badge = t(names[payload.eventType]) + " · " + t(states[payload.status]);

  function download() {
    const url = URL.createObjectURL(new Blob([exportConsultantRecord(record)], { type: "application/xml;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "lapllace-" + payload.recordId + ".xml";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  return <details className={styles.disclosure} data-testid="consultant-audit-record"
    data-event={payload.eventType} data-revision={payload.revision} data-record-id={payload.recordId}>
    <summary>{t("Ver registro auditável")} <span>{badge}</span></summary>
    <div className={styles.content}>
      <dl className={styles.meta}>
        <div><dt>{t("Integridade do conteúdo")}</dt><dd>JCS · SHA-256 <code>{digest}</code></dd></div>
        <div><dt>{t("Origem")}</dt><dd>{t("Instantâneo desta sessão")}. {t("Autoria não autenticada")}</dd></div>
        <div><dt>{t("Revisão")}</dt><dd>{payload.revision} · {payload.review?.state === "explicit" ? t("Confirmada na sessão anônima") : t("Sem revisão explícita")}</dd></div>
        <div><dt>{t("Execução")}</dt><dd>{t("Sem transação")}</dd></div>
        {payload.comparison && <div><dt>{t("Comparação")}</dt><dd>{payload.comparison.method === "local-reference" ? t("Simulação local") : "eth_call"} · {payload.comparison.cases.length}</dd></div>}
      </dl>
      {payload.reference && <p>{t("Referência")} · {t("Rede")} {payload.reference.chainId} · {t("Bloco")} {payload.reference.snapshot.blockNumber} · {t("Versão")} {payload.reference.policyRef.activationEpoch}</p>}
      {payload.response && <p lang={payload.language} className={styles.response}>{payload.response}</p>}
      {payload.import && <AuditTransformation source={payload.import} candidate={payload.candidate} />}
      {payload.candidate && !payload.import && payload.candidate.changes.map(({ field, before, value, unit }) => (
        <p key={field}><code>{field}</code> · {before} → {value} {unit}</p>
      ))}
      {payload.sources.some(({ cited }) => cited === "true") && <ul aria-label={t("Fontes da resposta")}>
        {payload.sources.filter(({ cited }) => cited === "true").map(({ id, url }) => (
          <li key={id}><a href={url} target="_blank" rel="noreferrer">{id}</a></li>
        ))}
      </ul>}
      {payload.models.length > 0 && <ul aria-label={t("Proveniência")}>
        {payload.models.map(({ role, provider, returned, requested, mode }) => (
          <li key={role}>{provider} · {returned === "unknown" ? requested : returned} · {t(mode === "live" ? "Ao vivo" : mode === "replay" ? "Replay" : "Desconhecido")}</li>
        ))}
      </ul>}
      <button type="button" className={styles.button} onClick={download}>{t("Exportar XML")}</button>
      <details className={styles.raw} onToggle={(event) => setShowXml(event.currentTarget.open)}>
        <summary>{t("XML bruto")}</summary>
        {showXml && <pre data-testid="consultant-audit-xml">{exportConsultantRecord(record)}</pre>}
      </details>
    </div>
  </details>;
}

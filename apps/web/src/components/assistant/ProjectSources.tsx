"use client";

import { useLocale } from "../i18n/LocaleProvider";
import { useId, useState } from "react";
import { KNOWLEDGE_TOPICS, type KnowledgeTopic, type ProjectSource } from "../../../../../packages/decision/project-assistant-contract.ts";
import { projectKnowledge, projectSource } from "../../../../../packages/decision/project-knowledge.ts";
import { ArrowUpRightIcon, BookOpenIcon } from "../ui/Icons";
import styles from "./ProjectAssistant.module.css";

function SourceContent({ item }: { item: ProjectSource }) {
  const { t } = useLocale();
  return <div className={styles.sourceBody}>
    <p className={styles.sourceKind}>{t(item.kind)} · <span lang="pt-BR">{item.source.section}</span></p>
    <p>{t(item.summary)}</p>
    <blockquote lang="pt-BR">{item.excerpt.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[#*\x60]/g, "")}</blockquote>
    <a href={item.source.url} target="_blank" rel="noreferrer">{t("Abrir documento original") + " "}<ArrowUpRightIcon size={14} />
    </a>
    <p className={styles.sourceKind}>{t("Versão") + " "}{t(item.source.commit.slice(0, 7))} · {t(item.source.revisionDate)}</p>
  </div>;
}

export function ProjectCitations({ ids }: { ids: readonly string[] }) {
  const { locale, t } = useLocale();
  const sources = [...new Set(ids)].map((id) => projectSource(id, locale)).filter((source) => source !== undefined);
  if (!sources.length) return null;
  return (
    <div className={styles.citations} aria-label={t("Fontes da resposta")}>
      {sources.map((source) => (
        <details key={source.id} className={styles.citation}>
          <summary><BookOpenIcon size={14} />{t(source.title)}<span className={styles.citationMore} aria-hidden="true">+</span></summary>
          <SourceContent item={source} />
        </details>
      ))}
    </div>
  );
}

export function ProjectKnowledgeBase() {
  const { t } = useLocale();
  const [topic, setTopic] = useState<KnowledgeTopic>("projeto");
  const topicId = useId();
  return (
    <details className={styles.knowledge} data-testid="project-knowledge">
      <summary><BookOpenIcon size={16} />{t("Base do projeto")}</summary>
      <div className={styles.knowledgePanel}>
        <div className={styles.knowledgeHeader}>
          <label htmlFor={topicId}>{t("Tópico")}</label>
          <select id={topicId} value={topic} onChange={(event) => setTopic(event.target.value as KnowledgeTopic)}>
            {KNOWLEDGE_TOPICS.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
          </select>
          <span className={styles.sourceKind}>{t("Índice") + " "}{t(projectKnowledge.version.slice(0, 7))}</span>
        </div>
        <ProjectCitations ids={projectKnowledge.sources.filter((source) => source.topic === topic).map(({ id }) => id)} />
      </div>
    </details>
  );
}

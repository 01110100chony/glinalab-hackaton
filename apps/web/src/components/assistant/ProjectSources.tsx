"use client";

import { useId, useState } from "react";
import { KNOWLEDGE_TOPICS, type KnowledgeTopic, type ProjectSource } from "../../../../../packages/decision/project-assistant-contract.ts";
import { projectKnowledge, projectSource } from "../../../../../packages/decision/project-knowledge.ts";
import { ArrowUpRightIcon, BookOpenIcon } from "../ui/Icons";
import styles from "./ProjectAssistant.module.css";

function SourceContent({ item }: { item: ProjectSource }) {
  return <div className={styles.sourceBody}>
    <p className={styles.sourceKind}>{item.kind} · {item.source.section}</p>
    <p>{item.summary}</p>
    <blockquote>{item.excerpt.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[#*\x60]/g, "")}</blockquote>
    <a href={item.source.url} target="_blank" rel="noreferrer">
      Abrir documento original <ArrowUpRightIcon size={14} />
    </a>
    <p className={styles.sourceKind}>Versão {item.source.commit.slice(0, 7)} · {item.source.revisionDate}</p>
  </div>;
}

export function ProjectCitations({ ids }: { ids: readonly string[] }) {
  const sources = [...new Set(ids)].map(projectSource).filter((source) => source !== undefined);
  if (!sources.length) return null;
  return (
    <div className={styles.citations} aria-label="Fontes da resposta">
      {sources.map((source) => (
        <details key={source.id} className={styles.citation}>
          <summary><BookOpenIcon size={14} />{source.title}<span className={styles.citationMore} aria-hidden="true">+</span></summary>
          <SourceContent item={source} />
        </details>
      ))}
    </div>
  );
}

export function ProjectKnowledgeBase() {
  const [topic, setTopic] = useState<KnowledgeTopic>("projeto");
  const topicId = useId();
  return (
    <details className={styles.knowledge} data-testid="project-knowledge">
      <summary><BookOpenIcon size={16} />Base do projeto</summary>
      <div className={styles.knowledgePanel}>
        <div className={styles.knowledgeHeader}>
          <label htmlFor={topicId}>Tópico</label>
          <select id={topicId} value={topic} onChange={(event) => setTopic(event.target.value as KnowledgeTopic)}>
            {KNOWLEDGE_TOPICS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <span className={styles.sourceKind}>Índice {projectKnowledge.version.slice(0, 7)}</span>
        </div>
        <ProjectCitations ids={projectKnowledge.sources.filter((source) => source.topic === topic).map(({ id }) => id)} />
      </div>
    </details>
  );
}

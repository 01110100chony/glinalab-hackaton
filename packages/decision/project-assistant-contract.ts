import type { AuditReference } from "@lapllace/contracts-api/consultant-record";

export const KNOWLEDGE_TOPICS = [
  ["projeto", "Projeto e problema"],
  ["desafio", "Desafio 09"],
  ["funcionamento", "Transferências e mercado"],
  ["politicas", "Políticas e IA"],
  ["economia", "Economia e lastro"],
  ["evidencias", "Evidências e limitações"],
] as const;

export type KnowledgeTopic = typeof KNOWLEDGE_TOPICS[number][0];
export type EvidenceKind =
  | "enunciado"
  | "produto"
  | "implementação"
  | "teste local"
  | "simulação"
  | "consulta Sepolia"
  | "transação confirmada";

export interface ProjectSource {
  id: string;
  topic: KnowledgeTopic;
  title: string;
  summary: string;
  excerpt: string;
  keywords: readonly string[];
  kind: EvidenceKind;
  source: {
    path: string;
    section: string;
    url: string;
    commit: string;
    revisionDate: string;
  };
}

export interface ProjectKnowledge {
  version: string;
  sources: readonly ProjectSource[];
}

export type ProjectChatLanguage = "pt-BR" | "en";

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export const CHAT_QUESTION_LIMIT = 800;
export const CHAT_HISTORY_LIMIT = 4;
export const CHAT_HISTORY_TEXT_LIMIT = 768;

export interface ProjectAnswer {
  text: string;
  sources: readonly string[];
  contextSources?: readonly string[];
  reference?: AuditReference;
  mode: "live" | "knowledge" | "read";
  note?: "unavailable" | "quota" | "busy";
  requestedModel?: string;
  returnedModel?: string;
  destination?: "transfer" | "market" | "policies" | "activity" | "evidence";
}

export type ProjectChatEvent =
  | { type: "generating" }
  | { type: "delta"; text: string }
  | { type: "complete"; answer: ProjectAnswer }
  | { type: "error"; message: string };

export function normalizeQuestion(text: string) {
  return text.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "");
}

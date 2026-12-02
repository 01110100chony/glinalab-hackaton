import { normalizeQuestion, type ChatTurn, type ProjectChatLanguage, type ProjectKnowledge, type ProjectSource } from "./project-assistant-contract.ts";
import index from "./project-knowledge-index.json" with { type: "json" };
import english from "./project-knowledge.en.json" with { type: "json" };

export const projectKnowledge = index as ProjectKnowledge;

const stopwords = new Set([
  "a", "ao", "aos", "as", "com", "da", "das", "de", "do", "dos", "e", "em", "eu", "me", "na", "nas", "no", "nos",
  "o", "os", "ou", "para", "por", "que", "qual", "quais", "se", "um", "uma", "isso", "ser", "como", "sobre",
  "an", "and", "are", "does", "for", "has", "how", "in", "is", "it", "of", "that", "the", "to", "was", "what", "which", "with", "would",
]);

function words(text: string) {
  return normalizeQuestion(text).match(/[a-z0-9]+/g) ?? [];
}

const signature = (word: string) => word.length > 4 ? word.replace(/s$/, "") : word;
const englishCopy: Readonly<Record<string, Pick<ProjectSource, "title" | "summary" | "keywords">>> = english;
const englishSources = projectKnowledge.sources.map((source): ProjectSource => ({ ...source, ...englishCopy[source.id] }));
const getIndex = (sources: readonly ProjectSource[]) => sources.map((source, index) => ({
  source,
  phrases: [...new Set([...projectKnowledge.sources[index].keywords, ...englishSources[index].keywords])].map(words),
  title: words(source.title).filter((word) => !stopwords.has(word)),
}));
const indexed = { "pt-BR": getIndex(projectKnowledge.sources), en: getIndex(englishSources) };
const byId = {
  "pt-BR": new Map(projectKnowledge.sources.map((source) => [source.id, source])),
  en: new Map(englishSources.map((source) => [source.id, source])),
};

function rank(text: string, language: ProjectChatLanguage) {
  const tokens = words(text);
  const normalized = " " + tokens.join(" ") + " ";
  const terms = new Set(tokens.filter((word) => !stopwords.has(word)).map(signature));
  return indexed[language].map(({ source, phrases, title }) => {
    const score = phrases.reduce((total, phrase) => {
      if (phrase.length === 1) return total + (terms.has(signature(phrase[0])) ? 4 : 0);
      return total + (normalized.includes(" " + phrase.join(" ") + " ") ? 5 + phrase.length * 3 : 0);
    }, 0);
    return { source, score: score + (score ? title.filter((term) => terms.has(signature(term))).length : 0) };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score);
}

export function retrieveProjectSources(
  question: string, history: readonly ChatTurn[] = [], language: ProjectChatLanguage = "pt-BR",
): ProjectSource[] {
  const direct = rank(question, language);
  const followUp = /^(e\b|fale mais\b|explique melhor\b|detalhe\b|pode detalhar\b|quais del[ae]s\b|and\b|tell me more\b|explain further\b|can you elaborate\b|what about\b)/.test(normalizeQuestion(question));
  const prior = followUp ? [...history].reverse().find(({ role }) => role === "user") : undefined;
  if (!prior) return direct.slice(0, 4).map(({ source }) => source);
  const selected = new Set(direct.slice(0, 3).map(({ source }) => source));
  for (const { source } of rank(prior.text, language)) {
    if (selected.size >= 4) break;
    selected.add(source);
  }
  return [...selected];
}

export function projectSource(id: string, language: ProjectChatLanguage = "pt-BR") {
  return byId[language].get(id);
}

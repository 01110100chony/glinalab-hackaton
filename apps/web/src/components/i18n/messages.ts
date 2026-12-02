import type { ProjectChatLanguage } from "../../../../../packages/decision/project-assistant-contract.ts";
import english from "./messages.en.json";

export type SiteLocale = ProjectChatLanguage;
export const LANGUAGE_COOKIE = "lapllace-language";
export const DEFAULT_LOCALE: SiteLocale = "pt-BR";

export const siteMetadata = {
  "pt-BR": {
    title: "LapLlace · Infraestrutura de Transferência Permissionada",
    description: "Mercado fictício permissionado de EURf e USDf para o Desafio 09 do Hacklab Glina 2026.",
  },
  en: {
    title: "LapLlace · Permissioned Transfer Infrastructure",
    description: "A permissioned market for simulated EURf and USDf assets for Hacklab Glina 2026 Challenge 09.",
  },
} satisfies Record<SiteLocale, { title: string; description: string }>;

const messages: Readonly<Record<string, string>> = english;

function fromCatalog(key: string) {
  return Object.hasOwn(messages, key) ? messages[key] : undefined;
}

const escapePattern = (literal: string) => literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Some existing UI state stores formatted labels before render. Match only
// templates in the catalog so those labels can change language without a new request.
const displayPatterns = Object.entries(messages)
  .filter(([key]) => /\{0\}/.test(key))
  .map(([key, value]) => ({
    pattern: new RegExp("^" + key.split(/\{\d+\}/).map(escapePattern).join("(.+?)") + "$", "s"),
    value,
  }));

function fill(template: string, values: readonly unknown[]) {
  return template.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)] ?? ""));
}

export type Translator = <T extends string | null | undefined>(value: T) => T extends string ? string : T;

export function resolveLocale(value: string | undefined): SiteLocale {
  return value === "en" ? "en" : DEFAULT_LOCALE;
}

export function createTranslator(locale: SiteLocale): Translator {
  return function translate(value: string | null | undefined) {
    if (typeof value !== "string" || locale === DEFAULT_LOCALE || value === "") return value;
    const exact = fromCatalog(value);
    if (exact !== undefined) return exact;
    for (const { pattern, value: template } of displayPatterns) {
      const match = pattern.exec(value);
      if (match) return fill(template, match.slice(1).map((part) => fromCatalog(part) ?? part));
    }
    return value;
  } as Translator;
}

import type { ChatTurn, ProjectAnswer, ProjectChatEvent, ProjectChatLanguage } from "../../../../../packages/decision/project-assistant-contract.ts";

export async function askProject(
  question: string,
  language: ProjectChatLanguage,
  history: readonly ChatTurn[],
  signal: AbortSignal,
  onEvent: (event: Extract<ProjectChatEvent, { type: "delta" | "generating" }>) => void,
): Promise<ProjectAnswer> {
  const response = await fetch("/api/project-assistant", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: { "Content-Type": "application/json", "Accept-Language": language, "X-Lapllace-Intent": "project-assistant" },
    body: JSON.stringify({ question, history, language }),
  });
  if (!response.headers.get("content-type")?.includes("application/x-ndjson")) {
    const event = await response.json() as ProjectChatEvent;
    if (response.ok && event.type === "complete") return event.answer;
    throw new Error(event?.type === "error" ? event.message : "Não foi possível consultar o assistente.");
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("A resposta do assistente não chegou.");
  const decoder = new TextDecoder();
  let pending = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      if (pending.length > 65_536) break;
      let newline = pending.indexOf("\n");
      while (newline >= 0) {
        const event = JSON.parse(pending.slice(0, newline)) as ProjectChatEvent;
        pending = pending.slice(newline + 1);
        if (event.type === "complete") return event.answer;
        if (event.type === "error") throw new Error(event.message);
        if (event.type === "delta" || event.type === "generating") onEvent(event);
        newline = pending.indexOf("\n");
      }
    }
    throw new Error("A resposta foi interrompida antes de chegar às fontes.");
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

export function visibleChatText(text: string) {
  // Citation IDs are resolved by the server after the last chunk.
  return text.replace(/\[\[[^\]\n]*(?:\]\]|\]?\s*$)/g, "");
}

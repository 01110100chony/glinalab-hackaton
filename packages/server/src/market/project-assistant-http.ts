import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import {
  CHAT_HISTORY_LIMIT,
  CHAT_HISTORY_TEXT_LIMIT,
  CHAT_QUESTION_LIMIT,
  normalizeQuestion,
  type ChatTurn,
  type ProjectAnswer,
  type ProjectChatEvent,
  type ProjectChatLanguage,
  type ProjectSource,
} from "../../../decision/project-assistant-contract.ts";
import { createProjectChatProvider, PROJECT_CHAT_MODEL, PROJECT_CHAT_TOKENS, validateProjectAnswer } from "../../../decision/project-chat-provider.ts";
import { retrieveProjectSources } from "../../../decision/project-knowledge.ts";
import { openDatabase } from "../database.ts";
import { atomic } from "../transfer/action-state.ts";
import { recoveryOriginMatches } from "../transfer/recovery-http.ts";
import type { createMarketHost } from "./market-host.ts";

type RequestBody = { question: string; history: ChatTurn[]; language: ProjectChatLanguage };
type Configuration = {
  origin?: string;
  readPolicy?: ReturnType<typeof createMarketHost>["policyIntentReference"];
  live?: {
    databasePath: string;
    ref: string;
    until: number;
    limits: string;
    maxQuestions: number;
    generate: ReturnType<typeof createProjectChatProvider>;
  };
  now?: () => number;
};

const privateHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const bodyLimit = 9_216;
const responseTimeout = 15_000;
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

async function readQuestion(request: Request): Promise<RequestBody | null> {
  if (!request.body || Number(request.headers.get("content-length")) > bodyLimit) return null;
  const reader = request.body.getReader();
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let text = "";
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > bodyLimit) return null;
      text += decoder.decode(value, { stream: true });
    }
    const raw: unknown = JSON.parse(text + decoder.decode());
    if (!record(raw) || Object.keys(raw).some((key) => !["question", "history", "language"].includes(key)) ||
        typeof raw.question !== "string" || !raw.question.trim() || raw.question.length > CHAT_QUESTION_LIMIT ||
        !Array.isArray(raw.history) || raw.history.length > CHAT_HISTORY_LIMIT ||
        (raw.language !== undefined && raw.language !== "pt-BR" && raw.language !== "en")) return null;
    const history: ChatTurn[] = [];
    for (const turn of raw.history) {
      if (!record(turn) || Object.keys(turn).length !== 2 ||
          (turn.role !== "user" && turn.role !== "assistant") ||
          typeof turn.text !== "string" || turn.text.length > CHAT_HISTORY_TEXT_LIMIT) return null;
      history.push({ role: turn.role, text: turn.text });
    }
    return { question: raw.question.trim(), history, language: raw.language ?? "pt-BR" };
  } catch {
    return null;
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

function withBudget(live: NonNullable<Configuration["live"]>, now: number) {
  // The existing volume holds a separate durable counter. No chat text is stored.
  if (!existsSync(live.databasePath) || now >= live.until) return { reason: "unavailable" } as const;
  const db = openDatabase(live.databasePath);
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS project_chat_grants (
      ref TEXT PRIMARY KEY, limits TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0,
      claim TEXT, claim_until INTEGER NOT NULL DEFAULT 0
    ) STRICT`);
    return atomic(db, () => {
      db.prepare("INSERT OR IGNORE INTO project_chat_grants (ref, limits) VALUES (?, ?)").run(live.ref, live.limits);
      const state = db.prepare("SELECT limits, used FROM project_chat_grants WHERE ref = ?").get(live.ref);
      if (state?.limits !== live.limits || typeof state.used !== "number") return { reason: "unavailable" } as const;
      if (state.used >= live.maxQuestions) return { reason: "quota" } as const;
      if (db.prepare("SELECT 1 FROM project_chat_grants WHERE claim_until > ? LIMIT 1").get(now)) return { reason: "busy" } as const;
      const claim = randomUUID();
      db.prepare("UPDATE project_chat_grants SET used = used + 1, claim = ?, claim_until = ? WHERE ref = ?")
        .run(claim, now + responseTimeout + 2_000, live.ref);
      return { claim };
    });
  } finally {
    db.close();
  }
}

function releaseBudget(live: NonNullable<Configuration["live"]>, claim: string) {
  const db = openDatabase(live.databasePath);
  try {
    db.prepare("UPDATE project_chat_grants SET claim = NULL, claim_until = 0 WHERE ref = ? AND claim = ?").run(live.ref, claim);
  } finally {
    db.close();
  }
}

function knowledgeAnswer(sources: readonly ProjectSource[], language: ProjectChatLanguage, note?: ProjectAnswer["note"]): ProjectAnswer {
  const selected = sources.slice(0, 2);
  return {
    mode: "knowledge", note,
    text: selected.length
      ? selected.map(({ summary }) => summary).join("\n\n")
      : language === "en"
        ? "The project knowledge base does not have enough information to answer. Try asking about Challenge 09, the four rules, the market, Copilot or the evidence."
        : "A base do projeto não contém informação suficiente para responder. Posso ajudar com o Desafio 09, as quatro regras, o mercado, o Copiloto ou as evidências.",
    sources: selected.map(({ id }) => id),
  };
}

async function answerOperationalQuestion(question: string, language: ProjectChatLanguage, readPolicy?: Configuration["readPolicy"]): Promise<ProjectAnswer | null> {
  const text = normalizeQuestion(question);
  if (/\bpolitica vigente\b|\b(?:atual|vigente)\b.{0,30}\b(?:limite|carencia|concentracao)\b|\b(?:limite|carencia|concentracao)\b.{0,30}\b(?:atual|vigente)\b|\b(?:current|active|live) (?:policy|rules|limits?|concentration|holding period)\b|\b(?:policy|rules|limits?|concentration|holding period)\b.{0,30}\b(?:currently|right now|today)\b/.test(text)) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (readPolicy) {
      try {
        const current = await Promise.race([
          readPolicy(null),
          new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 3_500); }),
        ]);
        if (current?.ok) {
          const { baseline, reference } = current;
          const percent = (bps: string) => (Number(bps) / 100).toLocaleString(language) + "%";
          return { mode: "read", destination: "policies", sources: ["revisao-politica"], reference,
            text: language === "en"
              ? `At block ${reference.snapshot.blockNumber}, the reference policy (version ${reference.policyRef.activationEpoch}, network ${reference.chainId}) caps each group at ${percent(baseline.eur.capBps)} of EURf supply and ${percent(baseline.usd.capBps)} of USDf supply. The configured holding periods are ${baseline.eur.lockDurationSeconds} seconds for EURf and ${baseline.usd.lockDurationSeconds} seconds for USDf.`
              : `Na leitura do bloco ${reference.snapshot.blockNumber}, a política de referência (versão ${reference.policyRef.activationEpoch}, rede ${reference.chainId}) limita cada grupo a ${percent(baseline.eur.capBps)} da oferta de EURf e ${percent(baseline.usd.capBps)} de USDf. A carência configurada é de ${baseline.eur.lockDurationSeconds} segundos para EURf e ${baseline.usd.lockDurationSeconds} segundos para USDf.` };
        }
      } catch {
        // The live read is optional. The historical index is not a substitute.
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    return { mode: "knowledge", destination: "policies", sources: ["revisao-politica"],
      text: language === "en"
        ? "The live policy read is unavailable. Open Policies and check the reference block and source before using the parameters."
        : "A leitura da política vigente está indisponível. Abra Políticas e confira o bloco e a origem da referência antes de interpretar os parâmetros." };
  }
  if (/\bvagas?\b|\bdisponivel (?:agora|hoje)\b|\bstatus (?:da|do|de)\b|\bminha (?:sessao|operacao|transacao|oferta)\b|\b(?:open|available|remaining) (?:slots?|capacity)\b|\b(?:available|working) (?:right )?(?:now|today)\b|\bstatus of\b|\bmy (?:session|operation|transaction|offer)\b/.test(text)) {
    const destination = /\b(minha|my|status)\b/.test(text) ? "activity" :
      /\b(transferencia|transfer|g1)\b/.test(text) ? "transfer" : "market";
    const overview = /\b(?:demonstrad[oa]|testes?|demonstrated|tests?)\b/.test(text);
    return { mode: "knowledge", destination, sources: overview ? ["acesso", "sepolia-0712", "limites", "lastro"] : ["acesso", "limites"],
      text: language === "en"
        ? overview
          ? "You can explore the knowledge base, reads and receipts without reserving a session. The documented market journey has five Sepolia receipts. Reserves and policy comparison have labeled local examples. Open the relevant module to check current capacity or your session."
          : "Open the relevant module to check availability, capacity or a receipt in this browser. The knowledge base records what was demonstrated. It has no live session or slot count."
        : overview
          ? "A base, as consultas e os recibos podem ser explorados sem reservar sessão. O aceite registrado do Mercado tem cinco recibos Sepolia. O Lastro e a comparação de políticas têm exemplos locais identificados. Para saber se há vaga ou qual o estado de uma sessão agora, abra a tela da operação."
        : "Consulte a tela da operação para conferir disponibilidade, vaga ou recibo neste navegador. A base registra o que foi demonstrado e não acompanha a contagem de vagas ou o estado de sessões em tempo real." };
  }
  return null;
}

export function createProjectAssistantPost(config: Configuration) {
  const now = config.now ?? Date.now;
  const result = (answer: ProjectAnswer) => Response.json({ type: "complete", answer } satisfies ProjectChatEvent, { headers: privateHeaders });
  const bad = (message: string, status: number) => Response.json({ type: "error", message } satisfies ProjectChatEvent, { status, headers: privateHeaders });
  return async (request: Request) => {
    const url = new URL(request.url);
    const host = request.headers.get("host") ?? "";
    // Next may reconstruct a local URL with "localhost" for a request to 127.0.0.1.
    // Paid deployments always use the configured HTTPS origin below.
    const localOrigin = /^[\w.-]+(?::\d+)?$/.test(host) ? url.protocol + "//" + host : url.origin;
    const english = request.headers.get("accept-language") === "en";
    if (request.method !== "POST" || url.search || request.headers.get("x-lapllace-intent") !== "project-assistant" ||
        !recoveryOriginMatches(request, config.origin ?? localOrigin)) return bad(english ? "Invalid conversation origin." : "Origem da conversa inválida.", 403);
    const input = await readQuestion(request);
    if (!input) return bad(english ? "Send a question of up to 800 characters." : "Envie uma pergunta de até 800 caracteres.", 400);
    const { language } = input;
    const operational = await answerOperationalQuestion(input.question, language, config.readPolicy);
    if (operational) return result(operational);
    const sources = retrieveProjectSources(input.question, input.history, language);
    if (!sources.length) return result(knowledgeAnswer(sources, language));
    const live = config.live;
    if (!live) return result(knowledgeAnswer(sources, language, "unavailable"));
    let budget: ReturnType<typeof withBudget>;
    try {
      budget = withBudget(live, now());
    } catch {
      return result(knowledgeAnswer(sources, language, "unavailable"));
    }
    if (!("claim" in budget) || !budget.claim) return result(knowledgeAnswer(sources, language, budget.reason));
    const claim = budget.claim;
    const cancellation = new AbortController();
    const signal = AbortSignal.any([
      request.signal, cancellation.signal, AbortSignal.timeout(Math.max(1, Math.min(responseTimeout, live.until - now()))),
    ]);
    const encoder = new TextEncoder();
    return new Response(new ReadableStream({
      async start(controller) {
        const emit = (event: ProjectChatEvent) => {
          if (!cancellation.signal.aborted && !request.signal.aborted) {
            controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
          }
        };
        try {
          emit({ type: "generating" });
          const generated = await live.generate(input.question, input.history, sources, signal, (text) => emit({ type: "delta", text }), language);
          const answer = validateProjectAnswer(generated.text, sources);
          emit({ type: "complete", answer: answer
            ? { ...answer, mode: "live", requestedModel: PROJECT_CHAT_MODEL, returnedModel: generated.model,
                contextSources: sources.map(({ id }) => id) }
            : knowledgeAnswer(sources, language, "unavailable") });
        } catch {
          emit({ type: "complete", answer: knowledgeAnswer(sources, language, "unavailable") });
        } finally {
          try { releaseBudget(live, claim); } catch { /* A stale claim expires automatically. */ }
          if (!cancellation.signal.aborted) controller.close();
        }
      },
      cancel(reason) { cancellation.abort(reason); },
    }), { headers: { ...privateHeaders, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" } });
  };
}

export function createProjectAssistantRoute(
  env: Readonly<Record<string, string | undefined>>,
  readPolicy: Configuration["readPolicy"],
  transport: Parameters<typeof createProjectChatProvider>[2] = fetch,
) {
  const origin = env.LAPLACE_G2_PUBLIC_ORIGIN;
  const date = env.LAPLACE_PROJECT_CHAT_APPROVAL_UNTIL_UTC ?? "";
  const until = Date.parse(date);
  const ref = env.LAPLACE_PROJECT_CHAT_APPROVAL_REF ?? "";
  const databasePath = env.LAPLACE_SQLITE_PATH;
  const limit = (value: string | undefined, max: number) =>
    value && /^[1-9][0-9]*$/.test(value) && Number(value) <= max ? Number(value) : 0;
  const questions = limit(env.LAPLACE_PROJECT_CHAT_MAX_QUESTIONS, 300);
  const budget = limit(env.LAPLACE_PROJECT_CHAT_MAX_COST_MICROS, 1_000_000_000);
  const cost = limit(env.LAPLACE_PROJECT_CHAT_COST_PER_QUESTION_MICROS, budget);
  let live: Configuration["live"];
  if (env.LAPLACE_PROJECT_CHAT_LIVE === "1" && databasePath && origin && /^https:\/\/[^/]+$/.test(origin) &&
      /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(ref) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(date) &&
      Number.isFinite(until) && new Date(until).toISOString().replace(".000Z", "Z") === date && questions && cost) {
    try {
      const lunaOrigin = env.LAPLACE_POLICY_INTENT_LUNA_ORIGIN;
      const generate = createProjectChatProvider(lunaOrigin, env.LAPLACE_POLICY_INTENT_LUNA_KEY, transport);
      const limits = createHash("sha256").update(JSON.stringify([
        origin, lunaOrigin, PROJECT_CHAT_MODEL, PROJECT_CHAT_TOKENS, until, questions, budget, cost,
      ])).digest("hex");
      live = { databasePath, ref, until, limits, maxQuestions: Math.min(questions, Math.floor(budget / cost)), generate };
    } catch {
      // Public knowledge remains available without provider configuration.
    }
  }
  return createProjectAssistantPost({ origin, live, readPolicy });
}

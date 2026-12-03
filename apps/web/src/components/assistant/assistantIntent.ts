import { normalizeQuestion } from "../../../../../packages/decision/project-assistant-contract.ts";

const verb = "(?:reduz(?:a|ir)|diminu(?:a|ir)|aument(?:e|ar)|ampli(?:e|ar)|alter(?:e|ar)|mud(?:e|ar)|defin(?:a|ir)|ajust(?:e|ar)|limit(?:e|ar)|baix(?:e|ar)|sub(?:a|ir)|estabelec(?:a|er)|autoriz(?:e|ar)|permit(?:a|ir)|bloquei(?:e|ar)|bloquear|proib(?:a|ir)|restrinj[ao]|restringir|liber(?:e|ar)|remov(?:a|er)|reduce|lower|decrease|increase|raise|change|set|adjust|limit|authorize|allow|block|forbid|restrict|remove)";
const leadIn = /^(?:(?:(?:para|for)\s+(?:eurf|usdf)\b|por favor\b|(?:eu )?quero(?: que)?\b|(?:eu )?gostaria (?:de|que)\b|preciso\b|pode(?:ria)?\b|vamos\b|please\b|i want to\b|i would like (?:you )?to\b|(?:can|could|would) you\b|let's\b)[ ,:]*)+/;
const command = new RegExp("^(?:" + verb + "|proponha|propor|sugira|sugerir|propose|suggest|draft|reduzisse|limitasse|ajustasse)\\b");
const nextCommand = new RegExp("[,;]\\s*(?=" + verb + "\\b)|\\s+(?:e|and)\\s+(?=" + verb + "\\b)");
const explanation = /^(?:(?:e|and)\s+)?(?:o que|por que|qual|quais|quanto|quantas|como|me explique|explique|quando|quem|onde|mostre|o lapllace|se|imagine|suponha|what|why|which|how|when|who|where|show|explain|tell me|if|suppose)\b/;
const asset = /\b(?:eurf|usdf|euros?|dolares?|dollars?)\b/;
const cap = /\b(?:concentracao|teto (?:de |do )?(?:eurf|usdf)|concentration|(?:eurf|usdf) cap)\b/;
const lock = /\b(?:carencia|duracao|prazo de bloqueio|holding period|lockup|lock-up|waiting period)\b/;
const route = /\b(?:autoriza[er]|autorize|permita|permitir|bloqueie|bloquear|proib[ai]|restrinj[ao]|restringir|liber[ea]|liberar|jurisdi[ct]\w+|rotas?|routes?|allow|authorize|block|forbid|restrict)\b|→|->/;
const percentage = /\d+(?:[.,]\d+)?\s*(?:%|por cento\b|bps\b|pontos[ -]base\b|percent\b|basis points?\b)/;
const duration = /\d+\s*(?:dias?|segundos?|days?|seconds?|s)\b/;
const direction = /(?:\b(?:jurisdicao\s+|jurisdiction\s+)?[abc123])\s*(?:→|->|\bpara\b|\ba\b|\bto\b)\s*(?:(?:a\s+)?jurisdicao\s+|jurisdiction\s+)?[abc123]\b/;

function clarification(text: string) {
  const clauses = text.split(nextCommand);
  for (const clause of clauses) {
    if (cap.test(clause)) {
      if (!asset.test(clause) || !percentage.test(clause)) {
        return "Qual ativo e qual deve ser o novo teto por grupo? Por exemplo, “EURf para 10%”.";
      }
    } else if (lock.test(clause)) {
      if (!asset.test(clause) || !duration.test(clause)) {
        return "Para qual ativo e por quanto tempo? Por exemplo, “EURf por 14 dias”.";
      }
    } else if (route.test(clause)) {
      if (!direction.test(clause)) {
        return "Qual é a origem e qual é o destino? Por exemplo, “A para C”. O sentido inverso é uma regra separada.";
      }
    } else {
      return "Qual regra você quer mudar: concentração por grupo, carência ou uma rota de jurisdição? Informe também o ativo e o novo valor, se aplicável.";
    }
  }
  return null;
}

export function resolveAssistantTurn(message: string, pendingPolicy: string | null) {
  const text = message.trim();
  const normalized = normalizeQuestion(text);
  const request = normalized.replace(leadIn, "");
  const isExplanation = explanation.test(request);
  const continuation = pendingPolicy && !isExplanation && !normalized.endsWith("?") &&
    (asset.test(normalized) || percentage.test(normalized) || duration.test(normalized) ||
      direction.test(normalized) || cap.test(normalized) || lock.test(normalized));
  const isCommand = !isExplanation && command.test(request);
  if (!isCommand && !continuation) return { kind: "question" as const };
  const intent = continuation && !isCommand ? `${pendingPolicy} — esclarecimento: ${text}` : text;
  if (new TextEncoder().encode(intent).length > 2_000) {
    return { kind: "clarify" as const, intent: null, text: "Envie a mudança completa em uma única mensagem mais curta." };
  }
  const missing = clarification(normalizeQuestion(intent));
  return missing ? { kind: "clarify" as const, intent, text: missing } : { kind: "policy" as const, intent };
}

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { versions } from "node:process";
import type { ApiError, PolicyConfigJson } from "@lapllace/contracts-api";
import { INTENT_MAX_BYTES, XML_MAX_BYTES, policyDeltas, type ImportContext } from "@lapllace/contracts-api/consultant-record";
import { ConsultantXmlError, parseConsultantXml } from "@lapllace/contracts-api/consultant-xml";
import { isPolicyConfig } from "@lapllace/contracts-api/validation";
import { createDecisionProvider, createPolicyChangeProvider } from "../../../decision/providers.ts";
import { createPolicyIntentAnalyzer, openPolicyIntent, reviewedPolicyImpactInput, reviewPolicyIntent } from "../../../decision/policy-review.ts";
import { recoveryOriginMatches } from "../transfer/recovery-http.ts";
import { marketCapability } from "./market-http.ts";
import type { createMarketHost } from "./market-host.ts";
import { preparePolicyXmlImport, verifyImportedChanges } from "./policy-xml-import.ts";
import { openPolicyIntentStore } from "./policy-intent-store.ts";
import type { PolicyGrant, PolicyReference, PolicyStudy } from "./policy-intent-store.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Policy intent is server-only");

type Host = Pick<ReturnType<typeof createMarketHost>, "policyIntentReference">;
type Config = {
  origin: string;
  evaluatorSha256: string;
  browserKey?: string;
  reference: Host["policyIntentReference"];
  compare: (request: Request) => Promise<Response>;
  live?: { grant: PolicyGrant; analyze: ReturnType<typeof createPolicyIntentAnalyzer> };
  now?: () => number;
};
type Witness = Parameters<typeof reviewedPolicyImpactInput>[2][number];
type Input = { action: "analyze"; text: string } |
  { action: "interpret"; xml: string } |
  { action: "history" } | { action: "reference" } |
  { action: "review"; candidateConfig: PolicyConfigJson; analysisId?: string; revision?: number } |
  { action: "compare"; analysisId: string; revision: number; cases: Witness[] };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const bodyLimit = 8_192;

const headers = { "Cache-Control": "no-store" };
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === "string" && /^[1-9][0-9]{0,77}$/.test(value) && BigInt(value) < 1n << 256n;
const revision = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function json(body: unknown, status = 200, cookie?: string) {
  return Response.json(body, { status, headers: cookie ? { ...headers, "Set-Cookie": cookie } : headers });
}

const advisoryCookie = "__Host-lapllace_advisory";
const browserId = /^[A-Za-z0-9_-]{43}$/;
const advisoryMaxAge = 86_400;

function browserScope(request: Request, key: string, now: number) {
  const sign = (payload: string) => createHmac("sha256", Buffer.from(key, "base64url")).update(payload).digest("base64url");
  const values = (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim())
    .filter((part) => part.startsWith(advisoryCookie + "="));
  const [id, ends, signature, extra] = (values.length === 1 ? values[0].slice(advisoryCookie.length + 1) : "").split(".");
  const seconds = Math.floor(now / 1_000);
  if (!extra && browserId.test(id) && /^\d{1,12}$/.test(ends) && Number(ends) > seconds &&
      Number(ends) <= seconds + advisoryMaxAge && browserId.test(signature) &&
      timingSafeEqual(Buffer.from(sign(id + "." + ends)), Buffer.from(signature))) return { id };

  const next = randomBytes(32).toString("base64url");
  const payload = next + "." + (seconds + advisoryMaxAge);
  return { id: next, cookie: `${advisoryCookie}=${payload}.${sign(payload)}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${advisoryMaxAge}` };
}

function error(status: number, code: ApiError["code"], message: string, details: ApiError["details"] = {}) {
  return json({ action: "POLICY_INTENT", code, requestId: randomUUID(), message, details,
    retryable: status === 503 || details.reason === "ADVISORY_BUSY" } satisfies ApiError, status);
}

async function readInput(request: Request): Promise<Input | null> {
  const limit = request.headers.get("x-lapllace-xml") === "1" ? XML_MAX_BYTES * 6 + 256 : bodyLimit;
  if (!request.body || Number(request.headers.get("content-length")) > limit) return null;
  const stream = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void stream.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
    const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    if (!record(body)) return null;
    const count = Object.keys(body).length;
    if (body.action === "history" && count === 1) return { action: "history" };
    if (body.action === "reference" && count === 1) return { action: "reference" };
    if (body.action === "analyze" && count === 2 && typeof body.text === "string" &&
        body.text.trim() && Buffer.byteLength(body.text) <= INTENT_MAX_BYTES) return { action: "analyze", text: body.text };
    if (body.action === "interpret" && count === 2 && limit > bodyLimit && typeof body.xml === "string") {
      return { action: "interpret", xml: body.xml };
    }
    const { analysisId, revision: expectedRevision } = body;
    const existing = typeof analysisId === "string" && uuid.test(analysisId) && revision(expectedRevision);
    if (body.action === "review" && isPolicyConfig(body.candidateConfig)) {
      if (count === 2) return { action: "review", candidateConfig: body.candidateConfig };
      if (count === 4 && existing) return { action: "review", candidateConfig: body.candidateConfig, analysisId, revision: expectedRevision };
    }
    if (body.action === "compare" && count === 4 && existing && Array.isArray(body.cases) && body.cases.length >= 1 &&
        body.cases.length <= 12 && body.cases.every((item) =>
          record(item) && Object.keys(item).length === 2 && id(item.offerId) && id(item.proposalId))) {
      return { action: "compare", analysisId, revision: expectedRevision, cases: body.cases };
    }
    return null;
  } catch {
    return null;
  }
}

function sameReference(a: PolicyReference, b: PolicyReference) {
  return a.origin === b.origin && a.chainId === b.chainId &&
    a.snapshot.manifestHash.toLowerCase() === b.snapshot.manifestHash.toLowerCase() &&
    a.policyRef.configHash.toLowerCase() === b.policyRef.configHash.toLowerCase() &&
    a.policyRef.activationEpoch === b.policyRef.activationEpoch;
}

export function createPolicyIntentPost(config: Config) {
  const now = config.now ?? Date.now;
  const unavailable = () => error(503, "SNAPSHOT_UNAVAILABLE", "Policy Studio indisponível.");
  const unauthorized = () => error(401, "NOT_AUTHORIZED", "A sessão do avaliador ou do mercado é inválida.");
  const stale = () => error(409, "POLICY_CHANGED", "A política vigente mudou. Inicie outra análise.");
  const conflict = () => error(409, "REVIEW_MISMATCH", "Use a revisão vigente da análise.");
  const authorized = (request: Request) => {
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") ?? "");
    return !!match && /^[0-9a-f]{64}$/.test(config.evaluatorSha256) &&
      timingSafeEqual(Buffer.from(sha(match[1]), "hex"), Buffer.from(config.evaluatorSha256, "hex"));
  };
  const result = (reference: PolicyReference, intent: PolicyStudy, cookie?: string, imported?: ImportContext) =>
    json({ schemaVersion: "1", reference, intent, ...(imported && { imported }) }, 200, cookie);
  const xmlError = (cause: unknown) => cause instanceof ConsultantXmlError
    ? error(400, "INVALID_INPUT", "O XML não pode ser interpretado.", { reason: "XML_" + cause.code.toUpperCase() }) : unavailable();

  return async (request: Request) => {
    if (!recoveryOriginMatches(request, config.origin)) return error(403, "NOT_AUTHORIZED", "Origem ou tipo de conteúdo inválido.");
    const token = marketCapability(request);
    const legacy = authorized(request) && Boolean(token);
    const browser = !legacy && config.browserKey && request.headers.get("x-lapllace-intent") === "policy-advisory" ?
      browserScope(request, config.browserKey, now()) : undefined;
    if (!legacy && !browser) return unauthorized();
    const input = request.method === "POST" && !new URL(request.url).search ? await readInput(request) : null;
    if (!input) return error(400, "INVALID_INPUT", "Entrada de Policy Studio inválida.");
    if (input.action === "analyze" && !config.live) return unavailable();
    let xml: Awaited<ReturnType<typeof parseConsultantXml>> | undefined;
    if (input.action === "interpret") {
      try { xml = await parseConsultantXml(input.xml); }
      catch (cause) { return xmlError(cause); }
      if (!config.live) return unavailable();
    }
    if (input.action === "history" && browser?.cookie) return json({ schemaVersion: "1", studies: [] }, 200, browser.cookie);
    try {
      const scoped = token ? await config.reference(token) : null;
      const useMarket = scoped?.ok || legacy;
      const active = useMarket && scoped ? scoped : await config.reference(null);
      if (!active.ok) return active.code === "NOT_AUTHORIZED" ? unauthorized() :
        error(503, active.code, "Referência vigente indisponível.");
      if (input.action === "reference") {
        return json({ schemaVersion: "1", reference: active.reference, baseline: active.baseline });
      }
      const scope = browser ? sha(JSON.stringify([advisoryCookie, browser.id])) : sha(JSON.stringify([config.evaluatorSha256, token]));
      const store = openPolicyIntentStore(active.storage());
      try {
        if (input.action === "history") return json({ schemaVersion: "1", studies: store.history(scope) });
        if ((input.action === "analyze" || input.action === "interpret") && config.live) {
          let source: Awaited<ReturnType<typeof preparePolicyXmlImport>> | undefined;
          if (xml) {
            try { source = await preparePolicyXmlImport(xml, active.reference); }
            catch (cause) { return xmlError(cause); }
          }
          const text = input.action === "analyze" ? input.text : source?.text;
          if (!text) return unavailable();
          const expiresIn = config.live.grant.until - now();
          if (expiresIn <= 0) return unavailable();
          const reserved = store.reserve(config.live.grant, now());
          if (reserved.kind === "limited") return error(429, "NOT_AUTHORIZED", "Cota ou orçamento esgotado.", { reason: "ADVISORY_BUDGET_EXHAUSTED" });
          if (reserved.kind === "busy") return error(429, "NOT_AUTHORIZED", "Já há uma análise em andamento.", { reason: "ADVISORY_BUSY" });
          if (reserved.kind !== "reserved") return unavailable();
          try {
            const signal = AbortSignal.any([request.signal, AbortSignal.timeout(Math.min(8_000, expiresIn))]);
            const analysis = await config.live.analyze(text, active.baseline, signal);
            request.signal.throwIfAborted();
            const conflicts = source && analysis.candidate &&
              !verifyImportedChanges(source.parameters, active.baseline, analysis.candidate.config);
            const accepted = conflicts ? {
              ...analysis, candidate: null, assessedFingerprint: null, generatedFingerprint: null,
              alerts: [...analysis.alerts, { code: "XML_PARAMETER_MISMATCH" as const }],
            } : analysis;
            if (source && !source.parameters.length && accepted.candidate) {
              source.imported.inputs = policyDeltas(active.baseline, accepted.candidate.config).map(({ field, unit, value }) => ({
                path: "/Payload/objective", interpretation: "interpreted-objective", parameter: { field, unit, value },
              }));
            }
            active.storage();
            store.insert(scope, active.reference, accepted);
            return result(active.reference, accepted, browser?.cookie, source?.imported);
          } finally {
            store.release(config.live.grant.ref, reserved.claim);
          }
        }
        if (input.action === "review" && !input.analysisId) {
          const manual = reviewPolicyIntent(openPolicyIntent(active.baseline), input.candidateConfig);
          store.insert(scope, active.reference, manual);
          return result(active.reference, manual, browser?.cookie);
        }
        if (input.action === "analyze" || input.action === "interpret" || !input.analysisId) return unavailable();
        const stored = store.read(scope, input.analysisId);
        if (!stored) return error(404, "NOT_AUTHORIZED", "Análise indisponível nesta sessão.");
        if (stored.study.revision !== input.revision) return conflict();
        if (!sameReference(stored.reference, active.reference)) return stale();
        if (input.action === "review") {
          const reviewed = reviewPolicyIntent(stored.study, input.candidateConfig);
          return store.update(scope, reviewed) ? result(stored.reference, reviewed) : conflict();
        }
        if (stored.study.stage !== "reviewed") return conflict();
        if (!useMarket) return error(503, "SNAPSHOT_UNAVAILABLE", "A comparação on-chain exige uma sessão de mercado vinculada à análise. Use a simulação local para explorar a candidata.");
        const payload = reviewedPolicyImpactInput(stored.study, "compare", input.cases);
        const response = await config.compare(new Request(new URL("policy-impact", request.url), {
          method: "POST", headers: { cookie: request.headers.get("cookie") ?? "", "Content-Type": "application/json",
            origin: config.origin }, body: JSON.stringify(payload), signal: request.signal,
        }));
        if (!response.ok) return response;
        const impact = await response.json() as PolicyReference;
        if (!sameReference(stored.reference, impact)) return stale();
        if (store.read(scope, input.analysisId)?.study.revision !== input.revision) return conflict();
        return json(impact);
      } finally {
        store.close();
      }
    } catch {
      return unavailable();
    }
  };
}

type Environment = Readonly<Record<string, string | undefined>>;
const positive = (value: string | undefined, max: number) => !!value && /^[1-9][0-9]{0,12}$/.test(value) && Number(value) <= max;

export function createPolicyIntentRoute(env: Environment, host: Host & { http: { policyImpact: Config["compare"] } },
  transport: (url: URL, init: RequestInit) => Promise<Response> = fetch) {
  const origin = env.LAPLACE_G2_PUBLIC_ORIGIN ?? "";
  const evaluatorSha256 = env.LAPLACE_POLICY_INTENT_EVALUATOR_SHA256 ?? "";
  const browserKey = env.LAPLACE_POLICY_INTENT_BROWSER_KEY;
  const publicAccess = env.LAPLACE_POLICY_INTENT_PUBLIC === "1" && browserKey && browserId.test(browserKey);
  const disabled = () => error(503, "SNAPSHOT_UNAVAILABLE", "Policy Studio desabilitado.");
  if (!/^[0-9a-f]{64}$/.test(evaluatorSha256) && !publicAccess) return disabled;
  try {
    if (!origin.startsWith("https://") || new URL(origin).origin !== origin) return disabled;
  } catch { return disabled; }
  let live: Config["live"];
  if (env.LAPLACE_POLICY_INTENT_LIVE === "1") {
    const ref = env.LAPLACE_POLICY_INTENT_APPROVAL_REF ?? "";
    const date = env.LAPLACE_POLICY_INTENT_APPROVAL_UNTIL_UTC ?? "";
    const until = Date.parse(date);
    const analyses = env.LAPLACE_POLICY_INTENT_MAX_ANALYSES;
    const maxCost = env.LAPLACE_POLICY_INTENT_MAX_COST_MICROS;
    const cost = env.LAPLACE_POLICY_INTENT_COST_PER_ANALYSIS_MICROS;
    if (/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(ref) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(date) &&
        Number.isFinite(until) && new Date(until).toISOString().replace(".000Z", "Z") === date &&
        positive(analyses, 100) && positive(maxCost, 1_000_000_000) && positive(cost, Number(maxCost))) {
      try {
        const generator = createPolicyChangeProvider({
          model: "gpt-6-luna", resourceOrigin: env.LAPLACE_POLICY_INTENT_LUNA_ORIGIN,
          access: { mode: "live", key: env.LAPLACE_POLICY_INTENT_LUNA_KEY ?? "", transport },
        }, { maxCompletionTokens: 512 });
        const assessor = createDecisionProvider("azure-microsoft-decision", {
          model: "Decision-1.1", resourceOrigin: env.LAPLACE_POLICY_INTENT_DECISION_ORIGIN,
          access: { mode: "live", key: env.LAPLACE_POLICY_INTENT_DECISION_KEY ?? "", transport },
        });
        const profileSha256 = sha(JSON.stringify([
          "1", "gpt-6-luna", env.LAPLACE_POLICY_INTENT_LUNA_ORIGIN, "Decision-1.1", env.LAPLACE_POLICY_INTENT_DECISION_ORIGIN, 512,
        ]));
        live = { grant: { ref, profileSha256, until, analyses: Number(analyses), maxCostMicros: Number(maxCost), costPerAnalysisMicros: Number(cost) },
          analyze: createPolicyIntentAnalyzer({ generator, assessor }) };
      } catch {
        // Incomplete credentials leave human review available without inference.
      }
    }
  }
  return createPolicyIntentPost({ origin, evaluatorSha256, live, browserKey: publicAccess ? browserKey : undefined,
    reference: (token) => host.policyIntentReference(token), compare: (request) => host.http.policyImpact(request) });
}

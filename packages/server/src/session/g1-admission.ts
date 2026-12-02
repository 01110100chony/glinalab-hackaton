import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { EvaluationProfile } from "./evaluation-profile.ts";

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const instancePattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const lifetimeSeconds = 86_400;
const headers = { "Cache-Control": "no-store" };

const digest = (input: string) => createHash("sha256").update(input).digest("hex");

export type PublicAcquisition = Readonly<{
  visitorHash: string;
  token: string;
  expiresAt: number;
  maxAcquisitions: number;
  windowMs: number;
  evaluationDeadline?: number;
  partition?: "public" | "reserved";
  marketPoolReceipt?: string;
}>;

function sameOrigin(request: Request, publicOrigin: string, requireOrigin: boolean) {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  return (!site || site === "same-origin") &&
    (origin === null ? !requireOrigin : origin === publicOrigin);
}

export async function readAdmissionRequest(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const limit = 1024;
  const data = new Uint8Array(limit);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(0, length)));
      if (length + value.length > limit) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      data.set(value, length);
      length += value.length;
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export function createG1Admission(configuration: {
  key: string; origin: string; publicInstanceIds: readonly string[]; maxAcquisitions: number; windowMs: number;
  evaluation?: EvaluationProfile;
  marketPool?: true;
}, scope: "transfer" | "market" = "transfer") {
  const { maxAcquisitions, windowMs, publicInstanceIds, origin, evaluation } = configuration;
  const reservedIds = evaluation?.reservedInstanceIds ?? [];
  const allIds = [...publicInstanceIds, ...reservedIds];
  const secret = Buffer.from(configuration.key, "base64url");
  if (new URL(origin).origin !== origin || !origin.startsWith("https://") ||
      !tokenPattern.test(configuration.key) || secret.toString("base64url") !== configuration.key ||
      !Number.isSafeInteger(maxAcquisitions) || maxAcquisitions < 1 ||
      !Number.isSafeInteger(windowMs) || windowMs < 1 || !allIds.length ||
      new Set(allIds).size !== allIds.length || allIds.some((id) => !instancePattern.test(id))) {
    throw new Error("Invalid G1 admission policy");
  }
  const publicIds = Object.freeze([...publicInstanceIds]);
  const cookieName = scope === "market" ? "lapllace_market_admission" : "lapllace_admission";
  const path = scope === "market" ? "/api/market-sessions" : "/api/demo-sessions";
  const mac = (domain: string, value: string) => createHmac("sha256", secret)
    .update((scope === "market" ? "market:" : "") + domain + "\0" + value).digest();

  function visitor(request: Request) {
    const entries = (request.headers.get("cookie") ?? "").split(";").map((value) => value.trim())
      .filter((entry) => entry.startsWith(cookieName + "="));
    if (entries.length !== 1) return null;
    const token = entries[0].slice(cookieName.length + 1);
    const format = /^(v1\.[A-Za-z0-9_-]{43}\.([1-9][0-9]{0,11}))\.([A-Za-z0-9_-]{43})$/.exec(token);
    if (!format) return null;
    const [, payload, expiry, encoded] = format;
    const remaining = Number(expiry) - Math.floor(Date.now() / 1000);
    const signature = Buffer.from(encoded, "base64url");
    if (remaining <= 0 || remaining > lifetimeSeconds || signature.toString("base64url") !== encoded ||
        !timingSafeEqual(signature, mac("challenge", payload))) return null;
    return { payload, expiresAt: Number(expiry) * 1000 };
  }

  return {
    publicInstanceIds: publicIds,
    reservedInstanceIds: reservedIds,
    origin,

    acceptPost(request: Request) {
      return request.method === "POST" && !new URL(request.url).search && sameOrigin(request, origin, true) &&
        request.headers.get("x-lapllace-intent") === "start-transaction" &&
        /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type") ?? "");
    },

    // GET issues only a browser capability. It never opens the pool or consumes capacity.
    challenge(request: Request) {
      if (request.method !== "GET" || new URL(request.url).search || !sameOrigin(request, origin, false)) {
        return new Response(null, { status: 403, headers });
      }
      if (evaluation && Date.now() >= evaluation.deadline) return new Response(null, { status: 503, headers });
      if (visitor(request)) return new Response(null, { status: 204, headers });
      const expiry = Math.floor(Date.now() / 1000) + lifetimeSeconds;
      const payload = `v1.${randomBytes(32).toString("base64url")}.${expiry}`;
      const cookie = `${cookieName}=${payload}.${mac("challenge", payload).toString("base64url")}; Path=${path}; Max-Age=${lifetimeSeconds}; HttpOnly; SameSite=Strict; Secure`;
      return new Response(null, { status: 204, headers: { ...headers, "Set-Cookie": cookie } });
    },

    authorize(request: Request): PublicAcquisition | null {
      const credential = evaluation ? request.headers.get("x-lapllace-assessment") : null;
      const reserved = credential !== null;
      if (evaluation && Date.now() >= evaluation.deadline) return null;
      if (reserved && (!evaluation?.credentialSha256 || !tokenPattern.test(credential) ||
          !timingSafeEqual(Buffer.from(digest(credential), "hex"), Buffer.from(evaluation.credentialSha256, "hex")))) return null;
      if (!(reserved ? reservedIds : publicIds).length) return null;
      const visit = visitor(request);
      return visit ? {
        visitorHash: digest(visit.payload), token: mac("lease", visit.payload).toString("base64url"),
        expiresAt: visit.expiresAt, maxAcquisitions, windowMs,
        ...(scope === "market" && configuration.marketPool && {
          marketPoolReceipt: mac("receipt", visit.payload).toString("base64url"),
        }),
        ...(evaluation && { evaluationDeadline: evaluation.deadline, partition: reserved ? "reserved" as const : "public" as const }),
      } : null;
    },
  };
}

export type G1Admission = ReturnType<typeof createG1Admission>;

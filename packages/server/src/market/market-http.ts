import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { versions } from "node:process";
import type { ApiError, Hash32 } from "@lapllace/contracts-api";
import { isDemoAction } from "@lapllace/contracts-api/validation";
import { isPolicyConfig } from "@lapllace/contracts-api/validation";
import type { MarketCursor } from "../../../chain/src/market-local.ts";
import { transactionHashPattern } from "../transfer/action-state.ts";
import { isRecoveryRequest, recoveryOriginMatches } from "../transfer/recovery-http.ts";
import type { createLocalMarketRuntime } from "./market-runtime.ts";
import { readAdmissionRequest } from "../session/g1-admission.ts";
import type { G1Admission } from "../session/g1-admission.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Market HTTP is server-only");

export const marketCookieName = "lapllace_market";
export const marketReceiptCookieName = "lapllace_market_receipt";
export const marketCookiePath = "/api";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const decimal = /^(0|[1-9][0-9]{0,19})$/;
const uint64 = (1n << 64n) - 1n;
const noStore = { "Cache-Control": "no-store" };
const id = /^[1-9][0-9]{0,77}$/;

type Runtime = ReturnType<typeof createLocalMarketRuntime>;
type Config = Readonly<{ runtime: Runtime; cursorKey: Uint8Array; recoveryOrigin?: string }>;
type Code = ApiError["code"];

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: noStore });
}

function error(status: number, action: string, code: Code, requestId: string = randomUUID(), details: ApiError["details"] = {}) {
  const messages: Partial<Record<Code, string>> = {
    INVALID_INPUT: "Requisição de mercado inválida.",
    NOT_AUTHORIZED: "O lease não autoriza a operação.",
    IDEMPOTENCY_CONFLICT: "A chave está vinculada a outra ação.",
    TX_STATUS_UNKNOWN: "A instância aguarda reconciliação.",
    SNAPSHOT_UNAVAILABLE: "Snapshot de mercado indisponível.",
    RPC_UNAVAILABLE: "Consulta de mercado indisponível.",
  };
  const body: ApiError = {
    action, code, requestId, details,
    message: messages[code] ?? "A ação foi negada no snapshot de mercado.",
    retryable: status === 429 || status === 503 || code === "TX_STATUS_UNKNOWN",
  };
  return json(body, status);
}

function cookies(request: Request) {
  return (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim());
}

export function hasMarketCapability(request: Request) {
  return cookies(request).some((part) => part.startsWith(marketCookieName + "="));
}

export async function isMarketAction(request: Request) {
  const input: unknown = await request.clone().json().catch(() => null);
  return isDemoAction(input) ? input.action !== "TRANSFER" : hasMarketCapability(request);
}

function capability(request: Request, name = marketCookieName) {
  const cookiesFound = cookies(request).filter((part) => part.startsWith(name + "="));
  const token = cookiesFound.length === 1 ? cookiesFound[0].slice(name.length + 1) : "";
  return tokenPattern.test(token) ? token : null;
}

export { capability as marketCapability, error as marketHttpError };

export function localMarketCookie(token: string, expiresAt: number, secure = false) {
  if (!tokenPattern.test(token) || !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
    throw new Error("Invalid fixture capability");
  }
  return `${marketCookieName}=${token}; Path=${marketCookiePath}; Expires=${new Date(expiresAt).toUTCString()}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}

export function createMarketSessionHttp(admission: G1Admission | undefined, acquire: Runtime["acquirePublic"]) {
  const action = "CREATE_MARKET_SESSION";
  const unavailable = () => error(503, action, "SNAPSHOT_UNAVAILABLE");
  return {
    get(request: Request) {
      return admission ? admission.challenge(request) : unavailable();
    },
    async post(request: Request) {
      if (!admission) return unavailable();
      if (!admission.acceptPost(request)) return error(403, action, "NOT_AUTHORIZED");
      const input = await readAdmissionRequest(request);
      if (!input || typeof input !== "object" || Object.keys(input).length !== 1 || !("role" in input) ||
          (input.role !== "seller" && input.role !== "buyer")) return error(400, action, "INVALID_INPUT");
      const role = input.role;
      const authorized = admission.authorize(request);
      const activeToken = capability(request);
      if (!authorized || !activeToken && hasMarketCapability(request)) return error(403, action, "NOT_AUTHORIZED");
      try {
        const ids = authorized.partition === "reserved" ? admission.reservedInstanceIds : admission.publicInstanceIds;
        const result = await acquire(ids[0], role, authorized, activeToken);
        if (result.kind === "forbidden") return error(403, action, "NOT_AUTHORIZED");
        if (result.kind === "consumed") return error(409, action, "NOT_AUTHORIZED");
        if (result.kind === "limited") return error(429, action, "SNAPSHOT_UNAVAILABLE");
        if (result.kind !== "granted") return unavailable();
        const headers = new Headers(noStore);
        headers.append("Set-Cookie", localMarketCookie(result.token, result.expiresAt, true));
        if (result.receipt) headers.append("Set-Cookie", localMarketCookie(result.receipt.token, result.receipt.expiresAt, true)
          .replace(marketCookieName + "=", marketReceiptCookieName + "="));
        return Response.json({ role, expiresAt: String(Math.floor(result.expiresAt / 1000)), source: "real" }, { status: 201, headers });
      } catch {
        return unavailable();
      }
    },
  };
}

function readCursor(encoded: string, sign: (encoded: string) => Buffer): MarketCursor | null {
  if (encoded.length > 260 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(encoded)) return null;
  const [payload, mac] = encoded.split(".");
  const signature = Buffer.from(mac, "base64url");
  if (!timingSafeEqual(signature, sign(payload))) return null;
  try {
    const decoded: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!Array.isArray(decoded) || decoded.length !== 5) return null;
    const [version, blockNumber, blockHash, nextBlock, logIndex] = decoded;
    if (version !== "1" || typeof blockNumber !== "string" || !decimal.test(blockNumber) || BigInt(blockNumber) > uint64 ||
        typeof nextBlock !== "string" || !decimal.test(nextBlock) || BigInt(nextBlock) > BigInt(blockNumber) ||
        typeof blockHash !== "string" || !transactionHashPattern.test(blockHash) ||
        typeof logIndex !== "number" || !Number.isSafeInteger(logIndex) || logIndex < 0) return null;
    return { blockNumber: BigInt(blockNumber), blockHash: blockHash as Hash32, position: { blockNumber: BigInt(nextBlock), logIndex } };
  } catch {
    return null;
  }
}

/** Only a trusted local composition can supply the verified runtime and cursor key. */
export function createMarketHttp(config?: Config) {
  const runtime = config?.runtime;
  const cursorKey = config && Buffer.from(config.cursorKey);
  if (cursorKey && cursorKey.length < 32) throw new Error("Market cursor key must contain at least 32 bytes");

  async function withCapability(
    request: Request, action: string,
    handle: (runtime: Runtime, token: string) => Response | Promise<Response>,
  ) {
    if (!runtime) return error(503, action, "SNAPSHOT_UNAVAILABLE");
    const token = capability(request);
    if (!token) return error(401, action, "NOT_AUTHORIZED");
    try {
      if (!runtime.authorize(token)) return error(401, action, "NOT_AUTHORIZED");
      return await handle(runtime, token);
    } catch {
      return error(503, action, "SNAPSHOT_UNAVAILABLE");
    }
  }

  async function withReceiptAccess(request: Request, action: string,
    handle: (runtime: Runtime, token: string, receiptOnly: boolean) => Response) {
    if (request.method !== "GET") return error(400, action, "INVALID_INPUT");
    if (!runtime) return error(503, action, "SNAPSHOT_UNAVAILABLE");
    const token = capability(request);
    const receipt = capability(request, marketReceiptCookieName);
    try {
      if (token && runtime.authorize(token)) return handle(runtime, token, false);
      if (receipt && runtime.authorizeReceipt(receipt)) return handle(runtime, receipt, true);
      return error(401, action, "NOT_AUTHORIZED");
    } catch {
      return error(503, action, "SNAPSHOT_UNAVAILABLE");
    }
  }

  return {
    async policyImpact(request: Request) {
      const action = "POLICY_IMPACT";
      return withCapability(request, action, async (runtime, token) => {
        if (new URL(request.url).search) return error(400, action, "INVALID_INPUT");
        const body: unknown = await request.json().catch(() => null);
        if (!body || typeof body !== "object" || Object.keys(body).length !== 2 ||
            !("candidateConfig" in body) || !isPolicyConfig(body.candidateConfig) ||
            !("cases" in body) || !Array.isArray(body.cases) || body.cases.length < 1 || body.cases.length > 12) {
          return error(400, action, "INVALID_INPUT");
        }
        const cases = new Map<string, { offerId: string; proposalId: string }>();
        for (const witness of body.cases) {
          if (!witness || typeof witness !== "object" || Object.keys(witness).length !== 2 ||
              ![witness.offerId, witness.proposalId].every((value) =>
                typeof value === "string" && id.test(value) && BigInt(value) < 1n << 256n)) return error(400, action, "INVALID_INPUT");
          const { offerId, proposalId } = witness;
          cases.set(offerId + ":" + proposalId, { offerId, proposalId });
        }
        const result = await runtime.policyImpact(token, body.candidateConfig, [...cases.values()]);
        if (!result.ok) return error(result.code === "NOT_AUTHORIZED" ? 401 : 503, action, result.code);
        const { origin, chainId, snapshot, policyRef, candidateHash, cases: witnesses, affectedOfferIds, reconsentOfferIds } = result;
        return json({ schemaVersion: "1", requestId: randomUUID(), origin, chainId, snapshot, policyRef, candidateHash,
          cases: witnesses, affectedOfferIds, reconsentOfferIds, humanReviewRequired: true });
      });
    },
    async getOffers(request: Request) {
      const action = "LIST_OFFERS";
      const query = Array.from(new URL(request.url).searchParams);
      if (query.length > 1 || (query.length === 1 && query[0][0] !== "cursor")) return error(400, action, "INVALID_INPUT");
      return withCapability(request, action, async (runtime, token) => {
        const sign = (payload: string) => createHmac("sha256", cursorKey!)
          .update(JSON.stringify(["market-offers", runtime.cursorScope, token, payload])).digest();
        const cursor = query.length ? readCursor(query[0][1], sign) : undefined;
        if (cursor === null) return error(400, action, "INVALID_INPUT");
        const result = await runtime.read(token, cursor);
        if (!result.ok) return result.code === "NOT_AUTHORIZED" ? error(401, action, result.code) : error(503, action, result.code);
        const { origin, chainId, snapshot, policyRef, offers, proposals, balances, history, next, session } = result;
        let nextCursor = null;
        if (next) {
          const encoded = Buffer.from(JSON.stringify(["1", snapshot.blockNumber, snapshot.blockHash, String(next.blockNumber), next.logIndex]))
            .toString("base64url");
          nextCursor = encoded + "." + sign(encoded).toString("base64url");
        }
        return json({ schemaVersion: "1", origin, chainId, snapshot, policyRef, offers, proposals, balances, history, nextCursor, session });
      });
    },

    async preflight(request: Request) {
      const input: unknown = await request.json().catch(() => null);
      if (new URL(request.url).search || !isDemoAction(input) || input.action === "TRANSFER") {
        return error(400, "PREFLIGHT", "INVALID_INPUT");
      }
      const { action } = input;
      return withCapability(request, action, async (runtime, token) => {
        const result = await runtime.preflight(token, input);
        if (!result.ok && !("origin" in result)) {
          if (result.code === "NOT_AUTHORIZED") return error(403, action, result.code);
          return error(result.code === "INVALID_INPUT" ? 400 : 503, action, result.code);
        }
        if (!result.ok && result.code === "SNAPSHOT_UNAVAILABLE") return error(503, action, result.code);
        return json({
          schemaVersion: "1", requestId: randomUUID(), action, origin: result.origin, chainId: result.chainId,
          snapshot: result.snapshot, policyRef: result.policyRef,
          administrativeResult: { allowed: result.ok, code: result.ok ? null : result.code },
        });
      });
    },

    async postAction(request: Request) {
      const recover = isRecoveryRequest(request);
      if ((recover || runtime?.chainId === "11155111") && !recoveryOriginMatches(request, config?.recoveryOrigin)) {
        return error(403, "DEMO_ACTION", "NOT_AUTHORIZED");
      }
      const input: unknown = await request.json().catch(() => null);
      const idempotencyKey = request.headers.get("Idempotency-Key");
      if (new URL(request.url).search || !isDemoAction(input) || input.action === "TRANSFER") {
        return error(400, "DEMO_ACTION", "INVALID_INPUT");
      }
      const { action } = input;
      if (!idempotencyKey?.trim() || idempotencyKey.length > 256) return error(400, action, "INVALID_INPUT");
      return withCapability(request, action, async (runtime, token) => {
        const result = await runtime.execute(token, idempotencyKey, input, recover);
        if (!result) return error(503, action, "SNAPSHOT_UNAVAILABLE");
        if (!result.ok) {
          const requestId = "requestId" in result ? result.requestId : undefined;
          if (result.code === "SNAPSHOT_UNAVAILABLE" || result.code === "RPC_UNAVAILABLE") {
            return error(503, action, result.code, requestId);
          }
          if ("origin" in result) return error(422, action, result.code, requestId, {
            origin: result.origin, chainId: result.chainId, blockNumber: result.snapshot.blockNumber,
            blockHash: result.snapshot.blockHash, manifestHash: result.snapshot.manifestHash,
            configHash: result.policyRef.configHash, activationEpoch: result.policyRef.activationEpoch,
            ...("contractError" in result && { contractError: result.contractError }),
          });
          if (result.code === "TX_STATUS_UNKNOWN" && requestId) {
            return error(202, action, result.code, requestId, { status: "UNKNOWN" });
          }
          const status = result.code === "NOT_AUTHORIZED" ? 403 : result.code === "INVALID_INPUT" ? 400 : 409;
          return error(status, action, result.code, requestId);
        }
        const { requestId, status, txHash } = result.action;
        if (status === "UNKNOWN") return error(202, action, "TX_STATUS_UNKNOWN", requestId, {
          status, ...(txHash ? { txHash } : {}),
        });
        return json({ requestId, status, ...(txHash ? { txHash } : {}) },
          status === "MINED_SUCCESS" || status === "MINED_REVERT" ? 200 : 202);
      });
    },

    async getAttempt(request: Request) {
      const key = request.headers.get("Idempotency-Key");
      if (!key?.trim() || key.length > 256 || new URL(request.url).search) return error(400, "TRANSACTION_STATUS", "INVALID_INPUT");
      return withReceiptAccess(request, "TRANSACTION_STATUS", (runtime, token, receiptOnly) => {
        const result = runtime.getAttempt(token, key, receiptOnly);
        return result ? json({ requestId: result.requestId, status: result.status,
          ...(result.txHash ? { txHash: result.txHash } : {}), receipt: result.receipt }) :
          error(404, "TRANSACTION_STATUS", "NOT_AUTHORIZED");
      });
    },

    async getTransaction(request: Request, txHash: string) {
      const action = "TRANSACTION_STATUS";
      if (new URL(request.url).search || !transactionHashPattern.test(txHash)) return error(400, action, "INVALID_INPUT");
      return withReceiptAccess(request, action, (runtime, token, receiptOnly) => {
        const result = runtime.getTransaction(token, txHash as Hash32, receiptOnly);
        return result ? json(result) : error(404, action, "NOT_AUTHORIZED");
      });
    },
  };
}

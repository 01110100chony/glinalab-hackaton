import type {
  ApiError,
  DemoAction,
  Hash32,
  OfferState,
  PolicyRefJson,
  ProposalState,
  SnapshotRefJson,
  UIntDec,
} from "@lapllace/contracts-api";
import { isValidHexHash, parseReceiptResponse, type ParsedReceiptResult } from "../integration/publicTransferClient.ts";
import { isCanonicalUintDec } from "../integration/atoms.ts";

export type MarketAction = Exclude<DemoAction, { action: "TRANSFER" }>;
export type MarketRole = "seller" | "buyer";

export const MARKET_ACTION_SCOPE = "market" as const;
export const MARKET_SCOPE_HEADER = "X-Lapllace-Action-Scope" as const;

export interface MarketTokenBalance {
  balanceAtoms: UIntDec;
  allowanceAtoms: UIntDec;
}

export interface MarketActorBalances {
  EURf: MarketTokenBalance;
  USDf: MarketTokenBalance;
}

export interface MarketOfferItem {
  id: UIntDec;
  state: OfferState;
  seller: string;
  baseAmountAtoms: UIntDec;
  expiresAt: UIntDec;
  referenceRateMicros: UIntDec | null;
  referenceObservedAt: UIntDec | null;
  offeredPolicyRef: PolicyRefJson | null;
  raw: Record<string, unknown>;
}

export interface MarketProposalTerms {
  grossQuoteAtoms: UIntDec;
  spreadAtoms: UIntDec;
  penaltyAtoms: UIntDec;
  sellerNetAtoms: UIntDec;
  totalBuyerAtoms: UIntDec;
  treasuryAtoms: UIntDec;
  termsHash: Hash32;
  economicWindowEnd: UIntDec | null;
}

export interface MarketProposalItem {
  id: UIntDec;
  offerId: UIntDec;
  state: ProposalState;
  buyer: string;
  bidRateMicros: UIntDec;
  expiresAt: UIntDec;
  terms: MarketProposalTerms;
  raw: Record<string, unknown>;
}

export interface MarketHistoryEvent {
  key: string;
  event: string;
  blockNumber: UIntDec;
  blockHash: string;
  txHash: string;
  logIndex: UIntDec;
  details: Record<string, unknown>;
}

export interface MarketBookSnapshot {
  origin: "eth_call";
  chainId: string;
  snapshot: SnapshotRefJson;
  policyRef: PolicyRefJson;
  offers: MarketOfferItem[];
  proposals: MarketProposalItem[];
  balances: {
    seller: MarketActorBalances;
    buyer: MarketActorBalances;
  };
  history: MarketHistoryEvent[];
  pagesLoaded: number;
  session?: MarketBookSession;
}

type MarketBookSession = {
  role: MarketRole;
  evaluationExpiresAt?: UIntDec;
  rehearsal?: { state: "open" | "closed"; offerExpiresAt?: UIntDec; proposalRequestedExpiresAt?: UIntDec };
};

export interface MarketPreflightResult {
  requestId: string;
  action: MarketAction["action"];
  origin: "eth_call";
  chainId: string;
  snapshot: SnapshotRefJson;
  policyRef: PolicyRefJson;
  allowed: boolean;
  code: ApiError["code"] | null;
}

export interface MarketAttemptRecord {
  idempotencyKey: string;
  scope?: "market";
  actionName: MarketAction["action"];
  actionPayload?: MarketAction;
  summary: string;
  txHash?: string;
  requestId?: string;
  lastStatus?: "CREATED" | "SIGNED" | "BROADCAST" | "MINED_SUCCESS" | "MINED_REVERT" | "UNKNOWN";
  recoverable?: boolean;
  status: "PENDING" | "UNKNOWN" | "MINED_SUCCESS" | "MINED_REVERT";
}

export interface MarketAdmissionSession {
  role: MarketRole;
  expiresAt: UIntDec;
  source: "real";
}

export type MarketAdmissionOutcome =
  | { ok: true; session: MarketAdmissionSession }
  | {
      ok: false;
      kind: "occupied" | "quota" | "expired" | "unavailable" | "ambiguous";
      status: number;
      message: string;
    };

export function parseMarketAdmissionResponse(raw: unknown): MarketAdmissionSession | null {
  if (!isRecord(raw)) return null;
  if (raw.source !== "real") return null;
  if (raw.role !== "seller" && raw.role !== "buyer") return null;
  const expiresAt = readUint(raw.expiresAt);
  if (!expiresAt) return null;
  return { role: raw.role, expiresAt, source: "real" };
}

export async function requestMarketChallenge(
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true } | { ok: false; status: number }> {
  try {
    const response = await fetcher("/api/market-sessions", { cache: "no-store" });
    if (response.ok) return { ok: true };
    return { ok: false, status: response.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function admitMarketRole(
  role: MarketRole,
  fetcher: typeof fetch = fetch,
  assessmentCode = "",
): Promise<MarketAdmissionOutcome> {
  try {
    const response = await fetcher("/api/market-sessions", {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        "X-Lapllace-Intent": "start-transaction",
        ...(assessmentCode && { "X-Lapllace-Assessment": assessmentCode }),
      },
      body: JSON.stringify({ role }),
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.status === 201) {
      const session = parseMarketAdmissionResponse(body);
      if (!session) {
        return {
          ok: false,
          kind: "unavailable",
          status: 502,
          message: "Resposta de sessão de mercado fora do contrato v1.",
        };
      }
      return { ok: true, session };
    }
    if (response.status === 409) {
      return {
        ok: false,
        kind: "occupied",
        status: 409,
        message: `O papel ${role === "seller" ? "Vendedor" : "Comprador"} já está ocupado nesta janela. Entre pelo papel complementar ou tente em outra sessão.`,
      };
    }
    if (response.status === 429) {
      return {
        ok: false,
        kind: "quota",
        status: 429,
        message: "Quota de admissões atingida nesta janela. Aguarde a liberação de vagas.",
      };
    }
    if (response.status === 403 || response.status === 401) {
      return {
        ok: false,
        kind: "expired",
        status: response.status,
        message: assessmentCode
          ? "Confira o código de acesso da banca e tente novamente."
          : "Desafio expirado ou origem não autorizada. Solicite uma nova entrada para o papel.",
      };
    }
    return {
      ok: false,
      kind: "unavailable",
      status: response.status,
      message: "Capacidade esgotada ou mercado indisponível no momento.",
    };
  } catch {
    return {
      ok: false,
      kind: "ambiguous",
      status: 0,
      message: "Resposta da admissão interrompida. Retome o mesmo papel com o desafio preservado.",
    };
  }
}

export const MARKET_ATTEMPT_KEY = "lapllace-u11-market-attempt-v1";
const MAX_CURSOR_PAGES = 40;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readUint(value: unknown): UIntDec | null {
  if (typeof value === "string" && isCanonicalUintDec(value)) return value;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return String(value);
  return null;
}

function parseTokenBalance(value: unknown): MarketTokenBalance | null {
  if (!isRecord(value)) return null;
  const balanceAtoms = readUint(value.balanceAtoms);
  const allowanceAtoms = readUint(value.allowanceAtoms);
  if (!balanceAtoms || !allowanceAtoms) return null;
  return { balanceAtoms, allowanceAtoms };
}

function parseActorBalances(value: unknown): MarketActorBalances | null {
  if (!isRecord(value)) return null;
  const eur = parseTokenBalance(value.EURf);
  const usd = parseTokenBalance(value.USDf);
  if (!eur || !usd) return null;
  return { EURf: eur, USDf: usd };
}

function parsePolicyRef(value: unknown): PolicyRefJson | null {
  if (!isRecord(value)) return null;
  const activationEpoch = readUint(value.activationEpoch);
  if (!isValidHexHash(value.configHash) || !activationEpoch) return null;
  return { configHash: value.configHash as Hash32, activationEpoch };
}

function parseSnapshotRef(value: unknown): SnapshotRefJson | null {
  if (!isRecord(value)) return null;
  const blockNumber = readUint(value.blockNumber);
  const blockTimestamp = readUint(value.blockTimestamp) ?? "0";
  if (!blockNumber || !isValidHexHash(value.blockHash) || !isValidHexHash(value.manifestHash)) {
    return null;
  }
  return {
    blockNumber,
    blockHash: value.blockHash as Hash32,
    blockTimestamp,
    manifestHash: value.manifestHash as Hash32,
  };
}

function parseOfferItem(raw: unknown): MarketOfferItem | null {
  if (!isRecord(raw) || !isRecord(raw.data)) return null;
  const id = readUint(raw.id);
  const state = raw.state;
  const data = raw.data;
  const baseAmountAtoms = readUint(data.baseAmountAtoms ?? data.baseAmount);
  const expiresAt = readUint(data.expiresAt);
  const seller = typeof data.seller === "string" ? data.seller : "";
  if (
    !id ||
    !baseAmountAtoms ||
    !expiresAt ||
    !seller ||
    !["OPEN", "SETTLED", "CANCELLED", "EXPIRED"].includes(String(state))
  ) {
    return null;
  }
  const refQuote = isRecord(data.referenceQuote) ? data.referenceQuote : null;
  return {
    id,
    state: state as OfferState,
    seller,
    baseAmountAtoms,
    expiresAt,
    referenceRateMicros: refQuote ? readUint(refQuote.rateMicros) : null,
    referenceObservedAt: refQuote ? readUint(refQuote.observedAt) : null,
    offeredPolicyRef: parsePolicyRef(data.offeredPolicyRef),
    raw,
  };
}

function parseProposalItem(raw: unknown): MarketProposalItem | null {
  if (!isRecord(raw) || !isRecord(raw.data)) return null;
  const id = readUint(raw.id);
  const offerId = readUint(raw.offerId);
  const state = raw.state;
  const data = raw.data;
  if (!isRecord(data.terms)) return null;
  const terms = data.terms;

  const bidRateMicros = readUint(data.bidRateMicros);
  const expiresAt = readUint(data.expiresAt);
  const buyer = typeof data.buyer === "string" ? data.buyer : "";

  const grossQuoteAtoms = readUint(terms.grossQuoteAtoms);
  const spreadAtoms = readUint(terms.spreadAtoms);
  const penaltyAtoms = readUint(terms.penaltyAtoms);
  const sellerNetAtoms = readUint(terms.sellerNetAtoms);
  const totalBuyerAtoms = readUint(terms.totalBuyerAtoms ?? terms.buyerTotalAtoms);
  const termsHash = terms.termsHash;

  if (
    !id ||
    !offerId ||
    !bidRateMicros ||
    !expiresAt ||
    !buyer ||
    !grossQuoteAtoms ||
    !spreadAtoms ||
    !penaltyAtoms ||
    !sellerNetAtoms ||
    !totalBuyerAtoms ||
    !isValidHexHash(termsHash) ||
    ![
      "LIVE",
      "WITHDRAWN",
      "REJECTED",
      "SETTLED",
      "EXPIRED",
      "STALE_POLICY",
      "INVALIDATED_BY_OFFER_STATE",
    ].includes(String(state))
  ) {
    return null;
  }

  const treasuryAtoms =
    readUint(terms.treasuryAtoms) ?? (BigInt(spreadAtoms) + BigInt(penaltyAtoms)).toString();

  return {
    id,
    offerId,
    state: state as ProposalState,
    buyer,
    bidRateMicros,
    expiresAt,
    terms: {
      grossQuoteAtoms,
      spreadAtoms,
      penaltyAtoms,
      sellerNetAtoms,
      totalBuyerAtoms,
      treasuryAtoms,
      termsHash: termsHash as Hash32,
      economicWindowEnd: readUint(terms.economicWindowEnd),
    },
    raw,
  };
}

function parseHistoryEvent(raw: unknown): MarketHistoryEvent | null {
  if (!isRecord(raw)) return null;
  const blockNumber = readUint(raw.blockNumber);
  const logIndex = readUint(raw.logIndex);
  if (
    typeof raw.event !== "string" ||
    !blockNumber ||
    !logIndex ||
    !isValidHexHash(raw.blockHash) ||
    !isValidHexHash(raw.txHash)
  ) {
    return null;
  }
  return {
    key: `${blockNumber}:${logIndex}`,
    event: raw.event,
    blockNumber,
    blockHash: raw.blockHash,
    txHash: raw.txHash,
    logIndex,
    details: isRecord(raw.details) ? raw.details : {},
  };
}

export interface ParsedOffersPage {
  origin: "eth_call";
  chainId: string;
  snapshot: SnapshotRefJson;
  policyRef: PolicyRefJson;
  offers: MarketOfferItem[];
  proposals: MarketProposalItem[];
  balances: { seller: MarketActorBalances; buyer: MarketActorBalances };
  history: MarketHistoryEvent[];
  nextCursor: string | null;
  session?: MarketBookSession;
}

function parseBookSession(raw: unknown): MarketBookSession | null {
  if (!isRecord(raw) || (raw.role !== "seller" && raw.role !== "buyer")) return null;
  const { role, rehearsal, evaluationExpiresAt } = raw;
  if (evaluationExpiresAt !== undefined) {
    if (rehearsal !== undefined || typeof evaluationExpiresAt !== "string" || !isCanonicalUintDec(evaluationExpiresAt)) return null;
    return { role, evaluationExpiresAt };
  }
  if (rehearsal === undefined) return { role };
  if (!isRecord(rehearsal) || (rehearsal.state !== "open" && rehearsal.state !== "closed")) return null;
  const { state, offerExpiresAt, proposalRequestedExpiresAt } = rehearsal;
  if (offerExpiresAt !== undefined &&
      (role !== "seller" || state !== "open" || typeof offerExpiresAt !== "string" || !isCanonicalUintDec(offerExpiresAt))) return null;
  if (proposalRequestedExpiresAt !== undefined &&
      (role !== "buyer" || state !== "open" || typeof proposalRequestedExpiresAt !== "string" || !isCanonicalUintDec(proposalRequestedExpiresAt))) return null;
  return {
    role,
    rehearsal: {
      state,
      ...(offerExpiresAt === undefined ? {} : { offerExpiresAt }),
      ...(proposalRequestedExpiresAt === undefined ? {} : { proposalRequestedExpiresAt }),
    },
  };
}

export function parseOffersPage(raw: unknown): ParsedOffersPage | null {
  if (!isRecord(raw) || raw.origin !== "eth_call" || typeof raw.chainId !== "string") {
    return null;
  }
  const snapshot = parseSnapshotRef(raw.snapshot);
  const policyRef = parsePolicyRef(raw.policyRef);
  if (!snapshot || !policyRef || !isRecord(raw.balances)) return null;
  const seller = parseActorBalances(raw.balances.seller);
  const buyer = parseActorBalances(raw.balances.buyer);
  if (!seller || !buyer) return null;

  if (!Array.isArray(raw.offers) || !Array.isArray(raw.proposals) || !Array.isArray(raw.history)) {
    return null;
  }

  const offers: MarketOfferItem[] = [];
  for (const item of raw.offers) {
    const parsed = parseOfferItem(item);
    if (!parsed) return null;
    offers.push(parsed);
  }

  const proposals: MarketProposalItem[] = [];
  for (const item of raw.proposals) {
    const parsed = parseProposalItem(item);
    if (!parsed) return null;
    proposals.push(parsed);
  }

  const history: MarketHistoryEvent[] = [];
  for (const item of raw.history) {
    const parsed = parseHistoryEvent(item);
    if (!parsed) return null;
    history.push(parsed);
  }

  const nextCursor = raw.nextCursor ?? null;
  if (nextCursor !== null && (typeof nextCursor !== "string" || !nextCursor.length)) return null;
  const session = raw.session === undefined ? undefined : parseBookSession(raw.session);
  if (session === null) return null;

  return {
    origin: "eth_call",
    chainId: raw.chainId,
    snapshot,
    policyRef,
    offers,
    proposals,
    balances: { seller, buyer },
    history,
    nextCursor,
    session,
  };
}

/**
 * Merges paginated `/api/offers` pages from the same snapshot,
 * deduplicating offers by id, proposals by offerId:id, and history by blockNumber:logIndex.
 */
export function mergeOffersPages(pages: ReadonlyArray<ParsedOffersPage>): MarketBookSnapshot | null {
  if (pages.length === 0) return null;
  const first = pages[0];

  const offerMap = new Map<string, MarketOfferItem>();
  const proposalMap = new Map<string, MarketProposalItem>();
  const historyMap = new Map<string, MarketHistoryEvent>();

  for (const page of pages) {
    if (
      page.snapshot.blockNumber !== first.snapshot.blockNumber ||
      page.snapshot.blockHash.toLowerCase() !== first.snapshot.blockHash.toLowerCase() ||
      page.snapshot.manifestHash.toLowerCase() !== first.snapshot.manifestHash.toLowerCase() ||
      page.chainId !== first.chainId ||
      JSON.stringify(page.session) !== JSON.stringify(first.session)
    ) {
      return null;
    }
    for (const offer of page.offers) {
      offerMap.set(offer.id, offer);
    }
    for (const proposal of page.proposals) {
      proposalMap.set(`${proposal.offerId}:${proposal.id}`, proposal);
    }
    for (const item of page.history) {
      historyMap.set(item.key, item);
    }
  }

  const offers = Array.from(offerMap.values()).sort((a, b) => Number(BigInt(b.id) - BigInt(a.id)));
  const proposals = Array.from(proposalMap.values()).sort((a, b) =>
    Number(BigInt(b.id) - BigInt(a.id)),
  );
  const history = Array.from(historyMap.values()).sort((a, b) => {
    const blockDiff = BigInt(b.blockNumber) - BigInt(a.blockNumber);
    if (blockDiff !== 0n) return blockDiff > 0n ? 1 : -1;
    return Number(BigInt(b.logIndex) - BigInt(a.logIndex));
  });

  const last = pages[pages.length - 1];
  return {
    origin: "eth_call",
    chainId: first.chainId,
    snapshot: first.snapshot,
    policyRef: first.policyRef,
    offers,
    proposals,
    balances: last.balances,
    history,
    pagesLoaded: pages.length,
    session: first.session,
  };
}

export type FetchMarketBookResult =
  | { ok: true; book: MarketBookSnapshot }
  | { ok: false; status: number; code: string; message: string };

export async function fetchFullMarketBook(
  fetcher: typeof fetch = fetch,
  { signal, onFirstPage }: {
    signal?: AbortSignal;
    onFirstPage?: (session: MarketBookSnapshot["session"]) => void;
  } = {},
): Promise<FetchMarketBookResult> {
  const deadline = AbortSignal.timeout(25_000);
  const bounded = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const pages: ParsedOffersPage[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | null = null;
  let complete = false;

  for (let step = 0; step < MAX_CURSOR_PAGES; step += 1) {
    const url = cursor ? `/api/offers?cursor=${encodeURIComponent(cursor)}` : "/api/offers";
    const request: RequestInit = { cache: "no-store", signal: bounded };
    let response = await fetcher(url, request);
    if (step === 0 && response.status === 503) {
      await response.body?.cancel().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 250));
      bounded.throwIfAborted();
      response = await fetcher(url, request);
    }
    if (!response.ok) {
      let code = response.status === 401 ? "NOT_AUTHORIZED" : "SNAPSHOT_UNAVAILABLE";
      let message =
        response.status === 401
          ? "Sessão de mercado não autorizada neste navegador."
          : "Snapshot de mercado indisponível no momento.";
      try {
        const errBody: unknown = await response.json();
        if (isRecord(errBody)) {
          if (typeof errBody.code === "string") code = errBody.code;
          if (typeof errBody.message === "string") message = errBody.message;
        }
      } catch {
        // Ignore parse failure
      }
      return { ok: false, status: response.status, code, message };
    }

    const body: unknown = await response.json().catch(() => null);
    bounded.throwIfAborted();
    const parsed = parseOffersPage(body);
    if (!parsed) {
      return {
        ok: false,
        status: 502,
        code: "SNAPSHOT_UNAVAILABLE",
        message: "Resposta de /api/offers fora do contrato esperado.",
      };
    }

    pages.push(parsed);
    signal?.throwIfAborted();
    if (step === 0) onFirstPage?.(parsed.session);
    if (!parsed.nextCursor) {
      complete = true;
      break;
    }
    if (seenCursors.has(parsed.nextCursor)) break;
    seenCursors.add(parsed.nextCursor);
    cursor = parsed.nextCursor;
  }

  if (!complete) {
    return {
      ok: false,
      status: 502,
      code: "SNAPSHOT_UNAVAILABLE",
      message: "Livro incompleto. A consulta não alcançou a última página.",
    };
  }

  const merged = mergeOffersPages(pages);
  if (!merged) {
    return {
      ok: false,
      status: 502,
      code: "SNAPSHOT_UNAVAILABLE",
      message: "Snapshot inconsistente entre páginas de /api/offers.",
    };
  }
  return { ok: true, book: merged };
}

export type PreflightMarketResult =
  | { ok: true; result: MarketPreflightResult }
  | { ok: false; status: number; code: string; message: string };

export async function preflightMarketAction(
  action: MarketAction,
  fetcher: typeof fetch = fetch,
): Promise<PreflightMarketResult> {
  const response = await fetcher("/api/preflight", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok || !isRecord(body)) {
    const code = isRecord(body) && typeof body.code === "string" ? body.code : "RPC_UNAVAILABLE";
    const message =
      isRecord(body) && typeof body.message === "string"
        ? body.message
        : "Não foi possível consultar esta ação de mercado.";
    return { ok: false, status: response.status, code, message };
  }

  const snapshot = parseSnapshotRef(body.snapshot);
  const policyRef = parsePolicyRef(body.policyRef);
  const admin = isRecord(body.administrativeResult) ? body.administrativeResult : null;
  if (
    body.origin !== "eth_call" ||
    typeof body.requestId !== "string" ||
    typeof body.chainId !== "string" ||
    !snapshot ||
    !policyRef ||
    !admin ||
    typeof admin.allowed !== "boolean"
  ) {
    return {
      ok: false,
      status: 502,
      code: "RPC_UNAVAILABLE",
      message: "Resposta de preflight de mercado fora do contrato.",
    };
  }

  return {
    ok: true,
    result: {
      requestId: body.requestId,
      action: action.action,
      origin: "eth_call",
      chainId: body.chainId,
      snapshot,
      policyRef,
      allowed: admin.allowed,
      code: typeof admin.code === "string" ? (admin.code as ApiError["code"]) : null,
    },
  };
}

export type SubmitMarketResult =
  | { ok: true; status: "MINED_SUCCESS" | "MINED_REVERT" | "PENDING" | "UNKNOWN"; txHash: string | null; requestId: string | null }
  | { ok: false; status: number; code: string; message: string; preserveAttempt: boolean };

export async function submitMarketAction(
  action: MarketAction,
  idempotencyKey: string,
  fetcher: typeof fetch = fetch,
  recover = false,
): Promise<SubmitMarketResult> {
  const response = await fetcher("/api/demo-actions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
      ...(recover ? { "X-Lapllace-Intent": "recover-action" } : {}),
    },
    body: JSON.stringify(action),
  });
  const body: unknown = await response.json().catch(() => null);

  if (response.status === 422) {
    const code = isRecord(body) && typeof body.code === "string" ? body.code : "INVALID_INPUT";
    const message =
      isRecord(body) && typeof body.message === "string"
        ? body.message
        : "Ação negada na revalidação antes do envio.";
    return { ok: false, status: 422, code, message, preserveAttempt: false };
  }

  if (response.status === 409 && isRecord(body) && body.code === "TX_STATUS_UNKNOWN") {
    return {
      ok: false, status: 409, code: "TX_STATUS_UNKNOWN", preserveAttempt: false,
      message: "Outra operação do mercado aguarda reconciliação. A ação atual não foi reservada.",
    };
  }

  if (response.status === 202) {
    const details = isRecord(body) && isRecord(body.details) ? body.details : null;
    const txHash =
      (isRecord(body) && isValidHexHash(body.txHash) ? body.txHash : null) ??
      (details && isValidHexHash(details.txHash) ? details.txHash : null);
    const requestId = isRecord(body) && typeof body.requestId === "string" ? body.requestId : null;
    const state =
      isRecord(body) && (body.code === "TX_STATUS_UNKNOWN" || body.status === "UNKNOWN")
        ? "UNKNOWN"
        : "PENDING";
    return { ok: true, status: state, txHash, requestId };
  }

  if (response.ok && isRecord(body)) {
    const txHash = isValidHexHash(body.txHash) ? body.txHash : null;
    const requestId = typeof body.requestId === "string" ? body.requestId : null;
    if (body.status === "MINED_SUCCESS") {
      return { ok: true, status: "MINED_SUCCESS", txHash, requestId };
    }
    if (body.status === "MINED_REVERT") {
      return { ok: true, status: "MINED_REVERT", txHash, requestId };
    }
    return { ok: true, status: "PENDING", txHash, requestId };
  }

  const code = isRecord(body) && typeof body.code === "string" ? body.code : "RPC_UNAVAILABLE";
  const message =
    isRecord(body) && typeof body.message === "string"
      ? body.message
      : "Não foi possível confirmar o envio da ação de mercado.";
  return {
    ok: false,
    status: response.status,
    code,
    message,
    preserveAttempt: response.status >= 500 || response.status === 409,
  };
}

export async function reconcileMarketTransaction(
  txHash: string,
  fetcher: typeof fetch = fetch,
): Promise<ParsedReceiptResult | { state: "http-error"; status: number }> {
  const response = await fetcher(`/api/transactions/${txHash}`, {
    cache: "no-store",
    headers: { [MARKET_SCOPE_HEADER]: MARKET_ACTION_SCOPE },
  });
  if (!response.ok) {
    return { state: "http-error", status: response.status };
  }
  const body: unknown = await response.json().catch(() => null);
  return parseReceiptResponse(body, txHash);
}

export type ReconcileMarketAttemptResult =
  | ParsedReceiptResult
  | { state: "not-found"; status: 404 }
  | { state: "http-error"; status: number };

export async function reconcileMarketAttempt(
  idempotencyKey: string,
  fetcher: typeof fetch = fetch,
): Promise<ReconcileMarketAttemptResult> {
  const response = await fetcher("/api/demo-actions", {
    cache: "no-store",
    headers: {
      "Idempotency-Key": idempotencyKey,
      [MARKET_SCOPE_HEADER]: MARKET_ACTION_SCOPE,
    },
  });
  if (response.status === 404) {
    return { state: "not-found", status: 404 };
  }
  if (!response.ok) {
    return { state: "http-error", status: response.status };
  }
  const body: unknown = await response.json().catch(() => null);
  return parseReceiptResponse(body, null);
}

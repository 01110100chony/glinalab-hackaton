"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AssessmentAccess } from "../integration/AssessmentAccess";
import type { Hash32, OfferState, ProposalState } from "@lapllace/contracts-api";
import {
  projectSettlementEvidence,
  projectTransactionEvidence,
} from "@lapllace/contracts-api/execution-evidence";
import {
  ExecutionInspectorDrawer,
  type ExecutionInspectorData,
} from "../inspector/ExecutionInspectorDrawer";
import {
  abbreviateHex,
  formatAtomsParts,
  formatBrasiliaTimestamp,
  parseDecimalToAtoms,
} from "../integration/atoms";
import { getErrorCatalogEntry } from "../integration/errorCatalog";
import { SEPOLIA_EXPLORER_TX_BASE } from "../integration/publicTransferClient";
import { ConfirmTransferDialog } from "../transfer/ConfirmTransferDialog";
import { EvidenceDrawer, type EvidenceViewModel } from "../transfer/EvidenceDrawer";
import { RuleVerdict, type VerdictKind } from "../transfer/RuleVerdict";
import { FileSearchIcon, RotateCcwIcon } from "../ui/Icons";
import { SettlementVisualizer } from "./SettlementVisualizer";
import {
  admitMarketRole,
  fetchFullMarketBook,
  MARKET_ACTION_SCOPE,
  MARKET_ATTEMPT_KEY,
  preflightMarketAction,
  reconcileMarketAttempt,
  reconcileMarketTransaction,
  requestMarketChallenge,
  submitMarketAction,
  type MarketAction,
  type MarketAdmissionSession,
  type MarketAttemptRecord,
  type MarketBookSnapshot,
  type MarketOfferItem,
  type MarketPreflightResult,
  type MarketProposalItem,
  type MarketRole,
} from "./MarketGateway";
import styles from "./MarketWorkspace.module.css";

interface MarketWorkspaceProps {
  onBackToTransfer?: () => void;
}

type OfferFilter = "all" | "OPEN" | "SETTLED" | "closed";

interface PendingReview {
  action: MarketAction;
  summary: string;
  asset: "EURf" | "USDf";
  amountAtoms: string;
  senderDisplay: string;
  recipientDisplay: string;
  preflight: MarketPreflightResult;
  extraRows?: ReadonlyArray<{ label: string; value: string }>;
  technicalDetail?: string;
}

interface AdmissionBannerState {
  kind: "idle" | "occupied" | "quota" | "expired" | "unavailable" | "ambiguous";
  role?: MarketRole;
  message: string;
  challengeReady: boolean;
}

const initialAdmissionState: AdmissionBannerState = {
  kind: "idle",
  message: "A abertura desta tela não consome vaga. Entre em um dos papéis apenas quando desejar operar.",
  challengeReady: false,
};

const admissionLabels: Record<AdmissionBannerState["kind"], string> = {
  idle: "Escolha um papel",
  occupied: "Papel ocupado nesta janela",
  quota: "Quota atingida",
  expired: "Sessão ou desafio expirado",
  unavailable: "Admissão indisponível",
  ambiguous: "Admissão interrompida",
};

const OFFER_STATE_LABELS: Record<OfferState, string> = {
  OPEN: "Aberta",
  SETTLED: "Liquidada",
  CANCELLED: "Cancelada",
  EXPIRED: "Expirada",
};

const PROPOSAL_STATE_LABELS: Record<ProposalState, string> = {
  LIVE: "Ativa",
  WITHDRAWN: "Retirada",
  REJECTED: "Recusada",
  SETTLED: "Liquidada",
  EXPIRED: "Expirada",
  STALE_POLICY: "Política alterada",
  INVALIDATED_BY_OFFER_STATE: "Invalidada pela oferta",
};

function readMarketAttemptRaw(): string | null {
  try {
    return window.sessionStorage.getItem(MARKET_ATTEMPT_KEY) ?? "";
  } catch {
    return null;
  }
}

function subscribeMarketAttempt(notify: () => void) {
  window.addEventListener("lapllace-market-attempt", notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener("lapllace-market-attempt", notify);
    window.removeEventListener("storage", notify);
  };
}

function parseSavedMarketAttempt(raw: string | null): MarketAttemptRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as MarketAttemptRecord;
    if (typeof parsed?.idempotencyKey === "string" && typeof parsed?.actionName === "string") {
      return {
        ...parsed,
        scope: MARKET_ACTION_SCOPE,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeSavedMarketAttempt(record: MarketAttemptRecord | null): void {
  try {
    if (record) {
      window.sessionStorage.setItem(
        MARKET_ATTEMPT_KEY,
        JSON.stringify({ ...record, scope: MARKET_ACTION_SCOPE }),
      );
    } else {
      window.sessionStorage.removeItem(MARKET_ATTEMPT_KEY);
    }
    window.dispatchEvent(new Event("lapllace-market-attempt"));
  } catch {
    // Ignore storage failure
  }
}

function buildProposalEvidence(
  offer: MarketOfferItem,
  proposal: MarketProposalItem,
  book: MarketBookSnapshot,
): EvidenceViewModel {
  return {
    kicker: "Memória de preço verificável",
    title: `Proposta #${proposal.id} na oferta #${offer.id}.`,
    outcomeLabel: `${PROPOSAL_STATE_LABELS[proposal.state]} · oferta ${OFFER_STATE_LABELS[offer.state].toLowerCase()}`,
    outcomeTone:
      proposal.state === "SETTLED" || proposal.state === "LIVE"
        ? "ok"
        : proposal.state === "STALE_POLICY"
          ? "danger"
          : "warn",
    asset: "USDf",
    amountAtoms: proposal.terms.totalBuyerAtoms,
    senderDisplay: `Comprador ${abbreviateHex(proposal.buyer, 6, 4)}`,
    recipientDisplay: `Vendedor ${abbreviateHex(offer.seller, 6, 4)} (${formatAtomsParts(offer.baseAmountAtoms).compact} EURf)`,
    timestampDisplay: `Bloco ${book.snapshot.blockNumber}`,
    sourceLabel: "Livro on-chain (eth_call)",
    networkLabel: book.chainId === "31337" ? "Anvil local (31337)" : `Sepolia (${book.chainId})`,
    note: "Aceite e liquidação ocorrem na mesma transação atômica. Penalidade comercial nunca antecipa carência regulatória.",
    technicalFields: [
      { label: "termsHash", value: proposal.terms.termsHash },
      { label: "Quantidade EURf (atoms)", value: offer.baseAmountAtoms },
      { label: "Cotação proposta (micros)", value: proposal.bidRateMicros },
      { label: "Pagamento bruto (atoms)", value: proposal.terms.grossQuoteAtoms },
      { label: "Spread (atoms)", value: proposal.terms.spreadAtoms },
      { label: "Penalidade comercial (atoms)", value: proposal.terms.penaltyAtoms },
      { label: "Recebimento líquido (atoms)", value: proposal.terms.sellerNetAtoms },
      { label: "Receita fictícia da estrutura (atoms)", value: proposal.terms.treasuryAtoms },
      ...(proposal.terms.economicWindowEnd
        ? [{ label: "Fim da janela econômica", value: proposal.terms.economicWindowEnd }]
        : []),
      { label: "Política (configHash)", value: book.policyRef.configHash },
      { label: "Versão da política (epoch)", value: book.policyRef.activationEpoch },
    ],
    rawPayload: {
      offer: offer.raw,
      proposal: proposal.raw,
      snapshot: book.snapshot,
    },
  };
}

export function MarketWorkspace({ onBackToTransfer }: MarketWorkspaceProps) {
  const [selectedRole, setRole] = useState<MarketRole>("seller");
  const [admittedSession, setAdmittedSession] = useState<MarketAdmissionSession | null>(null);
  const [admissionState, setAdmissionState] = useState(initialAdmissionState);
  const [assessmentCode, setAssessmentCode] = useState("");

  const [book, setBook] = useState<MarketBookSnapshot | null>(null);
  const [readingSession, setReadingSession] = useState<MarketBookSnapshot["session"]>();
  const authorizedRole = book?.session?.role ?? readingSession?.role ?? admittedSession?.role;
  const role = authorizedRole ?? selectedRole;
  const rehearsal = book?.session?.rehearsal;
  const evaluationExpiry = book?.session?.evaluationExpiresAt;
  const evaluationAllowance = role === "buyer" ? "32,34" : "30,00";
  const [unavailable, setUnavailable] = useState<{ code: string; message: string } | null>(null);
  const marketUnavailable = unavailable?.code === "SNAPSHOT_UNAVAILABLE";
  const admissionUnavailable = marketUnavailable || admissionState.kind === "unavailable";
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);

  const [offerFilter, setOfferFilter] = useState<OfferFilter>("all");
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);
  const [newOfferAmount, setNewOfferAmount] = useState<string>("50,00");
  const [newOfferHours, setNewOfferHours] = useState<string>("24");
  const [bidRateInput, setBidRateInput] = useState<string>("1,085000");
  const [allowanceInput, setAllowanceInput] = useState<string>("100,00");
  const [formError, setFormError] = useState<string | null>(null);

  const [verdictKind, setVerdictKind] = useState<VerdictKind>("idle");
  const [verdictTitle, setVerdictTitle] = useState<string>("Livro pronto para consulta.");
  const [verdictDesc, setVerdictDesc] = useState<string>(
    "Toda ação de mercado passa por verificação em leitura antes da confirmação explícita.",
  );
  const [verdictMeta, setVerdictMeta] = useState<string | undefined>(undefined);
  const [pendingReview, setPendingReview] = useState<PendingReview | null>(null);
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceViewModel | null>(null);
  const [inspectorData, setInspectorData] = useState<ExecutionInspectorData | null>(null);

  const attemptRaw = useSyncExternalStore(subscribeMarketAttempt, readMarketAttemptRaw, () => null);
  const attempt = useMemo(() => parseSavedMarketAttempt(attemptRaw), [attemptRaw]);

  const lockRef = useRef<boolean>(false);

  const loadBook = useCallback(async () => {
    setLoading(true);
    setUnavailable(null);
    setReadingSession(undefined);
    setAdmissionState((current) => current.kind === "unavailable" ? initialAdmissionState : current);
    try {
      const result = await fetchFullMarketBook(fetch, { onFirstPage: setReadingSession });
      if (!result.ok) {
        setBook(null);
        setUnavailable({ code: result.code, message: result.message });
      } else {
        setBook(result.book);
        setSelectedOfferId((prev) => {
          if (prev && result.book.offers.some((o) => o.id === prev)) return prev;
          return result.book.offers[0]?.id ?? null;
        });
      }
    } catch {
      setBook(null);
      setUnavailable({
        code: "SNAPSHOT_UNAVAILABLE",
        message: "Não foi possível consultar o livro de ofertas neste ambiente.",
      });
    } finally {
      setReadingSession(undefined);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void fetchFullMarketBook(fetch, { signal, onFirstPage: setReadingSession })
      .then((result) => {
        if (signal.aborted) return;
        if (!result.ok) {
          setBook(null);
          setUnavailable({ code: result.code, message: result.message });
        } else {
          setBook(result.book);
          setSelectedOfferId((prev) => {
            if (prev && result.book.offers.some((o) => o.id === prev)) return prev;
            return result.book.offers[0]?.id ?? null;
          });
        }
      })
      .catch(() => {
        if (signal.aborted) return;
        setBook(null);
        setUnavailable({
          code: "SNAPSHOT_UNAVAILABLE",
          message: "Não foi possível consultar o livro de ofertas neste ambiente.",
        });
      })
      .finally(() => {
        if (!signal.aborted) {
          setReadingSession(undefined);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, []);

  async function handleStartAdmission(targetRole: MarketRole, skipChallenge = false) {
    if (lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    try {
      let hasChallenge = skipChallenge && admissionState.challengeReady;
      if (!hasChallenge) {
        const challenge = await requestMarketChallenge();
        if (!challenge.ok) {
          setAdmissionState({
            kind: "unavailable",
            role: targetRole,
            message:
              challenge.status === 503
                ? "Admissão indisponível ou ambiente de mercado não configurado."
                : "Não foi possível obter desafio de entrada para este papel.",
            challengeReady: false,
          });
          return;
        }
        hasChallenge = true;
      }

      const outcome = await admitMarketRole(targetRole, fetch, assessmentCode.trim());
      if (!outcome.ok) {
        setAdmissionState({
          kind: outcome.kind,
          role: targetRole,
          message: outcome.message,
          challengeReady: outcome.kind === "ambiguous" ? hasChallenge : false,
        });
        return;
      }

      setAssessmentCode("");
      setAdmittedSession(outcome.session);
      setRole(outcome.session.role);
      setAdmissionState({
        kind: "idle",
        message: "Papel admitido na janela ativa.",
        challengeReady: false,
      });
      await loadBook();
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  const filteredOffers = useMemo(() => {
    if (!book) return [];
    if (offerFilter === "all") return book.offers;
    if (offerFilter === "closed") {
      return book.offers.filter((o) => o.state === "CANCELLED" || o.state === "EXPIRED");
    }
    return book.offers.filter((o) => o.state === offerFilter);
  }, [book, offerFilter]);

  const selectedOffer = useMemo(() => {
    if (filteredOffers.length > 0) {
      return filteredOffers.find((o) => o.id === selectedOfferId) ?? filteredOffers[0];
    }
    if (!book || book.offers.length === 0) return null;
    return book.offers.find((o) => o.id === selectedOfferId) ?? book.offers[0];
  }, [book, filteredOffers, selectedOfferId]);

  const offerProposals = useMemo(() => {
    if (!book || !selectedOffer) return [];
    return book.proposals.filter((p) => p.offerId === selectedOffer.id);
  }, [book, selectedOffer]);

  const featuredProposal = useMemo(() => {
    if (offerProposals.length === 0) return null;
    return (
      offerProposals.find((p) => p.state === "LIVE") ??
      offerProposals.find((p) => p.state === "SETTLED") ??
      offerProposals[0]
    );
  }, [offerProposals]);

  const settlementProjection = useMemo(() => {
    if (!book || !selectedOffer || !featuredProposal) return null;
    const settledLog = book.history.find(
      (item) =>
        item.event === "TradeSettled" &&
        item.details.offerId === selectedOffer.id &&
        item.details.proposalId === featuredProposal.id,
    );
    const execution =
      settledLog
        ? projectTransactionEvidence(
            {
              requestId: `event-${settledLog.key}`,
              status: "MINED_SUCCESS",
              txHash: settledLog.txHash as Hash32,
            },
            {
              requestId: `event-${settledLog.key}`,
              status: "MINED_SUCCESS",
              txHash: settledLog.txHash as Hash32,
              receipt: {
                origin: "receipt",
                status: "success",
                blockNumber: settledLog.blockNumber,
                blockHash: settledLog.blockHash as Hash32,
              },
            },
            "observed",
          )
        : attempt
          ? projectTransactionEvidence(
              {
                requestId: attempt.requestId ?? attempt.idempotencyKey,
                status: attempt.lastStatus ?? (attempt.status === "PENDING" ? "BROADCAST" : attempt.status),
                txHash: attempt.txHash as Hash32 | undefined,
              },
              undefined,
              "observed",
            )
          : undefined;

    return projectSettlementEvidence(
      {
        origin: "eth_call",
        chainId: book.chainId,
        snapshot: book.snapshot,
        policyRef: book.policyRef,
        offerId: selectedOffer.id,
        proposalId: featuredProposal.id,
        termsHash: featuredProposal.terms.termsHash,
        baseAmountAtoms: selectedOffer.baseAmountAtoms,
        price: {
          grossQuoteAtoms: featuredProposal.terms.grossQuoteAtoms,
          spreadAtoms: featuredProposal.terms.spreadAtoms,
          penaltyAtoms: featuredProposal.terms.penaltyAtoms,
          sellerNetAtoms: featuredProposal.terms.sellerNetAtoms,
          totalBuyerAtoms: featuredProposal.terms.totalBuyerAtoms,
        },
        preflight: null,
      },
      execution,
      book.history.map((item) => ({
        event: item.event,
        txHash: item.txHash as Hash32,
        blockNumber: item.blockNumber,
        blockHash: item.blockHash as Hash32,
        logIndex: item.logIndex,
        details: item.details,
      })),
    );
  }, [attempt, book, featuredProposal, selectedOffer]);

  async function runPreflightForReview(
    action: MarketAction,
    meta: Omit<PendingReview, "action" | "preflight">,
  ) {
    if (lockRef.current || attempt?.status === "UNKNOWN") return;
    if (rehearsal?.state === "closed") {
      setFormError("Janela de ensaio encerrada. As evidências continuam disponíveis.");
      return;
    }
    lockRef.current = true;
    setBusy(true);
    setFormError(null);
    setVerdictKind("checking");
    setVerdictTitle("Consultando regras do mercado…");
    setVerdictDesc("Verificando estado do livro, elegibilidade, autorização de gasto e janela econômica.");

    try {
      const pre = await preflightMarketAction(action);
      if (!pre.ok) {
        const entry = getErrorCatalogEntry(pre.code);
        setVerdictKind(pre.status === 503 ? "unavailable" : "blocked");
        setVerdictTitle(entry.title);
        setVerdictDesc(pre.message || entry.message);
        setVerdictMeta(`Código: ${pre.code}`);
        return;
      }

      if (!pre.result.allowed) {
        const entry = getErrorCatalogEntry(pre.result.code);
        setVerdictKind("blocked");
        setVerdictTitle(entry.title);
        setVerdictDesc(entry.message);
        setVerdictMeta(
          `Bloco ${pre.result.snapshot.blockNumber} · versão ${pre.result.policyRef.activationEpoch}${
            pre.result.code ? ` · ${pre.result.code}` : ""
          }`,
        );
        return;
      }

      setVerdictKind("allowed");
      setVerdictTitle("Dentro das regras.");
      setVerdictDesc("Ação permitida na consulta de leitura. Confira os termos antes de confirmar.");
      setVerdictMeta(
        `eth_call · bloco ${pre.result.snapshot.blockNumber} · política versão ${pre.result.policyRef.activationEpoch}`,
      );
      setPendingReview({
        ...meta,
        action,
        preflight: pre.result,
      });
    } catch {
      setVerdictKind("unavailable");
      setVerdictTitle("Consulta indisponível.");
      setVerdictDesc("Falha de comunicação ao consultar a pré-verificação.");
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  async function submitWithKey(action: MarketAction, summary: string, idempotencyKey: string, recover: boolean) {
    const baseRecord: MarketAttemptRecord = {
      idempotencyKey,
      scope: MARKET_ACTION_SCOPE,
      actionName: action.action,
      actionPayload: action,
      summary,
      status: "UNKNOWN",
      recoverable: false,
    };
    writeSavedMarketAttempt(baseRecord);

    try {
      const res = await submitMarketAction(action, idempotencyKey, fetch, recover);
      if (!res.ok) {
        if (!res.preserveAttempt) {
          writeSavedMarketAttempt(null);
        } else {
          writeSavedMarketAttempt({ ...baseRecord, recoverable: false });
        }
        const entry = getErrorCatalogEntry(res.code);
        setVerdictKind(res.preserveAttempt ? "pending" : "blocked");
        setVerdictTitle(res.preserveAttempt ? "Confirmação pendente." :
          res.status === 409 && res.code === "TX_STATUS_UNKNOWN" ? "Outra operação em andamento." : entry.title);
        setVerdictDesc(res.message);
        setVerdictMeta(`Código: ${res.code}`);
        await loadBook();
        return;
      }

      const nextRecord: MarketAttemptRecord = {
        ...baseRecord,
        txHash: res.txHash ?? undefined,
        requestId: res.requestId ?? undefined,
        status: res.status,
        recoverable: false,
      };
      if (res.status === "MINED_SUCCESS" || res.status === "MINED_REVERT") {
        writeSavedMarketAttempt(null);
        setVerdictKind(res.status === "MINED_SUCCESS" ? "confirmed" : "reverted");
        setVerdictTitle(
          res.status === "MINED_SUCCESS" ? "Operação confirmada." : "Operação recusada pelo contrato.",
        );
        setVerdictDesc(
          res.status === "MINED_SUCCESS"
            ? action.action === "ACCEPT_PROPOSAL"
              ? "Aceite confirmado no diário. Confira o evento TradeSettled no histórico do livro."
              : `${summary}. Confirmação registrada no diário de operações.`
            : "A execução reverteu na validação final; o estado confirmado do livro foi recarregado.",
        );
        setVerdictMeta(res.txHash ? `Hash: ${abbreviateHex(res.txHash)}` : undefined);
        await loadBook();
      } else {
        writeSavedMarketAttempt(nextRecord);
        setVerdictKind("pending");
        setVerdictTitle("Confirmação pendente.");
        setVerdictDesc(
          res.txHash
            ? "Tentativa enviada com hash registrado. Consulte o recibo sem reenviar."
            : "Confirmação ainda não localizada. Consulte pela mesma chave sem reenviar.",
        );
        setVerdictMeta(res.txHash ? `Hash: ${abbreviateHex(res.txHash)}` : `Chave: ${idempotencyKey}`);
      }
    } catch {
      writeSavedMarketAttempt(baseRecord);
      setVerdictKind("pending");
      setVerdictTitle("Confirmação pendente.");
      setVerdictDesc(
        "Não foi possível verificar a resposta do envio. A tentativa e sua chave de idempotência foram preservadas.",
      );
      setVerdictMeta(`Chave: ${idempotencyKey}`);
    }
  }

  async function executePendingReview() {
    if (!pendingReview || lockRef.current) return;
    const review = pendingReview;
    setPendingReview(null);

    lockRef.current = true;
    setBusy(true);
    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `mkt-${Date.now()}`;

    try {
      await submitWithKey(review.action, review.summary, idempotencyKey, false);
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  async function handleRecoverMarketAttempt() {
    if (!attempt || attempt.txHash || !attempt.recoverable || !attempt.actionPayload || lockRef.current) {
      return;
    }
    lockRef.current = true;
    setBusy(true);
    try {
      await submitWithKey(attempt.actionPayload, attempt.summary, attempt.idempotencyKey, true);
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  async function handleReconcile() {
    if (!attempt || lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    try {
      if (!attempt.txHash) {
        const res = await reconcileMarketAttempt(attempt.idempotencyKey);
        if (res.state === "mined") {
          writeSavedMarketAttempt(null);
          setVerdictKind(res.status === "success" ? "confirmed" : "reverted");
          setVerdictTitle(
            res.status === "success" ? "Operação confirmada." : "Operação recusada pelo contrato.",
          );
          setVerdictDesc(
            `Recibo canônico no bloco ${res.blockNumber}.`,
          );
          setVerdictMeta(`Bloco ${res.blockNumber} · ${abbreviateHex(res.txHash)}`);
          await loadBook();
          return;
        }

        if (res.state === "pending" && res.txHash) {
          writeSavedMarketAttempt({
            ...attempt,
            txHash: res.txHash,
            recoverable: false,
          });
          setVerdictKind("pending");
          setVerdictTitle("Confirmação pendente.");
          setVerdictDesc("Hash localizado para esta chave. Consulte o recibo canônico.");
          setVerdictMeta(`Hash: ${abbreviateHex(res.txHash)}`);
          return;
        }

        const isCreated = res.state === "pending" && res.statusLabel === "CREATED";
        const isRecoverable404 = res.state === "not-found";
        const canRecover = (isCreated || isRecoverable404) && Boolean(attempt.actionPayload);

        writeSavedMarketAttempt({
          ...attempt,
          recoverable: canRecover,
        });
        await loadBook();
        setVerdictKind("pending");
        setVerdictTitle(res.state === "not-found" ? "Recibo ainda indisponível." : "Confirmação pendente.");
        setVerdictDesc(
          canRecover
            ? "Tentativa sem assinatura concluída neste contexto. Retome explicitamente com a mesma chave ou consulte novamente."
            : "Confirmação ainda não localizada. O livro foi atualizado mantendo a chave original preservada.",
        );
        return;
      }

      const rec = await reconcileMarketTransaction(attempt.txHash);
      if (rec.state === "http-error") {
        setVerdictKind("pending");
        setVerdictTitle("Recibo ainda indisponível.");
        setVerdictDesc(
          "A consulta de recibo não confirmou conclusão. A tentativa permanece preservada sem novo envio.",
        );
        return;
      }
      if (rec.state === "mined") {
        writeSavedMarketAttempt(null);
        setVerdictKind(rec.status === "success" ? "confirmed" : "reverted");
        setVerdictTitle(
          rec.status === "success" ? "Operação confirmada." : "Operação recusada pelo contrato.",
        );
        setVerdictDesc(
          `Recibo canônico no bloco ${rec.blockNumber}.`,
        );
        setVerdictMeta(`Bloco ${rec.blockNumber} · ${abbreviateHex(rec.txHash)}`);
        await loadBook();
        return;
      }

      setVerdictKind("pending");
      setVerdictTitle("Confirmação pendente.");
      setVerdictDesc("Aguardando recibo canônico desta transação.");
    } catch {
      setVerdictKind("pending");
      setVerdictTitle("Recibo ainda indisponível.");
      setVerdictDesc("A tentativa permanece preservada. Tente consultar o recibo novamente.");
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  function handleCreateOffer() {
    if (!book) return;
    const parsed = parseDecimalToAtoms(evaluationExpiry ? "30,00" : newOfferAmount);
    if (!parsed.ok) {
      setFormError(parsed.reason);
      return;
    }
    const hours = Number.parseInt(newOfferHours, 10);
    if (rehearsal && !rehearsal.offerExpiresAt) {
      setFormError("Este perfil não disponibiliza prazo autorizado para criar oferta.");
      return;
    }
    if (!rehearsal && !evaluationExpiry && (!Number.isFinite(hours) || hours < 1 || hours > 720)) {
      setFormError("Informe um prazo entre 1 e 720 horas.");
      return;
    }
    const baseTs = BigInt(book.snapshot.blockTimestamp || "1796016000");
    const expiresAt = rehearsal?.offerExpiresAt ?? evaluationExpiry ?? (baseTs + BigInt(hours) * 3600n).toString();

    void runPreflightForReview(
      {
        action: "CREATE_OFFER",
        args: {
          baseAmountAtoms: parsed.atoms,
          expiresAt,
          expectedPolicy: book.policyRef,
        },
      },
      {
        summary: `Criar oferta integral de ${formatAtomsParts(parsed.atoms).compact} EURf`,
        asset: "EURf",
        amountAtoms: parsed.atoms,
        senderDisplay: "Vendedor (sessão de demonstração)",
        recipientDisplay: "Livro de ofertas (sem custódia prévia)",
      },
    );
  }

  function handleCreateProposal() {
    if (!book || !selectedOffer) return;
    if (rehearsal && !rehearsal.proposalRequestedExpiresAt) {
      setFormError("Este perfil não disponibiliza prazo autorizado para propor.");
      return;
    }
    const parsedRate = parseDecimalToAtoms(evaluationExpiry ? "1,078000" : bidRateInput);
    if (!parsedRate.ok) {
      setFormError("Cotação inválida. Use até 6 casas decimais (ex.: 1,085000).");
      return;
    }
    void runPreflightForReview(
      {
        action: "CREATE_PROPOSAL",
        args: {
          offerId: selectedOffer.id,
          bidRateMicros: parsedRate.atoms,
          requestedExpiresAt: rehearsal?.proposalRequestedExpiresAt ?? (evaluationExpiry &&
            BigInt(evaluationExpiry) < BigInt(selectedOffer.expiresAt) ? evaluationExpiry : selectedOffer.expiresAt),
          expectedPolicy: book.policyRef,
        },
      },
      {
        summary: `Enviar proposta integral na oferta #${selectedOffer.id}`,
        asset: "EURf",
        amountAtoms: selectedOffer.baseAmountAtoms,
        senderDisplay: "Comprador (sessão de demonstração)",
        recipientDisplay: `Oferta #${selectedOffer.id} · taxa ${formatAtomsParts(parsedRate.atoms).full} USDf/EURf`,
      },
    );
  }

  function handleApproveSpend() {
    if (!book) return;
    const parsed = parseDecimalToAtoms(evaluationExpiry ? evaluationAllowance : allowanceInput);
    if (!parsed.ok) {
      setFormError(parsed.reason);
      return;
    }
    const asset = role === "seller" ? "EURf" : "USDf";
    void runPreflightForReview(
      {
        action: "APPROVE_SPEND",
        args: { asset, amountAtoms: parsed.atoms },
      },
      {
        summary: `Conceder autorização de gasto de ${formatAtomsParts(parsed.atoms).compact} ${asset}`,
        asset,
        amountAtoms: parsed.atoms,
        senderDisplay: role === "seller" ? "Vendedor" : "Comprador",
        recipientDisplay: "Contrato de mercado (somente autorização ERC-20)",
      },
    );
  }

  const activeBalances = book ? book.balances[role] : null;
  const networkLabel =
    book?.chainId === "31337"
      ? "Anvil local (31337)"
      : book?.chainId === "11155111"
        ? "Sepolia (11155111)"
        : "Rede não conectada";

  const marketVerdict = (
    <RuleVerdict
      kind={attempt && verdictKind === "idle" ? "pending" : verdictKind}
      headingLeft="Verificação de mercado"
      headingRight={book ? `${networkLabel} · versão ${book.policyRef.activationEpoch}` : "Consulta do próprio recibo"}
      title={attempt && verdictKind === "idle" ? "Confirmação pendente." : verdictTitle}
      description={
        attempt && verdictKind === "idle"
          ? `Tentativa ${attempt.actionName} preservada com a mesma chave de idempotência. Consulte o recibo antes de iniciar nova ação.`
          : verdictDesc
      }
      statusMeta={verdictMeta}
      asStatusRegion={true}
      primaryAction={
        attempt
          ? {
              label: "Verificar recibo",
              onClick: () => void handleReconcile(),
              disabled: busy,
              testId: "market-reconcile-btn",
            }
          : null
      }
      secondaryAction={
        book && attempt && !attempt.txHash && attempt.recoverable && attempt.actionPayload
          ? {
              label: "Retomar ação com a mesma chave",
              onClick: () => void handleRecoverMarketAttempt(),
              disabled: busy,
              testId: "market-recover-btn",
            }
          : null
      }
      secondaryLink={
        attempt?.txHash && book?.chainId === "11155111"
          ? {
              label: "Ver tentativa na Sepolia",
              href: `${SEPOLIA_EXPLORER_TX_BASE}${attempt.txHash}`,
            }
          : null
      }
    />
  );

  return (
    <section className={styles.section} aria-label="Mercado secundário" data-testid="market-section">
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker} data-build-layer="text">
            Mercado secundário · EURf / USDf
          </p>
          <h1 className={styles.title} data-build-layer="text">
            Mercado.
          </h1>
          {authorizedRole ? (
            <p className={styles.sessionMeta} data-testid="market-admission-active">
              Sessão de demonstração ativa ({authorizedRole === "seller" ? "Vendedor" : "Comprador"})
              {admittedSession ? " · expira em " + formatBrasiliaTimestamp(admittedSession.expiresAt) : null}
            </p>
          ) : null}
        </div>

        <div className={styles.headerControls}>
          {book ? (
            <div className={styles.roleSwitch} role="group" aria-label="Perspectiva no mercado">
              <button
                type="button"
                className={`${styles.roleBtn} ${role === "seller" ? styles.roleBtnActive : ""}`}
                aria-pressed={role === "seller"}
                disabled={authorizedRole !== undefined && authorizedRole !== "seller"}
                onClick={() => setRole("seller")}
                data-testid="market-role-seller"
              >
                Vendedor (EURf)
              </button>
              <button
                type="button"
                className={`${styles.roleBtn} ${role === "buyer" ? styles.roleBtnActive : ""}`}
                aria-pressed={role === "buyer"}
                disabled={authorizedRole !== undefined && authorizedRole !== "buyer"}
                onClick={() => setRole("buyer")}
                data-testid="market-role-buyer"
              >
                Comprador (USDf)
              </button>
            </div>
          ) : null}

          <button
            type="button"
            className={styles.refreshBtn}
            disabled={loading || busy}
            onClick={() => void loadBook()}
            data-testid="market-refresh-btn"
          >
            <RotateCcwIcon size={14} />
            <span>Atualizar livro</span>
          </button>
        </div>
      </div>

      {loading && !book ? (
        <div className={styles.unavailableBox} role="status">
          <h2 className={styles.unavailableTitle}>Carregando livro de ofertas…</h2>
          <p className={styles.unavailableDesc}>Consultando snapshot canônico do mercado.</p>
        </div>
      ) : unavailable || !book ? (
        <div className={styles.unavailableStack}>
          <div
            className={styles.unavailableBox}
            data-testid="market-unavailable"
            role="status"
            data-build-layer="frame"
            data-build-connect="1"
          >
            <h2 className={styles.unavailableTitle} data-build-layer="text">
              {unavailable?.code === "NOT_AUTHORIZED"
                ? "Entre com um papel para negociar."
                : "Mercado indisponível nesta sessão."}
            </h2>
            <p className={styles.unavailableDesc} data-build-layer="text">
              {unavailable?.message ?? "Não foi possível atualizar os dados sem sessão ativa."} Nenhuma
              oferta, cotação ou liquidação fictícia é exibida sem resposta real de{" "}
              <code>/api/offers</code>.
            </p>

            <p><Link href="/?view=evidence">Consultar recibos da Sepolia</Link></p>
            <div className={styles.admissionPanel} data-testid="market-admission-panel" data-build-layer="leaf">
              <div className={styles.admissionHeader}>
                <strong className={styles.subTitle}>Escolha como participar</strong>
                <span className={styles.metaText} data-testid="market-admission-label">
                  {admissionLabels[admissionUnavailable ? "unavailable" : admissionState.kind]}
                </span>
              </div>
              <p className={styles.admissionMessage} data-testid="market-admission-status">
                {marketUnavailable && admissionState.kind === "idle"
                  ? "A entrada de compradores e vendedores está indisponível. Verifique novamente mais tarde."
                  : admissionState.message}
              </p>
              {!admittedSession && (
                <AssessmentAccess code={assessmentCode} onChange={setAssessmentCode} disabled={busy || admissionUnavailable} />
              )}
              <div className={styles.unavailableActions}>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={busy || admissionUnavailable}
                  onClick={() => void handleStartAdmission("seller")}
                  data-testid="market-admit-seller"
                >
                  Entrar como Vendedor (EURf)
                </button>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={busy || admissionUnavailable}
                  onClick={() => void handleStartAdmission("buyer")}
                  data-testid="market-admit-buyer"
                >
                  Entrar como Comprador (USDf)
                </button>
                {admissionState.kind === "ambiguous" && admissionState.role && admissionState.challengeReady ? (
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    disabled={busy}
                    onClick={() => void handleStartAdmission(admissionState.role!, true)}
                    data-testid="market-recover-admission-btn"
                  >
                    Retomar admissão pendente
                  </button>
                ) : null}
              </div>
            </div>

            <div className={styles.unavailableActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={() => void loadBook()}
                data-testid="market-retry-btn"
              >
                Tentar novamente
              </button>
              {onBackToTransfer ? (
                <button type="button" className={styles.secondaryBtn} onClick={onBackToTransfer}>
                  Voltar para Transferir
                </button>
              ) : null}
            </div>
          </div>

          <SettlementVisualizer mode="historical" />
        </div>
      ) : (
        <>
          {activeBalances ? (
            <div className={styles.balanceBar}>
              <div className={styles.balanceGroup}>
                <div className={styles.balanceItem}>
                  <span className={styles.balanceLabel}>Saldo EURf</span>
                  <strong className={`${styles.balanceValue} tabular-nums`}>
                    {formatAtomsParts(activeBalances.EURf.balanceAtoms).compact}
                    <span className={styles.balanceUnit}>EURf</span>
                  </strong>
                </div>
                <div className={styles.balanceItem}>
                  <span className={styles.balanceLabel}>Autorização EURf</span>
                  <strong className={`${styles.balanceValue} tabular-nums`}>
                    {formatAtomsParts(activeBalances.EURf.allowanceAtoms).compact}
                    <span className={styles.balanceUnit}>EURf</span>
                  </strong>
                </div>
                <div className={styles.balanceItem}>
                  <span className={styles.balanceLabel}>Saldo USDf</span>
                  <strong className={`${styles.balanceValue} tabular-nums`}>
                    {formatAtomsParts(activeBalances.USDf.balanceAtoms).compact}
                    <span className={styles.balanceUnit}>USDf</span>
                  </strong>
                </div>
                <div className={styles.balanceItem}>
                  <span className={styles.balanceLabel}>Autorização USDf</span>
                  <strong className={`${styles.balanceValue} tabular-nums`}>
                    {formatAtomsParts(activeBalances.USDf.allowanceAtoms).compact}
                    <span className={styles.balanceUnit}>USDf</span>
                  </strong>
                </div>
              </div>
              <p className={styles.invariantNote}>
                Sem custódia prévia e sem preenchimento parcial. Autorização de gasto permite movimentar
                o token; elegibilidade continua restrita ao registro.
              </p>
            </div>
          ) : null}

          <div className={styles.workspace}>
            <div className={styles.bookColumn} data-build-layer="frame" data-build-connect="1">
              <div className={styles.columnHeading}>
                <h2 className={styles.subTitle}>Livro de ofertas ({filteredOffers.length})</h2>
                <span className={`${styles.metaText} tabular-nums`}>
                  Bloco {book.snapshot.blockNumber} · {book.pagesLoaded}{" "}
                  {book.pagesLoaded === 1 ? "página" : "páginas"}
                </span>
              </div>

              <div className={styles.filterBar} role="group" aria-label="Filtrar ofertas">
                {(
                  [
                    { id: "all", label: "Todas" },
                    { id: "OPEN", label: "Abertas" },
                    { id: "SETTLED", label: "Liquidadas" },
                    { id: "closed", label: "Encerradas" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`${styles.filterChip} ${offerFilter === item.id ? styles.filterChipActive : ""}`}
                    aria-pressed={offerFilter === item.id}
                    onClick={() => setOfferFilter(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {filteredOffers.length === 0 ? (
                <p className={styles.metaText}>
                  Nenhuma oferta neste recorte no snapshot atual.{" "}
                  {role === "seller" ? "Crie uma oferta integral abaixo." : "Aguardando ofertas."}
                </p>
              ) : (
                <div className={styles.offerList} role="list">
                  {filteredOffers.map((offer) => {
                    const isSelected = selectedOffer?.id === offer.id;
                    const stateClass =
                      offer.state === "OPEN" || offer.state === "SETTLED"
                        ? styles.stateOk
                        : styles.stateWarn;
                    return (
                      <button
                        key={offer.id}
                        type="button"
                        className={`${styles.offerRow} ${isSelected ? styles.offerRowSelected : ""}`}
                        onClick={() => setSelectedOfferId(offer.id)}
                        data-testid={`market-offer-${offer.id}`}
                      >
                        <div className={styles.offerMain}>
                          <span className={`${styles.offerAmount} tabular-nums`}>
                            Oferta #{offer.id} · {formatAtomsParts(offer.baseAmountAtoms).compact}{" "}
                            EURf
                          </span>
                          <span className={styles.metaText}>
                            Vendedor {abbreviateHex(offer.seller, 6, 4)} · expira em{" "}
                            {formatBrasiliaTimestamp(offer.expiresAt)}
                          </span>
                        </div>
                        <span className={`${styles.stateTag} ${stateClass}`}>
                          {OFFER_STATE_LABELS[offer.state]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedOffer ? (
                <div className={styles.proposalList} data-testid="market-proposals-panel">
                  <div className={styles.columnHeading}>
                    <h3 className={styles.subTitle}>
                      Propostas integrais na oferta #{selectedOffer.id} ({offerProposals.length})
                    </h3>
                    {role === "seller" && selectedOffer.state === "OPEN" ? (
                      <button
                        type="button"
                        className={`${styles.secondaryBtn} ${styles.dangerBtn}`}
                        disabled={busy || attempt?.status === "UNKNOWN"}
                        onClick={() =>
                          void runPreflightForReview(
                            { action: "CANCEL_OFFER", args: { offerId: selectedOffer.id } },
                            {
                              summary: `Cancelar oferta #${selectedOffer.id}`,
                              asset: "EURf",
                              amountAtoms: selectedOffer.baseAmountAtoms,
                              senderDisplay: "Vendedor",
                              recipientDisplay: `Oferta #${selectedOffer.id}`,
                            },
                          )
                        }
                      >
                        Cancelar oferta
                      </button>
                    ) : null}
                  </div>

                  {offerProposals.length === 0 ? (
                    <p className={styles.metaText}>
                      Nenhuma proposta integral recebida para esta oferta.
                    </p>
                  ) : (
                    offerProposals.map((proposal) => {
                      const rateParts = formatAtomsParts(proposal.bidRateMicros);
                      const refRate = selectedOffer.referenceRateMicros
                        ? formatAtomsParts(selectedOffer.referenceRateMicros).full
                        : null;
                      return (
                        <article
                          key={`${proposal.offerId}:${proposal.id}`}
                          className={styles.proposalCard}
                          data-testid={`market-proposal-${proposal.id}`}
                        >
                          <div className={styles.proposalHeader}>
                            <div>
                              <span className={styles.kicker}>Proposta #{proposal.id}</span>
                              <div className={`${styles.rateHero} tabular-nums`}>
                                {rateParts.full} USDf / EURf
                              </div>
                            </div>
                            <span
                              className={`${styles.stateTag} ${
                                proposal.state === "LIVE" || proposal.state === "SETTLED"
                                  ? styles.stateOk
                                  : proposal.state === "STALE_POLICY"
                                    ? styles.stateDanger
                                    : styles.stateWarn
                              }`}
                            >
                              {PROPOSAL_STATE_LABELS[proposal.state]}
                            </span>
                          </div>

                          <dl className={styles.breakdownList}>
                            <div className={styles.breakdownRow}>
                              <dt>Quantidade</dt>
                              <dd className="tabular-nums">
                                {formatAtomsParts(selectedOffer.baseAmountAtoms).compact} EURf
                              </dd>
                            </div>
                            {refRate ? (
                              <div className={styles.breakdownRow}>
                                <dt>Cotação de referência</dt>
                                <dd className="tabular-nums">{refRate} USDf/EURf</dd>
                              </div>
                            ) : null}
                            <div className={styles.breakdownRow}>
                              <dt>Pagamento bruto</dt>
                              <dd className="tabular-nums">
                                {formatAtomsParts(proposal.terms.grossQuoteAtoms).full} USDf
                              </dd>
                            </div>
                            <div className={styles.breakdownRow}>
                              <dt>Spread</dt>
                              <dd className="tabular-nums">
                                {formatAtomsParts(proposal.terms.spreadAtoms).full} USDf
                              </dd>
                            </div>
                            <div className={styles.breakdownRow}>
                              <dt>Penalidade comercial (taxa)</dt>
                              <dd className="tabular-nums">
                                {formatAtomsParts(proposal.terms.penaltyAtoms).full} USDf
                              </dd>
                            </div>
                            <div className={`${styles.breakdownRow} ${styles.breakdownHighlight}`}>
                              <dt>Recebimento líquido do vendedor</dt>
                              <dd className="tabular-nums">
                                {formatAtomsParts(proposal.terms.sellerNetAtoms).full} USDf
                              </dd>
                            </div>
                            <div className={`${styles.breakdownRow} ${styles.breakdownHighlight}`}>
                              <dt>Total do comprador</dt>
                              <dd className="tabular-nums">
                                {formatAtomsParts(proposal.terms.totalBuyerAtoms).full} USDf
                              </dd>
                            </div>
                            <div className={styles.breakdownRow}>
                              <dt>Receita fictícia da estrutura</dt>
                              <dd className="tabular-nums">
                                {formatAtomsParts(proposal.terms.treasuryAtoms).full} USDf
                              </dd>
                            </div>
                          </dl>

                          <div className={styles.proposalFooter}>
                            <p className={styles.termsHashLine}>
                              termsHash: {abbreviateHex(proposal.terms.termsHash, 12, 10)}
                            </p>
                            <button
                              type="button"
                              className={styles.evidenceLinkBtn}
                              onClick={() =>
                                setSelectedEvidence(buildProposalEvidence(selectedOffer, proposal, book))
                              }
                            >
                              <FileSearchIcon size={14} />
                              <span>Evidência da proposta</span>
                            </button>
                          </div>

                          {proposal.state === "LIVE" ? (
                            <div className={styles.inlineActions}>
                              {role === "seller" ? (
                                <>
                                  <button
                                    type="button"
                                    className={styles.primaryBtn}
                                    disabled={busy || attempt?.status === "UNKNOWN"}
                                    onClick={() =>
                                      void runPreflightForReview(
                                        {
                                          action: "ACCEPT_PROPOSAL",
                                          args: {
                                            offerId: proposal.offerId,
                                            proposalId: proposal.id,
                                            expectedPolicy: book.policyRef,
                                            expectedTermsHash: proposal.terms.termsHash,
                                          },
                                        },
                                        {
                                          summary: `Aceitar proposta #${proposal.id} (liquidação atômica)`,
                                          asset: "USDf",
                                          amountAtoms: proposal.terms.sellerNetAtoms,
                                          senderDisplay: "Vendedor (envia EURf integral)",
                                          recipientDisplay: `Comprador ${abbreviateHex(proposal.buyer, 6, 4)} (paga ${formatAtomsParts(proposal.terms.totalBuyerAtoms).compact} USDf)`,
                                          extraRows: [
                                            {
                                              label: "Pagamento bruto",
                                              value: `${formatAtomsParts(proposal.terms.grossQuoteAtoms).full} USDf`,
                                            },
                                            {
                                              label: "Spread",
                                              value: `${formatAtomsParts(proposal.terms.spreadAtoms).full} USDf`,
                                            },
                                            {
                                              label: "Penalidade comercial",
                                              value: `${formatAtomsParts(proposal.terms.penaltyAtoms).full} USDf`,
                                            },
                                            {
                                              label: "Recebimento líquido",
                                              value: `${formatAtomsParts(proposal.terms.sellerNetAtoms).full} USDf`,
                                            },
                                            {
                                              label: "Receita fictícia da estrutura",
                                              value: `${formatAtomsParts(proposal.terms.treasuryAtoms).full} USDf`,
                                            },
                                          ],
                                          technicalDetail: `termsHash: ${proposal.terms.termsHash}`,
                                        },
                                      )
                                    }
                                    data-testid={`accept-proposal-${proposal.id}`}
                                  >
                                    Aceitar e liquidar
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.secondaryBtn}
                                    disabled={busy || attempt?.status === "UNKNOWN"}
                                    onClick={() =>
                                      void runPreflightForReview(
                                        {
                                          action: "REJECT_PROPOSAL",
                                          args: { offerId: proposal.offerId, proposalId: proposal.id },
                                        },
                                        {
                                          summary: `Recusar proposta #${proposal.id}`,
                                          asset: "USDf",
                                          amountAtoms: proposal.terms.totalBuyerAtoms,
                                          senderDisplay: "Vendedor",
                                          recipientDisplay: `Proposta #${proposal.id}`,
                                        },
                                      )
                                    }
                                  >
                                    Recusar
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className={styles.secondaryBtn}
                                  disabled={busy || attempt?.status === "UNKNOWN"}
                                  onClick={() =>
                                    void runPreflightForReview(
                                      {
                                        action: "WITHDRAW_PROPOSAL",
                                        args: { offerId: proposal.offerId, proposalId: proposal.id },
                                      },
                                      {
                                        summary: `Retirar proposta #${proposal.id}`,
                                        asset: "USDf",
                                        amountAtoms: proposal.terms.totalBuyerAtoms,
                                        senderDisplay: "Comprador",
                                        recipientDisplay: `Proposta #${proposal.id}`,
                                      },
                                    )
                                  }
                                >
                                  Retirar proposta
                                </button>
                              )}
                            </div>
                          ) : null}
                        </article>
                      );
                    })
                  )}
                </div>
              ) : null}

              <div className={styles.formPanel}>
                {role === "seller" ? (
                  <>
                    <h3 className={styles.subTitle}>Nova oferta integral (EURf)</h3>
                    <div className={styles.formRow}>
                      <div className={styles.field}>
                        <label htmlFor="market-offer-amount">Quantidade (EURf)</label>
                        <input
                          id="market-offer-amount"
                          type="text"
                          inputMode="decimal"
                          value={evaluationExpiry ? "30,00" : newOfferAmount}
                          readOnly={Boolean(evaluationExpiry)}
                          onChange={(e) => {
                            setNewOfferAmount(e.target.value);
                            setFormError(null);
                          }}
                        />
                      </div>
                      {evaluationExpiry ? (
                        <p className={styles.field}>Validade da oferta até {formatBrasiliaTimestamp(evaluationExpiry)}</p>
                      ) : rehearsal ? (
                        <p className={styles.field}>
                          {rehearsal.offerExpiresAt
                            ? "Prazo autorizado da oferta · " + formatBrasiliaTimestamp(rehearsal.offerExpiresAt)
                            : "Prazo de oferta indisponível neste perfil."}
                        </p>
                      ) : <div className={styles.field}>
                        <label htmlFor="market-offer-hours">Validade (horas)</label>
                        <input
                          id="market-offer-hours"
                          type="number"
                          min={1}
                          max={720}
                          value={newOfferHours}
                          onChange={(e) => setNewOfferHours(e.target.value)}
                        />
                      </div>}
                    </div>
                    <div className={styles.inlineActions}>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        disabled={busy || attempt?.status === "UNKNOWN"}
                        onClick={handleCreateOffer}
                        data-testid="market-create-offer-btn"
                      >
                        Consultar e criar oferta
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3 className={styles.subTitle}>
                      Nova proposta integral{" "}
                      {selectedOffer ? `na oferta #${selectedOffer.id}` : "(selecione uma oferta)"}
                    </h3>
                    {rehearsal?.proposalRequestedExpiresAt ? (
                      <p className={styles.field}>
                        Prazo autorizado da proposta · {formatBrasiliaTimestamp(rehearsal.proposalRequestedExpiresAt)}
                      </p>
                    ) : null}
                    <div className={styles.formRow}>
                      <div className={styles.field}>
                        <label htmlFor="market-bid-rate">Cotação proposta (USDf / EURf)</label>
                        <input
                          id="market-bid-rate"
                          type="text"
                          inputMode="decimal"
                          value={evaluationExpiry ? "1,078000" : bidRateInput}
                          readOnly={Boolean(evaluationExpiry)}
                          onChange={(e) => {
                            setBidRateInput(e.target.value);
                            setFormError(null);
                          }}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="market-allowance-input">Autorização de gasto USDf</label>
                        <input
                          id="market-allowance-input"
                          type="text"
                          inputMode="decimal"
                          value={evaluationExpiry ? evaluationAllowance : allowanceInput}
                          readOnly={Boolean(evaluationExpiry)}
                          onChange={(e) => setAllowanceInput(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className={styles.inlineActions}>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        disabled={
                          busy ||
                          !selectedOffer ||
                          selectedOffer.state !== "OPEN" ||
                          attempt?.status === "UNKNOWN"
                        }
                        onClick={handleCreateProposal}
                        data-testid="market-create-proposal-btn"
                      >
                        Consultar e enviar proposta
                      </button>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        disabled={busy || attempt?.status === "UNKNOWN"}
                        onClick={handleApproveSpend}
                        data-testid="market-approve-spend-btn"
                      >
                        Autorizar gasto USDf
                      </button>
                    </div>
                  </>
                )}

                {role === "seller" ? (
                  <div className={styles.inlineActions}>
                    <div className={styles.field}>
                      <label htmlFor="market-seller-allowance">Autorização de gasto EURf</label>
                      <input
                        id="market-seller-allowance"
                        type="text"
                        inputMode="decimal"
                        value={evaluationExpiry ? evaluationAllowance : allowanceInput}
                          readOnly={Boolean(evaluationExpiry)}
                        onChange={(e) => setAllowanceInput(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      disabled={busy || attempt?.status === "UNKNOWN"}
                      onClick={handleApproveSpend}
                      data-testid="market-approve-spend-btn"
                    >
                      Autorizar gasto EURf
                    </button>
                  </div>
                ) : null}

                {formError ? (
                  <p role="alert" className={styles.stateDanger}>
                    {formError}
                  </p>
                ) : null}
              </div>
            </div>

            <div className={styles.rightRailStack}>
              {marketVerdict}
              <SettlementVisualizer
                mode="live"
                projection={settlementProjection}
                offerState={selectedOffer?.state ?? null}
                proposalState={featuredProposal?.state ?? null}
                onInspect={
                  settlementProjection
                    ? () =>
                        setInspectorData({
                          title: `Liquidação · Oferta #${settlementProjection.offerId} / Proposta #${settlementProjection.proposalId}`,
                          subtitle: `${networkLabel} · bloco ${book.snapshot.blockNumber}`,
                          settlement: settlementProjection,
                          transaction: attempt
                            ? projectTransactionEvidence(
                                {
                                  requestId: attempt.requestId ?? attempt.idempotencyKey,
                                  status:
                                    attempt.lastStatus ??
                                    (attempt.status === "PENDING" ? "BROADCAST" : attempt.status),
                                  txHash: attempt.txHash as Hash32 | undefined,
                                },
                                undefined,
                                "observed",
                              )
                            : null,
                        })
                    : undefined
                }
              />
            </div>
          </div>

          {book.history.length > 0 ? (
            <div className={styles.historyBlock} data-testid="market-history">
              <h2 className={styles.subTitle}>Eventos confirmados no livro ({book.history.length})</h2>
              <ul className={styles.historyList}>
                {book.history.slice(0, 12).map((item) => (
                  <li key={item.key} className={styles.historyItem}>
                    <span>{item.event}</span>
                    <div className={styles.historyRight}>
                      <span className={`${styles.mono} tabular-nums`}>
                        Bloco {item.blockNumber} · log {item.logIndex} · {abbreviateHex(item.txHash, 8, 6)}
                      </span>
                      <button
                        type="button"
                        className={styles.evidenceLinkBtn}
                        onClick={() =>
                          setSelectedEvidence({
                            kicker: "Evento do livro",
                            title: `${item.event} (bloco ${item.blockNumber}).`,
                            outcomeLabel: "Evento canônico confirmado",
                            outcomeTone: "ok",
                            asset: "EURf",
                            amountAtoms: "0",
                            senderDisplay: "Contrato de mercado",
                            recipientDisplay: `Log #${item.logIndex}`,
                            timestampDisplay: `Bloco ${item.blockNumber}`,
                            sourceLabel: "Evento canônico do livro (log)",
                            networkLabel,
                            note: "Evento retornado pela paginação canônica do livro. Consulte o recibo da transação separadamente.",
                            explorerUrl:
                              book.chainId === "11155111"
                                ? `${SEPOLIA_EXPLORER_TX_BASE}${item.txHash}`
                                : undefined,
                            explorerLabel:
                              book.chainId === "11155111" ? "Ver transação na Sepolia" : undefined,
                            technicalFields: [
                              { label: "Evento", value: item.event },
                              { label: "Bloco", value: item.blockNumber },
                              { label: "Hash do bloco", value: item.blockHash },
                              { label: "Hash da transação", value: item.txHash },
                              { label: "logIndex", value: item.logIndex },
                            ],
                            rawPayload: item.details,
                          })
                        }
                      >
                        Ver prova
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}

      {!book && (attempt || verdictKind === "confirmed" || verdictKind === "reverted") ? marketVerdict : null}

      <ConfirmTransferDialog
        open={pendingReview !== null}
        asset={pendingReview?.asset ?? "EURf"}
        amountAtoms={pendingReview?.amountAtoms ?? "0"}
        senderDisplay={pendingReview?.senderDisplay ?? ""}
        recipientDisplay={pendingReview?.recipientDisplay ?? ""}
        policyContext={
          pendingReview
            ? `Versão ${pendingReview.preflight.policyRef.activationEpoch} · bloco ${pendingReview.preflight.snapshot.blockNumber}`
            : ""
        }
        sourceLabel="Consulta on-chain (eth_call)"
        networkLabel={networkLabel}
        confirmLabel="Confirmar ação"
        note="Aceite e liquidação ocorrem juntos em transação atômica. Qualquer regra violada recusa a operação por inteiro."
        submitting={busy}
        extraRows={pendingReview?.extraRows}
        technicalDetail={pendingReview?.technicalDetail}
        onCancel={() => setPendingReview(null)}
        onConfirm={() => void executePendingReview()}
      />

      <EvidenceDrawer
        open={selectedEvidence !== null}
        evidence={selectedEvidence}
        onClose={() => setSelectedEvidence(null)}
      />

      <ExecutionInspectorDrawer
        open={inspectorData !== null}
        data={inspectorData}
        onClose={() => setInspectorData(null)}
      />
    </section>
  );
}

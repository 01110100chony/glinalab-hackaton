"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { OfferState, ProposalState } from "@lapllace/contracts-api";
import {
  abbreviateHex,
  formatAtomsParts,
  formatBrasiliaTimestamp,
  parseDecimalToAtoms,
} from "../integration/atoms";
import { getErrorCatalogEntry } from "../integration/errorCatalog";
import { SEPOLIA_EXPLORER_TX_BASE } from "../integration/publicTransferClient";
import { ConfirmTransferDialog } from "../transfer/ConfirmTransferDialog";
import { RuleVerdict, type VerdictKind } from "../transfer/RuleVerdict";
import { RotateCcwIcon } from "../ui/Icons";
import {
  fetchFullMarketBook,
  MARKET_ATTEMPT_KEY,
  preflightMarketAction,
  reconcileMarketTransaction,
  submitMarketAction,
  type MarketAction,
  type MarketAttemptRecord,
  type MarketBookSnapshot,
  type MarketPreflightResult,
} from "./MarketGateway";
import styles from "./MarketWorkspace.module.css";

interface MarketWorkspaceProps {
  onBackToTransfer?: () => void;
}

interface PendingReview {
  action: MarketAction;
  summary: string;
  asset: "EURf" | "USDf";
  amountAtoms: string;
  senderDisplay: string;
  recipientDisplay: string;
  preflight: MarketPreflightResult;
}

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
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeSavedMarketAttempt(record: MarketAttemptRecord | null): void {
  try {
    if (record) {
      window.sessionStorage.setItem(MARKET_ATTEMPT_KEY, JSON.stringify(record));
    } else {
      window.sessionStorage.removeItem(MARKET_ATTEMPT_KEY);
    }
    window.dispatchEvent(new Event("lapllace-market-attempt"));
  } catch {
    // Ignore storage failure
  }
}

export function MarketWorkspace({ onBackToTransfer }: MarketWorkspaceProps) {
  const [role, setRole] = useState<"seller" | "buyer">("seller");
  const [book, setBook] = useState<MarketBookSnapshot | null>(null);
  const [unavailable, setUnavailable] = useState<{ code: string; message: string } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);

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
  const attemptRaw = useSyncExternalStore(subscribeMarketAttempt, readMarketAttemptRaw, () => null);
  const attempt = useMemo(() => parseSavedMarketAttempt(attemptRaw), [attemptRaw]);

  const lockRef = useRef<boolean>(false);

  const loadBook = useCallback(async () => {
    setLoading(true);
    setUnavailable(null);
    try {
      const result = await fetchFullMarketBook();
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
        message: "Não foi possível consultar /api/offers neste ambiente.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchFullMarketBook()
      .then((result) => {
        if (cancelled) return;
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
        if (cancelled) return;
        setBook(null);
        setUnavailable({
          code: "SNAPSHOT_UNAVAILABLE",
          message: "Não foi possível consultar /api/offers neste ambiente.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedOffer = useMemo(() => {
    if (!book || book.offers.length === 0) return null;
    return book.offers.find((o) => o.id === selectedOfferId) ?? book.offers[0];
  }, [book, selectedOfferId]);

  const offerProposals = useMemo(() => {
    if (!book || !selectedOffer) return [];
    return book.proposals.filter((p) => p.offerId === selectedOffer.id);
  }, [book, selectedOffer]);

  async function runPreflightForReview(
    action: MarketAction,
    meta: Omit<PendingReview, "action" | "preflight">,
  ) {
    if (lockRef.current || attempt?.status === "UNKNOWN") return;
    lockRef.current = true;
    setBusy(true);
    setFormError(null);
    setVerdictKind("checking");
    setVerdictTitle("Consultando regras do mercado…");
    setVerdictDesc("Verificando estado do livro, elegibilidade, allowance e janela econômica.");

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
          `Bloco ${pre.result.snapshot.blockNumber} · Época ${pre.result.policyRef.activationEpoch}${
            pre.result.code ? ` · ${pre.result.code}` : ""
          }`,
        );
        return;
      }

      setVerdictKind("allowed");
      setVerdictTitle("Dentro das regras.");
      setVerdictDesc("Ação permitida na consulta de leitura. Confira os termos antes de confirmar.");
      setVerdictMeta(
        `eth_call · bloco ${pre.result.snapshot.blockNumber} · política época ${pre.result.policyRef.activationEpoch}`,
      );
      setPendingReview({
        ...meta,
        action,
        preflight: pre.result,
      });
    } catch {
      setVerdictKind("unavailable");
      setVerdictTitle("Consulta indisponível.");
      setVerdictDesc("Falha de comunicação ao consultar /api/preflight.");
    } finally {
      lockRef.current = false;
      setBusy(false);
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

    const initialAttempt: MarketAttemptRecord = {
      idempotencyKey,
      actionName: review.action.action,
      summary: review.summary,
      status: "UNKNOWN",
    };
    writeSavedMarketAttempt(initialAttempt);

    try {
      const res = await submitMarketAction(review.action, idempotencyKey);
      if (!res.ok) {
        if (!res.preserveAttempt) {
          writeSavedMarketAttempt(null);
        }
        const entry = getErrorCatalogEntry(res.code);
        setVerdictKind(res.preserveAttempt ? "pending" : "blocked");
        setVerdictTitle(res.preserveAttempt ? "Confirmação pendente." : entry.title);
        setVerdictDesc(res.message);
        setVerdictMeta(`Código: ${res.code}`);
        await loadBook();
        return;
      }

      const nextRecord: MarketAttemptRecord = {
        ...initialAttempt,
        txHash: res.txHash ?? undefined,
        requestId: res.requestId ?? undefined,
        status: res.status,
      };
      if (res.status === "MINED_SUCCESS" || res.status === "MINED_REVERT") {
        writeSavedMarketAttempt(null);
        setVerdictKind(res.status === "MINED_SUCCESS" ? "confirmed" : "reverted");
        setVerdictTitle(
          res.status === "MINED_SUCCESS" ? "Operação confirmada." : "Operação revertida.",
        );
        setVerdictDesc(
          res.status === "MINED_SUCCESS"
            ? `${review.summary} liquidada atomicamente no livro.`
            : "A transação foi revertida na validação final; o estado confirmado do livro foi recarregado.",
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
            : "Tentativa sem hash confirmado. A reconciliação segue pendente.",
        );
        setVerdictMeta(res.txHash ? `Hash: ${abbreviateHex(res.txHash)}` : `Chave: ${idempotencyKey}`);
      }
    } catch {
      setVerdictKind("pending");
      setVerdictTitle("Confirmação pendente.");
      setVerdictDesc(
        "Não foi possível verificar a resposta do envio. A tentativa e sua chave de idempotência foram preservadas.",
      );
      setVerdictMeta(`Chave: ${idempotencyKey}`);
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
        await loadBook();
        setVerdictKind("pending");
        setVerdictTitle("Confirmação pendente.");
        setVerdictDesc(
          "Sem hash confirmado para consultar /api/transactions. O livro foi recarregado mantendo a chave preservada.",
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
        setVerdictTitle(rec.status === "success" ? "Operação confirmada." : "Operação revertida.");
        setVerdictDesc(
          `Recibo canônico no bloco ${rec.blockNumber}. O estado das ofertas e propostas foi atualizado.`,
        );
        setVerdictMeta(`Bloco ${rec.blockNumber} · ${abbreviateHex(rec.txHash)}`);
        await loadBook();
        return;
      }

      setVerdictKind("pending");
      setVerdictTitle("Confirmação pendente.");
      setVerdictDesc("Aguardando recibo canônico desta transação.");
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  function handleCreateOffer() {
    if (!book) return;
    const parsed = parseDecimalToAtoms(newOfferAmount);
    if (!parsed.ok) {
      setFormError(parsed.reason);
      return;
    }
    const hours = Number.parseInt(newOfferHours, 10);
    if (!Number.isFinite(hours) || hours < 1 || hours > 720) {
      setFormError("Informe um prazo entre 1 e 720 horas.");
      return;
    }
    const baseTs = BigInt(book.snapshot.blockTimestamp || "1796016000");
    const expiresAt = (baseTs + BigInt(hours) * 3600n).toString();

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
        senderDisplay: "Vendedor (sessão ativa)",
        recipientDisplay: "Livro de ofertas (sem escrow)",
      },
    );
  }

  function handleCreateProposal() {
    if (!book || !selectedOffer) return;
    const parsedRate = parseDecimalToAtoms(bidRateInput);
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
          requestedExpiresAt: selectedOffer.expiresAt,
          expectedPolicy: book.policyRef,
        },
      },
      {
        summary: `Enviar proposta integral na oferta #${selectedOffer.id}`,
        asset: "EURf",
        amountAtoms: selectedOffer.baseAmountAtoms,
        senderDisplay: "Comprador (sessão ativa)",
        recipientDisplay: `Oferta #${selectedOffer.id} · taxa ${formatAtomsParts(parsedRate.atoms).full} USDf/EURf`,
      },
    );
  }

  function handleApproveSpend() {
    if (!book) return;
    const parsed = parseDecimalToAtoms(allowanceInput);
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
        summary: `Aprovar gasto (allowance) de ${formatAtomsParts(parsed.atoms).compact} ${asset}`,
        asset,
        amountAtoms: parsed.atoms,
        senderDisplay: role === "seller" ? "Vendedor" : "Comprador",
        recipientDisplay: "Contrato MarketBook (somente allowance ERC-20)",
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

  return (
    <section className={styles.section} aria-label="Mercado secundário" data-testid="market-section">
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker}>Mercado secundário · EURf / USDf</p>
          <h1 className={styles.title}>Mercado.</h1>
        </div>

        <div className={styles.headerControls}>
          {book ? (
            <div className={styles.roleSwitch} role="group" aria-label="Perspectiva no mercado">
              <button
                type="button"
                className={`${styles.roleBtn} ${role === "seller" ? styles.roleBtnActive : ""}`}
                aria-pressed={role === "seller"}
                onClick={() => setRole("seller")}
                data-testid="market-role-seller"
              >
                Vendedor (EURf)
              </button>
              <button
                type="button"
                className={`${styles.roleBtn} ${role === "buyer" ? styles.roleBtnActive : ""}`}
                aria-pressed={role === "buyer"}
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
          <p className={styles.unavailableDesc}>Consultando snapshot canônico em /api/offers.</p>
        </div>
      ) : unavailable || !book ? (
        <div className={styles.unavailableBox} data-testid="market-unavailable" role="status">
          <h2 className={styles.unavailableTitle}>Mercado indisponível nesta sessão.</h2>
          <p className={styles.unavailableDesc}>
            {unavailable?.message ?? "O backend de mercado não está ativo neste ambiente."} Nenhuma
            oferta, cotação ou liquidação fictícia é exibida sem resposta real de{" "}
            <code>/api/offers</code>.
          </p>
          <div className={styles.unavailableActions}>
            <button
              type="button"
              className={styles.primaryBtn}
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
                  <span className={styles.balanceLabel}>Allowance EURf</span>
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
                  <span className={styles.balanceLabel}>Allowance USDf</span>
                  <strong className={`${styles.balanceValue} tabular-nums`}>
                    {formatAtomsParts(activeBalances.USDf.allowanceAtoms).compact}
                    <span className={styles.balanceUnit}>USDf</span>
                  </strong>
                </div>
              </div>
              <p className={styles.invariantNote}>
                Sem escrow e sem preenchimento parcial. Allowance autoriza gasto; elegibilidade vem
                do registro.
              </p>
            </div>
          ) : null}

          <div className={styles.workspace}>
            <div className={styles.bookColumn}>
              <div className={styles.columnHeading}>
                <h2 className={styles.subTitle}>Livro de ofertas ({book.offers.length})</h2>
                <span className={`${styles.metaText} tabular-nums`}>
                  Bloco {book.snapshot.blockNumber} · {book.pagesLoaded}{" "}
                  {book.pagesLoaded === 1 ? "página" : "páginas"}
                </span>
              </div>

              {book.offers.length === 0 ? (
                <p className={styles.metaText}>
                  Nenhuma oferta aberta no snapshot atual.{" "}
                  {role === "seller" ? "Crie uma oferta integral abaixo." : "Aguardando ofertas."}
                </p>
              ) : (
                <div className={styles.offerList} role="list">
                  {book.offers.map((offer) => {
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
                              <dt>Valor bruto</dt>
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
                              <dt>Penalidade comercial</dt>
                              <dd className="tabular-nums">
                                {formatAtomsParts(proposal.terms.penaltyAtoms).full} USDf
                              </dd>
                            </div>
                            <div className={`${styles.breakdownRow} ${styles.breakdownHighlight}`}>
                              <dt>Líquido do vendedor</dt>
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
                          </dl>

                          <p className={styles.termsHashLine}>
                            termsHash: {abbreviateHex(proposal.terms.termsHash, 12, 10)}
                          </p>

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
                          value={newOfferAmount}
                          onChange={(e) => {
                            setNewOfferAmount(e.target.value);
                            setFormError(null);
                          }}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="market-offer-hours">Validade (horas)</label>
                        <input
                          id="market-offer-hours"
                          type="number"
                          min={1}
                          max={720}
                          value={newOfferHours}
                          onChange={(e) => setNewOfferHours(e.target.value)}
                        />
                      </div>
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
                    <div className={styles.formRow}>
                      <div className={styles.field}>
                        <label htmlFor="market-bid-rate">Cotação (USDf / EURf)</label>
                        <input
                          id="market-bid-rate"
                          type="text"
                          inputMode="decimal"
                          value={bidRateInput}
                          onChange={(e) => {
                            setBidRateInput(e.target.value);
                            setFormError(null);
                          }}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="market-allowance-input">Allowance USDf</label>
                        <input
                          id="market-allowance-input"
                          type="text"
                          inputMode="decimal"
                          value={allowanceInput}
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
                        Aprovar allowance USDf
                      </button>
                    </div>
                  </>
                )}

                {role === "seller" ? (
                  <div className={styles.inlineActions}>
                    <div className={styles.field}>
                      <label htmlFor="market-seller-allowance">Allowance EURf</label>
                      <input
                        id="market-seller-allowance"
                        type="text"
                        inputMode="decimal"
                        value={allowanceInput}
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
                      Aprovar allowance EURf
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

            <RuleVerdict
              kind={attempt && verdictKind === "idle" ? "pending" : verdictKind}
              headingLeft="Verificação de mercado"
              headingRight={`${networkLabel} · época ${book.policyRef.activationEpoch}`}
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
              secondaryLink={
                attempt?.txHash && book.chainId === "11155111"
                  ? {
                      label: "Ver tentativa na Sepolia",
                      href: `${SEPOLIA_EXPLORER_TX_BASE}${attempt.txHash}`,
                    }
                  : null
              }
            />
          </div>

          {book.history.length > 0 ? (
            <div className={styles.historyBlock} data-testid="market-history">
              <h2 className={styles.subTitle}>Eventos confirmados no livro ({book.history.length})</h2>
              <ul className={styles.historyList}>
                {book.history.slice(0, 12).map((item) => (
                  <li key={item.key} className={styles.historyItem}>
                    <span>{item.event}</span>
                    <span className={`${styles.mono} tabular-nums`}>
                      Bloco {item.blockNumber} · log {item.logIndex} · {abbreviateHex(item.txHash, 8, 6)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}

      <ConfirmTransferDialog
        open={pendingReview !== null}
        asset={pendingReview?.asset ?? "EURf"}
        amountAtoms={pendingReview?.amountAtoms ?? "0"}
        senderDisplay={pendingReview?.senderDisplay ?? ""}
        recipientDisplay={pendingReview?.recipientDisplay ?? ""}
        policyContext={
          pendingReview
            ? `Época ${pendingReview.preflight.policyRef.activationEpoch} · bloco ${pendingReview.preflight.snapshot.blockNumber}`
            : ""
        }
        sourceLabel="Consulta on-chain (eth_call)"
        networkLabel={networkLabel}
        confirmLabel="Confirmar ação"
        note="Aceite e liquidação ocorrem juntos em transação atômica. Qualquer regra violada reverte o estado inteiro."
        submitting={busy}
        onCancel={() => setPendingReview(null)}
        onConfirm={() => void executePendingReview()}
      />
    </section>
  );
}

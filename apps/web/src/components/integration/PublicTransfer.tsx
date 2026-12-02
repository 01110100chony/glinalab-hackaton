"use client";

import { useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import type { Asset, Hash32, PolicyConfigJson, RecipientRole } from "@lapllace/contracts-api";
import {
  projectTransactionEvidence,
  projectTransferEvidence,
} from "@lapllace/contracts-api/execution-evidence";
import { EditorialOpening } from "../assembly/EditorialOpening";
import type { LapLaceAssemblyHandle } from "../assembly/LapLaceAssembly";
import { SectionAssemblyStage } from "../assembly/SectionAssemblyStage";
import { EconomicsLab } from "../economics/EconomicsLab";
import { EvidenceCenter } from "../evidence/EvidenceCenter";
import {
  ExecutionInspectorDrawer,
  type ExecutionInspectorData,
} from "../inspector/ExecutionInspectorDrawer";
import { MarketWorkspace } from "../market/MarketWorkspace";
import { PolicyStudio } from "../policy/PolicyStudio";
import { ReserveMonitor } from "../reserve/ReserveMonitor";
import { AppShell, type WorkspaceSection } from "../shell/AppShell";
import { ConfirmTransferDialog } from "../transfer/ConfirmTransferDialog";
import { EvidenceDrawer, type EvidenceViewModel } from "../transfer/EvidenceDrawer";
import { RuleVerdict, type CompactRuleRow, type VerdictKind } from "../transfer/RuleVerdict";
import { LifecycleStepper, type LifecycleStepItem } from "../transfer/LifecycleStepper";
import { SessionActivityTable, type ActivityRowItem } from "../transfer/SessionActivityTable";
import { ActivityIcon, ArrowRightIcon, ArrowUpRightIcon, LockIcon, RotateCcwIcon } from "../ui/Icons";
import { abbreviateHex, formatAtomsParts, formatBrasiliaTimestamp } from "./atoms";
import {
  buildPublicRuleRows,
  derivePublicConcentration,
  describePublicReason,
  isValidHexHash,
  parseDemoSessionResponse,
  parseReceiptResponse,
  parseTransferReadResponse,
  PUBLIC_DEMO_AMOUNT_ATOMS,
  PUBLIC_JOURNAL_KEY,
  SEPOLIA_EXPLORER_TX_BASE,
  SEPOLIA_POLICY_DEPLOY_TX,
  SEPOLIA_REGISTRY_DEPLOY_TX,
  TRANSFER_ACTION_SCOPE,
  TRANSFER_SCOPE_HEADER,
  type ParsedReceiptResult,
  type ParsedTransferRead,
  type PublicAttemptRecord,
} from "./publicTransferClient";
import styles from "./PublicTransfer.module.css";

const RECIPIENT_META: Record<
  RecipientRole,
  { label: string; initials: string; detail: string; warning?: boolean }
> = {
  approved: {
    label: "Participante aprovado",
    initials: "AP",
    detail: "Conta elegível · rota permitida na política inicial",
  },
  "not-approved": {
    label: "Participante sem aprovação",
    initials: "NA",
    detail: "Sem habilitação vigente no registro de elegibilidade",
    warning: true,
  },
  "blocked-jurisdiction": {
    label: "Jurisdição bloqueada",
    initials: "JB",
    detail: "Rota direcional restrita na matriz de jurisdições",
    warning: true,
  },
  "concentration-target": {
    label: "Grupo próximo do limite",
    initials: "CL",
    detail: "Posição agregada próxima ao teto de 25% do grupo",
  },
};

const SEPOLIA_INITIAL_POLICY: PolicyConfigJson = {
  formatVersion: "1",
  eur: { capBps: "2500", lockDurationSeconds: "604800" },
  usd: { capBps: "2500", lockDurationSeconds: "604800" },
  pairsMask: "1632",
};

const SEPOLIA_DEPLOY_LINKS = [
  {
    label: "Ver implantação da política",
    href: `${SEPOLIA_EXPLORER_TX_BASE}${SEPOLIA_POLICY_DEPLOY_TX}`,
  },
  {
    label: "Ver implantação do registro de elegibilidade",
    href: `${SEPOLIA_EXPLORER_TX_BASE}${SEPOLIA_REGISTRY_DEPLOY_TX}`,
  },
] as const;

function readJournalSnapshot(): string | null {
  try {
    return window.sessionStorage.getItem(PUBLIC_JOURNAL_KEY) ?? "";
  } catch {
    return null;
  }
}

function subscribeJournal(notify: () => void) {
  window.addEventListener("lapllace-attempt", notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener("lapllace-attempt", notify);
    window.removeEventListener("storage", notify);
  };
}

function persistAttempt(value: PublicAttemptRecord | null) {
  try {
    if (value) {
      window.sessionStorage.setItem(PUBLIC_JOURNAL_KEY, JSON.stringify(value));
    } else {
      window.sessionStorage.removeItem(PUBLIC_JOURNAL_KEY);
    }
    window.dispatchEvent(new Event("lapllace-attempt"));
  } catch {
    // Ignore storage unavailability
  }
}

function parseSavedAttempt(raw: string | null): PublicAttemptRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PublicAttemptRecord>;
    if (typeof parsed.id !== "string" || parsed.id.length === 0) return null;
    if (parsed.scope && parsed.scope !== TRANSFER_ACTION_SCOPE) return null;
    return {
      id: parsed.id,
      scope: TRANSFER_ACTION_SCOPE,
      txHash: isValidHexHash(parsed.txHash) ? parsed.txHash : undefined,
      asset: parsed.asset === "EURf" || parsed.asset === "USDf" ? parsed.asset : undefined,
      recipientRole: parsed.recipientRole,
      amountAtoms: parsed.amountAtoms,
      createdAtEpoch: parsed.createdAtEpoch,
      lastStatus: parsed.lastStatus,
      recoverable: parsed.recoverable === true && !isValidHexHash(parsed.txHash),
    };
  } catch {
    return null;
  }
}

function buildEvidenceFromRead(read: ParsedTransferRead): EvidenceViewModel {
  const rec = RECIPIENT_META[read.recipientRole];
  const reason = read.primaryReason ?? read.administrativeCode;
  const technicalFields: Array<{ label: string; value: string }> = [
    { label: "Quantidade em atoms (10^-6)", value: read.amountAtoms },
    { label: "Origem técnica", value: read.origin },
    { label: "Bloco consultado", value: read.snapshot.blockNumber },
    { label: "Hash do bloco", value: read.snapshot.blockHash },
    { label: "Manifesto verificado", value: read.snapshot.manifestHash },
    { label: "Época da política", value: read.policyRef.activationEpoch },
    { label: "Hash da política (configHash)", value: read.policyRef.configHash },
  ];
  if (read.requestId) {
    technicalFields.push({ label: "ID da consulta", value: read.requestId });
  }
  if (read.failureMask !== null) {
    technicalFields.push({ label: "failureMask", value: String(read.failureMask) });
  }
  if (read.maxIncomingAtoms) {
    technicalFields.push({ label: "maxIncomingAtoms", value: read.maxIncomingAtoms });
  }

  return {
    kicker: read.ownLease ? "Sessão Sepolia" : "Consulta pública",
    title: "Evidência da consulta.",
    outcomeLabel: read.allowed
      ? "Permitida na consulta"
      : reason
        ? `Bloqueada (${reason})`
        : "Bloqueada na consulta",
    outcomeTone: read.allowed ? "ok" : "danger",
    asset: read.asset,
    amountAtoms: read.amountAtoms,
    senderDisplay: read.sender?.groupId
      ? `Remetente da sessão · ${read.sender.groupId}`
      : read.ownLease
        ? "Instância reservada (Sepolia)"
        : "Instância pública de referência",
    recipientDisplay: rec.label,
    timestampDisplay: read.snapshot.blockTimestamp
      ? formatBrasiliaTimestamp(read.snapshot.blockTimestamp)
      : `Bloco ${read.snapshot.blockNumber}`,
    sourceLabel: read.ownLease
      ? "Consulta on-chain na sessão reservada (eth_call)"
      : "Consulta pública de referência (eth_call)",
    networkLabel: `Sepolia (${read.chainId})`,
    note: "Uma consulta em leitura valida as regras no bloco indicado e não envia ativos.",
    rules: buildPublicRuleRows(read),
    technicalFields,
    rawPayload: read.raw,
  };
}

const PUBLIC_PENDING_RULES: ReadonlyArray<CompactRuleRow> = [
  { id: "eligibility", label: "Participantes", status: "A verificar", passed: false, state: "pending" },
  { id: "jurisdiction", label: "Jurisdição", status: "A verificar", passed: false, state: "pending" },
  { id: "lockup", label: "Carência", status: "A verificar", passed: false, state: "pending" },
  { id: "concentration", label: "Concentração", status: "A verificar", passed: false, state: "pending" },
];

export function PublicTransfer({
  operational,
  initialSection = "transfer",
}: {
  operational: boolean;
  initialSection?: WorkspaceSection;
}) {
  const workspaceAssemblyRef = useRef<LapLaceAssemblyHandle | null>(null);
  const lockRef = useRef(false);

  const [activeSection, setActiveSection] = useState<WorkspaceSection>(initialSection);

  const [asset, setAsset] = useState<Asset>("EURf");
  const [role, setRole] = useState<RecipientRole>("approved");
  const [lease, setLease] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);

  const [lastRead, setLastRead] = useState<ParsedTransferRead | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [verdictKind, setVerdictKind] = useState<VerdictKind>("idle");
  const [verdictTitle, setVerdictTitle] = useState("Pronto para consulta.");
  const [verdictDesc, setVerdictDesc] = useState(
    "Consulte as quatro regras na instância de referência sem consumir vaga.",
  );
  const [statusMeta, setStatusMeta] = useState<string>("");

  const [reviewOpen, setReviewOpen] = useState(false);
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceViewModel | null>(null);
  const [inspectorData, setInspectorData] = useState<ExecutionInspectorData | null>(null);
  const [activity, setActivity] = useState<ActivityRowItem[]>([]);

  const attemptRaw = useSyncExternalStore(subscribeJournal, readJournalSnapshot, () => null);
  const savedAttempt = useMemo(() => parseSavedAttempt(attemptRaw), [attemptRaw]);
  const txHash = savedAttempt?.txHash ?? null;

  async function runExclusive(work: () => Promise<void>) {
    if (lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    try {
      await work();
    } catch {
      setVerdictKind("pending");
      setVerdictTitle("Confirmação pendente.");
      setVerdictDesc(
        "Não foi possível verificar a resposta. Consulte o estado antes de prosseguir.",
      );
      setStatusMeta("Não foi possível verificar a resposta. A chave da tentativa foi preservada.");
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  function resetDecisionOnEdit() {
    setConfirmation(false);
    setReviewOpen(false);
    if (lastRead) {
      setIsStale(true);
      setVerdictKind("stale");
      setVerdictTitle("Verifique novamente.");
      setVerdictDesc("Os dados mudaram. Consulte as regras para o par selecionado.");
      setStatusMeta("");
    }
  }

  async function consult(ownLease: boolean) {
    setConfirmation(false);
    setReviewOpen(false);
    const payload = {
      action: "TRANSFER" as const,
      args: { asset, recipientRole: role, amountAtoms: PUBLIC_DEMO_AMOUNT_ATOMS },
    };

    const response = ownLease
      ? await fetch("/api/preflight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      : await fetch(
        `/api/public/transfer?${new URLSearchParams({ asset, recipientRole: role }).toString()}`,
        { credentials: "omit" },
      );

    if (!response.ok) {
      setLastRead(null);
      setIsStale(false);
      setVerdictKind("unavailable");
      if (ownLease) {
        setVerdictTitle("Consulta da sessão indisponível.");
        setVerdictDesc("Consulta da sessão indisponível ou expirada.");
        setStatusMeta(
          response.status === 401 || response.status === 403
            ? "Sessão expirada ou não autorizada."
            : "Serviço de consulta indisponível no momento.",
        );
      } else {
        setVerdictTitle("Consulta pública indisponível.");
        setVerdictDesc("Os recibos publicados na Sepolia continuam acessíveis.");
        setStatusMeta("Consulta pública indisponível. Os recibos publicados continuam acessíveis.");
      }
      return;
    }

    const raw: unknown = await response.json();
    const parsed = parseTransferReadResponse(raw, {
      ownLease,
      asset,
      recipientRole: role,
      amountAtoms: PUBLIC_DEMO_AMOUNT_ATOMS,
    });
    if (!parsed) {
      throw new Error("Resposta fora do contrato canônico.");
    }

    setLastRead(parsed);
    setIsStale(false);
    const reason = parsed.primaryReason ?? parsed.administrativeCode;
    const evidence = buildEvidenceFromRead(parsed);

    if (parsed.allowed) {
      setVerdictKind("allowed");
      setVerdictTitle("Dentro das regras.");
      setVerdictDesc(
        ownLease
          ? "4 regras atendidas na sessão reservada. Confirme o envio quando desejar."
          : "4 regras atendidas na consulta pública. Inicie uma sessão para enviar.",
      );
      setStatusMeta(
        `${ownLease ? "Sessão reservada" : "Consulta pública"} · 30 ${asset} permitida no bloco ${parsed.snapshot.blockNumber}. Política época ${parsed.policyRef.activationEpoch}.`,
      );
      setConfirmation(ownLease);
    } else {
      const human = describePublicReason(parsed);
      setVerdictKind("blocked");
      setVerdictTitle(human.title);
      setVerdictDesc(human.description);
      setStatusMeta(
        `${ownLease ? "Sessão reservada" : "Consulta pública"} · bloqueada (${reason ?? "REGRA"}) no bloco ${parsed.snapshot.blockNumber}. Política época ${parsed.policyRef.activationEpoch}.`,
      );
      setConfirmation(false);
    }

    setActivity((prev) => [
      {
        id: parsed.requestId ?? `read-${parsed.snapshot.blockNumber}-${Date.now()}`,
        kind: "QUERY",
        timestampDisplay: evidence.timestampDisplay,
        asset: parsed.asset,
        amountAtoms: parsed.amountAtoms,
        counterparty: RECIPIENT_META[parsed.recipientRole].label,
        outcomeLabel: parsed.allowed ? "Permitida na consulta" : describePublicReason(parsed).title.replace(/\.$/, ""),
        tone: parsed.allowed ? "ok" : "danger",
        sourceTag: ownLease ? "Sessão · eth_call" : "Pública · eth_call",
        evidence,
      },
      ...prev,
    ]);
  }

  async function acquireLease() {
    setConfirmation(false);
    setLastRead(null);
    setIsStale(false);

    // Challenge does not allocate an instance. Acquisition is the explicit POST.
    const challenge = await fetch("/api/demo-sessions", { cache: "no-store" });
    if (!challenge.ok) {
      setVerdictKind("unavailable");
      setVerdictTitle("Admissão indisponível.");
      setVerdictDesc("Admissão de sessões indisponível no momento.");
      setStatusMeta("Admissão de sessões indisponível.");
      return;
    }

    const response = await fetch("/api/demo-sessions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Lapllace-Intent": "start-transaction",
      },
      body: JSON.stringify({ scenario: "transfer" }),
    });

    if (!response.ok) {
      setVerdictKind("unavailable");
      setVerdictTitle(
        response.status === 429 ? "Limite de admissões atingido." : "Nenhuma sessão disponível.",
      );
      const desc =
        response.status === 429
          ? "Limite de admissões atingido. Continue explorando em modo de leitura."
          : "Nenhuma sessão disponível. As consultas públicas continuam acessíveis.";
      setVerdictDesc(desc);
      setStatusMeta(desc);
      return;
    }

    const sessionBody: unknown = await response.json();
    const parsedSession = parseDemoSessionResponse(sessionBody);
    if (!parsedSession.ok) {
      setVerdictKind("unavailable");
      setVerdictTitle("Sessão real indisponível.");
      setVerdictDesc(
        parsedSession.reason === "synthetic"
          ? "O ambiente respondeu em modo sintético. Sessões reais na Sepolia estão indisponíveis."
          : "Resposta de sessão fora do contrato esperado.",
      );
      setStatusMeta("Sessão real indisponível.");
      return;
    }

    setLease(true);
    await consult(true);
  }

  async function handleStartSession() {
    if (typeof navigator !== "undefined" && navigator.locks) {
      await navigator.locks.request("lapllace-g1-admission", acquireLease);
    } else {
      await acquireLease();
    }
  }

  async function handleSubmitTransfer() {
    if (!lease || !confirmation || readJournalSnapshot() !== "") return;
    setConfirmation(false);
    setReviewOpen(false);

    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `tx-${Date.now()}`;
    const attemptRecord: PublicAttemptRecord = {
      id,
      scope: TRANSFER_ACTION_SCOPE,
      asset,
      recipientRole: role,
      amountAtoms: PUBLIC_DEMO_AMOUNT_ATOMS,
      recoverable: false,
    };
    persistAttempt(attemptRecord);

    const response = await fetch("/api/demo-actions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": id,
      },
      body: JSON.stringify({
        action: "TRANSFER",
        args: { asset, recipientRole: role, amountAtoms: PUBLIC_DEMO_AMOUNT_ATOMS },
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      txHash?: string;
      status?: string;
      code?: string;
      requestId?: string;
      details?: { txHash?: string; status?: string };
    };

    if (response.status === 422) {
      persistAttempt(null);
      setVerdictKind("blocked");
      setVerdictTitle("Operação negada na revalidação.");
      setVerdictDesc("A transferência foi negada na revalidação do envio. Consulte a sessão novamente.");
      setStatusMeta("Operação negada na revalidação do envio. Consulte a sessão novamente.");
      return;
    }

    const foundHash = data.txHash ?? data.details?.txHash;
    if (isValidHexHash(foundHash)) {
      attemptRecord.txHash = foundHash;
      attemptRecord.recoverable = false;
      persistAttempt(attemptRecord);
      setVerdictKind("pending");
      setVerdictTitle("Tentativa registrada.");
      setVerdictDesc("Envio submetido à Sepolia. Consulte o recibo para confirmar o bloco.");
      setStatusMeta(`Tentativa registrada (${abbreviateHex(foundHash)}). Consulte o recibo.`);
    } else {
      attemptRecord.lastStatus = data.status === "CREATED" ? "CREATED" : "UNKNOWN";
      attemptRecord.recoverable = false;
      persistAttempt(attemptRecord);
      setVerdictKind("pending");
      setVerdictTitle("Confirmação pendente.");
      setVerdictDesc("Confirmação ainda não localizada. Consulte o estado pela mesma chave sem reenviar.");
      setStatusMeta("Tentativa sem hash confirmado. A reconciliação da sessão está pendente.");
    }
  }

  function applyTerminalReceipt(
    attemptItem: PublicAttemptRecord,
    parsed: Extract<ParsedReceiptResult, { state: "mined" }>,
  ) {
    persistAttempt({
      ...attemptItem,
      txHash: parsed.txHash,
      lastStatus: parsed.status === "success" ? "MINED_SUCCESS" : "MINED_REVERT",
      recoverable: false,
    });

    const succeeded = parsed.status === "success";
    const resolvedAsset = attemptItem.asset ?? asset;
    const resolvedRole = attemptItem.recipientRole ?? role;

    setVerdictKind(succeeded ? "confirmed" : "reverted");
    setVerdictTitle(succeeded ? "Transferência confirmada." : "Transferência revertida.");
    setVerdictDesc(
      succeeded
        ? `Liquidação confirmada no bloco ${parsed.blockNumber} da Sepolia.`
        : `Operação recusada pelo contrato no bloco ${parsed.blockNumber}. Os saldos foram preservados.`,
    );
    setStatusMeta(
      `Recibo no bloco ${parsed.blockNumber} · ${succeeded ? "transferência confirmada" : "transferência revertida"}.`,
    );

    const receiptEvidence: EvidenceViewModel = {
      kicker: "Recibo canônico",
      title: succeeded ? "Comprovante da transferência." : "Comprovante de reversão.",
      outcomeLabel: succeeded ? "Transferência confirmada" : "Transferência revertida",
      outcomeTone: succeeded ? "ok" : "danger",
      asset: resolvedAsset,
      amountAtoms: attemptItem.amountAtoms ?? PUBLIC_DEMO_AMOUNT_ATOMS,
      senderDisplay: "Instância reservada (Sepolia)",
      recipientDisplay: RECIPIENT_META[resolvedRole].label,
      timestampDisplay: `Bloco ${parsed.blockNumber}`,
      sourceLabel: "Recibo confirmado em bloco (receipt)",
      networkLabel: "Sepolia (11155111)",
      note: succeeded
        ? "Recibo confirmado na testnet Sepolia. Ativos fictícios sem valor monetário."
        : "A execução reverteu em contrato; nenhuma movimentação de saldo ocorreu.",
      explorerUrl: `${SEPOLIA_EXPLORER_TX_BASE}${parsed.txHash}`,
      explorerLabel: "Ver transação na Sepolia",
      technicalFields: [
        { label: "Quantidade em atoms (10^-6)", value: attemptItem.amountAtoms ?? PUBLIC_DEMO_AMOUNT_ATOMS },
        { label: "Origem técnica", value: "receipt" },
        { label: "Escopo da leitura", value: TRANSFER_ACTION_SCOPE },
        { label: "Status do recibo", value: parsed.status },
        { label: "Bloco", value: parsed.blockNumber },
        { label: "Hash do bloco", value: parsed.blockHash },
        { label: "Hash da transação", value: parsed.txHash },
        { label: "Chave de idempotência", value: attemptItem.id },
      ],
      rawPayload: parsed.raw,
    };

    setActivity((prev) => {
      const nextRow: ActivityRowItem = {
        id: `attempt-${attemptItem.id}`,
        kind: "TRANSFER",
        timestampDisplay: `Bloco ${parsed.blockNumber}`,
        asset: resolvedAsset,
        amountAtoms: attemptItem.amountAtoms ?? PUBLIC_DEMO_AMOUNT_ATOMS,
        counterparty: RECIPIENT_META[resolvedRole].label,
        outcomeLabel: succeeded ? "Transferência confirmada" : "Transferência revertida",
        tone: succeeded ? "ok" : "danger",
        sourceTag: "Recibo",
        evidence: receiptEvidence,
      };
      const idx = prev.findIndex(
        (item) => item.id === `attempt-${attemptItem.id}` || item.id === `receipt-${parsed.txHash}`,
      );
      if (idx === -1) return [nextRow, ...prev];
      const updated = [...prev];
      updated[idx] = nextRow;
      return updated;
    });
  }

  async function handleCheckReceipt() {
    if (!savedAttempt) return;
    const response = txHash
      ? await fetch(`/api/transactions/${txHash}`, {
        cache: "no-store",
        headers: { [TRANSFER_SCOPE_HEADER]: TRANSFER_ACTION_SCOPE },
      })
      : await fetch("/api/demo-actions", {
        cache: "no-store",
        headers: {
          "Idempotency-Key": savedAttempt.id,
          [TRANSFER_SCOPE_HEADER]: TRANSFER_ACTION_SCOPE,
        },
      });

    if (!response.ok) {
      // Only a hashless own-session GET /api/demo-actions returning 404 may offer explicit recovery.
      const canRecover =
        !txHash &&
        response.status === 404 &&
        savedAttempt.scope === TRANSFER_ACTION_SCOPE &&
        Boolean(savedAttempt.asset && savedAttempt.recipientRole && savedAttempt.amountAtoms);
      persistAttempt({
        ...savedAttempt,
        recoverable: canRecover,
      });
      setVerdictKind("pending");
      setVerdictTitle("Recibo indisponível.");
      setVerdictDesc(
        canRecover
          ? "Recibo indisponível para esta chave sem hash. Retome o mesmo envio explicitamente ou consulte novamente."
          : "Recibo indisponível para esta sessão de demonstração no momento. A tentativa e a chave foram preservadas.",
      );
      setStatusMeta("Recibo indisponível para esta sessão.");
      return;
    }

    const raw: unknown = await response.json();
    const parsed = parseReceiptResponse(raw, txHash);

    if (parsed.state === "pending") {
      const discoveredHash = !txHash && parsed.txHash ? parsed.txHash : undefined;
      const canRecover =
        !txHash && !discoveredHash && parsed.statusLabel === "CREATED" &&
        Boolean(savedAttempt.asset && savedAttempt.recipientRole && savedAttempt.amountAtoms);
      persistAttempt({
        ...savedAttempt,
        ...(discoveredHash ? { txHash: discoveredHash } : {}),
        recoverable: canRecover,
      });
      setVerdictKind("pending");
      setVerdictTitle("Confirmação pendente.");
      setVerdictDesc(
        canRecover
          ? "A intenção permanece registrada sem assinatura concluída. Você pode retomar o envio com a mesma chave ou consultar novamente."
          : "Confirmação ainda não localizada. Aguarde o recibo canônico desta tentativa na Sepolia sem reenviar.",
      );
      setStatusMeta(
        parsed.statusLabel
          ? `Estado ${parsed.statusLabel} · aguardando recibo canônico.`
          : "Aguardando recibo canônico.",
      );
      return;
    }

    if (parsed.state === "invalid") {
      setVerdictKind("pending");
      setVerdictTitle("Confirmação pendente.");
      setVerdictDesc("Aguardando recibo canônico compatível com esta tentativa.");
      setStatusMeta("Aguardando recibo canônico.");
      return;
    }

    applyTerminalReceipt(savedAttempt, parsed);
  }

  async function handleRecoverAction() {
    if (
      !savedAttempt ||
      savedAttempt.txHash ||
      !savedAttempt.recoverable ||
      !savedAttempt.asset ||
      !savedAttempt.recipientRole ||
      !savedAttempt.amountAtoms
    ) {
      return;
    }

    const response = await fetch("/api/demo-actions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": savedAttempt.id,
        "X-Lapllace-Intent": "recover-action",
      },
      body: JSON.stringify({
        action: "TRANSFER",
        args: {
          asset: savedAttempt.asset,
          recipientRole: savedAttempt.recipientRole,
          amountAtoms: savedAttempt.amountAtoms,
        },
      }),
    });

    const raw: unknown = await response.json().catch(() => null);
    if (response.status === 422) {
      persistAttempt(null);
      setVerdictKind("blocked");
      setVerdictTitle("Operação negada na revalidação.");
      setVerdictDesc("Na retomada, a política vigente recusou a operação. Realize uma nova consulta.");
      setStatusMeta("Retomada recusada na revalidação (422).");
      return;
    }
    if (!response.ok) {
      persistAttempt({ ...savedAttempt, recoverable: false });
      setVerdictKind("pending");
      setVerdictTitle(response.status === 401 || response.status === 403 ? "Sessão expirada ou não autorizada." : "Confirmação pendente.");
      setVerdictDesc(
        response.status === 401 || response.status === 403
          ? "A sessão de demonstração não autoriza retomar esta chave agora. Inicie nova consulta se necessário."
          : "A retomada explícita não concluiu. Consulte o estado antes de qualquer outra ação.",
      );
      setStatusMeta(`Retomada retornou HTTP ${response.status}; chave preservada.`);
      return;
    }

    const parsed = parseReceiptResponse(raw, null);
    if (parsed.state === "mined") {
      applyTerminalReceipt(savedAttempt, parsed);
      return;
    }

    if (parsed.state === "pending" && parsed.txHash) {
      persistAttempt({
        ...savedAttempt,
        txHash: parsed.txHash,
        recoverable: false,
      });
      setVerdictKind("pending");
      setVerdictTitle("Tentativa registrada.");
      setVerdictDesc("Retomada registrada na Sepolia com a mesma chave. Consulte o recibo.");
      setStatusMeta(`Tentativa retomada (${abbreviateHex(parsed.txHash)}). Consulte o recibo.`);
      return;
    }

    persistAttempt({ ...savedAttempt, recoverable: false });
    setVerdictKind("pending");
    setVerdictTitle("Confirmação pendente.");
    setVerdictDesc("Retomada em processamento. Acompanhe pelo botão Verificar recibo sem reenviar.");
    setStatusMeta("Retomada enviada com a chave original.");
  }

  function handleQuerySubmit(event: FormEvent) {
    event.preventDefault();
    void runExclusive(() => consult(lease));
  }

  const recipientInfo = RECIPIENT_META[role];
  const concentrationProps = useMemo(() => {
    if (!lastRead || isStale) return null;
    return derivePublicConcentration(lastRead, recipientInfo.label);
  }, [isStale, lastRead, recipientInfo.label]);

  const ruleRows = useMemo(() => {
    if (!lastRead || isStale) return [...PUBLIC_PENDING_RULES];
    return buildPublicRuleRows(lastRead);
  }, [isStale, lastRead]);

  function openPublicInspector() {
    if (!lastRead) return;
    const transfer = projectTransferEvidence({
      origin: "eth_call",
      requestId: lastRead.requestId ?? `public-${lastRead.snapshot.blockNumber}`,
      chainId: lastRead.chainId,
      snapshot: {
        blockNumber: lastRead.snapshot.blockNumber,
        blockHash: lastRead.snapshot.blockHash as Hash32,
        blockTimestamp: lastRead.snapshot.blockTimestamp ?? "0",
        manifestHash: lastRead.snapshot.manifestHash as Hash32,
      },
      policyRef: {
        configHash: lastRead.policyRef.configHash as Hash32,
        activationEpoch: lastRead.policyRef.activationEpoch,
      },
      asset: lastRead.asset,
      recipientRole: lastRead.recipientRole,
      amountAtoms: lastRead.amountAtoms,
      materialResult: {
        allowed: lastRead.allowed,
        failureMask: lastRead.failureMask !== null ? String(lastRead.failureMask) : lastRead.allowed ? "0" : "1",
        primaryReason: lastRead.primaryReason ?? null,
        availableAt: lastRead.availableAt ?? "0",
        maxIncomingAtoms: lastRead.maxIncomingAtoms ?? "0",
      },
      administrativeResult: {
        allowed: lastRead.administrativeAllowed,
        code: lastRead.administrativeCode ?? null,
      },
      ...(lastRead.sender?.groupId && lastRead.sender.balanceAtoms
        ? {
            sender: {
              groupId: lastRead.sender.groupId,
              balanceAtoms: lastRead.sender.balanceAtoms,
              groupBalanceAtoms: lastRead.sender.balanceAtoms,
            },
          }
        : {}),
      ...(lastRead.recipient?.groupId && lastRead.recipient.groupBalanceAtoms
        ? {
            recipient: {
              groupId: lastRead.recipient.groupId,
              balanceAtoms: lastRead.recipient.groupBalanceAtoms,
              groupBalanceAtoms: lastRead.recipient.groupBalanceAtoms,
            },
          }
        : {}),
      ...(lastRead.supplyAtoms ? { supplyAtoms: lastRead.supplyAtoms } : {}),
    });

    const transaction = savedAttempt
      ? projectTransactionEvidence(
          {
            requestId: savedAttempt.id,
            status: savedAttempt.lastStatus ?? "UNKNOWN",
            txHash: savedAttempt.txHash as Hash32 | undefined,
          },
          undefined,
          "observed",
        )
      : null;

    setInspectorData({
      title: `Fluxo na Sepolia · 30,00 ${lastRead.asset}`,
      subtitle: `${lastRead.ownLease ? "Sessão reservada" : "Consulta pública"} → ${RECIPIENT_META[lastRead.recipientRole].label}`,
      transfer,
      transaction,
    });
  }

  // If a saved attempt was loaded from sessionStorage after a page refresh, surface pending state clearly.
  const effectiveVerdictKind: VerdictKind =
    savedAttempt && verdictKind === "idle" ? "pending" : verdictKind;
  const effectiveVerdictTitle = busy
    ? "Consultando…"
    : savedAttempt && verdictKind === "idle"
      ? "Confirmação pendente."
      : verdictTitle;
  const effectiveVerdictDesc =
    savedAttempt && verdictKind === "idle"
      ? txHash
        ? "Tentativa anterior preservada após recarregar a página. Consulte o recibo sem reenviar."
        : "Tentativa pendente de reconciliação preservada após recarregar a página."
      : verdictDesc;

  const senderBalanceText = lastRead?.sender?.balanceAtoms
    ? `${formatAtomsParts(lastRead.sender.balanceAtoms).compact} ${lastRead.asset}`
    : null;

  const lifecycleSteps: LifecycleStepItem[] = [
    {
      id: "consult",
      label: "1. Consultar regras",
      stateLabel:
        savedAttempt || (lastRead && !isStale && lastRead.allowed)
          ? "Elegível"
          : lastRead && !isStale && !lastRead.allowed
            ? "Restrição encontrada"
            : isStale
              ? "Requer nova consulta"
              : "Leitura sem reserva",
      tone:
        savedAttempt || (lastRead && !isStale && lastRead.allowed)
          ? "done"
          : lastRead && !isStale && !lastRead.allowed
            ? "danger"
            : isStale || effectiveVerdictKind === "unavailable"
              ? "warn"
              : "active",
    },
    {
      id: "confirm",
      label: "2. Confirmar operação",
      stateLabel: savedAttempt
        ? savedAttempt.recoverable
          ? "Retomada disponível"
          : "Intenção registrada"
        : lease && confirmation
          ? "Pronto para envio"
          : lease
            ? "Sessão ativa"
            : "Aguarda sessão",
      tone: savedAttempt
        ? savedAttempt.recoverable
          ? "warn"
          : "done"
        : lease && confirmation
          ? "active"
          : "idle",
    },
    {
      id: "receipt",
      label: "3. Recibo verificável",
      stateLabel:
        effectiveVerdictKind === "confirmed"
          ? "Confirmado na rede"
          : effectiveVerdictKind === "reverted"
            ? "Recusado em bloco"
            : savedAttempt
              ? txHash
                ? "Aguardando bloco"
                : "Sem hash confirmado"
              : "Prova on-chain",
      tone:
        effectiveVerdictKind === "confirmed"
          ? "done"
          : effectiveVerdictKind === "reverted"
            ? "danger"
            : savedAttempt
              ? "warn"
              : "idle",
    },
  ];

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      showMarket={true}
      activityCount={activity.length}
      environmentKind={lease ? "sepolia-session" : "sepolia-read"}
      environmentLabel={
        lease ? "Sessão Sepolia · Ativos fictícios" : "Consulta Sepolia · Ativos fictícios"
      }
      suppressLiveRegion={true}
      footerLeft={
        <span>
          {lease ? "Sessão reservada · Sepolia (11155111)" : "Consulta pública · Sepolia (11155111)"}
        </span>
      }
      footerRight={
        <div className={styles.footerGroup}>
          <button
            type="button"
            className={styles.subtleBtn}
            onClick={() => {
              if (activeSection === "intro") {
                setActiveSection("transfer");
                window.requestAnimationFrame(() => workspaceAssemblyRef.current?.replay());
              } else {
                workspaceAssemblyRef.current?.replay();
              }
            }}
            data-testid="replay-workspace-assembly-btn"
          >
            <RotateCcwIcon size={13} />
            <span>Rever montagem</span>
          </button>
          <button
            type="button"
            className={styles.subtleBtn}
            onClick={() => setActiveSection("intro")}
            data-testid="open-editorial-intro-btn"
          >
            Apresentação
          </button>
        </div>
      }
      dialogs={
        <>
          <ConfirmTransferDialog
            open={reviewOpen}
            asset={asset}
            amountAtoms={PUBLIC_DEMO_AMOUNT_ATOMS}
            senderDisplay="Instância reservada (Sepolia)"
            recipientDisplay={recipientInfo.label}
            policyContext={
              lastRead
                ? `Bloco ${lastRead.snapshot.blockNumber} · política época ${lastRead.policyRef.activationEpoch}`
                : "Política ativa na Sepolia"
            }
            sourceLabel="Consulta on-chain na sessão (eth_call)"
            networkLabel="Sepolia (11155111)"
            confirmLabel={`Enviar 30 ${asset}`}
            submitting={busy}
            onCancel={() => setReviewOpen(false)}
            onConfirm={() => void runExclusive(handleSubmitTransfer)}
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
        </>
      }
    >
      {activeSection === "intro" ? (
        <EditorialOpening
          active={activeSection === "intro"}
          onEnterWorkspace={() => setActiveSection("transfer")}
          onNavigateSection={setActiveSection}
          environmentFootNote="Sepolia · ativos fictícios"
        />
      ) : null}

      {activeSection === "transfer" ? (
        <SectionAssemblyStage
          key="transfer"
          ref={workspaceAssemblyRef}
          section="transfer"
          active={activeSection === "transfer"}
          className={styles.transferStage}
        >
          <div className={styles.pageHeader}>
            <div>
              <p className={styles.kicker} data-build-layer="text">
                {lease ? "Sessão Sepolia / " : "Sepolia / "}
                {asset}
              </p>
              <h1 className={styles.pageTitle} data-build-layer="text">
                Transferir.
              </h1>
            </div>

            {senderBalanceText ? (
              <div className={styles.contextBalances} data-build-layer="frame">
                <div className={styles.balanceItem} data-build-layer="leaf">
                  <span className={styles.balanceLabel}>Saldo na consulta</span>
                  <strong className={`${styles.balanceValue} tabular-nums`}>
                    {senderBalanceText}
                  </strong>
                </div>
              </div>
            ) : null}
          </div>

          <div className={styles.workspace}>
            <div className={styles.composer} data-build-layer="frame" data-build-connect="1">
              <form
                action="/api/public/transfer"
                method="get"
                onSubmit={handleQuerySubmit}
                className={styles.formBlock}
                aria-label={lease ? "Consultar minha sessão" : "Consultar a instância de referência"}
              >
                <div className={styles.topRow} data-build-layer="text">
                  <span className={styles.fieldLabel}>Quantidade da demonstração</span>
                  <label className={styles.assetSelectWrap}>
                    <span className="visually-hidden">Moeda</span>
                    <select
                      name="asset"
                      value={asset}
                      disabled={busy}
                      className={styles.assetSelect}
                      onChange={(e) => {
                        setAsset(e.target.value as Asset);
                        resetDecisionOnEdit();
                      }}
                      data-testid="public-asset-select"
                    >
                      <option value="EURf">EURf</option>
                      <option value="USDf">USDf</option>
                    </select>
                  </label>
                </div>

                <div className={styles.amountDisplayBlock}>
                  <div
                    className={`${styles.amountHero} tabular-nums`}
                    data-testid="public-demo-amount"
                    data-build-layer="text"
                  >
                    30,00<span className={styles.amountUnit}>{asset}</span>
                  </div>
                  <p className={styles.helperLine} data-build-layer="text">
                    Quantidade fixa da demonstração: 30 {asset}. A consulta em leitura não consome vaga.
                  </p>
                </div>

                <div className={styles.recipientBlock}>
                  <label
                    htmlFor="public-recipient-select"
                    className={styles.fieldLabel}
                    data-build-layer="text"
                  >
                    Destinatário
                  </label>
                  <div className={styles.recipientRow} data-build-layer="frame">
                    <span
                      className={`${styles.avatar} ${recipientInfo.warning ? styles.avatarWarn : ""}`}
                      aria-hidden="true"
                      data-build-layer="leaf"
                    >
                      {recipientInfo.initials}
                    </span>
                    <select
                      id="public-recipient-select"
                      name="recipientRole"
                      value={role}
                      disabled={busy}
                      className={styles.recipientSelect}
                      onChange={(e) => {
                        setRole(e.target.value as RecipientRole);
                        resetDecisionOnEdit();
                      }}
                      data-testid="public-recipient-select"
                    >
                      {(Object.keys(RECIPIENT_META) as RecipientRole[]).map((key) => (
                        <option key={key} value={key}>
                          {RECIPIENT_META[key].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className={styles.recipientDetail} data-build-layer="text">
                    <strong>{recipientInfo.label}</strong> · {recipientInfo.detail}
                  </p>
                </div>

                <div className={styles.queryActionRow}>
                  <button
                    type="submit"
                    className={styles.secondaryBtn}
                    disabled={busy}
                    data-testid="public-consult-btn"
                  >
                    Consultar regras
                  </button>
                </div>
              </form>

              <div className={styles.sessionStep}>
                {!lease && !savedAttempt ? (
                  operational ? (
                    <>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        disabled={busy || attemptRaw === null}
                        onClick={() => void runExclusive(handleStartSession)}
                        data-testid="start-session-btn"
                      >
                        <span>Iniciar experiência transacional</span>
                        <ArrowRightIcon size={16} />
                      </button>
                      <p className={styles.stepNote}>
                        <LockIcon size={13} />
                        <span>
                          Ocupa uma instância exclusiva por 5 minutos. O envio exige uma confirmação separada.
                        </span>
                      </p>
                    </>
                  ) : (
                    <p className={styles.helperLine}>
                      Aguardando ativação das sessões transacionais na Sepolia.
                    </p>
                  )
                ) : null}

                {lease && !savedAttempt && !confirmation ? (
                  <p className={styles.helperLine}>
                    Sessão reservada. Consulte a operação acima para liberar a confirmação de envio.
                  </p>
                ) : null}

                {lease && confirmation && !savedAttempt ? (
                  <>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      disabled={busy}
                      onClick={() => void runExclusive(handleSubmitTransfer)}
                      data-testid="public-confirm-send-btn"
                    >
                      <span>Confirmar envio de 30 {asset}</span>
                      <ArrowRightIcon size={16} />
                    </button>
                    <div className={styles.stepNoteRow}>
                      <span className={styles.stepNote}>
                        <LockIcon size={13} />
                        <span>Envio assinado na instância reservada da Sepolia.</span>
                      </span>
                      <button
                        type="button"
                        className={styles.textBtn}
                        disabled={busy}
                        onClick={() => setReviewOpen(true)}
                      >
                        Revisar detalhes
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            </div>

            <div data-build-connect="2">
              <RuleVerdict
                kind={busy ? "checking" : effectiveVerdictKind}
                headingRight={lease ? "Sessão Sepolia" : "Consulta pública"}
                title={effectiveVerdictTitle}
                description={effectiveVerdictDesc}
                statusMeta={busy ? undefined : statusMeta || undefined}
                asStatusRegion={true}
                primaryAction={
                  savedAttempt
                    ? {
                      label: "Verificar recibo",
                      onClick: () => void runExclusive(handleCheckReceipt),
                      disabled: busy,
                      testId: "public-check-receipt-btn",
                    }
                    : null
                }
                secondaryAction={
                  savedAttempt?.recoverable && !txHash
                    ? {
                      label: "Retomar envio com a mesma chave",
                      onClick: () => void runExclusive(handleRecoverAction),
                      disabled: busy,
                      testId: "public-recover-action-btn",
                    }
                    : null
                }
                secondaryLink={
                  txHash
                    ? {
                      label: "Ver tentativa na Sepolia",
                      href: `${SEPOLIA_EXPLORER_TX_BASE}${txHash}`,
                    }
                    : null
                }
                concentration={concentrationProps}
                rules={ruleRows}
                onOpenEvidence={
                  lastRead && !isStale
                    ? () => setSelectedEvidence(buildEvidenceFromRead(lastRead))
                    : undefined
                }
                evidenceDisabled={!lastRead || isStale}
                evidenceLabel="Ver evidência da consulta"
                extraFooter={
                  lastRead && !isStale ? (
                    <button
                      type="button"
                      className={styles.subtleBtn}
                      onClick={openPublicInspector}
                      data-testid="open-inspector-btn"
                    >
                      <ActivityIcon size={14} />
                      <span>Inspecionar fluxo</span>
                    </button>
                  ) : null
                }
                buildLayers={true}
              />
            </div>
          </div>

          <LifecycleStepper steps={lifecycleSteps} ariaLabel="Etapas da transferência na Sepolia" />

          <section className={styles.proofStrip} aria-label="Política e evidência pública na Sepolia">
            <span>
              Bloco 12.242.515 · política inicial: teto 25% por grupo e carência de 7 dias para EURf e USDf.
            </span>
            <div className={styles.proofLinks}>
              {SEPOLIA_DEPLOY_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.proofLink}
                >
                  <span>{link.label}</span>
                  <ArrowUpRightIcon size={13} />
                </a>
              ))}
            </div>
          </section>
        </SectionAssemblyStage>
      ) : null}

      {activeSection === "market" ? (
        <SectionAssemblyStage
          key="market"
          ref={workspaceAssemblyRef}
          section="market"
          active={activeSection === "market"}
        >
          <MarketWorkspace onBackToTransfer={() => setActiveSection("transfer")} />
        </SectionAssemblyStage>
      ) : null}

      {activeSection === "activity" ? (
        <SectionAssemblyStage
          key="activity"
          ref={workspaceAssemblyRef}
          section="activity"
          active={activeSection === "activity"}
        >
          <SessionActivityTable
            rows={activity}
            footnote="Consultas on-chain (eth_call) e recibos desta navegação na Sepolia."
            onSelectEvidence={setSelectedEvidence}
            onStartTransfer={() => setActiveSection("transfer")}
          />
        </SectionAssemblyStage>
      ) : null}

      {activeSection === "policies" ? (
        <SectionAssemblyStage
          key="policies"
          ref={workspaceAssemblyRef}
          section="policies"
          active={activeSection === "policies"}
        >
          <PolicyStudio
            activePolicy={SEPOLIA_INITIAL_POLICY}
            activationEpoch={lastRead?.policyRef.activationEpoch ?? "1"}
            configHash={lastRead?.policyRef.configHash ?? null}
            sourceLabel={
              lastRead
                ? `Sepolia · Bloco ${lastRead.snapshot.blockNumber} · Versão ${lastRead.policyRef.activationEpoch}`
                : "Sepolia · Referência bloco 12.242.515"
            }
            footnote="As implantações acima são verificáveis diretamente na testnet Sepolia."
            deployedLinks={SEPOLIA_DEPLOY_LINKS}
          />
        </SectionAssemblyStage>
      ) : null}

      {activeSection === "reserve" ? (
        <SectionAssemblyStage
          key="reserve"
          ref={workspaceAssemblyRef}
          section="reserve"
          active={activeSection === "reserve"}
        >
          <ReserveMonitor />
        </SectionAssemblyStage>
      ) : null}

      {activeSection === "economics" ? (
        <SectionAssemblyStage
          key="economics"
          ref={workspaceAssemblyRef}
          section="economics"
          active={activeSection === "economics"}
        >
          <EconomicsLab />
        </SectionAssemblyStage>
      ) : null}

      {activeSection === "evidence" ? (
        <SectionAssemblyStage
          key="evidence"
          ref={workspaceAssemblyRef}
          section="evidence"
          active={activeSection === "evidence"}
        >
          <EvidenceCenter sessionRows={activity} onSelectEvidence={setSelectedEvidence} />
        </SectionAssemblyStage>
      ) : null}
    </AppShell>
  );
}

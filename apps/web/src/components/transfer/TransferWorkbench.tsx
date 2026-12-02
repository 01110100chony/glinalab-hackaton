"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Asset, Hash32, RecipientRole } from "@lapllace/contracts-api";
import {
  projectTransactionEvidence,
  projectTransferEvidence,
} from "@lapllace/contracts-api/execution-evidence";
import { EditorialOpening } from "../assembly/EditorialOpening";
import type { LapLaceAssemblyHandle } from "../assembly/LapLaceAssembly";
import { SectionAssemblyStage } from "../assembly/SectionAssemblyStage";
import {
  ExecutionInspectorDrawer,
  type ExecutionInspectorData,
} from "../inspector/ExecutionInspectorDrawer";
import {
  formatAtomsInput,
  formatAtomsParts,
  formatBpsPercent,
  parseDecimalToAtoms,
} from "../integration/atoms";
import { getErrorCatalogEntry } from "../integration/errorCatalog";
import { createFixtureTransferGateway } from "../integration/transferFixtures";
import type {
  ActivityRecord,
  ExecutionResponse,
  FixtureCondition,
  PreflightResponse,
  TransferGateway,
  TransferSessionState,
} from "../integration/transferGateway";
import { EconomicsLab } from "../economics/EconomicsLab";
import { EvidenceCenter } from "../evidence/EvidenceCenter";
import { MarketWorkspace } from "../market/MarketWorkspace";
import { PolicyStudio } from "../policy/PolicyStudio";
import { ReserveMonitor } from "../reserve/ReserveMonitor";
import { AppShell, type WorkspaceSection } from "../shell/AppShell";
import { ActivityIcon, RotateCcwIcon } from "../ui/Icons";
import { ConfirmTransferDialog } from "./ConfirmTransferDialog";
import {
  EvidenceDrawer,
  evidenceFromActivityRecord,
  type EvidenceViewModel,
} from "./EvidenceDrawer";
import { RuleVerdict, type CompactRuleRow, type VerdictKind } from "./RuleVerdict";
import { LifecycleStepper, type LifecycleStepItem } from "./LifecycleStepper";
import { activityRowsFromRecords, SessionActivityTable } from "./SessionActivityTable";
import { TransferForm } from "./TransferForm";
import styles from "./TransferWorkbench.module.css";

interface TransferWorkbenchProps {
  gateway?: TransferGateway;
  initialSection?: WorkspaceSection;
  initialSnapshot?: {
    session: TransferSessionState;
    initialPreflight: PreflightResponse;
  };
}

const DEFAULT_AMOUNT_TEXT = "30,00";

function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sim-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function outcomeForPreflight(preflight: PreflightResponse): {
  label: string;
  tone: ActivityRecord["tone"];
  summary: string;
} {
  if (preflight.allowed) {
    return {
      label: "Permitida na consulta",
      tone: "ok",
      summary: "Todas as quatro regras atendidas na simulação local.",
    };
  }
  const entry = getErrorCatalogEntry(preflight.primaryError?.code);
  const isService =
    preflight.primaryError?.code === "RPC_UNAVAILABLE" ||
    preflight.primaryError?.code === "POLICY_CHANGED";
  return {
    label: entry.title.replace(/\.$/, ""),
    tone: isService ? "warn" : "danger",
    summary: preflight.primaryError?.message ?? entry.message,
  };
}

function outcomeForExecution(execution: ExecutionResponse): {
  label: string;
  tone: ActivityRecord["tone"];
} {
  if (execution.txState === "MINED_SUCCESS") {
    return { label: "Simulação concluída", tone: "ok" };
  }
  if (execution.txState === "UNKNOWN") {
    return { label: "Confirmação pendente", tone: "warn" };
  }
  if (execution.txState === "MINED_REVERT") {
    return { label: "Transferência revertida", tone: "danger" };
  }
  return { label: "Consulta indisponível", tone: "warn" };
}

const ZERO_HASH = `0x${"00".repeat(32)}` as Hash32;

const PENDING_RULES: ReadonlyArray<CompactRuleRow> = [
  { id: "eligibility", label: "Participantes", status: "A verificar", passed: false, state: "pending" },
  { id: "jurisdiction", label: "Jurisdição", status: "A verificar", passed: false, state: "pending" },
  { id: "lockup", label: "Carência", status: "A verificar", passed: false, state: "pending" },
  { id: "concentration", label: "Concentração", status: "A verificar", passed: false, state: "pending" },
];

export function TransferWorkbench({
  gateway: providedGateway,
  initialSection = "transfer",
  initialSnapshot,
}: TransferWorkbenchProps) {
  const gatewayRef = useRef<TransferGateway>(providedGateway ?? createFixtureTransferGateway());
  const workspaceAssemblyRef = useRef<LapLaceAssemblyHandle | null>(null);
  const amountInputRef = useRef<HTMLInputElement | null>(null);

  const [activeSection, setActiveSection] = useState<WorkspaceSection>(initialSection);

  const [session, setSession] = useState<TransferSessionState | null>(
    initialSnapshot?.session ?? null,
  );
  const [asset, setAsset] = useState<Asset>("EURf");
  const [recipientRole, setRecipientRole] = useState<RecipientRole>("approved");
  const [amountText, setAmountText] = useState<string>(DEFAULT_AMOUNT_TEXT);
  const [condition, setCondition] = useState<FixtureCondition>("normal");

  const [preflight, setPreflight] = useState<PreflightResponse | null>(
    initialSnapshot?.initialPreflight ?? null,
  );
  const [isStale, setIsStale] = useState<boolean>(false);
  const [execution, setExecution] = useState<ExecutionResponse | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);

  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceViewModel | null>(null);
  const [inspectorData, setInspectorData] = useState<ExecutionInspectorData | null>(null);
  const [activity, setActivity] = useState<ActivityRecord[]>([]);
  const [politeAnnouncement, setPoliteAnnouncement] = useState<string>("");
  const [assertiveAnnouncement, setAssertiveAnnouncement] = useState<string>("");

  const parsedAmount = useMemo(() => parseDecimalToAtoms(amountText), [amountText]);

  const bootstrapSession = useCallback(async (announceReset = false) => {
    setIsBusy(true);
    try {
      const nextSession = await gatewayRef.current.createSession();
      const initialPreflight = await gatewayRef.current.preflightTransfer(nextSession, {
        asset: "EURf",
        recipientRole: "approved",
        amountAtoms: "30000000",
        condition: "normal",
      });
      setSession(nextSession);
      setAsset("EURf");
      setRecipientRole("approved");
      setAmountText(DEFAULT_AMOUNT_TEXT);
      setCondition("normal");
      setPreflight(initialPreflight);
      setIsStale(false);
      setExecution(null);
      setActivity([]);
      setConfirmOpen(false);
      setSelectedEvidence(null);
      if (announceReset) {
        setPoliteAnnouncement("Simulação local reiniciada com saldos iniciais.");
      }
    } finally {
      setIsBusy(false);
    }
  }, []);

  useEffect(() => {
    if (initialSnapshot) return;
    let cancelled = false;
    void gatewayRef.current.createSession().then(async (nextSession) => {
      const initialPreflight = await gatewayRef.current.preflightTransfer(nextSession, {
        asset: "EURf",
        recipientRole: "approved",
        amountAtoms: "30000000",
        condition: "normal",
      });
      if (cancelled) return;
      setSession(nextSession);
      setPreflight(initialPreflight);
    });
    return () => {
      cancelled = true;
    };
  }, [initialSnapshot]);

  const selectedRecipient = useMemo(() => {
    if (!session) return null;
    return session.recipients.find((item) => item.role === recipientRole) ?? session.recipients[0];
  }, [session, recipientRole]);

  const availableBalanceAtoms = useMemo(() => {
    if (!session) return "0";
    return asset === "EURf"
      ? session.participant.eurBalanceAtoms
      : session.participant.usdBalanceAtoms;
  }, [session, asset]);

  const hasActiveUnknown = execution?.txState === "UNKNOWN";

  function invalidateForEdit() {
    setIsStale(true);
    setConfirmOpen(false);
    if (execution && execution.txState !== "UNKNOWN") {
      setExecution(null);
    }
  }

  function handleChangeAsset(nextAsset: Asset) {
    setAsset(nextAsset);
    invalidateForEdit();
  }

  function handleChangeRecipient(nextRole: RecipientRole) {
    setRecipientRole(nextRole);
    invalidateForEdit();
  }

  function handleChangeAmount(nextText: string) {
    setAmountText(nextText);
    invalidateForEdit();
  }

  function handleChangeCondition(nextCondition: FixtureCondition) {
    setCondition(nextCondition);
    invalidateForEdit();
  }

  const runPreflight = useCallback(
    async (openReviewIfAllowed: boolean) => {
      if (!session || hasActiveUnknown) return;
      if (!parsedAmount.ok) {
        setAssertiveAnnouncement(parsedAmount.reason);
        return;
      }

      setIsBusy(true);
      setExecution(null);
      try {
        const result = await gatewayRef.current.preflightTransfer(session, {
          asset,
          recipientRole,
          amountAtoms: parsedAmount.atoms,
          condition,
        });
        setPreflight(result);
        setIsStale(false);

        const rec =
          session.recipients.find((r) => r.role === recipientRole) ?? session.recipients[0];
        const outcome = outcomeForPreflight(result);
        const record: ActivityRecord = {
          id: result.requestId,
          timestampEpoch: result.evaluatedAtEpoch,
          kind: "PREFLIGHT",
          asset,
          amountAtoms: parsedAmount.atoms,
          recipientRole,
          recipientDisplay: rec.displayName,
          outcomeLabel: outcome.label,
          tone: outcome.tone,
          txState: "QUERY_ONLY",
          origin: result.origin,
          mode: result.mode,
          errorCode: result.primaryError?.code ?? null,
          summary: outcome.summary,
          txHash: null,
          explorerUrl: null,
          preflightSnapshot: result,
          executionSnapshot: null,
        };
        setActivity((prev) => [record, ...prev]);

        if (result.allowed) {
          setPoliteAnnouncement(
            `Dentro das regras. ${formatAtomsParts(parsedAmount.atoms).compact} ${asset} para ${rec.displayName}.`,
          );
          if (openReviewIfAllowed) {
            setConfirmOpen(true);
          }
        } else {
          setAssertiveAnnouncement(
            `${outcome.label}. ${result.primaryError?.message ?? outcome.summary}`,
          );
        }
      } finally {
        setIsBusy(false);
      }
    },
    [asset, condition, hasActiveUnknown, parsedAmount, recipientRole, session],
  );

  function handlePrimarySubmit() {
    if (!session || hasActiveUnknown || !parsedAmount.ok) return;
    if (!isStale && preflight && preflight.allowed && !execution) {
      setConfirmOpen(true);
      return;
    }
    void runPreflight(true);
  }

  /**
   * Section 5 invariant: corrective button ONLY updates the form input,
   * invalidates the previous verdict (stale), and requires a fresh consultation.
   */
  function handleApplyCorrection() {
    if (!preflight?.correctiveSuggestion) return;
    const { patch } = preflight.correctiveSuggestion;
    if (patch.asset) setAsset(patch.asset);
    if (patch.recipientRole) setRecipientRole(patch.recipientRole);
    if (patch.amountAtoms) setAmountText(formatAtomsInput(patch.amountAtoms));
    if (patch.condition) setCondition(patch.condition);
    invalidateForEdit();
    setPoliteAnnouncement(
      "Campo atualizado com o valor sugerido. Consulte novamente antes de revisar.",
    );
    window.requestAnimationFrame(() => {
      amountInputRef.current?.focus();
    });
  }

  async function handleConfirmExecution() {
    if (!session || !preflight || !preflight.allowed || isStale || !parsedAmount.ok) return;
    setConfirmOpen(false);
    setIsBusy(true);
    try {
      const idempotencyKey = createIdempotencyKey();
      const response = await gatewayRef.current.executeTransfer(
        session,
        {
          asset,
          recipientRole,
          amountAtoms: parsedAmount.atoms,
          condition,
        },
        preflight,
        idempotencyKey,
      );
      setSession(response.updatedSession);
      setExecution(response);

      const rec =
        response.updatedSession.recipients.find((r) => r.role === recipientRole) ??
        response.updatedSession.recipients[0];
      const outcome = outcomeForExecution(response);
      const record: ActivityRecord = {
        id: response.requestId,
        timestampEpoch: response.executedAtEpoch,
        kind: "EXECUTION",
        asset,
        amountAtoms: parsedAmount.atoms,
        recipientRole,
        recipientDisplay: rec.displayName,
        outcomeLabel: outcome.label,
        tone: outcome.tone,
        txState: response.txState,
        origin: response.origin,
        mode: response.mode,
        errorCode: response.error?.code ?? null,
        summary: response.explanationSource,
        txHash: response.txHash,
        explorerUrl: response.explorerUrl,
        preflightSnapshot: preflight,
        executionSnapshot: response,
      };
      setActivity((prev) => [record, ...prev]);

      if (response.txState === "MINED_SUCCESS") {
        setPoliteAnnouncement(
          `Simulação concluída: ${formatAtomsParts(parsedAmount.atoms).compact} ${asset} para ${rec.displayName}.`,
        );
      } else if (response.txState === "UNKNOWN") {
        setAssertiveAnnouncement(
          "Confirmação pendente. Consulte a tentativa existente sem reenviar.",
        );
      } else {
        setAssertiveAnnouncement(
          `${outcome.label}. ${response.error?.message ?? response.explanationSource}`,
        );
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleReconcileUnknown() {
    if (!session || !execution || execution.txState !== "UNKNOWN" || !preflight || !parsedAmount.ok) {
      return;
    }
    setIsBusy(true);
    try {
      const reconciled = await gatewayRef.current.reconcileTransfer(session, execution, {
        asset,
        recipientRole,
        amountAtoms: parsedAmount.atoms,
        condition,
      });
      setSession(reconciled.updatedSession);
      setExecution(reconciled);

      const rec =
        reconciled.updatedSession.recipients.find((r) => r.role === recipientRole) ??
        reconciled.updatedSession.recipients[0];
      const outcome = outcomeForExecution(reconciled);
      const record: ActivityRecord = {
        id: reconciled.requestId,
        timestampEpoch: reconciled.executedAtEpoch,
        kind: "EXECUTION",
        asset,
        amountAtoms: parsedAmount.atoms,
        recipientRole,
        recipientDisplay: rec.displayName,
        outcomeLabel: outcome.label,
        tone: outcome.tone,
        txState: reconciled.txState,
        origin: reconciled.origin,
        mode: reconciled.mode,
        errorCode: reconciled.error?.code ?? null,
        summary: reconciled.explanationSource,
        txHash: reconciled.txHash,
        explorerUrl: reconciled.explorerUrl,
        preflightSnapshot: preflight,
        executionSnapshot: reconciled,
      };
      setActivity((prev) => {
        const idx = prev.findIndex(
          (item) =>
            item.kind === "EXECUTION" &&
            item.executionSnapshot?.idempotencyKey === execution.idempotencyKey,
        );
        if (idx === -1) return [record, ...prev];
        const next = [...prev];
        next[idx] = { ...record, id: prev[idx].id };
        return next;
      });
      setPoliteAnnouncement("Tentativa reconciliada na simulação local sem novo envio.");
    } finally {
      setIsBusy(false);
    }
  }

  function openCurrentEvidence() {
    if (!session || !preflight || !selectedRecipient) return;
    const isExec = execution !== null;
    const preflightOutcome = outcomeForPreflight(preflight);
    const outcome = isExec ? outcomeForExecution(execution) : preflightOutcome;
    const syntheticRecord: ActivityRecord = {
      id: isExec ? execution.requestId : preflight.requestId,
      timestampEpoch: isExec ? execution.executedAtEpoch : preflight.evaluatedAtEpoch,
      kind: isExec ? "EXECUTION" : "PREFLIGHT",
      asset,
      amountAtoms: preflight.actionPayload.args.amountAtoms,
      recipientRole,
      recipientDisplay: selectedRecipient.displayName,
      outcomeLabel: outcome.label,
      tone: outcome.tone,
      txState: isExec ? execution.txState : "QUERY_ONLY",
      origin: isExec ? execution.origin : preflight.origin,
      mode: session.mode,
      errorCode: isExec ? execution.error?.code ?? null : preflight.primaryError?.code ?? null,
      summary: isExec ? execution.explanationSource : preflightOutcome.summary,
      txHash: isExec ? execution.txHash : null,
      explorerUrl: isExec ? execution.explorerUrl : null,
      preflightSnapshot: preflight,
      executionSnapshot: execution,
    };
    setSelectedEvidence(
      evidenceFromActivityRecord(
        syntheticRecord,
        `${session.participant.displayName} · ${session.participant.groupId}`,
        session.networkLabel,
      ),
    );
  }

  function openCurrentInspector() {
    if (!session || !preflight || !selectedRecipient) return;
    const transfer = projectTransferEvidence({
      origin: "fixture",
      requestId: preflight.requestId,
      chainId: "31337",
      snapshot: {
        blockNumber: "1",
        blockHash: ZERO_HASH,
        blockTimestamp: preflight.evaluatedAtEpoch,
        manifestHash: ZERO_HASH,
      },
      policyRef: {
        configHash: (session.policy.configHash as Hash32 | null) ?? ZERO_HASH,
        activationEpoch: preflight.activationEpoch,
      },
      asset,
      recipientRole,
      amountAtoms: preflight.actionPayload.args.amountAtoms,
      materialResult: {
        allowed: preflight.allowed,
        failureMask: String(preflight.failureMask),
        primaryReason: preflight.primaryError?.code ?? null,
        availableAt: preflight.availableAtEpoch ?? "0",
        maxIncomingAtoms: preflight.maxIncomingAtoms,
      },
      administrativeResult: {
        allowed: preflight.allowed,
        code: preflight.primaryError?.code ?? null,
      },
      sender: {
        groupId: session.participant.groupId,
        balanceAtoms: availableBalanceAtoms,
        groupBalanceAtoms: availableBalanceAtoms,
      },
      recipient: {
        groupId: selectedRecipient.groupId,
        balanceAtoms: preflight.concentration.beforeAtoms,
        groupBalanceAtoms: preflight.concentration.beforeAtoms,
      },
      supplyAtoms: preflight.concentration.fixedSupplyAtoms,
    });

    const transaction = execution
      ? projectTransactionEvidence(
          {
            requestId: execution.requestId,
            status: execution.txState,
            txHash: (execution.txHash as Hash32 | null) ?? undefined,
          },
          undefined,
          "fixture",
        )
      : null;

    setInspectorData({
      title: `Fluxo de transferência · ${formatAtomsParts(preflight.actionPayload.args.amountAtoms).compact} ${asset}`,
      subtitle: `${session.participant.displayName} → ${selectedRecipient.displayName}`,
      transfer,
      transaction,
    });
  }

  const activityRows = useMemo(() => {
    if (!session) return [];
    return activityRowsFromRecords(
      activity,
      `${session.participant.displayName} · ${session.participant.groupId}`,
      session.networkLabel,
    );
  }, [activity, session]);

  if (!session || !selectedRecipient) {
    return (
      <div className="visually-hidden" role="status">
        Carregando simulação local do LapLlace…
      </div>
    );
  }

  // Derive single unified right-column verdict state
  let verdictKind: VerdictKind = "idle";
  let verdictTitle = "Verifique novamente.";
  let verdictDesc = "Os dados mudaram. Consulte as regras antes de revisar.";
  let verdictMeta: string | undefined;
  let verdictCorrection: { label: string; onClick: () => void; tone?: "danger" | "warn" } | null =
    null;
  let verdictPrimaryAction:
    | { label: string; onClick: () => void; disabled?: boolean; testId?: string }
    | null = null;
  let showConcentration = false;
  let compactRules: CompactRuleRow[] = [];
  let evidenceLabel = "Ver evidência da consulta";
  let evidenceDisabled = true;

  if (execution) {
    evidenceDisabled = false;
    evidenceLabel = "Ver evidência da operação";
    if (execution.txState === "MINED_SUCCESS") {
      verdictKind = "confirmed";
      verdictTitle = "Simulação concluída.";
      verdictDesc =
        "Saldos atualizados na simulação local. Nenhum envio real foi transmitido à Sepolia.";
      verdictMeta = `Chave ${execution.idempotencyKey.slice(0, 14)}…`;
    } else if (execution.txState === "UNKNOWN") {
      verdictKind = "pending";
      verdictTitle = "Confirmação pendente.";
      verdictDesc =
        "Tempo limite simulado após envio. Consulte a tentativa existente sem reenviar.";
      verdictMeta = `Chave preservada: ${execution.idempotencyKey}`;
      verdictPrimaryAction = {
        label: "Consultar tentativa",
        onClick: () => void handleReconcileUnknown(),
        disabled: isBusy,
        testId: "reconcile-unknown-btn",
      };
    } else if (execution.txState === "MINED_REVERT") {
      verdictKind = "reverted";
      verdictTitle = "Transferência revertida.";
      verdictDesc =
        execution.error?.message ?? "Reversão na validação final; saldos preservados.";
    } else {
      verdictKind = "unavailable";
      verdictTitle = "Consulta indisponível.";
      verdictDesc =
        execution.error?.message ?? "Falha simulada antes da submissão. Nenhum saldo foi alterado.";
    }
  } else if (!parsedAmount.ok) {
    verdictKind = "stale";
    verdictTitle = "Confira a quantidade.";
    verdictDesc = parsedAmount.reason;
  } else if (isStale || !preflight) {
    verdictKind = "stale";
    verdictTitle = "Verifique novamente.";
    verdictDesc = "Os dados mudaram. Consulte este cenário antes de abrir a revisão.";
    compactRules = [...PENDING_RULES];
  } else if (preflight.primaryError?.code === "RPC_UNAVAILABLE") {
    verdictKind = "unavailable";
    verdictTitle = "Consulta indisponível.";
    verdictDesc = preflight.primaryError.message;
    evidenceDisabled = false;
    if (preflight.correctiveSuggestion) {
      verdictCorrection = {
        label: preflight.correctiveSuggestion.label,
        onClick: handleApplyCorrection,
        tone: "warn",
      };
    }
  } else if (preflight.primaryError?.code === "POLICY_CHANGED") {
    verdictKind = "stale";
    verdictTitle = "Verifique novamente.";
    verdictDesc = preflight.primaryError.message;
    evidenceDisabled = false;
    if (preflight.correctiveSuggestion) {
      verdictCorrection = {
        label: preflight.correctiveSuggestion.label,
        onClick: handleApplyCorrection,
        tone: "warn",
      };
    }
  } else if (preflight.allowed) {
    verdictKind = "allowed";
    verdictTitle = "Dentro das regras.";
    verdictDesc = "4 regras atendidas. Revise antes de confirmar.";
    showConcentration = true;
    evidenceDisabled = false;
    compactRules = preflight.rules.map((r) => ({
      id: r.id,
      label: r.name === "Elegibilidade" ? "Participantes" : r.name,
      status: r.id === "eligibility" ? "Habilitados" : r.summary,
      passed: r.passed,
    }));
  } else {
    const code = preflight.primaryError?.code;
    const entry = getErrorCatalogEntry(code);
    verdictKind = "blocked";
    verdictTitle = entry.title;
    if (code === "CONCENTRATION_LIMIT") {
      const maxParts = formatAtomsParts(preflight.maxIncomingAtoms);
      verdictDesc = `O grupo ${preflight.concentration.recipientGroupId} pode receber até ${maxParts.compact} ${asset} dentro do limite de ${formatBpsPercent(preflight.concentration.capBps)}.`;
      if (BigInt(preflight.maxIncomingAtoms) > 0n) {
        verdictCorrection = {
          label: `Usar ${maxParts.compact} ${asset}`,
          onClick: handleApplyCorrection,
          tone: "danger",
        };
      } else if (preflight.correctiveSuggestion) {
        verdictCorrection = {
          label: preflight.correctiveSuggestion.label,
          onClick: handleApplyCorrection,
          tone: "danger",
        };
      }
    } else {
      verdictDesc = preflight.primaryError?.message ?? entry.message;
      if (preflight.correctiveSuggestion) {
        verdictCorrection = {
          label: preflight.correctiveSuggestion.label,
          onClick: handleApplyCorrection,
          tone: "danger",
        };
      }
    }
    showConcentration = preflight.rules.length > 0;
    evidenceDisabled = false;
    compactRules = preflight.rules.map((r) => ({
      id: r.id,
      label: r.name === "Elegibilidade" ? "Participantes" : r.name,
      status: r.summary,
      passed: r.passed,
    }));
  }

  const eurParts = formatAtomsParts(session.participant.eurBalanceAtoms);
  const usdParts = formatAtomsParts(session.participant.usdBalanceAtoms);

  const localLifecycleSteps: LifecycleStepItem[] = [
    {
      id: "consult",
      label: "1. Consultar regras",
      stateLabel:
        !isStale && preflight?.allowed
          ? "Elegível"
          : !isStale && preflight && !preflight.allowed
            ? "Bloqueio na regra"
            : "Nova consulta",
      tone:
        !isStale && preflight?.allowed
          ? "done"
          : !isStale && preflight && !preflight.allowed
            ? "danger"
            : "warn",
    },
    {
      id: "confirm",
      label: "2. Confirmar operação",
      stateLabel: execution
        ? "Enviada"
        : !isStale && preflight?.allowed
          ? "Pronta para revisar"
          : "Aguarda liberação",
      tone: execution ? "done" : !isStale && preflight?.allowed ? "active" : "idle",
    },
    {
      id: "receipt",
      label: "3. Recibo verificável",
      stateLabel:
        execution?.txState === "MINED_SUCCESS"
          ? "Simulação concluída"
          : execution?.txState === "MINED_REVERT"
            ? "Revertida"
            : execution?.txState === "UNKNOWN"
              ? "Reconciliação pendente"
              : "Evidência local",
      tone:
        execution?.txState === "MINED_SUCCESS"
          ? "done"
          : execution?.txState === "MINED_REVERT"
            ? "danger"
            : execution?.txState === "UNKNOWN"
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
      environmentKind="local-simulation"
      environmentLabel="Simulação local · Ativos fictícios"
      politeAnnouncement={politeAnnouncement}
      assertiveAnnouncement={assertiveAnnouncement}
      footerLeft={
        <span className={styles.participantTag}>
          <span className={styles.jadeDot} aria-hidden="true" />
          <span>
            {session.participant.displayName.split("·")[0]?.trim()} · grupo{" "}
            {session.participant.groupId}
          </span>
        </span>
      }
      footerRight={
        <div className={styles.bottomActions}>
          <span>Simulação local · sem envio em rede</span>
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
          <button
            type="button"
            className={styles.subtleBtn}
            onClick={() => void bootstrapSession(true)}
            data-testid="reset-session-btn"
          >
            Reiniciar
          </button>
        </div>
      }
      dialogs={
        <>
          <ConfirmTransferDialog
            open={confirmOpen}
            asset={asset}
            amountAtoms={parsedAmount.ok ? parsedAmount.atoms : "0"}
            senderDisplay={`${session.participant.displayName} · ${session.participant.groupId}`}
            recipientDisplay={`${selectedRecipient.displayName} · ${selectedRecipient.groupId}`}
            policyContext={`Política v1 · época ${preflight?.activationEpoch ?? session.policy.activationEpoch}`}
            sourceLabel="Simulação local (somente leitura)"
            networkLabel="Não conectada (simulação local)"
            confirmLabel="Confirmar envio"
            submitting={isBusy}
            onCancel={() => setConfirmOpen(false)}
            onConfirm={() => void handleConfirmExecution()}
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
          environmentFootNote="Simulação local · ativos fictícios"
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
                Operações / {asset}
              </p>
              <h1 className={styles.pageTitle} data-build-layer="text">
                Transferir.
              </h1>
            </div>

            <div
              className={styles.balances}
              aria-label="Saldos disponíveis"
              data-build-layer="frame"
              data-testid="header-balances"
            >
              <div className={styles.balanceItem} data-build-layer="leaf">
                <span className={styles.balanceLabel}>Disponível</span>
                <strong className={`${styles.balanceValue} tabular-nums`} data-testid="balance-eur">
                  {eurParts.compact}
                  <span className={styles.balanceUnit}>EURf</span>
                </strong>
              </div>
              <div className={styles.balanceItem} data-build-layer="leaf">
                <span className={styles.balanceLabel}>Disponível</span>
                <strong className={`${styles.balanceValue} tabular-nums`} data-testid="balance-usd">
                  {usdParts.compact}
                  <span className={styles.balanceUnit}>USDf</span>
                </strong>
              </div>
            </div>
          </div>

          <div className={styles.workspace}>
            <TransferForm
              asset={asset}
              recipientRole={recipientRole}
              amountText={amountText}
              amountError={parsedAmount.ok ? null : parsedAmount.reason}
              availableBalanceAtoms={availableBalanceAtoms}
              condition={condition}
              recipients={session.recipients}
              isBusy={isBusy}
              canReviewDirectly={!isStale && Boolean(preflight?.allowed) && !execution}
              hasActiveUnknown={hasActiveUnknown}
              amountInputRef={amountInputRef}
              onChangeAsset={handleChangeAsset}
              onChangeRecipient={handleChangeRecipient}
              onChangeAmount={handleChangeAmount}
              onChangeCondition={handleChangeCondition}
              onPrimarySubmit={handlePrimarySubmit}
              onConsultOnly={() => void runPreflight(false)}
              buildLayers={true}
            />

            <div data-build-connect="2">
              <RuleVerdict
                kind={verdictKind}
                headingRight="Simulação local"
                title={verdictTitle}
                description={verdictDesc}
                statusMeta={verdictMeta}
                correction={verdictCorrection}
                primaryAction={verdictPrimaryAction}
                concentration={
                  showConcentration && preflight
                    ? {
                      groupLabel: `Grupo de destino (${preflight.concentration.recipientGroupId})`,
                      beforePercentBps: preflight.concentration.beforePercentBps,
                      afterPercentBps: preflight.concentration.afterPercentBps,
                      capBps: preflight.concentration.capBps,
                      exceedsCap: preflight.concentration.exceedsCap,
                      known: true,
                    }
                    : null
                }
                rules={compactRules}
                onOpenEvidence={openCurrentEvidence}
                evidenceDisabled={evidenceDisabled}
                evidenceLabel={evidenceLabel}
                extraFooter={
                  preflight && !isStale ? (
                    <button
                      type="button"
                      className={styles.subtleBtn}
                      onClick={openCurrentInspector}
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

          <LifecycleStepper steps={localLifecycleSteps} ariaLabel="Etapas da transferência simulada" />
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
            rows={activityRows}
            footnote="Registros da simulação local. Nenhum envio ou recibo de rede é gerado neste modo."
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
            activePolicy={session.policy.config}
            activationEpoch={session.policy.activationEpoch}
            configHash={session.policy.configHash}
            sourceLabel="Política v1 · Simulação local"
            footnote="Os parâmetros acima refletem a política vigente na simulação local."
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
          <EvidenceCenter
            sessionRows={activityRows}
            onSelectEvidence={setSelectedEvidence}
          />
        </SectionAssemblyStage>
      ) : null}
    </AppShell>
  );
}

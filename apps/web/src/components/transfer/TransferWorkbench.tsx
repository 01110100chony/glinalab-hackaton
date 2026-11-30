"use client";

import { useMemo, useRef, useState } from "react";
import type { Asset, RecipientRole } from "@lapllace/contracts-api";
import { formatAtomsParts, parseDecimalToAtoms } from "../integration/atoms";
import { createFixtureTransferGateway } from "../integration/transferFixtures";
import type {
  ActivityRecord,
  CorrectiveSuggestion,
  ExecutionResponse,
  FixtureCondition,
  PreflightResponse,
  TransferPreflightInput,
  TransferSessionState,
} from "../integration/transferGateway";
import { AppShell, type WorkspaceSection } from "../shell/AppShell";
import { AccountOverviewStrip } from "./AccountOverviewStrip";
import { ActivePolicyView } from "./ActivePolicyView";
import { ConfirmTransferDialog } from "./ConfirmTransferDialog";
import { EvidenceDrawer } from "./EvidenceDrawer";
import { PolicyInspector } from "./PolicyInspector";
import { SessionActivityTable } from "./SessionActivityTable";
import { TransactionLifecycle } from "./TransactionLifecycle";
import { DEMO_PRESETS, TransferForm, type DemoPreset } from "./TransferForm";
import styles from "./TransferWorkbench.module.css";

interface WorkbenchSnapshot {
  session: TransferSessionState;
  initialPreflight: PreflightResponse;
}

interface TransferWorkbenchProps {
  initialSnapshot: WorkbenchSnapshot;
}

function buildInputKey(input: TransferPreflightInput): string {
  return `${input.asset}|${input.recipientRole}|${input.amountAtoms}|${input.condition}`;
}

export function TransferWorkbench({ initialSnapshot }: TransferWorkbenchProps) {
  const [gateway] = useState(() =>
    createFixtureTransferGateway({
      initialSessionCounter: 2,
      initialRequestCounter: 2,
    }),
  );
  const idempotencyCounterRef = useRef(1);

  const [activeSection, setActiveSection] = useState<WorkspaceSection>("transfer");
  const [session, setSession] = useState<TransferSessionState>(initialSnapshot.session);

  const [asset, setAsset] = useState<Asset>("EURf");
  const [recipientRole, setRecipientRole] = useState<RecipientRole>("approved");
  const [amountText, setAmountText] = useState<string>("30");
  const [condition, setCondition] = useState<FixtureCondition>("normal");

  const [preflight, setPreflight] = useState<PreflightResponse | null>(
    initialSnapshot.initialPreflight,
  );
  const [evaluatedInputKey, setEvaluatedInputKey] = useState<string>(
    buildInputKey({
      asset: "EURf",
      recipientRole: "approved",
      amountAtoms: "30000000",
      condition: "normal",
    }),
  );

  const [execution, setExecution] = useState<ExecutionResponse | null>(null);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [inspectedEvidence, setInspectedEvidence] = useState<{
    preflight: PreflightResponse | null;
    execution: ExecutionResponse | null;
  } | null>(null);

  const [politeAnnouncement, setPoliteAnnouncement] = useState("");
  const [assertiveAnnouncement, setAssertiveAnnouncement] = useState("");

  const parsedAmount = parseDecimalToAtoms(amountText);
  const currentInput: TransferPreflightInput | null = parsedAmount.ok
    ? { asset, recipientRole, amountAtoms: parsedAmount.atoms, condition }
    : null;

  const currentInputKey = currentInput ? buildInputKey(currentInput) : "invalid";
  const isPreflightStale = currentInputKey !== evaluatedInputKey;

  const currentRecipient = useMemo(
    () => session.recipients.find((r) => r.role === recipientRole) ?? session.recipients[0],
    [session.recipients, recipientRole],
  );

  const availableBalanceAtoms =
    asset === "EURf" ? session.participant.eurBalanceAtoms : session.participant.usdBalanceAtoms;

  const recordActivity = (
    kind: ActivityRecord["kind"],
    input: TransferPreflightInput,
    pf: PreflightResponse,
    exec: ExecutionResponse | null,
  ) => {
    const rec = session.recipients.find((r) => r.role === input.recipientRole) ?? session.recipients[0];
    let outcomeLabel = pf.allowed ? "Permitida" : `Bloqueada (${pf.primaryError?.code ?? "REGRA"})`;
    let tone: ActivityRecord["tone"] = pf.allowed ? "ok" : "danger";
    let summary = pf.allowed
      ? "Quatro regras atendidas na consulta preventiva."
      : pf.primaryError?.message ?? "Bloqueada pelas regras da fixture.";

    if (pf.primaryError?.code === "RPC_UNAVAILABLE") {
      tone = "warn";
      outcomeLabel = "Serviço indisponível";
    }

    if (exec) {
      if (exec.txState === "MINED_SUCCESS") {
        tone = "ok";
        outcomeLabel = "Concluída (fixture)";
        summary = exec.explanationSource;
      } else if (exec.txState === "UNKNOWN") {
        tone = "warn";
        outcomeLabel = "Incerta (UNKNOWN)";
        summary = exec.error?.message ?? exec.explanationSource;
      } else if (exec.txState === "MINED_REVERT") {
        tone = "danger";
        outcomeLabel = "Revertida (MINED_REVERT)";
        summary = exec.error?.message ?? exec.explanationSource;
      } else {
        tone = "warn";
        outcomeLabel = exec.error?.code ?? exec.txState;
        summary = exec.error?.message ?? exec.explanationSource;
      }
    }

    const row: ActivityRecord = {
      id: exec ? exec.requestId : pf.requestId,
      timestampEpoch: exec ? exec.executedAtEpoch : pf.evaluatedAtEpoch,
      kind,
      asset: input.asset,
      amountAtoms: input.amountAtoms,
      recipientRole: input.recipientRole,
      recipientDisplay: `${rec.displayName} (${rec.groupId})`,
      outcomeLabel,
      tone,
      txState: exec ? exec.txState : "QUERY_ONLY",
      origin: exec ? exec.origin : pf.origin,
      mode: exec ? exec.mode : pf.mode,
      errorCode: exec?.error?.code ?? pf.primaryError?.code ?? null,
      summary,
      txHash: exec?.txHash ?? null,
      explorerUrl: exec?.explorerUrl ?? null,
      preflightSnapshot: pf,
      executionSnapshot: exec,
    };

    setActivities((prev) => [row, ...prev]);
  };

  const executePreflight = async (
    inputOverride?: TransferPreflightInput,
    options?: { openConfirmIfAllowed?: boolean },
  ) => {
    const targetInput = inputOverride ?? currentInput;
    if (!targetInput) return;

    setIsBusy(true);
    setExecution(null);
    setAssertiveAnnouncement("");

    try {
      const result = await gateway.preflightTransfer(session, targetInput);
      setPreflight(result);
      setEvaluatedInputKey(buildInputKey(targetInput));
      recordActivity("PREFLIGHT", targetInput, result, null);

      if (result.allowed) {
        setPoliteAnnouncement(
          `Pré-verificação permitida para ${formatAtomsParts(targetInput.amountAtoms).full} ${targetInput.asset}.`,
        );
        if (options?.openConfirmIfAllowed) {
          setConfirmOpen(true);
        }
      } else {
        const msg = result.primaryError
          ? `Operação bloqueada: ${result.primaryError.code}. ${result.primaryError.message}`
          : "Operação bloqueada pelas regras vigentes.";
        setAssertiveAnnouncement(msg);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleSelectPreset = (preset: DemoPreset) => {
    setAsset(preset.asset);
    setRecipientRole(preset.recipientRole);
    setAmountText(preset.amountText);
    setCondition(preset.condition);

    const parsed = parseDecimalToAtoms(preset.amountText);
    if (parsed.ok) {
      void executePreflight({
        asset: preset.asset,
        recipientRole: preset.recipientRole,
        amountAtoms: parsed.atoms,
        condition: preset.condition,
      });
    }
  };

  const handleRequestReview = () => {
    if (!currentInput) return;
    if (!isPreflightStale && preflight && preflight.allowed) {
      setConfirmOpen(true);
      return;
    }
    void executePreflight(currentInput, { openConfirmIfAllowed: true });
  };

  const handleApplyCorrection = (patch: CorrectiveSuggestion["patch"]) => {
    const nextAsset = patch.asset ?? asset;
    const nextRole = patch.recipientRole ?? recipientRole;
    const nextCondition = patch.condition ?? condition;
    let nextAmountText = amountText;
    let nextAtoms = currentInput?.amountAtoms ?? "30000000";

    if (patch.amountAtoms) {
      nextAtoms = patch.amountAtoms;
      nextAmountText = formatAtomsParts(patch.amountAtoms).full.replace(/\./g, "");
    }

    setAsset(nextAsset);
    setRecipientRole(nextRole);
    setAmountText(nextAmountText);
    setCondition(nextCondition);

    void executePreflight({
      asset: nextAsset,
      recipientRole: nextRole,
      amountAtoms: nextAtoms,
      condition: nextCondition,
    });
  };

  const handleConfirmExecution = async () => {
    setConfirmOpen(false);
    if (!currentInput || !preflight) return;

    setIsSubmitting(true);
    setAssertiveAnnouncement("");
    const idempotencyKey = `u10-idem-${String(idempotencyCounterRef.current).padStart(4, "0")}`;
    idempotencyCounterRef.current += 1;

    try {
      const result = await gateway.executeTransfer(
        session,
        currentInput,
        preflight,
        idempotencyKey,
      );
      setExecution(result);
      setSession(result.updatedSession);
      recordActivity("EXECUTION", currentInput, preflight, result);

      if (result.txState === "MINED_SUCCESS") {
        setPoliteAnnouncement(
          `Transferência simulada concluída: ${formatAtomsParts(currentInput.amountAtoms).full} ${currentInput.asset}.`,
        );
      } else if (result.error) {
        setAssertiveAnnouncement(`${result.error.code}: ${result.error.message}`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReconcile = async () => {
    if (!currentInput || !preflight || !execution) return;
    setIsSubmitting(true);
    setAssertiveAnnouncement("");
    try {
      const reconciled = await gateway.reconcileTransfer(
        session,
        execution,
        currentInput,
      );
      setExecution(reconciled);
      setSession(reconciled.updatedSession);
      recordActivity("EXECUTION", currentInput, preflight, reconciled);
      setPoliteAnnouncement("Estado reconciliado sem reenvio: transferência simulada concluída.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetSession = async () => {
    const freshSession = await gateway.createSession();
    const defaultInput: TransferPreflightInput = {
      asset: "EURf",
      recipientRole: "approved",
      amountAtoms: "30000000",
      condition: "normal",
    };
    const freshPreflight = await gateway.preflightTransfer(freshSession, defaultInput);
    setSession(freshSession);
    setAsset(DEMO_PRESETS[0].asset);
    setRecipientRole(DEMO_PRESETS[0].recipientRole);
    setAmountText(DEMO_PRESETS[0].amountText);
    setCondition(DEMO_PRESETS[0].condition);
    setPreflight(freshPreflight);
    setEvaluatedInputKey(buildInputKey(defaultInput));
    setExecution(null);
    setActivities([]);
    setInspectedEvidence(null);
    setPoliteAnnouncement(`Nova sessão fictícia iniciada: ${freshSession.sessionId}.`);
    setAssertiveAnnouncement("");
  };

  const openEvidenceForCurrent = () => {
    setInspectedEvidence({ preflight, execution });
    setEvidenceOpen(true);
  };

  const openEvidenceForRecord = (record: ActivityRecord) => {
    setInspectedEvidence({
      preflight: record.preflightSnapshot,
      execution: record.executionSnapshot,
    });
    setEvidenceOpen(true);
  };

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      activityCount={activities.length}
      sessionId={session.sessionId}
      networkLabel={session.networkLabel}
      chainId={session.chainId}
      fictionalNotice={session.fictionalNotice}
      onResetSession={() => {
        void handleResetSession();
      }}
      politeAnnouncement={politeAnnouncement}
      assertiveAnnouncement={assertiveAnnouncement}
      dialogs={
        <>
          <ConfirmTransferDialog
            open={confirmOpen}
            session={session}
            asset={asset}
            amountAtoms={currentInput?.amountAtoms ?? "30000000"}
            recipient={currentRecipient}
            condition={condition}
            preflight={preflight}
            onCancel={() => setConfirmOpen(false)}
            onConfirm={() => {
              void handleConfirmExecution();
            }}
          />
          <EvidenceDrawer
            open={evidenceOpen}
            session={session}
            preflight={inspectedEvidence?.preflight ?? preflight}
            execution={inspectedEvidence?.execution ?? execution}
            onClose={() => setEvidenceOpen(false)}
          />
        </>
      }
    >
      <AccountOverviewStrip
        session={session}
        revokedSimulated={condition === "eligibility-revoked"}
      />

      {activeSection === "transfer" ? (
        <>
          <div className={styles.workbenchGrid}>
            <div className={styles.leftCol}>
              <TransferForm
                asset={asset}
                recipientRole={recipientRole}
                amountText={amountText}
                condition={condition}
                recipients={session.recipients}
                availableBalanceAtoms={availableBalanceAtoms}
                isBusy={isBusy || isSubmitting}
                isPreflightStale={isPreflightStale}
                preflightAllowed={preflight?.allowed ?? null}
                onChangeAsset={setAsset}
                onChangeRecipient={setRecipientRole}
                onChangeAmountText={setAmountText}
                onChangeCondition={setCondition}
                onSelectPreset={handleSelectPreset}
                onRunPreflight={() => {
                  void executePreflight();
                }}
                onRequestReview={handleRequestReview}
              />

              <TransactionLifecycle
                preflight={preflight}
                execution={execution}
                isSubmitting={isSubmitting}
                confirmOpen={confirmOpen}
                onReconcile={() => {
                  void handleReconcile();
                }}
                onInspectEvidence={openEvidenceForCurrent}
              />
            </div>

            <div className={styles.rightCol}>
              <PolicyInspector
                asset={asset}
                preflight={preflight}
                isStale={isPreflightStale}
                isBusy={isBusy || isSubmitting}
                onApplyCorrection={handleApplyCorrection}
                onInspectEvidence={openEvidenceForCurrent}
              />
            </div>
          </div>

          <SessionActivityTable
            records={activities}
            onInspectRecord={openEvidenceForRecord}
            compact
          />
        </>
      ) : null}

      {activeSection === "rules" ? <ActivePolicyView session={session} /> : null}

      {activeSection === "history" ? (
        <SessionActivityTable
          records={activities}
          onInspectRecord={openEvidenceForRecord}
        />
      ) : null}
    </AppShell>
  );
}

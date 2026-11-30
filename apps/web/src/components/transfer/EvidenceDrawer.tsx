"use client";

import { useState, type KeyboardEvent } from "react";
import { formatAtomsParts, formatBrasiliaTimestamp } from "../integration/atoms";
import { describeFailureMask } from "../integration/errorCatalog";
import type {
  ExecutionResponse,
  PreflightResponse,
  TransferSessionState,
} from "../integration/transferGateway";
import { CloseIcon } from "../ui/Icons";
import { StatusPill } from "../ui/StatusPill";
import { useModalDialog } from "../ui/useModalDialog";
import styles from "./EvidenceDrawer.module.css";

type DrawerTabId = "summary" | "rules" | "provenance" | "payload";

const TABS: ReadonlyArray<{ id: DrawerTabId; label: string }> = [
  { id: "summary", label: "Resumo" },
  { id: "rules", label: "Regras e máscara" },
  { id: "provenance", label: "Proveniência e rede" },
  { id: "payload", label: "Payload v1" },
];

interface EvidenceDrawerProps {
  open: boolean;
  session: TransferSessionState;
  preflight: PreflightResponse | null;
  execution: ExecutionResponse | null;
  onClose: () => void;
}

export function EvidenceDrawer({
  open,
  session,
  preflight,
  execution,
  onClose,
}: EvidenceDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTabId>("summary");
  const dialogRef = useModalDialog({ open, onClose: () => onClose() });

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TABS.length - 1;
    else return;

    event.preventDefault();
    const nextTab = TABS[nextIndex];
    setActiveTab(nextTab.id);
    document.getElementById(`evidence-tab-${nextTab.id}`)?.focus();
  };

  const maskFlags = preflight ? describeFailureMask(preflight.failureMask) : [];

  return (
    <dialog
      ref={dialogRef}
      data-testid="evidence-drawer"
      className={styles.drawer}
      aria-labelledby="evidence-drawer-title"
    >
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Evidence Drawer · Inspeção técnica progressiva</p>
          <h1 id="evidence-drawer-title" className={styles.title}>
            Evidências da operação
          </h1>
        </div>
        <button
          type="button"
          autoFocus
          className={styles.closeButton}
          aria-label="Fechar painel de evidências"
          onClick={onClose}
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <div className={styles.tabList} role="tablist" aria-label="Seções da evidência">
        {TABS.map((tab, index) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`evidence-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`evidence-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`${styles.tabButton} ${selected ? styles.tabActive : ""}`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className={styles.content}>
        {!preflight ? (
          <p className={styles.empty}>
            Nenhuma pré-verificação ou envio selecionado para inspeção.
          </p>
        ) : (
          <>
            <div
              id="evidence-panel-summary"
              role="tabpanel"
              aria-labelledby="evidence-tab-summary"
              hidden={activeTab !== "summary"}
              className={styles.panelSection}
            >
              <div className={styles.statusRow}>
                <StatusPill
                  tone={preflight.allowed ? "ok" : "danger"}
                  label={preflight.allowed ? "Pré-verificação permitida" : "Pré-verificação bloqueada"}
                />
                {execution ? (
                  <StatusPill
                    tone={
                      execution.txState === "MINED_SUCCESS"
                        ? "ok"
                        : execution.txState === "UNKNOWN"
                          ? "warn"
                          : "danger"
                    }
                    label={`Execução: ${execution.txState}`}
                  />
                ) : (
                  <StatusPill tone="neutral" label="Somente consulta preventiva" />
                )}
              </div>

              <dl className={styles.kvList}>
                <div>
                  <dt>Ativo e quantidade</dt>
                  <dd className="tabular-nums">
                    {formatAtomsParts(preflight.actionPayload.args.amountAtoms).full}{" "}
                    {preflight.actionPayload.args.asset} (
                    <code>{preflight.actionPayload.args.amountAtoms}</code> atoms)
                  </dd>
                </div>
                <div>
                  <dt>Destinatário enumerado</dt>
                  <dd>
                    <code>{preflight.actionPayload.args.recipientRole}</code> ·{" "}
                    {preflight.concentration.recipientGroupId}
                  </dd>
                </div>
                <div>
                  <dt>Política consultada</dt>
                  <dd>
                    {preflight.policyLabel} (Epoch{" "}
                    <span className="tabular-nums">{preflight.activationEpoch}</span>)
                  </dd>
                </div>
                <div>
                  <dt>Horário da consulta</dt>
                  <dd className="tabular-nums">
                    {formatBrasiliaTimestamp(preflight.evaluatedAtEpoch)}
                  </dd>
                </div>
                <div>
                  <dt>Última execução</dt>
                  <dd>
                    {execution
                      ? `${execution.txState} · ${execution.explanationSource}`
                      : "Nenhuma execução enviada nesta tentativa."}
                  </dd>
                </div>
              </dl>
            </div>

            <div
              id="evidence-panel-rules"
              role="tabpanel"
              aria-labelledby="evidence-tab-rules"
              hidden={activeTab !== "rules"}
              className={styles.panelSection}
            >
              <dl className={styles.kvList}>
                <div>
                  <dt>failureMask (uint256)</dt>
                  <dd className="tabular-nums">
                    <code>{String(preflight.failureMask)}</code> (0x
                    {preflight.failureMask.toString(16)})
                  </dd>
                </div>
                <div>
                  <dt>Código principal</dt>
                  <dd>
                    <code>{preflight.primaryError?.code ?? "NONE"}</code>
                  </dd>
                </div>
                <div>
                  <dt>Máximo adicional permitido</dt>
                  <dd className="tabular-nums">
                    {formatAtomsParts(preflight.maxIncomingAtoms).full}{" "}
                    {preflight.actionPayload.args.asset} (<code>{preflight.maxIncomingAtoms}</code> atoms)
                  </dd>
                </div>
              </dl>

              <div className={styles.subBlock}>
                <h2 className={styles.subTitle}>Bits ativos na máscara</h2>
                {maskFlags.length === 0 ? (
                  <p className={styles.mutedText}>Nenhum bit de regra falhou (failureMask = 0).</p>
                ) : (
                  <ul className={styles.flagList}>
                    {maskFlags.map((flag) => (
                      <li key={flag.key}>
                        <code>{flag.key}</code> — {flag.label}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div
              id="evidence-panel-provenance"
              role="tabpanel"
              aria-labelledby="evidence-tab-provenance"
              hidden={activeTab !== "provenance"}
              className={styles.panelSection}
            >
              <p className={styles.honestyCallout}>
                <strong>Proveniência transparente:</strong> em U10 a interface opera sobre fixtures S01. Nenhum hash de transação ou link do Etherscan é gerado sem recibo real da testnet (I10).
              </p>

              <dl className={styles.kvList}>
                <div>
                  <dt>Modo da fonte</dt>
                  <dd>
                    <code>{preflight.mode}</code> (origin: <code>{preflight.origin}</code>)
                  </dd>
                </div>
                <div>
                  <dt>Rede alvo configurada</dt>
                  <dd className="tabular-nums">
                    {session.networkLabel} (chainId {session.chainId})
                  </dd>
                </div>
                <div>
                  <dt>configHash on-chain</dt>
                  <dd>
                    <code>{preflight.configHash ?? "null (aguarda deploy de contrato em S02/I10)"}</code>
                  </dd>
                </div>
                <div>
                  <dt>txHash observado</dt>
                  <dd>
                    <code>{execution?.txHash ?? "null (sem envio em testnet nesta etapa)"}</code>
                  </dd>
                </div>
                <div>
                  <dt>Explorador público</dt>
                  <dd>
                    {execution?.explorerUrl ? (
                      <a href={execution.explorerUrl} target="_blank" rel="noreferrer">
                        Abrir recibo no explorador
                      </a>
                    ) : (
                      "Indisponível em modo fixture S01"
                    )}
                  </dd>
                </div>
              </dl>
            </div>

            <div
              id="evidence-panel-payload"
              role="tabpanel"
              aria-labelledby="evidence-tab-payload"
              hidden={activeTab !== "payload"}
              className={styles.panelSection}
            >
              <p className={styles.mutedText}>
                Payload validado contra <code>@lapllace/contracts-api/validation</code> (<code>isDemoAction</code>).
              </p>
              <pre className={styles.codeBlock}>
                {JSON.stringify(
                  {
                    sessionId: session.sessionId,
                    mode: preflight.mode,
                    origin: preflight.origin,
                    demoAction: preflight.actionPayload,
                    preflightRequestId: preflight.requestId,
                    failureMask: String(preflight.failureMask),
                    primaryErrorCode: preflight.primaryError?.code ?? null,
                    execution: execution
                      ? {
                          requestId: execution.requestId,
                          idempotencyKey: execution.idempotencyKey,
                          txState: execution.txState,
                          txHash: execution.txHash,
                          explorerUrl: execution.explorerUrl,
                        }
                      : null,
                  },
                  null,
                  2,
                )}
              </pre>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}

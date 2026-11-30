"use client";

import { useState, type KeyboardEvent } from "react";
import { formatAtomsParts, formatBrasiliaTimestamp } from "../integration/atoms";
import { describeFailureMask } from "../integration/errorCatalog";
import type {
  ExecutionResponse,
  PreflightResponse,
  TransferSessionState,
} from "../integration/transferGateway";
import { CheckCircleIcon, CloseIcon, CopyIcon } from "../ui/Icons";
import { MonetaryAmount } from "../ui/MonetaryAmount";
import { StatusPill } from "../ui/StatusPill";
import { useModalDialog } from "../ui/useModalDialog";
import styles from "./EvidenceDrawer.module.css";

type DrawerTabId = "summary" | "rules" | "provenance" | "payload";

const TABS: ReadonlyArray<{ id: DrawerTabId; label: string }> = [
  { id: "summary", label: "Resumo" },
  { id: "rules", label: "Regras e máscara" },
  { id: "provenance", label: "Proveniência" },
  { id: "payload", label: "Payload canônico" },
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
  const [copied, setCopied] = useState(false);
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

  const canonicalJson = preflight
    ? JSON.stringify(
        {
          sessionId: session.sessionId,
          mode: preflight.mode,
          origin: preflight.origin,
          demoAction: preflight.actionPayload,
          preflightRequestId: preflight.requestId,
          failureMask: String(preflight.failureMask),
          primaryErrorCode: preflight.primaryError?.code ?? null,
          policyRef: {
            configHash: preflight.configHash,
            activationEpoch: preflight.activationEpoch,
          },
          execution: execution
            ? {
                requestId: execution.requestId,
                idempotencyKey: execution.idempotencyKey,
                txState: execution.txState,
                txHash: execution.txHash,
                blockNumber: execution.blockNumber,
                explorerUrl: execution.explorerUrl,
              }
            : null,
        },
        null,
        2,
      )
    : "";

  const handleCopyJson = async () => {
    if (!canonicalJson) return;
    try {
      await navigator.clipboard?.writeText(canonicalJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      data-testid="evidence-drawer"
      className={styles.drawer}
      aria-labelledby="evidence-drawer-title"
    >
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Auditoria técnica e proveniência</p>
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

      {preflight ? (
        <div className={styles.heroBand}>
          <div className={styles.heroAmount}>
            <MonetaryAmount
              atoms={preflight.actionPayload.args.amountAtoms}
              asset={preflight.actionPayload.args.asset}
              emphasize
            />
            <code className={`${styles.atomsChip} tabular-nums`}>
              {preflight.actionPayload.args.amountAtoms} atoms
            </code>
          </div>
          <div className={styles.statusRow}>
            <StatusPill
              tone={preflight.allowed ? "ok" : "danger"}
              label={preflight.allowed ? "Pré-verificação permitida" : "Pré-verificação bloqueada"}
              compact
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
                label={execution.txState}
                compact
              />
            ) : (
              <StatusPill tone="neutral" label="Somente consulta" compact />
            )}
          </div>
        </div>
      ) : null}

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
            Nenhuma pré-verificação ou execução selecionada para inspeção.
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
              <dl className={styles.auditTable}>
                <div>
                  <dt>Identificador da sessão</dt>
                  <dd className="tabular-nums">
                    <code>{session.sessionId}</code>
                  </dd>
                </div>
                <div>
                  <dt>Identificador da consulta</dt>
                  <dd className="tabular-nums">
                    <code>{preflight.requestId}</code>
                  </dd>
                </div>
                <div>
                  <dt>Destinatário e grupo</dt>
                  <dd>
                    <code>{preflight.actionPayload.args.recipientRole}</code> ·{" "}
                    {preflight.concentration.recipientGroupId}
                  </dd>
                </div>
                <div>
                  <dt>Política e epoch ativo</dt>
                  <dd className="tabular-nums">
                    {preflight.policyLabel} (epoch {preflight.activationEpoch})
                  </dd>
                </div>
                <div>
                  <dt>Epochs de origem (grupo / carteira)</dt>
                  <dd className="tabular-nums">
                    {session.participant.groupEpoch} / {session.participant.walletEpoch}
                  </dd>
                </div>
                <div>
                  <dt>Horário da consulta</dt>
                  <dd className="tabular-nums">
                    {formatBrasiliaTimestamp(preflight.evaluatedAtEpoch)}
                  </dd>
                </div>
                <div>
                  <dt>Chave de idempotência</dt>
                  <dd className="tabular-nums">
                    <code>{execution?.idempotencyKey ?? "Não gerada (somente consulta)"}</code>
                  </dd>
                </div>
                <div>
                  <dt>Resultado da execução</dt>
                  <dd>
                    {execution
                      ? `${execution.txState} — ${execution.explanationSource}`
                      : "Nenhuma execução submetida nesta tentativa."}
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
              <dl className={styles.auditTable}>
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
                  <dt>Máximo adicional (maxIncomingAtoms)</dt>
                  <dd className="tabular-nums">
                    {formatAtomsParts(preflight.maxIncomingAtoms).full}{" "}
                    {preflight.actionPayload.args.asset} (<code>{preflight.maxIncomingAtoms}</code> atoms)
                  </dd>
                </div>
                <div>
                  <dt>Liberação de carência (availableAt)</dt>
                  <dd className="tabular-nums">
                    {preflight.availableAtEpoch
                      ? `${formatBrasiliaTimestamp(preflight.availableAtEpoch)} (${preflight.availableAtEpoch})`
                      : "Não aplicável"}
                  </dd>
                </div>
              </dl>

              <div className={styles.subBlock}>
                <h2 className={styles.subTitle}>Flags de regra avaliadas</h2>
                {maskFlags.length === 0 ? (
                  <p className={styles.mutedText}>
                    Nenhum bit de falha ativo na máscara (failureMask = 0).
                  </p>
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
                <strong>Proveniência transparente:</strong> esta instância opera em modo de simulação local. Nenhum hash de transação, bloco de execução ou link de explorador é fabricado sem recibo real confirmado na rede.
              </p>

              <dl className={styles.auditTable}>
                <div>
                  <dt>Modo e origem</dt>
                  <dd>
                    <code>{preflight.mode}</code> · origin: <code>{preflight.origin}</code>
                  </dd>
                </div>
                <div>
                  <dt>Rede configurada</dt>
                  <dd className="tabular-nums">
                    {session.networkLabel} · chainId {session.chainId}
                  </dd>
                </div>
                <div>
                  <dt>configHash da política</dt>
                  <dd>
                    <code>{preflight.configHash ?? "null (sem contrato implantado nesta visualização)"}</code>
                  </dd>
                </div>
                <div>
                  <dt>txHash observado</dt>
                  <dd>
                    <code>{execution?.txHash ?? "null (sem envio em testnet neste modo)"}</code>
                  </dd>
                </div>
                <div>
                  <dt>Bloco observado</dt>
                  <dd>
                    <code>{execution?.blockNumber ?? "null (aguarda confirmação em rede)"}</code>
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
                      "Indisponível em modo de simulação local"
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
              <div className={styles.payloadTop}>
                <p className={styles.mutedText}>
                  Estrutura canônica validada por <code>isDemoAction</code>.
                </p>
                <button
                  type="button"
                  className={styles.copyButton}
                  onClick={() => {
                    void handleCopyJson();
                  }}
                >
                  {copied ? <CheckCircleIcon size={14} /> : <CopyIcon size={14} />}
                  <span>{copied ? "Copiado" : "Copiar JSON"}</span>
                </button>
              </div>
              <pre className={styles.codeBlock}>{canonicalJson}</pre>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}

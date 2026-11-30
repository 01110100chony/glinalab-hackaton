"use client";

import type { Asset } from "@lapllace/contracts-api";
import { formatAtomsParts, formatBpsPercent } from "../integration/atoms";
import type {
  FixtureCondition,
  PreflightResponse,
  RecipientOption,
  TransferSessionState,
} from "../integration/transferGateway";
import { MonetaryAmount } from "../ui/MonetaryAmount";
import { StatusPill } from "../ui/StatusPill";
import { useModalDialog } from "../ui/useModalDialog";
import styles from "./ConfirmTransferDialog.module.css";

interface ConfirmTransferDialogProps {
  open: boolean;
  session: TransferSessionState;
  asset: Asset;
  amountAtoms: string;
  recipient: RecipientOption;
  condition: FixtureCondition;
  preflight: PreflightResponse | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmTransferDialog({
  open,
  session,
  asset,
  amountAtoms,
  recipient,
  condition,
  preflight,
  onCancel,
  onConfirm,
}: ConfirmTransferDialogProps) {
  const dialogRef = useModalDialog({
    open,
    onClose: (returnValue) => {
      if (returnValue === "confirm") {
        onConfirm();
      } else {
        onCancel();
      }
    },
  });

  if (!preflight) return null;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="confirm-transfer-title"
    >
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Confirmação de operação · Simulação local</p>
          <h1 id="confirm-transfer-title" className={styles.title}>
            Revisar transferência
          </h1>
        </div>
        <StatusPill tone="ok" label="Pré-verificação aprovada" compact />
      </div>

      <div className={styles.body}>
        <p className={styles.intro}>
          Confirme os parâmetros da operação em{" "}
          <strong>{session.mode === "development-fixture" ? "simulação local" : "rede de teste"}</strong>.
          EURf e USDf são ativos fictícios sem valor monetário.
        </p>

        <dl className={styles.summaryGrid}>
          <div>
            <dt>Ativo e quantidade</dt>
            <dd>
              <MonetaryAmount atoms={amountAtoms} asset={asset} emphasize />
            </dd>
          </div>
          <div>
            <dt>Payload em atoms (10⁻⁶)</dt>
            <dd className="tabular-nums">
              <code>{amountAtoms}</code>
            </dd>
          </div>
          <div>
            <dt>Origem</dt>
            <dd>
              {session.participant.displayName} ({session.participant.groupId} ·{" "}
              {session.participant.jurisdictionLabel})
            </dd>
          </div>
          <div>
            <dt>Destinatário</dt>
            <dd>
              {recipient.displayName} ({recipient.groupId} · {recipient.jurisdictionLabel})
            </dd>
          </div>
          <div>
            <dt>Concentração projetada</dt>
            <dd className="tabular-nums">
              {formatBpsPercent(preflight.concentration.afterPercentBps)} de{" "}
              {formatBpsPercent(preflight.concentration.capBps)} (
              {formatAtomsParts(preflight.concentration.afterAtoms).full} {asset})
            </dd>
          </div>
          <div>
            <dt>Política consultada</dt>
            <dd className="tabular-nums">
              Versão {preflight.activationEpoch} · {preflight.requestId}
            </dd>
          </div>
        </dl>

        {condition === "tx-timeout-unknown" || condition === "tx-reverted" ? (
          <p className={styles.simAlert}>
            <strong>Simulação de borda ativa:</strong>{" "}
            {condition === "tx-timeout-unknown"
              ? "o envio simulará tempo limite após submissão (confirmação incerta para reconciliação)."
              : "o envio simulará reversão na validação final, mantendo os saldos intactos."}
          </p>
        ) : null}
      </div>

      <form method="dialog" className={styles.footer}>
        <button
          type="submit"
          value="cancel"
          autoFocus
          className={styles.cancelButton}
        >
          Cancelar
        </button>
        <button type="submit" value="confirm" className={styles.confirmButton}>
          Confirmar transferência
        </button>
      </form>
    </dialog>
  );
}

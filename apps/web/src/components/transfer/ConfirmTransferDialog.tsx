"use client";

import { useCallback, useId } from "react";
import type { Asset, UIntDec } from "@lapllace/contracts-api";
import { formatAtomsParts } from "../integration/atoms";
import { ArrowRightIcon, ChevronDownIcon, CloseIcon } from "../ui/Icons";
import { useModalDialog } from "../ui/useModalDialog";
import styles from "./ConfirmTransferDialog.module.css";

interface ConfirmTransferDialogProps {
  open: boolean;
  asset: Asset;
  amountAtoms: UIntDec;
  senderDisplay: string;
  recipientDisplay: string;
  policyContext: string;
  sourceLabel: string;
  networkLabel: string;
  confirmLabel?: string;
  note?: string;
  submitting?: boolean;
  extraRows?: ReadonlyArray<{ label: string; value: string }>;
  technicalDetail?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmTransferDialog({
  open,
  asset,
  amountAtoms,
  senderDisplay,
  recipientDisplay,
  policyContext,
  sourceLabel,
  networkLabel,
  confirmLabel = "Confirmar envio",
  note = "As quatro regras serão revalidadas no momento do envio. Nenhuma ação ocorre antes da sua confirmação.",
  submitting = false,
  extraRows,
  technicalDetail,
  onCancel,
  onConfirm,
}: ConfirmTransferDialogProps) {
  const titleId = useId();
  const handleClose = useCallback(
    (returnValue: string) => {
      if (returnValue === "confirm") {
        onConfirm();
      } else {
        onCancel();
      }
    },
    [onCancel, onConfirm],
  );

  const dialogRef = useModalDialog({ open, onClose: handleClose });
  const parts = formatAtomsParts(amountAtoms);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-testid="confirm-transfer-dialog"
    >
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Revisão</p>
          <h2 id={titleId} className={styles.title}>
            Confira o movimento.
          </h2>
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={() => dialogRef.current?.close("cancel")}
          aria-label="Fechar revisão"
        >
          <CloseIcon size={16} />
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.amountBlock}>
          <div className={`${styles.amountDisplay} tabular-nums`}>
            {parts.compact}
            <span className={styles.amountUnit}>{asset}</span>
          </div>
          <p className={`${styles.exactLine} tabular-nums`}>
            Valor exato: {parts.full} {asset}
          </p>
        </div>

        <dl className={styles.list}>
          <div className={styles.row}>
            <dt>De</dt>
            <dd>{senderDisplay}</dd>
          </div>
          <div className={styles.row}>
            <dt>Para</dt>
            <dd>{recipientDisplay}</dd>
          </div>
          <div className={styles.row}>
            <dt>Política verificada</dt>
            <dd>{policyContext}</dd>
          </div>
          <div className={styles.row}>
            <dt>Fonte da consulta</dt>
            <dd>{sourceLabel}</dd>
          </div>
          <div className={styles.row}>
            <dt>Rede</dt>
            <dd>{networkLabel}</dd>
          </div>
          {extraRows?.map((item) => (
            <div key={item.label} className={styles.row}>
              <dt>{item.label}</dt>
              <dd className="tabular-nums">{item.value}</dd>
            </div>
          ))}
        </dl>

        <details className={styles.disclosure}>
          <summary className={styles.disclosureSummary}>
            <span>Detalhes técnicos</span>
            <ChevronDownIcon size={15} className={styles.chevron} />
          </summary>
          <p className={styles.techCode}>
            Quantidade em atoms (10^-6): {amountAtoms}
            {technicalDetail ? ` · ${technicalDetail}` : ""}
          </p>
        </details>

        <p className={styles.note}>{note}</p>
      </div>

      <div className={styles.footer}>
        <button
          type="button"
          className={styles.cancelBtn}
          autoFocus
          onClick={() => dialogRef.current?.close("cancel")}
          data-testid="confirm-cancel-btn"
        >
          Voltar
        </button>
        <button
          type="button"
          className={styles.confirmBtn}
          disabled={submitting}
          onClick={() => dialogRef.current?.close("confirm")}
          data-testid="confirm-submit-btn"
        >
          <span>{confirmLabel}</span>
          <ArrowRightIcon size={15} />
        </button>
      </div>
    </dialog>
  );
}

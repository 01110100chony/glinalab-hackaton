"use client";

import { useLocale } from "../i18n/LocaleProvider";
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
  const { locale, t } = useLocale();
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
  const parts = formatAtomsParts(amountAtoms, locale);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-testid="confirm-transfer-dialog"
    >
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>{t("Revisão")}</p>
          <h2 id={titleId} className={styles.title}>{t("Confira o movimento.")}</h2>
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={() => dialogRef.current?.close("cancel")}
          aria-label={t("Fechar revisão")}
        >
          <CloseIcon size={16} />
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.amountBlock}>
          <div className={`${styles.amountDisplay} tabular-nums`}>
            {t(parts.compact)}
            <span className={styles.amountUnit}>{t(asset)}</span>
          </div>
          <p className={`${styles.exactLine} tabular-nums`}>{t("Valor exato:") + " "}{t(parts.full)} {t(asset)}
          </p>
        </div>

        <dl className={styles.list}>
          <div className={styles.row}>
            <dt>{t("De")}</dt>
            <dd>{t(senderDisplay)}</dd>
          </div>
          <div className={styles.row}>
            <dt>{t("Para")}</dt>
            <dd>{t(recipientDisplay)}</dd>
          </div>
          <div className={styles.row}>
            <dt>{t("Política verificada")}</dt>
            <dd>{t(policyContext)}</dd>
          </div>
          <div className={styles.row}>
            <dt>{t("Fonte da consulta")}</dt>
            <dd>{t(sourceLabel)}</dd>
          </div>
          <div className={styles.row}>
            <dt>{t("Rede")}</dt>
            <dd>{t(networkLabel)}</dd>
          </div>
          {extraRows?.map((item) => (
            <div key={item.label} className={styles.row}>
              <dt>{t(item.label)}</dt>
              <dd className="tabular-nums">{t(item.value)}</dd>
            </div>
          ))}
        </dl>

        <details className={styles.disclosure}>
          <summary className={styles.disclosureSummary}>
            <span>{t("Detalhes técnicos")}</span>
            <ChevronDownIcon size={15} className={styles.chevron} />
          </summary>
          <p className={styles.techCode}>{t("Quantidade em atoms (10^-6):") + " "}{t(amountAtoms)}
            {technicalDetail ? t(` · ${technicalDetail}`) : ""}
          </p>
        </details>

        <p className={styles.note}>{t(note)}</p>
      </div>

      <div className={styles.footer}>
        <button
          type="button"
          className={styles.cancelBtn}
          autoFocus
          onClick={() => dialogRef.current?.close("cancel")}
          data-testid="confirm-cancel-btn"
        >{t("Voltar")}</button>
        <button
          type="button"
          className={styles.confirmBtn}
          disabled={submitting}
          onClick={() => dialogRef.current?.close("confirm")}
          data-testid="confirm-submit-btn"
        >
          <span>{t(confirmLabel)}</span>
          <ArrowRightIcon size={15} />
        </button>
      </div>
    </dialog>
  );
}

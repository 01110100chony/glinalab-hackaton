"use client";

import { useLocale } from "../i18n/LocaleProvider";
import type { FormEvent, RefObject } from "react";
import type { Asset, RecipientRole, UIntDec } from "@lapllace/contracts-api";
import { formatAtomsParts } from "../integration/atoms";
import type { FixtureCondition, RecipientOption } from "../integration/transferGateway";
import { ArrowRightIcon, ChevronDownIcon, LockIcon, SlidersIcon } from "../ui/Icons";
import styles from "./TransferForm.module.css";

interface TransferFormProps {
  asset: Asset;
  recipientRole: RecipientRole;
  amountText: string;
  amountError: string | null;
  availableBalanceAtoms: UIntDec;
  condition: FixtureCondition;
  recipients: RecipientOption[];
  isBusy: boolean;
  canReviewDirectly: boolean;
  hasActiveUnknown: boolean;
  amountInputRef?: RefObject<HTMLInputElement | null>;
  onChangeAsset: (asset: Asset) => void;
  onChangeRecipient: (role: RecipientRole) => void;
  onChangeAmount: (value: string) => void;
  onChangeCondition: (condition: FixtureCondition) => void;
  onPrimarySubmit: () => void;
  onConsultOnly: () => void;
  buildLayers?: boolean;
}

const CONDITION_OPTIONS: ReadonlyArray<{ value: FixtureCondition; label: string }> = [
  { value: "normal", label: "Fluxo padrão (regras vigentes)" },
  { value: "lockup-active", label: "Carência mínima ativa (7 dias)" },
  { value: "eligibility-revoked", label: "Habilitação do remetente expirada" },
  { value: "policy-changed", label: "Política atualizada durante a consulta" },
  { value: "rpc-unavailable", label: "Serviço de consulta indisponível" },
  { value: "tx-timeout-unknown", label: "Tempo limite após envio (pendente)" },
  { value: "tx-reverted", label: "Reversão na validação final" },
];

function getInitials(displayName: string): string {
  const firstWord = displayName.split("·")[0]?.trim() ?? displayName;
  const cleaned = firstWord.replace(/[^A-Za-zÀ-ÿ]/g, "");
  return cleaned.slice(0, 2).toUpperCase() || "PA";
}

function formatRecipientOptionLabel(recipient: RecipientOption): string {
  const name = recipient.displayName.split("·")[0]?.trim() ?? recipient.displayName;
  if (!recipient.approved) return `${name} · sem aprovação`;
  if (recipient.role === "blocked-jurisdiction") return `${name} · ${recipient.jurisdictionLabel}`;
  if (recipient.role === "concentration-target") return `${name} · limite 25%`;
  return `${name} · habilitado`;
}

export function TransferForm({
  asset,
  recipientRole,
  amountText,
  amountError,
  availableBalanceAtoms,
  condition,
  recipients,
  isBusy,
  canReviewDirectly,
  hasActiveUnknown,
  amountInputRef,
  onChangeAsset,
  onChangeRecipient,
  onChangeAmount,
  onChangeCondition,
  onPrimarySubmit,
  onConsultOnly,
  buildLayers = true,
}: TransferFormProps) {
  const { locale, t } = useLocale();
  const layerAttr = (kindName: "frame" | "text" | "leaf") => (buildLayers ? kindName : undefined);
  const selectedRecipient =
    recipients.find((item) => item.role === recipientRole) ?? recipients[0];
  const balanceParts = formatAtomsParts(availableBalanceAtoms, locale);
  const initials = getInitials(selectedRecipient.displayName);
  const recipientWarning =
    !selectedRecipient.approved || selectedRecipient.role === "blocked-jurisdiction";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onPrimarySubmit();
  }

  return (
    <form
      className={styles.composer}
      onSubmit={handleSubmit}
      noValidate
      aria-label={t("Composição da transferência")}
      data-build-layer={layerAttr("frame")}
      data-build-connect={buildLayers ? "1" : undefined}
    >
      <div className={styles.topRow}>
        <label htmlFor="transfer-amount-input" className={styles.fieldLabel}>{t("Quanto deseja enviar?")}</label>

        <div
          className={styles.assetToggle}
          role="group"
          aria-label={t("Ativo fictício")}
          data-build-layer={layerAttr("leaf")}
        >
          {(["EURf", "USDf"] as const).map((option) => (
            <button
              key={option}
              type="button"
              className={`${styles.assetBtn} ${asset === option ? styles.assetBtnActive : ""}`}
              aria-pressed={asset === option}
              disabled={isBusy || hasActiveUnknown}
              onClick={() => onChangeAsset(option)}
              data-testid={`asset-${option}`}
            >
              {t(option)}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.amountWrap} data-build-layer={layerAttr("leaf")}>
        <input
          ref={amountInputRef}
          id="transfer-amount-input"
          name="amount"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={amountText}
          disabled={isBusy || hasActiveUnknown}
          onChange={(event) => onChangeAmount(event.target.value)}
          placeholder="0,00"
          className={`${styles.amountInput} ${amountError ? styles.amountInputError : ""} tabular-nums`}
          aria-invalid={amountError ? "true" : "false"}
          aria-describedby={amountError ? "transfer-amount-error" : "transfer-amount-help"}
          data-testid="amount-input"
        />
        <span className={styles.amountSuffix} aria-hidden="true">
          {t(asset)}
        </span>
      </div>

      {amountError ? (
        <p id="transfer-amount-error" role="alert" className={styles.errorLine}>
          {t(amountError)}
        </p>
      ) : (
        <p id="transfer-amount-help" className={`${styles.helperLine} tabular-nums`}>{t("Disponível nesta simulação:") + " "}{t(balanceParts.compact)} {t(asset)}
        </p>
      )}

      <div className={styles.recipientBlock}>
        <label htmlFor="recipient-select" className={styles.fieldLabel}>{t("Destinatário")}</label>

        <div className={styles.recipientRow} data-build-layer={layerAttr("leaf")}>
          <span
            className={`${styles.avatar} ${recipientWarning ? styles.avatarWarn : ""}`}
            aria-hidden="true"
          >
            {t(initials)}
          </span>
          <select
            id="recipient-select"
            name="recipientRole"
            className={styles.recipientSelect}
            value={recipientRole}
            disabled={isBusy || hasActiveUnknown}
            onChange={(event) => onChangeRecipient(event.target.value as RecipientRole)}
            data-testid="recipient-select"
          >
            {recipients.map((option) => (
              <option key={option.role} value={option.role}>
                {t(formatRecipientOptionLabel(option))}
              </option>
            ))}
          </select>
        </div>

        <p className={styles.recipientDetail} data-testid="recipient-detail">
          <strong>{t(selectedRecipient.displayName)}</strong>{" " + t("· Grupo") + " "}{t(selectedRecipient.groupId)} ·{" "}
          {t(selectedRecipient.jurisdictionLabel)}
        </p>
      </div>

      <div className={styles.actionsBlock} data-build-layer={layerAttr("leaf")}>
        <button
          type="submit"
          className={styles.primaryBtn}
          disabled={isBusy || hasActiveUnknown || Boolean(amountError)}
          data-testid="review-transfer-btn"
        >
          <span>{canReviewDirectly ? t("Revisar transferência") : t("Consultar e revisar")}</span>
          <ArrowRightIcon size={16} />
        </button>

        <div className={styles.secondaryRow}>
          <p className={styles.stepNote}>
            <LockIcon size={13} />
            <span>{t("O envio exige uma confirmação separada.")}</span>
          </p>

          <button
            type="button"
            className={styles.textActionBtn}
            disabled={isBusy || hasActiveUnknown || Boolean(amountError)}
            onClick={onConsultOnly}
            data-testid="preflight-submit-btn"
          >{t("Consultar regras")}</button>
        </div>
      </div>

      <details
        className={styles.edgeDisclosure}
        data-testid="edge-simulator-disclosure"
        data-build-layer={layerAttr("leaf")}
      >
        <summary className={styles.edgeSummary}>
          <span className={styles.edgeSummaryLeft}>
            <SlidersIcon size={14} />
            <span>{t("Simular condições de borda")}</span>
            {condition !== "normal" ? <span className={styles.edgeActiveDot} aria-hidden="true" /> : null}
          </span>
          <ChevronDownIcon size={14} className={styles.chevron} />
        </summary>
        <div className={styles.edgeBody}>
          <label htmlFor="condition-select" className="visually-hidden">{t("Condição de simulação local")}</label>
          <select
            id="condition-select"
            className={styles.edgeSelect}
            value={condition}
            disabled={isBusy || hasActiveUnknown}
            onChange={(event) => onChangeCondition(event.target.value as FixtureCondition)}
            data-testid="condition-select"
          >
            {CONDITION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(opt.label)}
              </option>
            ))}
          </select>
          <p className={styles.edgeHint}>{t("Altera apenas a simulação local para testar bloqueios, carência, reconciliação e reversão.")}</p>
        </div>
      </details>
    </form>
  );
}

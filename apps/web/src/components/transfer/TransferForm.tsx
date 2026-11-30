"use client";

import { useState, type FormEvent } from "react";
import { ASSETS, type Asset, type RecipientRole } from "@lapllace/contracts-api";
import { formatAtomsParts, parseDecimalToAtoms } from "../integration/atoms";
import type { FixtureCondition, RecipientOption } from "../integration/transferGateway";
import { ChevronDownIcon } from "../ui/Icons";
import styles from "./TransferForm.module.css";

export interface DemoPreset {
  id: string;
  label: string;
  description: string;
  asset: Asset;
  recipientRole: RecipientRole;
  amountText: string;
  condition: FixtureCondition;
}

export const DEMO_PRESETS: ReadonlyArray<DemoPreset> = [
  {
    id: "preset-allowed",
    label: "Permitida (30 EURf)",
    description: "Bruno · Jurisdição B · dentro do teto",
    asset: "EURf",
    recipientRole: "approved",
    amountText: "30",
    condition: "normal",
  },
  {
    id: "preset-not-approved",
    label: "Não aprovado",
    description: "Carla · sem aprovação cadastral",
    asset: "EURf",
    recipientRole: "not-approved",
    amountText: "30",
    condition: "normal",
  },
  {
    id: "preset-jurisdiction",
    label: "Jurisdição C",
    description: "Diego · rota A → C bloqueada",
    asset: "EURf",
    recipientRole: "blocked-jurisdiction",
    amountText: "30",
    condition: "normal",
  },
  {
    id: "preset-concentration",
    label: "Concentração (>25%)",
    description: "Érica · 230 + 30 = 26,00%",
    asset: "EURf",
    recipientRole: "concentration-target",
    amountText: "30",
    condition: "normal",
  },
];

const CONDITION_OPTIONS: ReadonlyArray<{ value: FixtureCondition; label: string; help: string }> = [
  { value: "normal", label: "Operação padrão", help: "Avalia as quatro regras sobre o cenário base." },
  { value: "lockup-active", label: "Carência mínima ativa", help: "Simula envio antes do prazo de 7 dias." },
  { value: "eligibility-revoked", label: "Habilitação expirada", help: "Simula expiração cadastral do remetente." },
  { value: "policy-changed", label: "Política alterada após consulta", help: "Dispara proteção contra versão obsoleta." },
  { value: "tx-timeout-unknown", label: "Timeout após envio", help: "Pré-verificação passa; envio retorna confirmação incerta." },
  { value: "tx-reverted", label: "Reversão na validação final", help: "Pré-verificação passa; execução reverte sem alterar saldos." },
  { value: "rpc-unavailable", label: "Serviço de consulta indisponível", help: "Simula indisponibilidade sem confirmar operações." },
];

interface TransferFormProps {
  asset: Asset;
  recipientRole: RecipientRole;
  amountText: string;
  condition: FixtureCondition;
  recipients: RecipientOption[];
  availableBalanceAtoms: string;
  isBusy: boolean;
  isPreflightStale: boolean;
  preflightAllowed: boolean | null;
  onChangeAsset: (asset: Asset) => void;
  onChangeRecipient: (role: RecipientRole) => void;
  onChangeAmountText: (value: string) => void;
  onChangeCondition: (condition: FixtureCondition) => void;
  onRunPreflight: () => void;
  onRequestReview: () => void;
}

export function TransferForm({
  asset,
  recipientRole,
  amountText,
  condition,
  recipients,
  availableBalanceAtoms,
  isBusy,
  isPreflightStale,
  preflightAllowed,
  onChangeAsset,
  onChangeRecipient,
  onChangeAmountText,
  onChangeCondition,
  onRunPreflight,
  onRequestReview,
}: TransferFormProps) {
  const [amountTouched, setAmountTouched] = useState(false);
  const [harnessOpen, setHarnessOpen] = useState(false);

  const parsed = parseDecimalToAtoms(amountText);
  const showAmountError = amountTouched && !parsed.ok;
  const selectedRecipient = recipients.find((r) => r.role === recipientRole) ?? recipients[0];
  const selectedCondition = CONDITION_OPTIONS.find((c) => c.value === condition) ?? CONDITION_OPTIONS[0];

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAmountTouched(true);
    if (!parsed.ok) {
      document.getElementById("transfer-amount")?.focus();
      return;
    }
    onRunPreflight();
  };

  const handleReviewClick = () => {
    setAmountTouched(true);
    if (!parsed.ok) {
      document.getElementById("transfer-amount")?.focus();
      return;
    }
    onRequestReview();
  };

  return (
    <section aria-labelledby="transfer-form-heading" className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 id="transfer-form-heading" className={styles.sectionTitle}>
          Nova transferência
        </h2>
        <span className={`${styles.availableTag} tabular-nums`}>
          Disponível: {formatAtomsParts(availableBalanceAtoms).full} {asset}
        </span>
      </div>

      <form onSubmit={handleSubmit} noValidate className={styles.form}>
        <fieldset className={styles.assetFieldset}>
          <legend className={styles.fieldLabel}>Ativo</legend>
          <div className={styles.segmentedControl}>
            {ASSETS.map((item) => (
              <label key={item} className={styles.segmentOption}>
                <input
                  type="radio"
                  name="transfer-asset"
                  value={item}
                  checked={asset === item}
                  onChange={() => onChangeAsset(item)}
                  className={styles.nativeRadio}
                />
                <span>{item}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className={styles.fieldGroup}>
          <label htmlFor="transfer-recipient" className={styles.fieldLabel}>
            Destinatário
          </label>
          <span id="recipient-hint" className={styles.fieldHint}>
            {selectedRecipient.scenarioNote}
          </span>
          <select
            id="transfer-recipient"
            aria-describedby="recipient-hint"
            value={recipientRole}
            onChange={(event) => onChangeRecipient(event.target.value as RecipientRole)}
            className={styles.select}
          >
            {recipients.map((rec) => (
              <option key={rec.role} value={rec.role}>
                {rec.displayName} · {rec.groupId} · {rec.jurisdictionLabel}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.fieldGroup}>
          <div className={styles.labelRow}>
            <label htmlFor="transfer-amount" className={styles.fieldLabel}>
              Quantidade ({asset})
            </label>
            <div className={styles.chipsRow} role="group" aria-label="Valores sugeridos">
              {["10", "20", "30", "50"].map((val) => (
                <button
                  key={val}
                  type="button"
                  className={`${styles.quickChip} ${amountText.trim() === val ? styles.quickChipActive : ""}`}
                  onClick={() => {
                    setAmountTouched(true);
                    onChangeAmountText(val);
                  }}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          <span id="amount-hint" className={styles.fieldHint}>
            Informe um valor positivo (até 6 casas decimais).
          </span>

          <div className={styles.amountInputRow}>
            <input
              id="transfer-amount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              required
              value={amountText}
              aria-invalid={showAmountError ? "true" : "false"}
              aria-describedby={showAmountError ? "amount-hint amount-error-msg" : "amount-hint"}
              onBlur={() => setAmountTouched(true)}
              onChange={(event) => {
                if (!amountTouched) setAmountTouched(true);
                onChangeAmountText(event.target.value);
              }}
              className={`${styles.input} tabular-nums ${showAmountError ? styles.inputInvalid : ""}`}
            />
            <span className={styles.inputSuffix}>{asset}</span>
          </div>

          <p
            id="amount-error-msg"
            className={showAmountError ? styles.errorText : styles.errorHidden}
          >
            {parsed.ok ? "" : parsed.reason}
          </p>
        </div>

        <div className={styles.actionsRow}>
          <button
            type="button"
            disabled={isBusy}
            className={styles.primaryAction}
            onClick={handleReviewClick}
          >
            {isPreflightStale || preflightAllowed === null
              ? "Verificar e revisar envio"
              : preflightAllowed
                ? "Revisar e transferir"
                : "Reavaliar operação"}
          </button>
          <button
            type="submit"
            disabled={isBusy}
            className={styles.secondaryAction}
          >
            {isBusy ? "Verificando..." : "Pré-verificar regras"}
          </button>
        </div>

        <div className={styles.harnessBox}>
          <button
            type="button"
            className={styles.harnessToggle}
            aria-expanded={harnessOpen}
            aria-controls="harness-panel"
            onClick={() => setHarnessOpen((prev) => !prev)}
          >
            <span>Simulador de borda e falhas ({selectedCondition.label})</span>
            <ChevronDownIcon
              size={15}
              className={harnessOpen ? styles.chevronOpen : styles.chevron}
            />
          </button>

          {harnessOpen ? (
            <div id="harness-panel" className={styles.harnessContent}>
              <label htmlFor="fixture-condition" className={styles.fieldLabel}>
                Condição simulada
              </label>
              <span id="condition-hint" className={styles.fieldHint}>
                {selectedCondition.help}
              </span>
              <select
                id="fixture-condition"
                aria-describedby="condition-hint"
                value={condition}
                onChange={(event) => onChangeCondition(event.target.value as FixtureCondition)}
                className={styles.select}
              >
                {CONDITION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      </form>
    </section>
  );
}

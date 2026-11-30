"use client";

import { useState, type FormEvent } from "react";
import { ASSETS, type Asset, type RecipientRole } from "@lapllace/contracts-api";
import { formatAtomsParts, parseDecimalToAtoms } from "../integration/atoms";
import type { FixtureCondition, RecipientOption } from "../integration/transferGateway";
import { ChevronDownIcon, InfoIcon } from "../ui/Icons";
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
    description: "Bruno · Jurisdição B · 18,00% de 25,00%",
    asset: "EURf",
    recipientRole: "approved",
    amountText: "30",
    condition: "normal",
  },
  {
    id: "preset-not-approved",
    label: "Não aprovado",
    description: "Carla · Sem aprovação no Registry",
    asset: "EURf",
    recipientRole: "not-approved",
    amountText: "30",
    condition: "normal",
  },
  {
    id: "preset-jurisdiction",
    label: "Jurisdição C",
    description: "Diego · Par A→C bloqueado",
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
  { value: "normal", label: "Padrão S01 (regras normais)", help: "Avalia as quatro regras sobre o cenário base." },
  { value: "lockup-active", label: "Carência de 7 dias ativa (T−1)", help: "Bloqueia transferência antes do prazo mínimo." },
  { value: "eligibility-revoked", label: "Elegibilidade do remetente expirada", help: "Simula aprovação vencida ou revogada no Registry." },
  { value: "policy-changed", label: "Política alterada entre consulta e aceite", help: "Dispara erro POLICY_CHANGED (proteção A→B→A)." },
  { value: "tx-timeout-unknown", label: "Timeout pós-envio (UNKNOWN)", help: "Pré-verificação passa; envio retorna UNKNOWN para reconciliação." },
  { value: "tx-reverted", label: "Reversão na execução (MINED_REVERT)", help: "Pré-verificação passa; execução reverte preservando saldos." },
  { value: "rpc-unavailable", label: "Backend / RPC indisponível", help: "Simula falha temporária de comunicação sem inventar confirmação." },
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
  onSelectPreset: (preset: DemoPreset) => void;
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
  onSelectPreset,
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
      const input = document.getElementById("transfer-amount");
      input?.focus();
      return;
    }
    onRunPreflight();
  };

  const handleReviewClick = () => {
    setAmountTouched(true);
    if (!parsed.ok) {
      const input = document.getElementById("transfer-amount");
      input?.focus();
      return;
    }
    onRequestReview();
  };

  return (
    <section aria-labelledby="transfer-form-heading" className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2 id="transfer-form-heading" className={styles.panelTitle}>
            Transferência permissionada
          </h2>
          <p className={styles.panelDesc}>
            Simule o envio direto entre grupos fictícios. Toda tentativa passa primeiro pela pré-verificação das quatro regras.
          </p>
        </div>
      </div>

      <div className={styles.presetsBlock}>
        <p className={styles.presetsLabel}>Cenários rápidos da banca (1 clique)</p>
        <div className={styles.presetsGrid}>
          {DEMO_PRESETS.map((preset) => {
            const isCurrent =
              asset === preset.asset &&
              recipientRole === preset.recipientRole &&
              amountText.trim() === preset.amountText &&
              condition === preset.condition;
            return (
              <button
                key={preset.id}
                type="button"
                className={`${styles.presetButton} ${isCurrent ? styles.presetActive : ""}`}
                onClick={() => {
                  setAmountTouched(true);
                  onSelectPreset(preset);
                }}
              >
                <span className={styles.presetTitle}>{preset.label}</span>
                <span className={styles.presetMeta}>{preset.description}</span>
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className={styles.form}>
        <fieldset className={styles.assetFieldset}>
          <legend className={styles.fieldLabel}>Ativo fictício</legend>
          <div className={styles.assetOptions}>
            {ASSETS.map((item) => (
              <label key={item} className={styles.assetRadioLabel}>
                <input
                  type="radio"
                  name="transfer-asset"
                  value={item}
                  checked={asset === item}
                  onChange={() => onChangeAsset(item)}
                  className={styles.nativeRadio}
                />
                <span className={styles.assetName}>{item}</span>
                <span className={styles.assetHint}>6 decimais</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className={styles.fieldGroup}>
          <label htmlFor="transfer-recipient" className={styles.fieldLabel}>
            Destinatário (papel enumerado no cenário)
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
            <span className={`${styles.availableBalance} tabular-nums`}>
              Disponível: {formatAtomsParts(availableBalanceAtoms).full} {asset}
            </span>
          </div>
          <span id="amount-hint" className={styles.fieldHint}>
            Aceita vírgula ou ponto com até 6 casas decimais. Conversão exata para atoms inteiros.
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

          <div className={styles.chipsRow} role="group" aria-label="Valores sugeridos">
            {["10", "20", "30", "50"].map((val) => (
              <button
                key={val}
                type="button"
                className={styles.quickChip}
                onClick={() => {
                  setAmountTouched(true);
                  onChangeAmountText(val);
                }}
              >
                {val} {asset}
              </button>
            ))}
          </div>

          <p
            id="amount-error-msg"
            className={showAmountError ? styles.errorText : styles.errorHidden}
          >
            {parsed.ok ? "" : parsed.reason}
          </p>

          {parsed.ok ? (
            <p className={styles.atomsPreview}>
              <span>Payload canônico (atoms 10⁻⁶):</span>{" "}
              <code className="tabular-nums">{parsed.atoms}</code>
            </p>
          ) : null}
        </div>

        <div className={styles.harnessBox}>
          <button
            type="button"
            className={styles.harnessToggle}
            aria-expanded={harnessOpen}
            aria-controls="harness-panel"
            onClick={() => setHarnessOpen((prev) => !prev)}
          >
            <span>Simulador de borda e falhas de rede ({selectedCondition.label})</span>
            <ChevronDownIcon
              size={16}
              className={harnessOpen ? styles.chevronOpen : styles.chevron}
            />
          </button>

          {harnessOpen ? (
            <div id="harness-panel" className={styles.harnessContent}>
              <label htmlFor="fixture-condition" className={styles.fieldLabel}>
                Condição simulada pela fixture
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

        <div className={styles.allowanceNotice}>
          <InfoIcon size={15} />
          <p>
            <strong>Allowance ≠ Elegibilidade:</strong> o gasto ERC-20 autoriza apenas o valor; quem decide se a carteira pode enviar ou receber é o Registry de elegibilidade.
          </p>
        </div>

        <div className={styles.actionsRow}>
          <button
            type="submit"
            disabled={isBusy}
            className={styles.secondaryAction}
          >
            {isBusy ? "Verificando..." : "Pré-verificar regras"}
          </button>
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
        </div>
      </form>
    </section>
  );
}

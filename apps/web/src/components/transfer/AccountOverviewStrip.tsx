import { formatBrasiliaTimestamp, formatBpsPercent } from "../integration/atoms";
import type { TransferSessionState } from "../integration/transferGateway";
import { MonetaryAmount } from "../ui/MonetaryAmount";
import { StatusPill } from "../ui/StatusPill";
import styles from "./AccountOverviewStrip.module.css";

interface AccountOverviewStripProps {
  session: TransferSessionState;
  revokedSimulated: boolean;
}

export function AccountOverviewStrip({ session, revokedSimulated }: AccountOverviewStripProps) {
  const { participant, policy } = session;
  const approved = participant.approved && !revokedSimulated;

  return (
    <section aria-label="Resumo de saldos e elegibilidade" className={styles.grid}>
      <article className={styles.card}>
        <div className={styles.cardTop}>
          <span className={styles.label}>Saldo fictício · EURf</span>
          <span className={styles.unitTag}>6 decimais</span>
        </div>
        <p className={styles.value} data-testid="balance-eur">
          <MonetaryAmount atoms={participant.eurBalanceAtoms} asset="EURf" emphasize />
        </p>
        <p className={styles.sub}>{participant.eurAllowanceInfo}</p>
      </article>

      <article className={styles.card}>
        <div className={styles.cardTop}>
          <span className={styles.label}>Saldo fictício · USDf</span>
          <span className={styles.unitTag}>6 decimais</span>
        </div>
        <p className={styles.value} data-testid="balance-usd">
          <MonetaryAmount atoms={participant.usdBalanceAtoms} asset="USDf" emphasize />
        </p>
        <p className={styles.sub}>{participant.usdAllowanceInfo}</p>
      </article>

      <article className={styles.card}>
        <div className={styles.cardTop}>
          <span className={styles.label}>Elegibilidade</span>
          <StatusPill
            tone={approved ? "ok" : "danger"}
            label={approved ? "Habilitado" : "Expirada / Revogada"}
            compact
          />
        </div>
        <p className={styles.metaStrong}>
          {participant.groupId} · {participant.jurisdictionLabel}
        </p>
        <p className={styles.sub}>
          Validade até {formatBrasiliaTimestamp(participant.validUntilEpoch)} · epoch{" "}
          <span className="tabular-nums">{participant.groupEpoch}</span>
        </p>
      </article>

      <article className={styles.card}>
        <div className={styles.cardTop}>
          <span className={styles.label}>Teto de concentração v1</span>
          <StatusPill tone="info" label={`Epoch ${policy.activationEpoch}`} compact />
        </div>
        <p className={`${styles.kpiNumber} tabular-nums`}>
          {formatBpsPercent(policy.config.eur.capBps)}
        </p>
        <p className={styles.sub}>
          Agregado por grupo · carência rígida de 7 dias sobre supply fixa de 1.000,00 EURf/USDf.
        </p>
      </article>
    </section>
  );
}

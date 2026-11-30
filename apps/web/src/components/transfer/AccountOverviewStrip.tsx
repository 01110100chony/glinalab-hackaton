import { formatBpsPercent } from "../integration/atoms";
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
    <section aria-label="Posição e parâmetros da conta" className={styles.strip}>
      <div className={styles.cell}>
        <span className={styles.label}>Saldo EURf</span>
        <p className={styles.value} data-testid="balance-eur">
          <MonetaryAmount atoms={participant.eurBalanceAtoms} asset="EURf" emphasize />
        </p>
      </div>

      <div className={styles.cell}>
        <span className={styles.label}>Saldo USDf</span>
        <p className={styles.value} data-testid="balance-usd">
          <MonetaryAmount atoms={participant.usdBalanceAtoms} asset="USDf" emphasize />
        </p>
      </div>

      <div className={styles.cell}>
        <div className={styles.cellHeader}>
          <span className={styles.label}>Elegibilidade</span>
          <StatusPill
            tone={approved ? "ok" : "danger"}
            label={approved ? "Habilitado" : "Expirada"}
            compact
          />
        </div>
        <p className={styles.meta}>
          {participant.groupId} · {participant.jurisdictionLabel}
        </p>
      </div>

      <div className={styles.cell}>
        <span className={styles.label}>Teto por grupo</span>
        <p className={`${styles.value} tabular-nums`}>
          {formatBpsPercent(policy.config.eur.capBps)}
        </p>
        <p className={styles.meta}>Carência de 7 dias cumprida</p>
      </div>
    </section>
  );
}

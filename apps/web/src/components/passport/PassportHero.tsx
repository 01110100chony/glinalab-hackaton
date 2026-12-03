import { useLocale } from "../i18n/LocaleProvider";
import { abbreviateHex } from "../integration/atoms";
import { CheckCircleIcon, LockIcon } from "../ui/Icons";
import { EvidenceBadge, ExternalLink, explorerReceipt, formatBlock, formatUtc } from "./PassportEvidenceUI";
import { type PassportModel, formatPassportAtoms } from "./passportModel";
import { PreventiveFlow, SettlementFlow } from "./SettlementFlow";
import styles from "./CompliancePassport.module.css";

export function PassportHero({ passport }: { passport: PassportModel }) {
  const { locale, t } = useLocale();
  const receipt = passport.receipt;
  const block = passport.kind === "preventive" ? passport.simulation.blockNumber : passport.receipt.blockNumber;
  const when = passport.kind === "preventive" ? passport.simulation.observedBlockTime : passport.receipt.minedAt;
  const statusLabels = [
    ["Recibo", passport.evidence.receipt],
    ["Valores movimentados", passport.evidence.economics],
    ["Política histórica", passport.evidence.policy],
    ["Avaliação individual de regras", passport.evidence.rules],
  ] as const;

  return <div className={styles.hero}>
    <div className={styles.identity}>
      <p className={styles.eyebrow}>Ethereum Sepolia<span aria-hidden="true">/</span>{t("Lote 0712")}</p>
      <h2 className={styles.operationName}>{t(passport.kind === "settlement" ? "Liquidação atômica" :
        passport.kind === "transfer" ? "Transferência direta" : "Bloqueio simulado")}</h2>
      <p className={styles.heroAmount}>
        {formatPassportAtoms(passport.amountAtoms, locale)} <span>EURf</span>
      </p>
      <p className={styles.heroContext}>{passport.kind === "settlement"
        ? <><strong>{formatPassportAtoms(passport.totalQuoteAtoms, locale)} USDf</strong> {t("pagos pelo comprador")}</>
        : t(passport.kind === "transfer" ? "entregues ao destinatário" : "solicitados na verificação preventiva")}</p>
      {receipt ? <ExternalLink className={styles.confirmation} href={explorerReceipt(receipt.transactionHash)}>
        <CheckCircleIcon size={16} aria-hidden="true" />{t("Recibo confirmado")}
      </ExternalLink> : <span className={styles.simulatedMark}><LockIcon size={15} aria-hidden="true" />{t("Consulta sem envio")}</span>}
      <dl className={styles.heroMeta}>
        <div><dt>{t(passport.kind === "preventive" ? "Bloco de consulta" : "Bloco")}</dt><dd>{formatBlock(block, locale)}</dd></div>
        <div><dt>{t("Data")}</dt><dd><time dateTime={when}>{formatUtc(when, locale)}</time></dd></div>
        {receipt && <div><dt>{t("Transação")}</dt><dd><ExternalLink href={explorerReceipt(receipt.transactionHash)}>
          <code title={receipt.transactionHash}>{abbreviateHex(receipt.transactionHash, 10, 6)}</code>
        </ExternalLink></dd></div>}
      </dl>
    </div>
    <div className={styles.stageRegion}>
      {passport.kind === "preventive" ? <PreventiveFlow /> : <SettlementFlow passport={passport} />}
    </div>
    <dl className={styles.statusStrip} aria-label={t("Escopo da evidência")}>
      {statusLabels.map(([label, state]) => (
        <div key={label}><dt>{t(label)}</dt><dd><EvidenceBadge state={state} /></dd></div>
      ))}
    </dl>
  </div>;
}

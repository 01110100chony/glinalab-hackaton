import Link from "next/link";
import { useLocale } from "../i18n/LocaleProvider";
import { decodePairsMask, formatBpsPercent, formatDurationPtBr } from "../integration/atoms";
import { ArrowRightIcon } from "../ui/Icons";
import { EvidenceBadge, TechnicalLink } from "./PassportEvidenceUI";
import { type PassportModel } from "./passportModel";
import styles from "./CompliancePassport.module.css";

const RULES = [
  ["Participantes", "Carteira aprovada e elegibilidade do grupo vigente."],
  ["Carência", "Prazo mínimo de retenção associado ao grupo e ao ativo."],
  ["Concentração", "Teto sobre o saldo agregado do grupo em relação à oferta emitida."],
  ["Jurisdição", "Rota autorizada na direção remetente–destinatário."],
] as const;

export function PolicyTrace({ passport }: { passport: PassportModel }) {
  const { locale, t } = useLocale();
  const policy = passport.policy;
  const routes = "config" in policy
    ? decodePairsMask(String(policy.config.allowedPairsMask)).filter(({ allowed }) => allowed)
      .map(({ fromCode, toCode }) => " ABC"[fromCode] + " → " + " ABC"[toCode]).join(" · ")
    : "";

  return <div className={styles.panelBody}>
    <p>{t(passport.kind === "settlement"
      ? "O hash e a época no calldata do aceite coincidem com o Registry lido no bloco da liquidação."
      : passport.kind === "transfer"
        ? "O Registry devolveu o mesmo hash e a mesma época no fim do bloco pai e no fim do bloco do recibo."
        : "A referência abaixo pertence ao bloco consultado na simulação preventiva.")}</p>
    <dl className={styles.journeyFacts}>
      <div><dt>{t("Época da política")}</dt><dd>{policy.ref.activationEpoch}</dd></div>
      <div><dt>{t("Hash da configuração")}</dt><dd><code>{policy.ref.configHash}</code></dd></div>
    </dl>
    {"config" in policy && <dl className={styles.policyParams}>
      <div><dt>{t("Teto EURf / USDf")}</dt><dd>
        {formatBpsPercent(String(policy.config.eur.maxConcentrationBps), locale)} / {formatBpsPercent(String(policy.config.usd.maxConcentrationBps), locale)}
      </dd></div>
      <div><dt>{t("Carência EURf / USDf")}</dt><dd>
        {formatDurationPtBr(policy.config.eur.lockDurationSeconds, locale)} / {formatDurationPtBr(policy.config.usd.lockDurationSeconds, locale)}
      </dd></div>
      <div><dt>{t("Rotas autorizadas")}</dt><dd>{routes}</dd></div>
    </dl>}
    <div className={styles.panelLinks}>
      <TechnicalLink target="passport-technical-data">{t("Ver origem e contratos")}</TechnicalLink>
      <Link className={styles.secondaryAction} href={"/?view=policies&fromPassport=" + passport.id} prefetch={false}>
        {t("Explorar mudança de política")}<ArrowRightIcon size={15} aria-hidden="true" />
      </Link>
    </div>
    <p className={styles.secondaryText}>{t("Vínculo histórico com XML do consultor indisponível. Novos estudos e seus registros XML ficam no Policy Studio.")}</p>
  </div>;
}

export function PassportEligibility({ passport }: { passport: PassportModel }) {
  const { t } = useLocale();
  return <div className={styles.panelBody}>
    <p>{t(passport.kind === "preventive"
      ? "A simulação registrou carteira sem aprovação. O motivo foi decodificado do retorno TransferRestricted."
      : passport.kind === "transfer"
        ? "A consulta ao bloco pai permitiu a transferência (máscara 0). A avaliação regra a regra no instante da execução está indisponível."
        : "O aceite passou pelas condições do Market e dos tokens. A avaliação independente de cada regra no instante da execução está indisponível.")}</p>
    <dl className={styles.rules}>
      {RULES.map(([label, description], index) => (
        <div key={label}>
          <dt>{t(label)}<EvidenceBadge state={passport.kind === "preventive" && index === 0 ? "simulated" : "not-reconstructed"} /></dt>
          <dd>{t(description)}</dd>
        </div>
      ))}
    </dl>
    <TechnicalLink target="passport-technical-data">{t("Inspecionar a origem da avaliação")}</TechnicalLink>
  </div>;
}

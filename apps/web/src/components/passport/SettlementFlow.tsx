import { useId, useState } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import { abbreviateHex } from "../integration/atoms";
import { ArrowRightIcon, FileCheck2Icon, LockIcon } from "../ui/Icons";
import { logAnchor, TechnicalLink } from "./PassportEvidenceUI";
import {
  formatPassportAtoms, PARTY_LABELS, type ConfirmedPassport, type Movement,
} from "./passportModel";
import styles from "./CompliancePassport.module.css";

const FLOW_LABELS = {
  base: "Entrega de EURf",
  "seller-net": "Pagamento ao vendedor",
  treasury: "Taxas da tesouraria",
  direct: "Transferência de EURf",
};

const PATHS = {
  base: "M 128 83 H 511",
  "seller-net": "M 512 125 H 129",
  treasury: "M 563 133 V 162 Q 563 180 546 180 H 516 V 194",
  direct: "M 128 100 H 511",
};
type Selection = "total" | Movement["id"];

function FlowDiagram({ passport, selected }: { passport: ConfirmedPassport; selected: Selection }) {
  const { t, locale } = useLocale();
  const arrow = useId();
  const [base, net, fee] = passport.movements;
  const payment = passport.kind === "settlement";
  const amount = (motion: Movement) => formatPassportAtoms(motion.atoms, locale) + " " + motion.asset;
  const isEmphasized = (motion: Movement) => selected === "total" || selected === motion.id;
  const positions = payment
    ? { left: passport.movements[0].fromAddress, right: passport.movements[0].toAddress }
    : { left: passport.receipt.from, right: passport.movements[0].toAddress };

  return (
    <div className={styles.diagram} data-kind={passport.kind} aria-hidden="true">
      <svg className={styles.diagramLines} viewBox="0 0 640 256" preserveAspectRatio="none">
        <defs>
          <marker id={arrow} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
            <path d="M 1 1 L 7 4 L 1 7" stroke="context-stroke" strokeWidth="1.4" fill="none" />
          </marker>
        </defs>
        {payment && <path className={styles.coordinatorLine} d="M 319 140 V 194" vectorEffect="non-scaling-stroke" />}
        {passport.movements.map((move) => (
          <g key={move.id} className={styles.flowPath} data-flow={move.id} data-lit={isEmphasized(move)}>
            <path d={PATHS[move.id]} className={styles.flowLine} markerEnd={"url(#" + arrow + ")"}
              vectorEffect="non-scaling-stroke" />
            {isEmphasized(move) && <path key={selected} d={PATHS[move.id]} className={styles.flowPulse}
              pathLength={1} vectorEffect="non-scaling-stroke" />}
          </g>
        ))}
      </svg>

      <div className={styles.leftParty}>
        <span className={styles.walletPin} />
        <strong>{t(PARTY_LABELS[base.from])}</strong>
        <code>{abbreviateHex(positions.left, 6, 4)}</code>
      </div>
      <div className={styles.rightParty}>
        <span className={styles.walletPin} />
        <strong>{t(PARTY_LABELS[base.to])}</strong>
        <code>{abbreviateHex(positions.right, 6, 4)}</code>
      </div>

      <span className={styles.topValue} data-lit={isEmphasized(base)}>{amount(base)}</span>
      {net && <span className={styles.netValue} data-lit={isEmphasized(net)}>{amount(net)}</span>}
      {fee && <>
        <div className={styles.marketNode}>
          <FileCheck2Icon size={15} />
          <div><strong>Market</strong><span>{t("Coordena o aceite")}</span></div>
        </div>
        <div className={styles.treasuryNode} data-lit={isEmphasized(fee)}>
          <strong>{amount(fee)}</strong><span>{t("Tesouraria")}</span>
        </div>
      </>}
      {!payment && <div className={styles.directNode}><FileCheck2Icon size={15} />{t("Transferência direta")}</div>}
    </div>
  );
}

export function SettlementFlow({ passport }: { passport: ConfirmedPassport }) {
  const { t, locale } = useLocale();
  const [selection, setSelection] = useState<Selection>(passport.kind === "settlement" ? "total" : "direct");
  const selected = passport.movements.find((move) => move.id === selection);
  const amount = (leg: Movement) => formatPassportAtoms(leg.atoms, locale) + " " + leg.asset;
  const settlement = passport.kind === "settlement" ? passport : null;
  const sellerPayment = settlement?.movements[1];

  return (
    <section className={styles.stage} id="passport-settlement" aria-labelledby="passport-flow-heading">
      <header className={styles.stageHeader}>
        <h2 id="passport-flow-heading">{t(settlement ? "Mapa da liquidação" : "Mapa da transferência")}</h2>
        <span>{t(settlement ? "3 movimentos · 1 recibo" : "1 movimento · 1 recibo")}</span>
      </header>
      <FlowDiagram passport={passport} selected={selection} />
      {settlement && <div className={styles.flowControls} role="group" aria-label={t("Destacar movimento")}>
        <button type="button" aria-pressed={selection === "total"} onClick={() => setSelection("total")}>
          {t("Total da operação")}
        </button>
        {passport.movements.map((movement) => (
          <button type="button" key={movement.id} data-flow={movement.id}
            aria-pressed={selection === movement.id} onClick={() => setSelection(movement.id)}>
            {t(FLOW_LABELS[movement.id])}
          </button>
        ))}
      </div>}
      <div className={styles.flowSelection} data-selection={selection} aria-live="polite" aria-atomic="true">
        {selected ? (
          <div className={styles.selectedDetail} key={selected.id}>
            <div>
              <strong>{amount(selected)}</strong>
              <span>{t(PARTY_LABELS[selected.from])}<ArrowRightIcon size={14} aria-hidden="true" />{t(PARTY_LABELS[selected.to])}</span>
            </div>
            <TechnicalLink target={logAnchor(selected.log.logIndex)}>Transfer #{selected.log.logIndex}</TechnicalLink>
          </div>
        ) : settlement && sellerPayment && (
          <div className={styles.selectedDetail} key="total">
            <div>
              <strong>{formatPassportAtoms(settlement.totalQuoteAtoms, locale)} USDf</strong>
              <span>
                <TechnicalLink target={logAnchor(sellerPayment.log.logIndex)}
                  label={t("Pagamento ao vendedor") + " · " + amount(sellerPayment) + " · Transfer #" + sellerPayment.log.logIndex}>
                  {formatPassportAtoms(sellerPayment.atoms, locale)}
                </TechnicalLink>
                {" + " + formatPassportAtoms(settlement.movements[2].atoms, locale) + " USDf"}
              </span>
            </div>
            <TechnicalLink target={logAnchor(settlement.settlementLog.logIndex)}>TradeSettled #{settlement.settlementLog.logIndex}</TechnicalLink>
          </div>
        )}
      </div>
    </section>
  );
}

export function PreventiveFlow() {
  const { t } = useLocale();
  return <section className={styles.stage} id="passport-settlement" aria-labelledby="passport-flow-heading">
    <header className={styles.stageHeader}>
      <h2 id="passport-flow-heading">{t("Verificação preventiva")}</h2>
      <span>{t("Simulação documentada")}</span>
    </header>
    <div className={styles.preventiveDiagram}>
      <div className={styles.stopLine} aria-hidden="true"><span /><LockIcon size={24} /><span /></div>
      <strong>{t("Carteira sem aprovação")}</strong>
      <code>TransferRestricted</code>
    </div>
    <div className={styles.flowSelection}>
      <span>{t("Nenhum ativo movimentado na simulação.")}</span>
      <TechnicalLink target="passport-technical-data">{t("Ver retorno simulado")}</TechnicalLink>
    </div>
  </section>;
}

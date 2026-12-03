import { useId, useState, type KeyboardEvent } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import {
  EvidenceBadge, ExternalLink, TechnicalLink, explorerReceipt, formatBlock, logAnchor,
} from "./PassportEvidenceUI";
import { PassportEligibility, PolicyTrace } from "./PolicyTrace";
import { formatPassportAtoms, type EvidenceStatus, type PassportModel } from "./passportModel";
import styles from "./CompliancePassport.module.css";

const STEPS = [
  { id: "intent", label: "Intenção" },
  { id: "policy", label: "Política" },
  { id: "eligibility", label: "Elegibilidade" },
  { id: "execution", label: "Execução" },
  { id: "settlement", label: "Liquidação" },
  { id: "proof", label: "Prova" },
] as const;

type Step = (typeof STEPS)[number]["id"];

function JourneyContent({ step, passport }: { step: Step; passport: PassportModel }) {
  const { t, locale } = useLocale();
  const amount = (atoms: string) => formatPassportAtoms(atoms, locale);

  switch (step) {
    case "intent":
      return <div className={styles.panelBody}>
        <p>{t(passport.kind === "settlement"
          ? "O vendedor ofertou EURf e o comprador propôs o pagamento integral em USDf."
          : passport.kind === "transfer"
            ? "O remetente solicitou uma transferência direta de EURf pela função transfer."
            : "A prévia documenta uma tentativa de transferência a uma carteira sem aprovação.")}</p>
        {passport.kind === "settlement" ? <dl className={styles.journeyFacts}>
          <div><dt>{t("Oferta")}</dt><dd>#{passport.offerId}</dd></div>
          <div><dt>{t("Proposta")}</dt><dd>#{passport.proposalId}</dd></div>
          <div><dt>{t("Preço proposto por EURf")}</dt><dd>{amount(passport.bidRateMicros)} USDf</dd></div>
          <div><dt>{t("Pagamento proposto")}</dt><dd>{amount(passport.totalQuoteAtoms)} USDf</dd></div>
        </dl> : <p><strong>{amount(passport.amountAtoms)} EURf</strong></p>}
        {passport.kind === "settlement"
          ? <ExternalLink href={explorerReceipt(passport.sequence[1].receipt.transactionHash)}>{t("Ver recibo da proposta")}</ExternalLink>
          : <TechnicalLink target="passport-technical-data">{t("Ver origem técnica")}</TechnicalLink>}
      </div>;
    case "policy":
      return <PolicyTrace passport={passport} />;
    case "eligibility":
      return <PassportEligibility passport={passport} />;
    case "execution":
      return <div className={styles.panelBody}>
        {passport.kind === "settlement" ? <>
          <p>{t("Cinco transações confirmadas. As autorizações permitiram gastar e o aceite movimentou os ativos.")}</p>
          <ol className={styles.sequence}>
            {passport.sequence.map(({ label, event, receipt }) => (
              <li key={receipt.transactionHash}>
                <ExternalLink href={explorerReceipt(receipt.transactionHash)}>{t(label)}</ExternalLink>
                <span><code>{event}</code> · {formatBlock(receipt.blockNumber, locale)}</span>
              </li>
            ))}
          </ol>
        </> : passport.kind === "transfer" ? <>
          <p>{t("O token permissionado executou a transferência e emitiu um evento Transfer.")}</p>
          <TechnicalLink target={logAnchor(passport.movements[0].log.logIndex)}>Transfer #{passport.movements[0].log.logIndex}</TechnicalLink>
        </> : <>
          <p>{t("A prévia sem assinatura retornou TransferRestricted e produziu zero logs na simulação.")}</p>
          <TechnicalLink target="passport-technical-data">{t("Ver retorno simulado")}</TechnicalLink>
        </>}
      </div>;
    case "settlement":
      return <div className={styles.panelBody}>
        {passport.kind === "settlement" ? <>
          <p>{t("O Market coordenou as três transferências diretas entre carteiras. Os três eventos Transfer e TradeSettled pertencem ao mesmo recibo.")}</p>
          <dl className={styles.journeyFacts}>
            <div><dt>{t("Pago pelo comprador")}</dt><dd>{amount(passport.totalQuoteAtoms)} USDf</dd></div>
            <div><dt>{t("Recebido pelo vendedor")}</dt><dd>{amount(passport.movements[1].atoms)} USDf</dd></div>
            <div><dt>{t("Recebido pela tesouraria")}</dt><dd>{amount(passport.movements[2].atoms)} USDf</dd></div>
            <div><dt>{t("Composição das taxas")}</dt><dd>{amount(passport.spreadAtoms)} + {amount(passport.penaltyAtoms)} USDf</dd></div>
          </dl>
          <a className={styles.inlineLink} href="#passport-settlement">{t("Voltar ao mapa da liquidação")}</a>
        </> : passport.kind === "transfer" ? <>
          <p>{t("Saldos EURf observados no fim do bloco pai e no fim do bloco do recibo. A oferta emitida permaneceu igual.")}</p>
          <table className={styles.positions}>
            <thead><tr><th scope="col">{t("Posição EURf")}</th><th scope="col">{t("Antes")}</th><th scope="col">{t("Depois")}</th></tr></thead>
            <tbody>{passport.positions.map(({ label, before, after }) => <tr key={label}>
              <th scope="row">{t(label)}</th><td>{amount(before)}</td><td>{amount(after)}</td>
            </tr>)}</tbody>
          </table>
          <TechnicalLink target="passport-technical-data">{t("Ver hashes dos blocos")}</TechnicalLink>
        </> : <p>{t("Nenhum ativo movimentado na simulação. Recibo e movimentações de liquidação indisponíveis.")}</p>}
      </div>;
    case "proof":
      return <div className={styles.panelBody}>
        <p>{t(passport.receipt
          ? "O snapshot compara o recibo de dois RPCs. A verificação sob demanda lê rede, bloco, recibo, calldata e logs da operação selecionada."
          : "A prova disponível é o resultado da prévia documentada para um bloco específico da Sepolia.")}</p>
        <a className={styles.inlineLink} href="#passport-evidence">{t("Abrir camadas de evidência")}</a>
      </div>;
  }
}

function statusFor(step: Step, passport: PassportModel): EvidenceStatus {
  switch (step) {
    case "intent": return passport.receipt ? "cross-checked" : "documented";
    case "policy": return passport.evidence.policy;
    case "eligibility": return passport.evidence.rules;
    case "execution": return passport.receipt ? "cross-checked" : "simulated";
    case "settlement": return passport.evidence.economics;
    case "proof": return passport.receipt ? "cross-checked" : "documented";
  }
}

export function ProofJourney({ passport }: { passport: PassportModel }) {
  const { t } = useLocale();
  const groupId = useId();
  const [selected, setSelected] = useState(0);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? STEPS.length - 1
      : (index + (event.key === "ArrowRight" ? 1 : -1) + STEPS.length) % STEPS.length;
    setSelected(next);
    document.getElementById(groupId + "-tab-" + STEPS[next].id)?.focus();
  }

  return <section className={styles.journey} aria-labelledby="passport-journey-heading">
    <header className={styles.sectionHeading}>
      <h2 id="passport-journey-heading">{t("Trilha de evidências")}</h2>
    </header>
    <div className={styles.journeyTabs} role="tablist" aria-labelledby="passport-journey-heading">
      {STEPS.map(({ id, label }, index) => (
        <button key={id} id={groupId + "-tab-" + id} type="button" role="tab"
          aria-selected={selected === index} aria-controls={groupId + "-panel-" + id}
          tabIndex={selected === index ? 0 : -1} onClick={() => setSelected(index)} onKeyDown={(event) => moveFocus(event, index)}>
          <span aria-hidden="true">0{index + 1}</span>{t(label)}
        </button>
      ))}
    </div>
    {STEPS.map(({ id, label }, index) => (
      <div key={id} className={styles.journeyPanel} role="tabpanel" id={groupId + "-panel-" + id}
        aria-labelledby={groupId + "-tab-" + id} tabIndex={selected === index ? 0 : undefined} hidden={selected !== index}>
        {selected === index && <>
          <div className={styles.panelHeader}><h3>{t(label)}</h3><EvidenceBadge state={statusFor(id, passport)} /></div>
          <JourneyContent step={id} passport={passport} />
        </>}
      </div>
    ))}
  </section>;
}

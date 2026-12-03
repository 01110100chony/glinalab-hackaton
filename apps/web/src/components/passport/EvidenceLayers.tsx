import { useEffect, useRef, useState } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import { ArrowRightIcon, ChevronDownIcon, RotateCcwIcon } from "../ui/Icons";
import {
  ExternalLink, explorerReceipt, formatBlock, formatUtc, logAnchor,
} from "./PassportEvidenceUI";
import { formatPassportAtoms, PARTY_LABELS, type ConfirmedPassport, type PassportModel } from "./passportModel";
import { revalidatePassport } from "./revalidatePassport";
import styles from "./CompliancePassport.module.css";

function Revalidation({ passport }: { passport: ConfirmedPassport }) {
  const { t, locale } = useLocale();
  const controller = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof revalidatePassport>> | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function verify() {
    if (controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setResult(null);
    setChecking(true);
    const next = await revalidatePassport(passport, request.signal);
    if (request.signal.aborted) return;
    setResult(next);
    setChecking(false);
    controller.current = null;
  }

  return <div className={styles.checkRegion}>
    <button className={styles.secondaryAction} type="button" aria-disabled={checking} onClick={() => void verify()}>
      <RotateCcwIcon size={15} aria-hidden="true" />{t(checking ? "Consultando recibo…" : "Revalidar recibo")}
    </button>
    <p role="status" aria-atomic="true" className={styles.rpcState} data-rpc-state={result?.state ?? "idle"}>
      {t(checking ? "Lendo Sepolia via PublicNode." : result?.state === "matched"
        ? "Recebido agora do PublicNode. Bloco, recibo, calldata e logs conferem."
        : result?.state === "mismatch"
          ? "A resposta do PublicNode divergiu do snapshot histórico."
          : result?.state === "unavailable"
            ? "RPC indisponível. O snapshot histórico continua acessível."
            : "Consulta opcional ao PublicNode para conferir recibo, bloco, calldata e logs.")}
      {result && <> · <time dateTime={result.observedAt}>{formatUtc(result.observedAt, locale)}</time></>}
    </p>
  </div>;
}

function HumanSummary({ passport }: { passport: PassportModel }) {
  const { t, locale } = useLocale();
  const amount = (value: string) => formatPassportAtoms(value, locale);
  return <div className={styles.humanLayer}>
    <div><span className={styles.layerIndex}>01</span><h3>{t("Em linguagem simples")}</h3></div>
    {passport.kind === "preventive" ? (
      <p>{t("A tentativa simulada foi bloqueada porque a carteira de destino não estava aprovada. Nenhum ativo foi movimentado.")}</p>
    ) : (
      <ul className={styles.humanMovements}>
        {passport.movements.map((move) => (
          <li key={move.id}>
            <span>{t(PARTY_LABELS[move.from])}<ArrowRightIcon size={14} aria-hidden="true" />{t(PARTY_LABELS[move.to])}</span>
            <strong>{amount(move.atoms)} {move.asset}</strong>
          </li>
        ))}
      </ul>
    )}
  </div>;
}

function TechnicalFields({ passport }: { passport: PassportModel }) {
  const { t, locale } = useLocale();
  const policy = passport.policy;
  const receipt = passport.receipt;
  return <dl className={styles.technicalGrid} id="passport-technical-data" tabIndex={-1}>
    <div><dt>Chain ID</dt><dd>{passport.chainId}</dd></div>
    {passport.kind === "preventive" ? <>
      <div><dt>{t("Recibo")}</dt><dd>{t("Indisponível · simulação sem envio")}</dd></div>
      <div><dt>{t("Bloco de consulta")}</dt><dd>{formatBlock(passport.simulation.blockNumber, locale)}</dd></div>
      <div><dt>{t("Data do bloco de consulta")}</dt><dd><time dateTime={passport.simulation.observedBlockTime}>{formatUtc(passport.simulation.observedBlockTime, locale)}</time></dd></div>
      <div><dt>{t("Token EURf")}</dt><dd><code>{passport.simulation.contract}</code></dd></div>
      <div><dt>{t("Gás da simulação")}</dt><dd>{formatBlock(passport.simulation.gasUsed, locale)}</dd></div>
      <div><dt>{t("Logs simulados")}</dt><dd>{passport.simulation.logCount}</dd></div>
      <div><dt>{t("Máscara de falhas")}</dt><dd>{passport.simulation.failureMask}</dd></div>
      <div className={styles.techWide}><dt>{t("Retorno simulado")}</dt><dd><code>{passport.simulation.returnData}</code></dd></div>
    </> : receipt && <>
      <div><dt>{t("Estado do recibo")}</dt><dd><code>{receipt.status}</code> · {t("Sucesso")}</dd></div>
      <div><dt>{t("Hash da transação")}</dt><dd><code>{receipt.transactionHash}</code></dd></div>
      <div><dt>{t("Bloco do recibo")}</dt><dd>{formatBlock(receipt.blockNumber, locale)}</dd></div>
      <div><dt>{t("Gás usado")}</dt><dd>{formatBlock(receipt.gasUsed, locale)}</dd></div>
      <div><dt>{t("Índice da transação no bloco")}</dt><dd>{receipt.transactionIndex}</dd></div>
      <div><dt>{t("Contrato da operação")}</dt><dd><code>{receipt.to}</code></dd></div>
      <div><dt>{t("Token EURf")}</dt><dd><code>{passport.movements[0].log.address}</code></dd></div>
      {passport.kind === "settlement" && <>
        <div><dt>{t("Token USDf")}</dt><dd><code>{passport.movements[1].log.address}</code></dd></div>
        <div><dt>{t("Hash dos termos")}</dt><dd><code>{passport.termsHash}</code></dd></div>
      </>}
      <div><dt>{t("Hash do bloco pai")}</dt><dd><code>{receipt.parentBlockHash}</code></dd></div>
      <div className={styles.techWide}><dt>Calldata</dt><dd><code>{receipt.input}</code></dd></div>
    </>}
    <div><dt>{t("Hash do bloco")}</dt><dd><code>{policy.blockHash}</code></dd></div>
    <div><dt>{t("Época da política")}</dt><dd>{policy.ref.activationEpoch}</dd></div>
    <div><dt>{t("Hash da configuração")}</dt><dd><code>{policy.ref.configHash}</code></dd></div>
    {"config" in policy && <>
      <div><dt>Policy Registry</dt><dd><code>{policy.policyRegistry}</code></dd></div>
      <div><dt>Eligibility Registry</dt><dd><code>{policy.eligibilityRegistry}</code></dd></div>
      <div><dt>{t("Máscara de jurisdições")}</dt><dd>{policy.config.allowedPairsMask}</dd></div>
      <div><dt>{t("Leitura de política por hash de bloco")}</dt><dd>{policy.observation.provider} · <time dateTime={policy.observation.observedAt}>{formatUtc(policy.observation.observedAt, locale)}</time></dd></div>
    </>}
    {passport.kind === "transfer" && <>
      <div><dt>{t("Consulta no bloco pai")}</dt><dd>{t("Permitida")} · {t("Máscara de falhas")} {passport.parentPreview.failureMask}</dd></div>
      <div><dt>{t("Máximo de entrada na consulta")}</dt><dd>{formatPassportAtoms(passport.parentPreview.maxIncomingAtoms, locale)} EURf</dd></div>
    </>}
  </dl>;
}

function ReceiptLogs({ passport }: { passport: ConfirmedPassport }) {
  const { t } = useLocale();
  return <div className={styles.logSection}>
    <h4>{t("Eventos no recibo")}</h4>
    <ol className={styles.logs}>
      {passport.receipt.logs.map((log) => {
        const movement = passport.movements.find((move) => move.log.logIndex === log.logIndex);
        return <li key={log.logIndex} id={logAnchor(log.logIndex)} tabIndex={-1}>
          <div className={styles.logHeading}>
            <strong><code>{movement ? "Transfer" : "TradeSettled"}</code> <span>#{log.logIndex}</span></strong>
            {movement && <code>{movement.atoms} atoms · {movement.asset}</code>}
          </div>
          {movement && <p className={styles.logParties}>
            <span>{t(PARTY_LABELS[movement.from])} <code>{movement.fromAddress}</code></span>
            <span>{t(PARTY_LABELS[movement.to])} <code>{movement.toAddress}</code></span>
          </p>}
          <details className={styles.rawLog}>
            <summary>{t("Emissor, tópicos e dados")}</summary>
            <dl className={styles.rawFields}>
              <div><dt>{t("Contrato emissor")}</dt><dd><code>{log.address}</code></dd></div>
              <div><dt>Topics</dt><dd>{log.topics.map((topic, index) => <code key={index}>{topic}</code>)}</dd></div>
              <div><dt>Data</dt><dd><code>{log.data}</code></dd></div>
            </dl>
          </details>
        </li>;
      })}
    </ol>
  </div>;
}

export function EvidenceLayers({ passport }: { passport: PassportModel }) {
  const { t, locale } = useLocale();
  return <section className={styles.layers} id="passport-evidence" aria-labelledby="passport-evidence-heading">
    <header className={styles.sectionHeading}>
      <h2 id="passport-evidence-heading">{t("Camadas de evidência")}</h2>
    </header>
    <HumanSummary passport={passport} />
    <details className={`${styles.layer} ${styles.technicalLayer}`}>
      <summary><span className={styles.layerIndex}>02</span><h3>{t("Evidência técnica")}</h3><ChevronDownIcon size={17} aria-hidden="true" /></summary>
      <div className={styles.layerBody}>
        <TechnicalFields passport={passport} />
        {passport.receipt && <ReceiptLogs passport={passport} />}
        {passport.receipt && <Revalidation passport={passport} />}
      </div>
    </details>
    <details className={styles.layer}>
      <summary><span className={styles.layerIndex}>03</span><h3>{t("Verificação independente")}</h3><ChevronDownIcon size={17} aria-hidden="true" /></summary>
      <div className={styles.layerBody}>
        {passport.receipt && <div className={styles.observations}>
          <h4>{t("Snapshot dos recibos · leitura em dois RPCs")}</h4>
          {passport.receiptObservations.map(({ provider, observedAt }) => (
            <p key={provider}>{provider} · <time dateTime={observedAt}>{formatUtc(observedAt, locale)}</time></p>
          ))}
          <p>{t("Endereços, símbolos e decimais por bloco")} · {passport.assetObservation.provider} ·{" "}
            <time dateTime={passport.assetObservation.observedAt}>{formatUtc(passport.assetObservation.observedAt, locale)}</time></p>
        </div>}
        <div className={styles.sourceList}>
          {passport.receipt && <ExternalLink href={explorerReceipt(passport.receipt.transactionHash)}>{t("Recibo no Explorer Sepolia")}</ExternalLink>}
          {passport.sources.map(({ label, href }) => <ExternalLink key={href} href={href}>{t(label)}</ExternalLink>)}
        </div>
        <p className={styles.sourceCommit}>{t("Commit das fontes documentais")} <code>{passport.documentarySha}</code></p>
        <p className={styles.secondaryText}>{t("Testes e código descrevem o comportamento verificável em ambiente local. A evidência técnica da operação está no recibo ou na prévia identificada.")}</p>
      </div>
    </details>
  </section>;
}

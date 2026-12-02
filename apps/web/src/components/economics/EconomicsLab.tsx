"use client";

import type { SiteLocale } from "../i18n/messages";
import { useLocale } from "../i18n/LocaleProvider";
import { useMemo, useState } from "react";
import { simulateEconomics } from "@lapllace/contracts-api/economics";
import { decimalSeparator, formatAtomsParts, parseDecimalToAtoms } from "../integration/atoms";
import styles from "./EconomicsLab.module.css";

interface EconomicsPreset {
  id: "favorable" | "unfavorable-6pct" | "after-maturity";
  label: string;
  description: string;
  amountEur: string;
  referenceRate: string;
  discountBps: number;
  spreadBps: number;
  earlyPenaltyBps: number;
  primarySpreadBps: number;
  redemptionSpreadBps: number;
  redemptionEarlyPenaltyBps: number;
  beforeMaturity: boolean;
}

const PRESETS: ReadonlyArray<EconomicsPreset> = [
  {
    id: "favorable",
    label: "Favorável (deságio 2% · pré-maturidade)",
    description: "Vantajoso para comprador e vendedor frente às hipóteses primárias e de resgate.",
    amountEur: "30,00",
    referenceRate: "1,100000",
    discountBps: 200,
    spreadBps: 100,
    earlyPenaltyBps: 100,
    primarySpreadBps: 100,
    redemptionSpreadBps: 200,
    redemptionEarlyPenaltyBps: 500,
    beforeMaturity: true,
  },
  {
    id: "unfavorable-6pct",
    label: "Deságio elevado (6% · desfavorável ao vendedor)",
    description: "Demonstra o ponto em que o deságio torna o líquido inferior ao resgate.",
    amountEur: "30,00",
    referenceRate: "1,100000",
    discountBps: 600,
    spreadBps: 100,
    earlyPenaltyBps: 100,
    primarySpreadBps: 100,
    redemptionSpreadBps: 200,
    redemptionEarlyPenaltyBps: 500,
    beforeMaturity: true,
  },
  {
    id: "after-maturity",
    label: "Após maturidade (penalidade 0%)",
    description: "Sem penalidade comercial, porém com resgate sem taxa de antecedência.",
    amountEur: "30,00",
    referenceRate: "1,100000",
    discountBps: 200,
    spreadBps: 100,
    earlyPenaltyBps: 100,
    primarySpreadBps: 100,
    redemptionSpreadBps: 200,
    redemptionEarlyPenaltyBps: 500,
    beforeMaturity: false,
  },
];

function formatEconomicUsd(atoms: string, locale: SiteLocale): string {
  const parts = formatAtomsParts(atoms, locale);
  if (parts.microFraction.endsWith("00")) {
    return `${parts.whole}${decimalSeparator(locale)}${parts.mainFraction}${parts.microFraction.slice(0, 2)} USDf`;
  }
  return `${parts.full} USDf`;
}

function formatSignedAtoms(diff: bigint, locale: SiteLocale): string {
  if (diff === 0n) return "0,0000 USDf";
  const sign = diff > 0n ? "+" : "−";
  const abs = diff > 0n ? diff : -diff;
  return `${sign}${formatEconomicUsd(abs.toString(), locale)}`;
}

function formatPct(bps: number, locale: SiteLocale): string {
  return `${(bps / 100).toFixed(2).replace(".", decimalSeparator(locale))}%`;
}

export function EconomicsLab() {
  const { locale, t } = useLocale();
  const [activePresetId, setActivePresetId] = useState<string>("favorable");
  const [amountEur, setAmountEur] = useState<string>("30,00");
  const [referenceRate, setReferenceRate] = useState<string>("1,100000");
  const [discountBps, setDiscountBps] = useState<number>(200);
  const [spreadBps, setSpreadBps] = useState<number>(100);
  const [earlyPenaltyBps, setEarlyPenaltyBps] = useState<number>(100);
  const [primarySpreadBps, setPrimarySpreadBps] = useState<number>(100);
  const [redemptionSpreadBps, setRedemptionSpreadBps] = useState<number>(200);
  const [redemptionEarlyPenaltyBps, setRedemptionEarlyPenaltyBps] = useState<number>(500);
  const [beforeMaturity, setBeforeMaturity] = useState<boolean>(true);

  function applyPreset(preset: EconomicsPreset) {
    setActivePresetId(preset.id);
    setAmountEur(preset.amountEur);
    setReferenceRate(preset.referenceRate);
    setDiscountBps(preset.discountBps);
    setSpreadBps(preset.spreadBps);
    setEarlyPenaltyBps(preset.earlyPenaltyBps);
    setPrimarySpreadBps(preset.primarySpreadBps);
    setRedemptionSpreadBps(preset.redemptionSpreadBps);
    setRedemptionEarlyPenaltyBps(preset.redemptionEarlyPenaltyBps);
    setBeforeMaturity(preset.beforeMaturity);
  }

  const evaluation = useMemo(() => {
    const parsedAmount = parseDecimalToAtoms(amountEur);
    const parsedRate = parseDecimalToAtoms(referenceRate);
    if (!parsedAmount.ok) return { error: parsedAmount.reason } as const;
    if (!parsedRate.ok) return { error: "Informe uma cotação de referência válida (ex.: 1,100000)." } as const;

    try {
      const output = simulateEconomics({
        baseAmountAtoms: BigInt(parsedAmount.atoms),
        referenceRateMicros: BigInt(parsedRate.atoms),
        discountBps: BigInt(discountBps),
        spreadBps: BigInt(spreadBps),
        earlyPenaltyBps: BigInt(earlyPenaltyBps),
        primarySpreadBps: BigInt(primarySpreadBps),
        redemptionSpreadBps: BigInt(redemptionSpreadBps),
        redemptionEarlyPenaltyBps: BigInt(redemptionEarlyPenaltyBps),
        beforeMaturity,
      });

      // Find integer discount threshold (step 25 bps) where seller gains stops being positive.
      let maxBreakEvenDiscountBps = -1;
      for (let testDiscount = 0; testDiscount <= 3000; testDiscount += 25) {
        if (spreadBps + earlyPenaltyBps >= 10000) break;
        const probe = simulateEconomics({
          baseAmountAtoms: BigInt(parsedAmount.atoms),
          referenceRateMicros: BigInt(parsedRate.atoms),
          discountBps: BigInt(testDiscount),
          spreadBps: BigInt(spreadBps),
          earlyPenaltyBps: BigInt(earlyPenaltyBps),
          primarySpreadBps: BigInt(primarySpreadBps),
          redemptionSpreadBps: BigInt(redemptionSpreadBps),
          redemptionEarlyPenaltyBps: BigInt(redemptionEarlyPenaltyBps),
          beforeMaturity,
        });
        if (probe.sellerGainAgainstRedemptionAtoms >= 0n) {
          maxBreakEvenDiscountBps = testDiscount;
        }
      }

      return { error: null, output, maxBreakEvenDiscountBps } as const;
    } catch {
      return {
        error: "Soma de spread e penalidade precisa permanecer abaixo de 100%.",
      } as const;
    }
  }, [
    amountEur,
    beforeMaturity,
    discountBps,
    earlyPenaltyBps,
    primarySpreadBps,
    redemptionEarlyPenaltyBps,
    redemptionSpreadBps,
    referenceRate,
    spreadBps,
  ]);

  return (
    <section
      className={styles.section}
      aria-label={t("Economics Lab — Simulador econômico")}
      data-testid="economics-section"
    >
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker} data-build-layer="text">{t("Análise econômica · Veja como o preço é formado")}</p>
          <h1 className={styles.title} data-build-layer="text">{t("Economia.")}</h1>
          <p className={styles.lead} data-build-layer="text">{t("Veja quanto o comprador paga, quanto o vendedor recebe e quando o deságio deixa de ser vantajoso frente às alternativas hipotéticas de entrada primária e resgate.")}</p>
        </div>
      </div>

      <div className={styles.presetBar} role="group" aria-label={t("Cenários econômicos de referência")}>
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`${styles.presetBtn} ${
              activePresetId === preset.id ? styles.presetBtnActive : ""
            }`}
            aria-pressed={activePresetId === preset.id}
            onClick={() => applyPreset(preset)}
            data-testid={`economics-preset-${preset.id}`}
          >
            {t(preset.label)}
          </button>
        ))}
      </div>

      <div className={styles.workbench}>
        <div className={styles.controlsCol} data-build-layer="frame" data-build-connect="1">
          <h2 className={styles.subTitle}>{t("Parâmetros da negociação")}</h2>

          <div className={styles.fieldGrid}>
            <div className={styles.field}>
              <label htmlFor="econ-amount">{t("Quantidade (EURf)")}</label>
              <input
                id="econ-amount"
                type="text"
                inputMode="decimal"
                value={amountEur}
                onChange={(e) => {
                  setActivePresetId("");
                  setAmountEur(e.target.value);
                }}
                data-testid="economics-amount-input"
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="econ-ref-rate">{t("Cotação de referência (USDf/EURf)")}</label>
              <input
                id="econ-ref-rate"
                type="text"
                inputMode="decimal"
                value={referenceRate}
                onChange={(e) => {
                  setActivePresetId("");
                  setReferenceRate(e.target.value);
                }}
              />
            </div>
          </div>

          <div className={styles.sliderBlock}>
            <div className={styles.sliderLabelRow}>
              <label htmlFor="econ-discount">{t("Deságio sobre referência")}</label>
              <span className="mono-tech">{t(formatPct(discountBps, locale))}</span>
            </div>
            <input
              id="econ-discount"
              type="range"
              min={0}
              max={1500}
              step={25}
              value={discountBps}
              onChange={(e) => {
                setActivePresetId("");
                setDiscountBps(Number(e.target.value));
              }}
              className={styles.rangeInput}
              data-testid="economics-discount-slider"
            />
          </div>

          <div className={styles.sliderBlock}>
            <div className={styles.sliderLabelRow}>
              <label htmlFor="econ-spread">{t("Spread do mercado")}</label>
              <span className="mono-tech">{t(formatPct(spreadBps, locale))}</span>
            </div>
            <input
              id="econ-spread"
              type="range"
              min={0}
              max={500}
              step={25}
              value={spreadBps}
              onChange={(e) => {
                setActivePresetId("");
                setSpreadBps(Number(e.target.value));
              }}
              className={styles.rangeInput}
            />
          </div>

          <div className={styles.sliderBlock}>
            <div className={styles.sliderLabelRow}>
              <label htmlFor="econ-penalty">{t("Penalidade comercial (pré-maturidade)")}</label>
              <span className="mono-tech">{t(formatPct(earlyPenaltyBps, locale))}</span>
            </div>
            <input
              id="econ-penalty"
              type="range"
              min={0}
              max={500}
              step={25}
              value={earlyPenaltyBps}
              onChange={(e) => {
                setActivePresetId("");
                setEarlyPenaltyBps(Number(e.target.value));
              }}
              className={styles.rangeInput}
            />
          </div>

          <div className={styles.sliderBlock}>
            <span className={styles.sliderLabelRow}>{t("Janela de maturidade comercial")}</span>
            <div className={styles.segmented} role="group" aria-label={t("Janela de maturidade")}>
              <button
                type="button"
                className={`${styles.segBtn} ${beforeMaturity ? styles.segBtnActive : ""}`}
                aria-pressed={beforeMaturity}
                onClick={() => {
                  setActivePresetId("");
                  setBeforeMaturity(true);
                }}
              >{t("Antes da maturidade (com penalidade)")}</button>
              <button
                type="button"
                className={`${styles.segBtn} ${!beforeMaturity ? styles.segBtnActive : ""}`}
                aria-pressed={!beforeMaturity}
                onClick={() => {
                  setActivePresetId("");
                  setBeforeMaturity(false);
                }}
              >{t("Após maturidade (0% penalidade)")}</button>
            </div>
          </div>

          <div className={styles.hypothesisBox}>
            <strong className={styles.kicker}>{t("Hipóteses econômicas fictícias de comparação")}</strong>
            <div className={styles.fieldGrid}>
              <div className={styles.field}>
                <label htmlFor="econ-primary-spread">{t("Taxa entrada primária (%)")}</label>
                <input
                  id="econ-primary-spread"
                  type="number"
                  min={0}
                  max={25}
                  step={0.25}
                  value={primarySpreadBps / 100}
                  onChange={(e) => {
                    setActivePresetId("");
                    setPrimarySpreadBps(Math.max(0, Math.round((Number(e.target.value) || 0) * 100)));
                  }}
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="econ-redemption-penalty">{t("Penalidade resgate antecipado (%)")}</label>
                <input
                  id="econ-redemption-penalty"
                  type="number"
                  min={0}
                  max={25}
                  step={0.25}
                  value={redemptionEarlyPenaltyBps / 100}
                  onChange={(e) => {
                    setActivePresetId("");
                    setRedemptionEarlyPenaltyBps(
                      Math.max(0, Math.round((Number(e.target.value) || 0) * 100)),
                    );
                  }}
                />
              </div>
            </div>
            <p className={styles.kicker}>{t("Entrada primária e resgate são referências hipotéticas do simulador; nunca promessa de rentabilidade.")}</p>
          </div>
        </div>

        <div
          className={styles.outputCol}
          data-testid="economics-results"
          data-build-layer="frame"
          data-build-connect="2"
        >
          {evaluation.error || !evaluation.output ? (
            <p role="alert" className={styles.deltaBad}>
              {t(evaluation.error)}
            </p>
          ) : (
            (() => {
              const res = evaluation.output;
              const maxQuote =
                res.primaryQuoteAtoms > res.buyerTotalAtoms ? res.primaryQuoteAtoms : res.buyerTotalAtoms;
              const scale = maxQuote > 0n ? maxQuote : 1n;
              const buyerSecPct = Math.min(100, Number((res.buyerTotalAtoms * 100n) / scale));
              const primaryPct = Math.min(100, Number((res.primaryQuoteAtoms * 100n) / scale));
              const sellerNetPct = Math.min(100, Number((res.sellerNetAtoms * 100n) / scale));
              const redemptionPct = Math.min(100, Number((res.redemptionQuoteAtoms * 100n) / scale));

              const buyerBetter = res.buyerSavingsAgainstPrimaryAtoms >= 0n;
              const sellerBetter = res.sellerGainAgainstRedemptionAtoms >= 0n;
              const buyerAbsDiff =
                res.buyerSavingsAgainstPrimaryAtoms >= 0n
                  ? res.buyerSavingsAgainstPrimaryAtoms
                  : -res.buyerSavingsAgainstPrimaryAtoms;
              const sellerAbsDiff =
                res.sellerGainAgainstRedemptionAtoms >= 0n
                  ? res.sellerGainAgainstRedemptionAtoms
                  : -res.sellerGainAgainstRedemptionAtoms;

              return (
                <>
                  <div className={styles.synthesisBox} data-testid="economics-synthesis" data-build-layer="leaf">
                    <p className={buyerBetter ? styles.deltaOk : styles.deltaBad}>
                      {buyerBetter
                        ? t(`Comprador economiza ${formatEconomicUsd(buyerAbsDiff.toString(), locale)} neste cenário frente à entrada primária hipotética.`)
                        : t(`Comprador paga ${formatEconomicUsd(buyerAbsDiff.toString(), locale)} a mais neste cenário frente à entrada primária hipotética.`)}
                    </p>
                    <p className={sellerBetter ? styles.deltaOk : styles.deltaBad}>
                      {sellerBetter
                        ? t(`Vendedor recebe ${formatEconomicUsd(sellerAbsDiff.toString(), locale)} a mais frente ao resgate hipotético.`)
                        : t(`Vendedor recebe ${formatEconomicUsd(sellerAbsDiff.toString(), locale)} a menos frente ao resgate hipotético.`)}
                    </p>
                  </div>

                  <div className={styles.kpiGrid}>
                    <div className={styles.kpiCard}>
                      <span className={styles.kicker}>{t("Comprador paga")}</span>
                      <strong className={`${styles.kpiValue} tabular-nums`} data-testid="economics-buyer-total">
                        {t(formatEconomicUsd(res.buyerTotalAtoms.toString(), locale))}
                      </strong>
                      <span className={buyerBetter ? styles.deltaOk : styles.deltaBad}>
                        {t(formatSignedAtoms(res.buyerSavingsAgainstPrimaryAtoms, locale))}{" " + t("vs primária")}</span>
                    </div>

                    <div className={styles.kpiCard}>
                      <span className={styles.kicker}>{t("Vendedor recebe líquido")}</span>
                      <strong className={`${styles.kpiValue} tabular-nums`} data-testid="economics-seller-net">
                        {t(formatEconomicUsd(res.sellerNetAtoms.toString(), locale))}
                      </strong>
                      <span className={sellerBetter ? styles.deltaOk : styles.deltaBad}>
                        {t(formatSignedAtoms(res.sellerGainAgainstRedemptionAtoms, locale))}{" " + t("vs resgate")}</span>
                    </div>

                    <div className={styles.kpiCard}>
                      <span className={styles.kicker}>{t("Receita fictícia da estrutura")}</span>
                      <strong className={`${styles.kpiValue} tabular-nums`} data-testid="economics-treasury">
                        {t(formatEconomicUsd(res.treasuryAtoms.toString(), locale))}
                      </strong>
                      <span className={styles.kicker}>{t("Spread + penalidade")}</span>
                    </div>
                  </div>

                  <div className={styles.barsCard} aria-label={t("Comparação visual entre rotas")}>
                    <div className={styles.barGroup}>
                      <div className={styles.barLabelRow}>
                        <span>{t("Custo do comprador · Secundário vs Entrada primária (hipótese)")}</span>
                        <span className="tabular-nums">
                          {t(formatEconomicUsd(res.buyerTotalAtoms.toString(), locale))} vs{" "}
                          {t(formatEconomicUsd(res.primaryQuoteAtoms.toString(), locale))}
                        </span>
                      </div>
                      <div className={styles.barTrack}>
                        <div className={buyerBetter ? styles.barSecondaryOk : styles.barSecondaryWarn} style={{ width: `${buyerSecPct}%` }} />
                      </div>
                      <div className={styles.barTrack}>
                        <div className={styles.barPrimary} style={{ width: `${primaryPct}%` }} />
                      </div>
                    </div>

                    <div className={styles.barGroup}>
                      <div className={styles.barLabelRow}>
                        <span>{t("Retorno do vendedor · Líquido vs Resgate direto (hipótese)")}</span>
                        <span className="tabular-nums">
                          {t(formatEconomicUsd(res.sellerNetAtoms.toString(), locale))} vs{" "}
                          {t(formatEconomicUsd(res.redemptionQuoteAtoms.toString(), locale))}
                        </span>
                      </div>
                      <div className={styles.barTrack}>
                        <div className={sellerBetter ? styles.barSecondaryOk : styles.barSecondaryWarn} style={{ width: `${sellerNetPct}%` }} />
                      </div>
                      <div className={styles.barTrack}>
                        <div className={styles.barPrimary} style={{ width: `${redemptionPct}%` }} />
                      </div>
                    </div>
                  </div>

                  <table className={styles.breakdownTable} aria-label={t("Decomposição da operação")}>
                    <tbody>
                      <tr>
                        <th scope="row">{t("Cotação proposta")}</th>
                        <td className="tabular-nums">
                          {t(formatAtomsParts(res.bidRateMicros.toString(), locale).full)} USDf/EURf
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t("Valor bruto (pagamento do comprador)")}</th>
                        <td className="tabular-nums">
                          {t(formatEconomicUsd(res.grossQuoteAtoms.toString(), locale))}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t("Spread da estrutura")}</th>
                        <td className="tabular-nums">
                          {t(formatEconomicUsd(res.spreadAtoms.toString(), locale))}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t("Penalidade comercial aplicada")}</th>
                        <td className="tabular-nums">
                          {t(formatEconomicUsd(res.penaltyAtoms.toString(), locale))} (
                          {t(formatPct(Number(res.appliedPenaltyBps), locale))})
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t("Recebimento líquido do vendedor")}</th>
                        <td className="tabular-nums">
                          {t(formatEconomicUsd(res.sellerNetAtoms.toString(), locale))}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t("Hipótese de entrada primária")}</th>
                        <td className="tabular-nums">
                          {t(formatEconomicUsd(res.primaryQuoteAtoms.toString(), locale))}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t("Hipótese de resgate")}</th>
                        <td className="tabular-nums">
                          {t(formatEconomicUsd(res.redemptionQuoteAtoms.toString(), locale))}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  <div className={styles.breakEvenBanner} data-testid="economics-breakeven">
                    <strong>{t("Ponto de equilíbrio para o vendedor:")}</strong>{" "}
                    {evaluation.maxBreakEvenDiscountBps >= 0 ? (
                      <>{t("o mercado secundário supera ou iguala o resgate hipotético com deságio de até")}{" "}
                        <strong>{t(formatPct(evaluation.maxBreakEvenDiscountBps, locale))}</strong>{t(". Acima desse ponto, o vendedor perde margem em relação ao resgate.")}</>
                    ) : (
                      <>{t("nas condições atuais (especialmente após a maturidade sem penalidade de resgate), qualquer deságio positivo deixa o líquido inferior ao resgate direto.")}</>
                    )}
                    <div style={{ marginTop: "0.45rem", opacity: 0.9 }}>
                      <strong>{t("Separação obrigatória:")}</strong>{" " + t("a penalidade comercial depende da maturidade econômica e nunca libera a carência regulatória obrigatória de 7 dias do ativo.")}</div>
                  </div>
                </>
              );
            })()
          )}
        </div>
      </div>
    </section>
  );
}

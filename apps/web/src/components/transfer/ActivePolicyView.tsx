"use client";

import { useLocale } from "../i18n/LocaleProvider";
import type { PolicyConfigJson, UIntDec } from "@lapllace/contracts-api";
import { decodePairsMask, formatBpsPercent, formatDurationPtBr } from "../integration/atoms";
import { ArrowUpRightIcon, ChevronDownIcon } from "../ui/Icons";
import styles from "./ActivePolicyView.module.css";

interface ActivePolicyViewProps {
  policyConfig: PolicyConfigJson;
  activationEpoch: UIntDec;
  configHash: string | null;
  sourceLabel: string;
  footnote: string;
  deployedLinks?: ReadonlyArray<{ label: string; href: string }>;
}

const HEADERS = ["0 · Desc.", "1 · A", "2 · B", "3 · C"] as const;
const ROW_LABELS = ["0 · Desconhecida", "1 · Jurisdição A", "2 · Jurisdição B", "3 · Jurisdição C"] as const;

export function ActivePolicyView({
  policyConfig,
  activationEpoch,
  configHash,
  sourceLabel,
  footnote,
  deployedLinks,
}: ActivePolicyViewProps) {
  const { locale, t } = useLocale();
  const cells = decodePairsMask(policyConfig.pairsMask);
  const eurCap = formatBpsPercent(policyConfig.eur.capBps, locale);
  const usdCap = formatBpsPercent(policyConfig.usd.capBps, locale);
  const lockLabel = formatDurationPtBr(policyConfig.eur.lockDurationSeconds, locale).split(" (")[0];

  const rows = [0, 1, 2, 3].map((fromCode) =>
    cells.filter((cell) => cell.fromCode === fromCode),
  );

  return (
    <section className={styles.section} aria-label={t("Política vigente")} data-testid="policy-section">
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker}>{t("Política vigente")}</p>
          <h1 className={styles.title}>{t("Regras claras.")}</h1>
        </div>
        <p className={styles.sourceMeta}>{t(sourceLabel)}</p>
      </div>

      <div className={styles.metricsGrid}>
        <div className={styles.metricItem}>
          <span className={styles.kicker}>{t("Concentração")}</span>
          <strong className={`${styles.metricValue} tabular-nums`}>{t(eurCap)}</strong>
          <p className={styles.metricDesc}>{t("Teto por grupo sobre a oferta fixa (EURf") + " "}{t(eurCap)} · USDf {t(usdCap)}).
          </p>
        </div>

        <div className={styles.metricItem}>
          <span className={styles.kicker}>{t("Carência")}</span>
          <strong className={`${styles.metricValue} tabular-nums`}>{t(lockLabel)}</strong>
          <p className={styles.metricDesc}>{t("Prazo mínimo rígido após habilitação do grupo no ativo.")}</p>
        </div>

        <div className={styles.metricItem}>
          <span className={styles.kicker}>{t("Rotas")}</span>
          <strong className={styles.metricValue}>A ↔ B</strong>
          <p className={styles.metricDesc}>{t("A → A e B → B também permitidas; jurisdição C bloqueada nesta política.")}</p>
        </div>
      </div>

      <div className={styles.block}>
        <h2 className={styles.blockTitle}>{t("Matriz direcional de jurisdições")}</h2>
        <p className={styles.blockDesc}>{t("Cada transferência valida o par origem → destino na política ativa.")}</p>

        <div className={styles.matrixWrap}>
          <table className={styles.matrix} data-testid="jurisdiction-matrix">
            <thead>
              <tr>
                <th scope="col">{t("Origem \\ Destino")}</th>
                {HEADERS.map((col) => (
                  <th key={col} scope="col">
                    {t(col)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((rowCells, fromIndex) => (
                <tr key={ROW_LABELS[fromIndex]}>
                  <th scope="row">{t(ROW_LABELS[fromIndex])}</th>
                  {rowCells.map((cell) => (
                    <td
                      key={`${cell.fromCode}-${cell.toCode}`}
                      className={cell.allowed ? styles.cellAllowed : styles.cellBlocked}
                    >
                      {cell.allowed ? t("✓ Permitida") : t("— Bloqueada")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.principlesGrid}>
        <div className={styles.principle}>
          <h2 className={styles.blockTitle}>{t("O grupo inteiro entra na conta.")}</h2>
          <p className={styles.blockDesc}>{t("Somamos os saldos de todas as carteiras vinculadas ao mesmo grupo antes de verificar o limite de concentração. Criar novas carteiras não aumenta a margem.")}</p>
        </div>

        <div className={styles.principle}>
          <h2 className={styles.blockTitle}>{t("Carência, taxa comercial e allowance são distintos.")}</h2>
          <p className={styles.blockDesc}>{t("Allowance autoriza gasto ERC-20; habilitação vem do registro de elegibilidade. A penalidade comercial do mercado secundário nunca antecipa a carência rígida de 7 dias.")}</p>
        </div>
      </div>

      {deployedLinks && deployedLinks.length > 0 ? (
        <div className={styles.linksRow} aria-label={t("Evidências públicas na Sepolia")}>
          {deployedLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className={styles.proofLink}
            >
              <span>{t(link.label)}</span>
              <ArrowUpRightIcon size={14} />
            </a>
          ))}
        </div>
      ) : null}

      <details className={styles.disclosure} data-testid="policy-technical-disclosure">
        <summary className={styles.disclosureSummary}>
          <span>{t("Parâmetros técnicos da política")}</span>
          <ChevronDownIcon size={15} className={styles.chevron} />
        </summary>
        <dl className={styles.techList}>
          <div className={styles.techItem}>
            <dt>{t("Versão do formato")}</dt>
            <dd>v{t(policyConfig.formatVersion)}</dd>
          </div>
          <div className={styles.techItem}>
            <dt>{t("Época de ativação")}</dt>
            <dd>{t(activationEpoch)}</dd>
          </div>
          <div className={styles.techItem}>
            <dt>allowedPairsMask</dt>
            <dd>{t(policyConfig.pairsMask)}</dd>
          </div>
          <div className={styles.techItem}>
            <dt>{t("EURf capBps / carência")}</dt>
            <dd>
              {t(policyConfig.eur.capBps)} bps / {t(policyConfig.eur.lockDurationSeconds)} s
            </dd>
          </div>
          <div className={styles.techItem}>
            <dt>{t("USDf capBps / carência")}</dt>
            <dd>
              {t(policyConfig.usd.capBps)} bps / {t(policyConfig.usd.lockDurationSeconds)} s
            </dd>
          </div>
          <div className={styles.techItem}>
            <dt>{t("Hash de configuração (configHash)")}</dt>
            <dd>{t(configHash) ?? t("Indisponível em simulação local")}</dd>
          </div>
        </dl>
      </details>

      <p className={styles.footnote}>{t(footnote)}</p>
    </section>
  );
}

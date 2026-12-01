"use client";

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
  const cells = decodePairsMask(policyConfig.pairsMask);
  const eurCap = formatBpsPercent(policyConfig.eur.capBps);
  const usdCap = formatBpsPercent(policyConfig.usd.capBps);
  const lockLabel = formatDurationPtBr(policyConfig.eur.lockDurationSeconds).split(" (")[0];

  const rows = [0, 1, 2, 3].map((fromCode) =>
    cells.filter((cell) => cell.fromCode === fromCode),
  );

  return (
    <section className={styles.section} aria-label="Política vigente" data-testid="policy-section">
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker}>Política vigente</p>
          <h1 className={styles.title}>Regras claras.</h1>
        </div>
        <p className={styles.sourceMeta}>{sourceLabel}</p>
      </div>

      <div className={styles.metricsGrid}>
        <div className={styles.metricItem}>
          <span className={styles.kicker}>Concentração</span>
          <strong className={`${styles.metricValue} tabular-nums`}>{eurCap}</strong>
          <p className={styles.metricDesc}>
            Teto por grupo sobre a oferta fixa (EURf {eurCap} · USDf {usdCap}).
          </p>
        </div>

        <div className={styles.metricItem}>
          <span className={styles.kicker}>Carência</span>
          <strong className={`${styles.metricValue} tabular-nums`}>{lockLabel}</strong>
          <p className={styles.metricDesc}>
            Prazo mínimo rígido após habilitação do grupo no ativo.
          </p>
        </div>

        <div className={styles.metricItem}>
          <span className={styles.kicker}>Rotas</span>
          <strong className={styles.metricValue}>A ↔ B</strong>
          <p className={styles.metricDesc}>
            A → A e B → B também permitidas; jurisdição C bloqueada nesta política.
          </p>
        </div>
      </div>

      <div className={styles.block}>
        <h2 className={styles.blockTitle}>Matriz direcional de jurisdições</h2>
        <p className={styles.blockDesc}>
          Cada transferência valida o par origem → destino na política ativa.
        </p>

        <div className={styles.matrixWrap}>
          <table className={styles.matrix} data-testid="jurisdiction-matrix">
            <thead>
              <tr>
                <th scope="col">Origem \ Destino</th>
                {HEADERS.map((col) => (
                  <th key={col} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((rowCells, fromIndex) => (
                <tr key={ROW_LABELS[fromIndex]}>
                  <th scope="row">{ROW_LABELS[fromIndex]}</th>
                  {rowCells.map((cell) => (
                    <td
                      key={`${cell.fromCode}-${cell.toCode}`}
                      className={cell.allowed ? styles.cellAllowed : styles.cellBlocked}
                    >
                      {cell.allowed ? "✓ Permitida" : "— Bloqueada"}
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
          <h2 className={styles.blockTitle}>O grupo inteiro entra na conta.</h2>
          <p className={styles.blockDesc}>
            Somamos os saldos de todas as carteiras vinculadas ao mesmo grupo antes de verificar o
            limite de concentração. Criar novas carteiras não aumenta a margem.
          </p>
        </div>

        <div className={styles.principle}>
          <h2 className={styles.blockTitle}>Carência, taxa comercial e allowance são distintos.</h2>
          <p className={styles.blockDesc}>
            Allowance autoriza gasto ERC-20; habilitação vem do registro de elegibilidade. A
            penalidade comercial do mercado secundário nunca antecipa a carência rígida de 7 dias.
          </p>
        </div>
      </div>

      {deployedLinks && deployedLinks.length > 0 ? (
        <div className={styles.linksRow} aria-label="Evidências públicas na Sepolia">
          {deployedLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className={styles.proofLink}
            >
              <span>{link.label}</span>
              <ArrowUpRightIcon size={14} />
            </a>
          ))}
        </div>
      ) : null}

      <details className={styles.disclosure} data-testid="policy-technical-disclosure">
        <summary className={styles.disclosureSummary}>
          <span>Parâmetros técnicos da política</span>
          <ChevronDownIcon size={15} className={styles.chevron} />
        </summary>
        <dl className={styles.techList}>
          <div className={styles.techItem}>
            <dt>Versão do formato</dt>
            <dd>v{policyConfig.formatVersion}</dd>
          </div>
          <div className={styles.techItem}>
            <dt>Época de ativação</dt>
            <dd>{activationEpoch}</dd>
          </div>
          <div className={styles.techItem}>
            <dt>allowedPairsMask</dt>
            <dd>{policyConfig.pairsMask}</dd>
          </div>
          <div className={styles.techItem}>
            <dt>EURf capBps / carência</dt>
            <dd>
              {policyConfig.eur.capBps} bps / {policyConfig.eur.lockDurationSeconds} s
            </dd>
          </div>
          <div className={styles.techItem}>
            <dt>USDf capBps / carência</dt>
            <dd>
              {policyConfig.usd.capBps} bps / {policyConfig.usd.lockDurationSeconds} s
            </dd>
          </div>
          <div className={styles.techItem}>
            <dt>Hash de configuração (configHash)</dt>
            <dd>{configHash ?? "Indisponível em simulação local"}</dd>
          </div>
        </dl>
      </details>

      <p className={styles.footnote}>{footnote}</p>
    </section>
  );
}

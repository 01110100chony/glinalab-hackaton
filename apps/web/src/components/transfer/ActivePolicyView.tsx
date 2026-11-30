import {
  decodePairsMask,
  formatBpsPercent,
  formatDurationPtBr,
} from "../integration/atoms";
import type { TransferSessionState } from "../integration/transferGateway";
import { StatusPill } from "../ui/StatusPill";
import styles from "./ActivePolicyView.module.css";

interface ActivePolicyViewProps {
  session: TransferSessionState;
}

const MATRIX_CODES = [0, 1, 2, 3] as const;
const MATRIX_NAMES: Record<number, string> = {
  0: "0 · Unknown",
  1: "1 · Jurisdição A",
  2: "2 · Jurisdição B",
  3: "3 · Jurisdição C",
};

export function ActivePolicyView({ session }: ActivePolicyViewProps) {
  const { policy } = session;
  const cells = decodePairsMask(policy.config.pairsMask);

  return (
    <div className={styles.stack} data-testid="active-policy-view">
      <section aria-labelledby="policy-summary-heading" className={styles.panel}>
        <div className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Política ativa · Leitura das fixtures v1</p>
            <h2 id="policy-summary-heading" className={styles.title}>
              Regras vigentes de transferência
            </h2>
          </div>
          <StatusPill tone="info" label={`Formato v${policy.config.formatVersion} · Epoch ${policy.activationEpoch}`} />
        </div>

        <p className={styles.lead}>
          Todas as transferências positivas (diretas ou delegadas via <code>transferFrom</code>) passam pelo mesmo avaliador determinístico. Estes parâmetros vêm da fixture canônica <code>policy-v1.json</code>.
        </p>

        <div className={styles.cardsGrid}>
          <article className={styles.ruleCard}>
            <h3>Ativo EURf</h3>
            <dl className={styles.kv}>
              <div>
                <dt>Teto de concentração</dt>
                <dd className="tabular-nums">
                  {formatBpsPercent(policy.config.eur.capBps)} ({policy.config.eur.capBps} bps)
                </dd>
              </div>
              <div>
                <dt>Carência rígida</dt>
                <dd className="tabular-nums">
                  {formatDurationPtBr(policy.config.eur.lockDurationSeconds)}
                </dd>
              </div>
            </dl>
          </article>

          <article className={styles.ruleCard}>
            <h3>Ativo USDf</h3>
            <dl className={styles.kv}>
              <div>
                <dt>Teto de concentração</dt>
                <dd className="tabular-nums">
                  {formatBpsPercent(policy.config.usd.capBps)} ({policy.config.usd.capBps} bps)
                </dd>
              </div>
              <div>
                <dt>Carência rígida</dt>
                <dd className="tabular-nums">
                  {formatDurationPtBr(policy.config.usd.lockDurationSeconds)}
                </dd>
              </div>
            </dl>
          </article>

          <article className={styles.ruleCard}>
            <h3>Separação de conceitos</h3>
            <ul className={styles.conceptList}>
              <li>
                <strong>Carência (7 dias) vs. Penalidade (30 dias):</strong> taxa comercial nunca antecipa a carência rígida do ativo.
              </li>
              <li>
                <strong>Elegibilidade vs. Allowance:</strong> autorizar gasto ERC-20 não aprova o participante nem suas carteiras no Registry.
              </li>
              <li>
                <strong>Concentração por grupo:</strong> saldos de múltiplas carteiras do mesmo <code>groupId</code> são somados antes de checar o teto.
              </li>
            </ul>
          </article>
        </div>
      </section>

      <section aria-labelledby="jurisdiction-matrix-heading" className={styles.panel}>
        <div className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Matriz direcional · allowedPairsMask = {policy.config.pairsMask}</p>
            <h2 id="jurisdiction-matrix-heading" className={styles.title}>
              Pares de jurisdição permitidos (4×4)
            </h2>
          </div>
        </div>

        <div className={styles.matrixScroll}>
          <table className={styles.matrixTable}>
            <caption className="visually-hidden">
              Permissões origem (linhas) para destino (colunas) conforme bitmask allowedPairsMask={policy.config.pairsMask}
            </caption>
            <thead>
              <tr>
                <th scope="col">Origem \ Destino</th>
                {MATRIX_CODES.map((col) => (
                  <th key={col} scope="col">
                    {MATRIX_NAMES[col]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX_CODES.map((row) => (
                <tr key={row}>
                  <th scope="row">{MATRIX_NAMES[row]}</th>
                  {MATRIX_CODES.map((col) => {
                    const cell = cells.find((c) => c.fromCode === row && c.toCode === col)!;
                    return (
                      <td key={col}>
                        <StatusPill
                          tone={cell.allowed ? "ok" : "danger"}
                          label={cell.allowed ? "Permitido" : "Bloqueado"}
                          compact
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

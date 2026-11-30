"use client";

import { useState } from "react";
import {
  decodePairsMask,
  formatBpsPercent,
  formatDurationPtBr,
} from "../integration/atoms";
import type { TransferSessionState } from "../integration/transferGateway";
import { CheckCircleIcon, ChevronDownIcon } from "../ui/Icons";
import { StatusPill } from "../ui/StatusPill";
import styles from "./ActivePolicyView.module.css";

interface ActivePolicyViewProps {
  session: TransferSessionState;
}

const MATRIX_CODES = [0, 1, 2, 3] as const;
const MATRIX_SHORT: Record<number, string> = {
  0: "Desc. (0)",
  1: "Jurisdição A",
  2: "Jurisdição B",
  3: "Jurisdição C",
};

export function ActivePolicyView({ session }: ActivePolicyViewProps) {
  const [techOpen, setTechOpen] = useState(false);
  const { policy } = session;
  const cells = decodePairsMask(policy.config.pairsMask);

  return (
    <div className={styles.page} data-testid="active-policy-view">
      <header className={styles.pageHeader}>
        <div className={styles.titleBlock}>
          <div className={styles.titleRow}>
            <h1 id="conteudo-principal" tabIndex={-1} className={styles.pageTitle}>
              Políticas vigentes
            </h1>
            <StatusPill
              tone="ok"
              label={`Ativa · Versão ${policy.activationEpoch}`}
              compact
            />
          </div>
          <p className={styles.pageLead}>
            Regras aplicadas a toda transferência positiva e parâmetros de referência para futuras comparações de impacto.
          </p>
        </div>

        <button
          type="button"
          className={styles.disabledAction}
          aria-disabled="true"
          onClick={(event) => event.preventDefault()}
        >
          Comparar política candidata (em breve)
        </button>
      </header>

      <section aria-label="Parâmetros resumidos da política ativa" className={styles.summaryStrip}>
        <div className={styles.stripCell}>
          <span className={styles.stripLabel}>Concentração máxima</span>
          <strong className={`${styles.stripValue} tabular-nums`}>
            {formatBpsPercent(policy.config.eur.capBps)}
          </strong>
          <span className={styles.stripMeta}>Agregado por grupo em EURf e USDf</span>
        </div>
        <div className={styles.stripCell}>
          <span className={styles.stripLabel}>Carência rígida</span>
          <strong className={styles.stripValue}>7 dias</strong>
          <span className={styles.stripMeta}>Marco por participante e ativo</span>
        </div>
        <div className={styles.stripCell}>
          <span className={styles.stripLabel}>Pares autorizados</span>
          <strong className={styles.stripValue}>A ↔ A · A ↔ B · B ↔ B</strong>
          <span className={styles.stripMeta}>Jurisdição C e desconhecida restritas</span>
        </div>
        <div className={styles.stripCell}>
          <span className={styles.stripLabel}>Escopo de execução</span>
          <strong className={styles.stripValue}>Simulação local</strong>
          <span className={styles.stripMeta}>Avaliação determinística de regras</span>
        </div>
      </section>

      <div className={styles.workspaceGrid}>
        <section aria-labelledby="jurisdiction-matrix-heading" className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2 id="jurisdiction-matrix-heading" className={styles.panelTitle}>
                Matriz direcional de jurisdições
              </h2>
              <p className={styles.panelSub}>
                Origem nas linhas, destinatário nas colunas. A permissão é verificada em ambas as rotas.
              </p>
            </div>
          </div>

          <div className={styles.matrixScroll}>
            <table className={styles.matrixTable}>
              <caption className="visually-hidden">
                Matriz 4 por 4 de jurisdições permitidas e bloqueadas na política ativa
              </caption>
              <thead>
                <tr>
                  <th scope="col">Origem \ Destino</th>
                  {MATRIX_CODES.map((col) => (
                    <th key={col} scope="col">
                      {MATRIX_SHORT[col]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MATRIX_CODES.map((row) => (
                  <tr key={row}>
                    <th scope="row">{MATRIX_SHORT[row]}</th>
                    {MATRIX_CODES.map((col) => {
                      const cell = cells.find((c) => c.fromCode === row && c.toCode === col)!;
                      return (
                        <td key={col}>
                          <span className={cell.allowed ? styles.matrixAllowed : styles.matrixBlocked}>
                            {cell.allowed ? (
                              <>
                                <CheckCircleIcon size={13} />
                                <span>Permitido</span>
                              </>
                            ) : (
                              <>
                                <span aria-hidden="true" className={styles.matrixDash}>
                                  —
                                </span>
                                <span>Bloqueado</span>
                              </>
                            )}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={styles.techBox}>
            <button
              type="button"
              className={styles.techToggle}
              aria-expanded={techOpen}
              aria-controls="policy-technical-details"
              onClick={() => setTechOpen((prev) => !prev)}
            >
              <span>Parâmetros técnicos e proveniência da configuração</span>
              <ChevronDownIcon
                size={15}
                className={techOpen ? styles.chevronOpen : styles.chevron}
              />
            </button>

            {techOpen ? (
              <dl id="policy-technical-details" className={styles.techGrid}>
                <div>
                  <dt>formatVersion</dt>
                  <dd className="tabular-nums">
                    <code>{policy.config.formatVersion}</code>
                  </dd>
                </div>
                <div>
                  <dt>activationEpoch</dt>
                  <dd className="tabular-nums">
                    <code>{policy.activationEpoch}</code>
                  </dd>
                </div>
                <div>
                  <dt>allowedPairsMask</dt>
                  <dd className="tabular-nums">
                    <code>{policy.config.pairsMask}</code>
                  </dd>
                </div>
                <div>
                  <dt>eur / usd capBps</dt>
                  <dd className="tabular-nums">
                    <code>
                      {policy.config.eur.capBps} / {policy.config.usd.capBps}
                    </code>
                  </dd>
                </div>
                <div>
                  <dt>lockDurationSeconds</dt>
                  <dd className="tabular-nums">
                    <code>{formatDurationPtBr(policy.config.eur.lockDurationSeconds)}</code>
                  </dd>
                </div>
                <div>
                  <dt>configHash</dt>
                  <dd>
                    <code>{policy.configHash ?? "null (simulação local)"}</code>
                  </dd>
                </div>
              </dl>
            ) : null}
          </div>
        </section>

        <aside aria-labelledby="policy-concepts-heading" className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2 id="policy-concepts-heading" className={styles.panelTitle}>
                Separação de compliance e regras comerciais
              </h2>
              <p className={styles.panelSub}>
                Limites obrigatórios no ativo versus condições de mercado e autorização técnica.
              </p>
            </div>
          </div>

          <ul className={styles.conceptList}>
            <li className={styles.conceptItem}>
              <strong>Carência mínima de 7 dias vs. penalidade de 30 dias</strong>
              <p>
                A carência bloqueia transferências antes da liberação do grupo. Taxas ou penalidades comerciais pertencem apenas ao mercado secundário e nunca antecipam a carência.
              </p>
            </li>
            <li className={styles.conceptItem}>
              <strong>Elegibilidade cadastral vs. autorização de gasto</strong>
              <p>
                Allowance ERC-20 define apenas quanto um contrato pode movimentar. A habilitação real de remetente e destinatário vem exclusivamente do registro de elegibilidade.
              </p>
            </li>
            <li className={styles.conceptItem}>
              <strong>Concentração agregada por grupo</strong>
              <p>
                Saldos de múltiplas carteiras pertencentes ao mesmo grupo são somados antes de verificar o teto sobre a oferta fixa. Movimentos intragrupo e reduções permanecem permitidos.
              </p>
            </li>
          </ul>

          <div className={styles.roadmapBox}>
            <p className={styles.roadmapTitle}>Evolução: análise comparativa de políticas</p>
            <p className={styles.roadmapBody}>
              Quando o módulo de governança estiver ativo, esta área permitirá ensaiar uma política candidata sobre negociações abertas usando o mesmo avaliador determinístico da liquidação.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

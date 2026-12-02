"use client";

import { useCallback, useEffect, useState } from "react";
import { abbreviateHex, formatAtomsParts, formatBrasiliaTimestamp } from "../integration/atoms";
import { RotateCcwIcon } from "../ui/Icons";
import {
  fetchReservePilot,
  LOCAL_RESERVE_SCENARIOS,
  type ReservePilotSnapshot,
} from "./reserveClient";
import styles from "./ReserveMonitor.module.css";

function describeReserveStatus(data: ReservePilotSnapshot): {
  title: string;
  description: string;
  tone: "ok" | "warn" | "danger" | "muted";
  mintPermissionLabel: string;
} {
  if (data.manualPause) {
    return {
      title: "Emissão bloqueada por pausa administrativa.",
      description:
        "O administrador do registro manteve a pausa manual ativada. Mesmo quando há lastro suficiente, nenhuma emissão é executada.",
      tone: "warn",
      mintPermissionLabel: "Pausada administrativamente (capacidade 0,00 PILOT)",
    };
  }
  if (data.automaticGuard === "MISSING") {
    return {
      title: "Emissão bloqueada · atestação ausente.",
      description:
        "Não existe declaração de lastro registrada pelo custodiante até o momento.",
      tone: "muted",
      mintPermissionLabel: "Recusada automaticamente · sem atestação",
    };
  }
  if (data.automaticGuard === "EXPIRED") {
    return {
      title: "Emissão bloqueada · atestação expirada.",
      description:
        "O prazo de validade do último atestado venceu antes do bloco observado. Aguarde nova observação.",
      tone: "warn",
      mintPermissionLabel: "Recusada automaticamente · validade expirada",
    };
  }
  if (data.automaticGuard === "INSUFFICIENT") {
    return {
      title: "Emissão bloqueada · cobertura insuficiente.",
      description:
        "A quantidade emitida supera o saldo custodiado atestado. A guarda do contrato recusa novas emissões sem alterar a supply.",
      tone: "danger",
      mintPermissionLabel: "Recusada automaticamente pelo contrato",
    };
  }
  if (BigInt(data.mintCapacityAtoms) === 0n) {
    return {
      title: "Cobertura completa (margem esgotada).",
      description:
        "A oferta emitida iguala o lastro atestado; qualquer emissão extra exige nova atestação maior.",
      tone: "warn",
      mintPermissionLabel: "Cobertura em 100% · margem restante 0,00 PILOT",
    };
  }
  return {
    title: "Cobertura suficiente dentro da margem.",
    description:
      "Atestação vigente cobre a supply emitida. Novas emissões até a margem ainda validam elegibilidade, concentração e papel autorizado.",
    tone: "ok",
    mintPermissionLabel: `Dentro da margem (${formatAtomsParts(data.mintCapacityAtoms).compact} PILOT)`,
  };
}

export function ReserveMonitor() {
  const [liveData, setLiveData] = useState<ReservePilotSnapshot | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedLocalId, setSelectedLocalId] = useState<string | null>(null);

  const loadLive = useCallback(async () => {
    setLoading(true);
    setLiveError(null);
    const outcome = await fetchReservePilot();
    if (outcome.ok) {
      setLiveData(outcome.data);
      setSelectedLocalId(null);
    } else {
      setLiveData(null);
      setLiveError(outcome.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchReservePilot().then((outcome) => {
      if (cancelled) return;
      if (outcome.ok) {
        setLiveData(outcome.data);
      } else {
        setLiveData(null);
        setLiveError(outcome.message);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeScenario = selectedLocalId
    ? LOCAL_RESERVE_SCENARIOS.find((s) => s.id === selectedLocalId)?.data ?? null
    : liveData;

  const displayData = activeScenario;

  const status = displayData ? describeReserveStatus(displayData) : null;

  const supplyNum = displayData ? BigInt(displayData.totalSupplyAtoms) : 0n;
  const coverageNum =
    displayData && displayData.coverageAtoms !== null ? BigInt(displayData.coverageAtoms) : 0n;
  const headroomNum = displayData ? BigInt(displayData.headroomAtoms) : 0n;
  const mintCapNum = displayData ? BigInt(displayData.mintCapacityAtoms) : 0n;

  const ratioPercent =
    displayData?.coverageAtoms === null
      ? 0
      : supplyNum === 0n
        ? coverageNum > 0n
          ? 100
          : 0
        : Number((coverageNum * 1000n) / supplyNum) / 10;

  const clampedArcPct = Math.min(100, Math.max(0, ratioPercent));
  const circumference = 2 * Math.PI * 52;
  const strokeDashoffset = circumference - (clampedArcPct / 100) * circumference;

  const barScale = supplyNum > coverageNum ? supplyNum : coverageNum > 0n ? coverageNum : 1n;
  const supplyWidthPct = Math.min(100, Number((supplyNum * 100n) / barScale));
  const coverageWidthPct = Math.min(100, Number((coverageNum * 100n) / barScale));
  const headroomWidthPct = Math.min(100, Number((headroomNum * 100n) / barScale));

  const arcToneClass =
    status?.tone === "ok"
      ? styles.arcOk
      : status?.tone === "warn"
        ? styles.arcWarn
        : status?.tone === "danger"
          ? styles.arcDanger
          : styles.arcMuted;

  const guardClass =
    status?.tone === "ok"
      ? styles.guardOk
      : status?.tone === "warn"
        ? styles.guardWarn
        : status?.tone === "danger"
          ? styles.guardDanger
          : "";

  return (
    <section
      className={styles.section}
      aria-label="Reserve Monitor — Supervisão de lastro"
      data-testid="reserve-section"
    >
      <div className={styles.headerRow}>
        <div>
          <p className={styles.kicker} data-build-layer="text">
            Governança · Reserve Monitor
          </p>
          <h1 className={styles.title} data-build-layer="text">
            Lastro.
          </h1>
          <p className={styles.lead} data-build-layer="text">
            Supervisão somente leitura do ativo piloto com lastro simulado. Separa recusa automática
            por insuficiência ou expiração de pausa administrativa.
          </p>
        </div>

        <div className={styles.headerActions}>
          <span className={styles.pilotBadge} data-testid="reserve-pilot-badge">
            Ativo piloto isolado (PILOT) · distinto de EURf/USDf fixos
          </span>
          <button
            type="button"
            className={styles.refreshBtn}
            disabled={loading}
            onClick={() => void loadLive()}
            data-testid="reserve-refresh-btn"
          >
            <RotateCcwIcon size={14} />
            <span>Atualizar leitura</span>
          </button>
        </div>
      </div>

      {loading && !displayData ? (
        <div className={styles.unavailableBox} role="status">
          <strong>Lendo estado do piloto de lastro…</strong>
          <p className={styles.footnote}>Consultando o leitor canônico em uma única altura.</p>
        </div>
      ) : null}

      {!loading && liveError && !selectedLocalId ? (
        <div className={styles.unavailableBox} role="status" data-testid="reserve-unavailable" data-build-layer="frame">
          <strong>Piloto de lastro indisponível neste ambiente.</strong>
          <p className={styles.footnote}>{liveError}</p>
          <p className={styles.footnote}>
            EURf e USDf têm oferta fixa após implantação inicial; o piloto com lastro opera em
            contrato separado. Explore um exemplo de simulação local abaixo para inspecionar os seis
            estados da guarda de emissão:
          </p>
          <div className={styles.scenarioBar} role="group" aria-label="Cenários locais do piloto">
            {LOCAL_RESERVE_SCENARIOS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={styles.scenarioBtn}
                onClick={() => setSelectedLocalId(preset.id)}
                data-testid={`reserve-preset-${preset.id}`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {displayData && status ? (
        <>
          {selectedLocalId ? (
            <div className={styles.unavailableBox}>
              <div className={styles.headerRow}>
                <strong>{displayData.originLabel}</strong>
                <button
                  type="button"
                  className={styles.refreshBtn}
                  onClick={() => void loadLive()}
                >
                  Tentar leitor ao vivo
                </button>
              </div>
              <div className={styles.scenarioBar} role="group" aria-label="Cenários locais do piloto">
                {LOCAL_RESERVE_SCENARIOS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`${styles.scenarioBtn} ${
                      selectedLocalId === preset.id ? styles.scenarioBtnActive : ""
                    }`}
                    aria-pressed={selectedLocalId === preset.id}
                    onClick={() => setSelectedLocalId(preset.id)}
                    data-testid={`reserve-preset-${preset.id}`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className={styles.dashboardGrid}>
            <div className={styles.gaugePanel} data-build-layer="frame" data-build-connect="1">
              <span className={styles.kicker}>Índice de cobertura atestada</span>
              <p className={styles.footnote}>
                Origem do cenário: <strong>{displayData.originLabel}</strong> · Razão = Custódia
                atestada (PILOT) ÷ Quantidade emitida (PILOT)
              </p>
              <div className={styles.ringWrap}>
                <svg viewBox="0 0 124 124" className={styles.ringSvg} aria-hidden="true">
                  <circle cx="62" cy="62" r="52" className={styles.ringTrack} />
                  <circle
                    cx="62"
                    cy="62"
                    r="52"
                    className={`${styles.ringArc} ${arcToneClass}`}
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                  />
                </svg>
                <div className={styles.ringCenter}>
                  <span className={styles.ringState}>{displayData.automaticGuard}</span>
                  <strong className={`${styles.ringValue} tabular-nums`} data-testid="reserve-ratio">
                    {displayData.coverageAtoms === null ? "—" : `${ratioPercent.toFixed(1).replace(".", ",")}%`}
                  </strong>
                </div>
              </div>

              <div
                className={`${styles.guardBanner} ${guardClass}`}
                role="status"
                data-testid="reserve-guard-banner"
              >
                <strong>{status.title}</strong>
                <span>{status.description}</span>
              </div>
            </div>

            <div className={styles.metricsPanel} data-build-layer="frame" data-build-connect="2">
              <div className={styles.kpiRow}>
                <div className={styles.kpiCard} data-build-layer="leaf">
                  <span className={styles.kicker}>Quantidade emitida</span>
                  <strong className={`${styles.kpiVal} tabular-nums`} data-testid="reserve-supply">
                    {formatAtomsParts(displayData.totalSupplyAtoms).compact} PILOT
                  </strong>
                </div>

                <div className={styles.kpiCard} data-build-layer="leaf">
                  <span className={styles.kicker}>Custódia atestada</span>
                  <strong className={`${styles.kpiVal} tabular-nums`} data-testid="reserve-coverage">
                    {displayData.coverageAtoms !== null
                      ? `${formatAtomsParts(displayData.coverageAtoms).compact} PILOT`
                      : "Sem declaração"}
                  </strong>
                </div>

                <div className={styles.kpiCard} data-build-layer="leaf">
                  <span className={styles.kicker}>Margem disponível</span>
                  <strong className={`${styles.kpiVal} tabular-nums`} data-testid="reserve-headroom">
                    {formatAtomsParts(displayData.headroomAtoms).compact} PILOT
                  </strong>
                </div>

                <div className={styles.kpiCard}>
                  <span className={styles.kicker}>Teto da guarda de emissão</span>
                  <strong className={`${styles.kpiVal} tabular-nums`} data-testid="reserve-mint-capacity">
                    {formatAtomsParts(mintCapNum.toString()).compact} PILOT
                  </strong>
                  <span className={styles.footnote}>{status.mintPermissionLabel}</span>
                </div>
              </div>

              <div className={styles.barsBlock} aria-label="Proporção entre supply, lastro e margem">
                <div className={styles.barRow}>
                  <div className={styles.barLabelRow}>
                    <span>Supply emitida</span>
                    <span className="tabular-nums">
                      {formatAtomsParts(displayData.totalSupplyAtoms).compact} PILOT
                    </span>
                  </div>
                  <div className={styles.barTrack}>
                    <div
                      className={styles.barFillSupply}
                      style={{ width: `${supplyWidthPct}%` }}
                    />
                  </div>
                </div>

                <div className={styles.barRow}>
                  <div className={styles.barLabelRow}>
                    <span>Quantidade custodiada atestada</span>
                    <span className="tabular-nums">
                      {displayData.coverageAtoms !== null
                        ? `${formatAtomsParts(displayData.coverageAtoms).compact} PILOT`
                        : "Ausente"}
                    </span>
                  </div>
                  <div className={styles.barTrack}>
                    <div
                      className={
                        displayData.automaticGuard === "INSUFFICIENT"
                          ? styles.barFillDanger
                          : styles.barFillCoverage
                      }
                      style={{ width: `${coverageWidthPct}%` }}
                    />
                  </div>
                </div>

                <div className={styles.barRow}>
                  <div className={styles.barLabelRow}>
                    <span>Margem livre para emissão</span>
                    <span className="tabular-nums">
                      {formatAtomsParts(displayData.headroomAtoms).compact} PILOT
                    </span>
                  </div>
                  <div className={styles.barTrack}>
                    <div
                      className={styles.barFillHeadroom}
                      style={{ width: `${headroomWidthPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <dl className={styles.detailsList}>
                <div className={styles.detailItem}>
                  <dt>Fonte observada</dt>
                  <dd>{displayData.originLabel}</dd>
                </div>
                <div className={styles.detailItem}>
                  <dt>Bloco e horário</dt>
                  <dd className="tabular-nums">
                    Bloco {displayData.snapshot.blockNumber} ·{" "}
                    {formatBrasiliaTimestamp(displayData.snapshot.blockTimestamp)}
                  </dd>
                </div>
                <div className={styles.detailItem}>
                  <dt>Custodiante emissor da atestação</dt>
                  <dd className="mono-tech">{abbreviateHex(displayData.custodian, 8, 6)}</dd>
                </div>
                <div className={styles.detailItem}>
                  <dt>Autorizado para emissão (minter)</dt>
                  <dd className="mono-tech">{abbreviateHex(displayData.minter, 8, 6)}</dd>
                </div>
                <div className={styles.detailItem}>
                  <dt>Observação e validade</dt>
                  <dd>
                    {displayData.attestation
                      ? `Nonce #${displayData.attestation.nonce} · válida até ${formatBrasiliaTimestamp(displayData.attestation.validUntil)}`
                      : "Sem atestação ativa"}
                  </dd>
                </div>
                <div className={styles.detailItem}>
                  <dt>Pausa administrativa</dt>
                  <dd>{displayData.manualPause ? "Ativada manualmente" : "Não pausada"}</dd>
                </div>
              </dl>

              <p className={styles.footnote}>
                Cobertura suficiente não garante aprovação irrestrita: o contrato ainda exige papel{" "}
                <strong>minter</strong>, destinatário elegível e teto de concentração por grupo.
                Este painel é estritamente consultivo.
              </p>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}

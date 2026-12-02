"use client";

import { useLocale } from "../i18n/LocaleProvider";
import type { WorkspaceSection } from "../shell/AppShell";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckIcon,
  CloseIcon,
  GitHubIcon,
} from "../ui/Icons";
import styles from "./D09ChecklistPanel.module.css";

interface D09ChecklistPanelProps {
  open: boolean;
  onClose: () => void;
  onEnterWorkspace: () => void;
  onNavigateSection?: (section: WorkspaceSection) => void;
  githubUrl: string;
}

type ProofOrigin = "sepolia" | "foundry" | "interface";

interface CompetencyItem {
  id: string;
  title: string;
  detail: string;
  origin: ProofOrigin;
  originLabel: string;
}

interface CompetencyPillar {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  targetSection: Exclude<WorkspaceSection, "intro">;
  targetLabel: string;
  items: ReadonlyArray<CompetencyItem>;
}

const PILLARS: ReadonlyArray<CompetencyPillar> = [
  {
    id: "compliance-core",
    index: "01",
    title: "Núcleo permissionado no ativo",
    subtitle: "Regras determinísticas aplicadas diretamente em toda transferência positiva.",
    targetSection: "transfer",
    targetLabel: "Abrir Transferir",
    items: [
      {
        id: "four-rules",
        title: "Quatro regras no mesmo avaliador Solidity",
        detail: "Elegibilidade, jurisdição direcional, teto de 25% por grupo e carência rígida de 7 dias.",
        origin: "sepolia",
        originLabel: "Sepolia · Foundry",
      },
      {
        id: "erc20-paths",
        title: "Cobertura integral de transfer e transferFrom",
        detail: "Permissão de gasto separada da habilitação no registro; oferta fixa sem emissão arbitrária.",
        origin: "foundry",
        originLabel: "65 testes Foundry",
      },
      {
        id: "group-accounting",
        title: "Agregação multi-carteira e proteção anti-poeira",
        detail: "Saldos consolidados por grupo institucional; recebimento residual não reinicia a carência.",
        origin: "foundry",
        originLabel: "Invariantes verificados",
      },
    ],
  },
  {
    id: "secondary-market",
    index: "02",
    title: "Mercado secundário e liquidação atômica",
    subtitle: "Negociação direta sem custódia prévia, com preço transparente de 6 decimais.",
    targetSection: "market",
    targetLabel: "Abrir Mercado",
    items: [
      {
        id: "immutable-book",
        title: "Ofertas e propostas imutáveis sem escrow",
        detail: "Múltiplas propostas integrais por oferta, sem preenchimento parcial, AMM ou matching automático.",
        origin: "sepolia",
        originLabel: "Sepolia · Anvil",
      },
      {
        id: "atomic-3-legs",
        title: "Liquidação atômica em três pernas",
        detail: "Ativo, pagamento líquido ao vendedor e taxa à tesouraria liquidam juntos ou revertem integralmente.",
        origin: "sepolia",
        originLabel: "5 recibos Sepolia",
      },
      {
        id: "price-economics",
        title: "Decomposição de preço e sensibilidade",
        detail: "Precisão exata de 6 decimais (EURf/USDf) com deságio, spread e penalidade comercial.",
        origin: "interface",
        originLabel: "Simulador Economia",
      },
    ],
  },
  {
    id: "governance-reserve",
    index: "03",
    title: "Governança, lastro e apoio consultivo",
    subtitle: "Simulação de impacto regulatório antes da ativação e supervisão de cobertura.",
    targetSection: "policies",
    targetLabel: "Abrir Políticas",
    items: [
      {
        id: "policy-lens",
        title: "Análise determinística de mudança regulatória",
        detail: "Compara política ativa e candidata no mesmo bloco, separando bloqueio material de novo consentimento.",
        origin: "foundry",
        originLabel: "Lens · Anvil",
      },
      {
        id: "advisory-ai",
        title: "Assistente de política com revisão humana obrigatória",
        detail: "Traduz intenções regulatórias em rascunho consultivo sem chave privada nem ativação automática.",
        origin: "interface",
        originLabel: "Modo Inteligente",
      },
      {
        id: "reserve-guard",
        title: "Guarda automática de emissão por lastro",
        detail: "Piloto isolado com atestação on-chain que recusa emissão sem cobertura e distingue pausa manual.",
        origin: "foundry",
        originLabel: "Piloto Anvil",
      },
    ],
  },
  {
    id: "resilience-audit",
    index: "04",
    title: "Acesso público, resiliência e evidência",
    subtitle: "Uso anônimo pela banca com rastreabilidade clara da origem de cada resultado.",
    targetSection: "evidence",
    targetLabel: "Abrir Evidências",
    items: [
      {
        id: "anon-access",
        title: "Acesso anônimo sem carteira externa nem cookies",
        detail: "Leitura pública imediata e sessões isoladas sob demanda para cada participante.",
        origin: "sepolia",
        originLabel: "Demo pública",
      },
      {
        id: "idempotent-recovery",
        title: "Recuperação idempotente após falha de rede",
        detail: "Timeout permanece pendente sem reenvio duplicado, com reconciliação por chave e recibo.",
        origin: "foundry",
        originLabel: "Testes E2E · API",
      },
      {
        id: "fuzz-provenance",
        title: "Invariantes em fuzzing e proveniência explícita",
        detail: "256 sequências de 16 ações verificadas e separação visual entre Sepolia, Anvil e simulação local.",
        origin: "sepolia",
        originLabel: "Central de Evidências",
      },
    ],
  },
];

const TOTAL_ITEMS = PILLARS.reduce((acc, pillar) => acc + pillar.items.length, 0);

export function D09ChecklistPanel({
  open,
  onClose,
  onEnterWorkspace,
  onNavigateSection,
  githubUrl,
}: D09ChecklistPanelProps) {
  const { t } = useLocale();
  if (!open) return null;

  const radius = 20;
  const circumference = 2 * Math.PI * radius;

  return (
    <div
      className={`${styles.overlay} panel-enter`}
      role="region"
      aria-label={t("Infográfico de competências do Desafio 09")}
      data-testid="d09-checklist-panel"
    >
      <div className={styles.sheet}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.ringWrap} aria-hidden="true">
              <svg viewBox="0 0 48 48" className={styles.ringSvg}>
                <circle cx="24" cy="24" r={radius} className={styles.ringTrack} />
                <circle
                  cx="24"
                  cy="24"
                  r={radius}
                  className={styles.ringFill}
                  strokeDasharray={circumference}
                  strokeDashoffset={0}
                />
              </svg>
              <span className={`${styles.ringValue} tabular-nums`}>
                {TOTAL_ITEMS}/{TOTAL_ITEMS}
              </span>
            </div>

            <div className={styles.headerCopy}>
              <p className={`${styles.kicker} mono-tech`}>{t("DESAFIO 09 · HACKLAB GLINA 2026")}</p>
              <h2 className={styles.title}>{t("Competências entregues pelo LapLlace")}</h2>
              <p className={styles.subtitle}>{t("Mapa infográfico das capacidades implementadas, com origem de verificação explícita e acesso direto a cada módulo da demonstração.")}</p>
            </div>
          </div>

          <div className={styles.headerRight}>
            <div className={styles.legend} aria-label={t("Legenda de origem das provas")}>
              <span className={`${styles.legendChip} ${styles.originSepolia}`}>Sepolia 11155111</span>
              <span className={`${styles.legendChip} ${styles.originFoundry}`}>Anvil · Foundry</span>
              <span className={`${styles.legendChip} ${styles.originInterface}`}>{t("Interface ao vivo")}</span>
            </div>

            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              data-testid="d09-checklist-close-btn"
            >
              <CloseIcon size={15} />
              <span>{t("Voltar à visão 3D")}</span>
            </button>
          </div>
        </header>

        <div className={styles.grid}>
          {PILLARS.map((pillar) => (
            <article key={pillar.id} className={styles.pillar}>
              <div className={styles.pillarHead}>
                <div>
                  <span className={`${styles.pillarIndex} mono-tech`}>{t(pillar.index)}</span>
                  <h3 className={styles.pillarTitle}>{t(pillar.title)}</h3>
                  <p className={styles.pillarSub}>{t(pillar.subtitle)}</p>
                </div>

                <button
                  type="button"
                  className={styles.jumpBtn}
                  onClick={() => {
                    onClose();
                    if (onNavigateSection) {
                      onNavigateSection(pillar.targetSection);
                    } else {
                      onEnterWorkspace();
                    }
                  }}
                  data-testid={`d09-jump-${pillar.targetSection}`}
                >
                  <span>{t(pillar.targetLabel)}</span>
                  <ArrowRightIcon size={13} />
                </button>
              </div>

              <ul className={styles.checklist}>
                {pillar.items.map((item) => {
                  const originClass =
                    item.origin === "sepolia"
                      ? styles.originSepolia
                      : item.origin === "foundry"
                        ? styles.originFoundry
                        : styles.originInterface;
                  return (
                    <li key={item.id} className={styles.checkRow}>
                      <span className={styles.checkIcon} aria-hidden="true">
                        <CheckIcon size={13} />
                      </span>
                      <div className={styles.checkBody}>
                        <div className={styles.checkTop}>
                          <strong className={styles.checkTitle}>{t(item.title)}</strong>
                          <span className={`${styles.originBadge} ${originClass} mono-tech`}>
                            {t(item.originLabel)}
                          </span>
                        </div>
                        <p className={styles.checkDetail}>{t(item.detail)}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>

        <footer className={styles.footer}>
          <p className={`${styles.footerNote} mono-tech`}>{t("ATIVOS FICTÍCIOS (EURf · USDf · PILOT) · SEM VALOR MONETÁRIO · REDE ALVO SEPOLIA")}</p>

          <div className={styles.footerActions}>
            <a
              href={githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.githubLink}
              data-testid="d09-checklist-github-link"
            >
              <GitHubIcon size={15} />
              <span>{t("Ver código no GitHub")}</span>
              <ArrowUpRightIcon size={13} />
            </a>

            <button
              type="button"
              className={styles.enterBtn}
              onClick={() => {
                onClose();
                onEnterWorkspace();
              }}
              data-testid="d09-checklist-enter-btn"
            >
              <span>{t("Explorar demonstração")}</span>
              <ArrowUpRightIcon size={15} />
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

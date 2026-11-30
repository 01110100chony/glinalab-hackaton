"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowRightLeftIcon,
  BrandMark,
  CloseIcon,
  HistoryIcon,
  LockIcon,
  MenuIcon,
  ShieldCheckIcon,
} from "../ui/Icons";
import { StatusPill } from "../ui/StatusPill";
import { useModalDialog } from "../ui/useModalDialog";
import { ThemeSwitcher } from "./ThemeSwitcher";
import styles from "./AppShell.module.css";

export type WorkspaceSection = "transfer" | "rules" | "history";

interface AppShellProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  activityCount: number;
  sessionId: string;
  networkLabel: string;
  chainId: string;
  fictionalNotice: string;
  onResetSession: () => void;
  politeAnnouncement: string;
  assertiveAnnouncement: string;
  dialogs?: ReactNode;
  children: ReactNode;
}

interface NavGroup {
  heading: string;
  items: ReadonlyArray<{
    id: string;
    label: string;
    section?: WorkspaceSection;
    badge?: string;
    disabledReason?: string;
    icon: "transfer" | "rules" | "history" | "future";
  }>;
}

function NavItemIcon({ kind }: { kind: "transfer" | "rules" | "history" | "future" }) {
  switch (kind) {
    case "transfer":
      return <ArrowRightLeftIcon size={16} />;
    case "rules":
      return <ShieldCheckIcon size={16} />;
    case "history":
      return <HistoryIcon size={16} />;
    case "future":
      return <LockIcon size={15} />;
  }
}

export function AppShell({
  activeSection,
  onSelectSection,
  activityCount,
  sessionId,
  networkLabel,
  chainId,
  fictionalNotice,
  onResetSession,
  politeAnnouncement,
  assertiveAnnouncement,
  dialogs,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const mobileNavDialogRef = useModalDialog({
    open: mobileMenuOpen,
    onClose: () => setMobileMenuOpen(false),
  });

  const navGroups: NavGroup[] = [
    {
      heading: "Participante",
      items: [
        { id: "nav-transfer", label: "Transferências", section: "transfer", icon: "transfer" },
        { id: "nav-rules", label: "Regras vigentes", section: "rules", icon: "rules" },
        {
          id: "nav-history",
          label: "Histórico da sessão",
          section: "history",
          badge: activityCount > 0 ? String(activityCount) : undefined,
          icon: "history",
        },
        {
          id: "nav-market",
          label: "Mercado secundário",
          badge: "U11",
          disabledReason: "Etapa U11 (após liquidação em contrato)",
          icon: "future",
        },
      ],
    },
    {
      heading: "Operador",
      items: [
        {
          id: "nav-impact",
          label: "Simulação de impacto",
          badge: "P11 · G3",
          disabledReason: "Etapa P11 (ensaio v1/v2 após Gate G2)",
          icon: "future",
        },
        {
          id: "nav-governance",
          label: "Governança de políticas",
          badge: "P12",
          disabledReason: "Etapa P12 (revisão e ativação)",
          icon: "future",
        },
      ],
    },
  ];

  const renderNavContent = (closeOnSelect: boolean) => (
    <div className={styles.navInner}>
      <div className={styles.brandRow}>
        <BrandMark size={30} />
        <div className={styles.brandText}>
          <span className={styles.brandName}>LapLlace</span>
          <span className={styles.brandSub}>Desafio 09 · Hacklab Glina</span>
        </div>
      </div>

      <div className={styles.roleCard}>
        <span className={styles.roleEyebrow}>Sessão anônima pronta</span>
        <strong className={styles.roleTitle}>Participante P-0147</strong>
        <span className={styles.roleMeta}>Grupo G-01 · Jurisdição A</span>
        <span className={`${styles.roleSessionId} tabular-nums`}>{sessionId}</span>
      </div>

      <nav aria-label="Navegação principal do produto" className={styles.navGroups}>
        {navGroups.map((group) => (
          <div key={group.heading} className={styles.navGroup}>
            <p className={styles.navGroupTitle}>{group.heading}</p>
            <ul className={styles.navList}>
              {group.items.map((item) => {
                const isActive = item.section !== undefined && item.section === activeSection;
                if (item.section === undefined) {
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`${styles.navButton} ${styles.navDisabled}`}
                        aria-disabled="true"
                        onClick={(event) => event.preventDefault()}
                      >
                        <span className={styles.navButtonMain}>
                          <NavItemIcon kind={item.icon} />
                          <span>{item.label}</span>
                        </span>
                        {item.badge ? <span className={styles.navStageBadge}>{item.badge}</span> : null}
                      </button>
                      {item.disabledReason ? (
                        <span className="visually-hidden">{item.disabledReason}</span>
                      ) : null}
                    </li>
                  );
                }

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`${styles.navButton} ${isActive ? styles.navActive : ""}`}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => {
                        onSelectSection(item.section!);
                        if (closeOnSelect) setMobileMenuOpen(false);
                      }}
                    >
                      <span className={styles.navButtonMain}>
                        <NavItemIcon kind={item.icon} />
                        <span>{item.label}</span>
                      </span>
                      {item.badge ? (
                        <span className={`${styles.navCountBadge} tabular-nums`}>{item.badge}</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={styles.railFooter}>
        <p className={styles.railNote}>
          Sem carteira externa ou cadastro. Em U10 todas as decisões são servidas pelas fixtures canônicas S01.
        </p>
      </div>
    </div>
  );

  return (
    <div className={styles.shell}>
      <a href="#conteudo-principal" className="skip-link">
        Ir para o conteúdo principal
      </a>

      <aside className={styles.sidebar} aria-label="Estrutura do workspace">
        {renderNavContent(false)}
      </aside>

      <div className={styles.workspaceColumn}>
        <header className={styles.topBar}>
          <div className={styles.topBarLeft}>
            <button
              type="button"
              className={styles.mobileMenuBtn}
              aria-label="Abrir navegação"
              onClick={() => setMobileMenuOpen(true)}
            >
              <MenuIcon size={18} />
              <span>Menu</span>
            </button>
            <div className={styles.badgesRow}>
              <StatusPill tone="info" label="Ambiente fictício · sem valor monetário" compact />
              <StatusPill tone="warn" label="Fixtures S01 · offline" compact />
              <span className={`${styles.networkBadge} tabular-nums`}>
                Rede alvo: Sepolia ({chainId})
              </span>
            </div>
          </div>
          <div className={styles.topBarRight}>
            <ThemeSwitcher />
          </div>
        </header>

        <main className={styles.main}>
          <div className={styles.mainHeader}>
            <div className={styles.mainTitleBlock}>
              <p className={styles.eyebrow}>
                Infraestrutura permissionada · Par fictício EURf / USDf · U10
              </p>
              <h1 id="conteudo-principal" tabIndex={-1} className={styles.pageTitle}>
                LapLlace
              </h1>
              <p className={styles.pageLead}>
                {fictionalNotice} Consulte as quatro regras antes de enviar e inspecione qualquer bloqueio com transparência.
              </p>
            </div>
            <div className={styles.mainHeaderActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onResetSession}
              >
                Reiniciar cenário fictício
              </button>
            </div>
          </div>

          <p className={styles.networkBanner}>
            <span>
              <strong>Modo ativo:</strong> Fixtures de desenvolvimento (S01).{" "}
              <strong>Destino planejado:</strong> {networkLabel}. Recibos reais e links de explorador entram somente na etapa I10.
            </span>
          </p>

          {children}
        </main>
      </div>

      <dialog
        ref={mobileNavDialogRef}
        className={styles.mobileNavDialog}
        aria-labelledby="mobile-nav-title"
      >
        <div className={styles.mobileNavHeader}>
          <h1 id="mobile-nav-title" className={styles.mobileNavHeading}>
            Navegação LapLlace
          </h1>
          <button
            type="button"
            className={styles.iconCloseButton}
            aria-label="Fechar navegação"
            autoFocus
            onClick={() => setMobileMenuOpen(false)}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        {renderNavContent(true)}
      </dialog>

      {dialogs}

      <div aria-live="polite" aria-atomic="true" className="visually-hidden">
        {politeAnnouncement}
      </div>
      <div aria-live="assertive" aria-atomic="true" className="visually-hidden">
        {assertiveAnnouncement}
      </div>
    </div>
  );
}

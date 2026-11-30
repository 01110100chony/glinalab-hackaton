"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowRightLeftIcon,
  BrandMark,
  CloseIcon,
  HistoryIcon,
  LayersIcon,
  MenuIcon,
  ScaleIcon,
  ShieldCheckIcon,
} from "../ui/Icons";
import { useModalDialog } from "../ui/useModalDialog";
import { ThemeSwitcher } from "./ThemeSwitcher";
import styles from "./AppShell.module.css";

export type WorkspaceSection = "transfer" | "rules" | "history";

interface AppShellProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  activityCount: number;
  participantName: string;
  participantMeta: string;
  onResetSession: () => void;
  politeAnnouncement: string;
  assertiveAnnouncement: string;
  dialogs?: ReactNode;
  children: ReactNode;
}

interface NavItem {
  id: string;
  label: string;
  section?: WorkspaceSection;
  badge?: string;
  disabledReason?: string;
  icon: "transfer" | "market" | "history" | "policies" | "impact" | "governance";
}

interface NavGroup {
  heading: string;
  items: ReadonlyArray<NavItem>;
}

const SECTION_BREADCRUMBS: Record<WorkspaceSection, { group: string; page: string }> = {
  transfer: { group: "Operações", page: "Transferências" },
  history: { group: "Operações", page: "Histórico" },
  rules: { group: "Governança", page: "Políticas vigentes" },
};

function NavItemIcon({ kind }: { kind: NavItem["icon"] }) {
  switch (kind) {
    case "transfer":
      return <ArrowRightLeftIcon size={15} />;
    case "market":
      return <LayersIcon size={15} />;
    case "history":
      return <HistoryIcon size={15} />;
    case "policies":
      return <ShieldCheckIcon size={15} />;
    case "impact":
    case "governance":
      return <ScaleIcon size={15} />;
  }
}

export function AppShell({
  activeSection,
  onSelectSection,
  activityCount,
  participantName,
  participantMeta,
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
      heading: "Operações",
      items: [
        { id: "nav-transfer", label: "Transferências", section: "transfer", icon: "transfer" },
        {
          id: "nav-market",
          label: "Mercado secundário",
          badge: "Em breve",
          disabledReason: "Mercado secundário disponível na próxima etapa.",
          icon: "market",
        },
        {
          id: "nav-history",
          label: "Histórico",
          section: "history",
          badge: activityCount > 0 ? String(activityCount) : undefined,
          icon: "history",
        },
      ],
    },
    {
      heading: "Governança",
      items: [
        { id: "nav-policies", label: "Políticas vigentes", section: "rules", icon: "policies" },
        {
          id: "nav-impact",
          label: "Análise de impacto",
          badge: "Em breve",
          disabledReason: "Análise de impacto de políticas indisponível nesta etapa.",
          icon: "impact",
        },
        {
          id: "nav-governance",
          label: "Governança",
          badge: "Em breve",
          disabledReason: "Fluxo de revisão e ativação indisponível nesta etapa.",
          icon: "governance",
        },
      ],
    },
  ];

  const breadcrumb = SECTION_BREADCRUMBS[activeSection];

  const renderNavContent = (closeOnSelect: boolean) => (
    <div className={styles.navInner}>
      <div className={styles.brandRow}>
        <BrandMark size={24} />
        <span className={styles.brandName}>LapLlace</span>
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
                        {item.badge ? <span className={styles.navSoonTag}>{item.badge}</span> : null}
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

      <div className={styles.sessionDock}>
        <div className={styles.sessionIdentity}>
          <span className={styles.avatarMonogram} aria-hidden="true">
            AN
          </span>
          <div className={styles.sessionText}>
            <span className={styles.sessionName}>{participantName}</span>
            <span className={styles.sessionMeta}>{participantMeta}</span>
          </div>
        </div>
        <button
          type="button"
          className={styles.resetButton}
          onClick={() => {
            onResetSession();
            if (closeOnSelect) setMobileMenuOpen(false);
          }}
        >
          Reiniciar sessão
        </button>
      </div>
    </div>
  );

  return (
    <div className={styles.shell}>
      <a href="#conteudo-principal" className="skip-link">
        Ir para o conteúdo principal
      </a>

      <aside className={styles.sidebar} aria-label="Navegação lateral">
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
              <MenuIcon size={16} />
              <span>Menu</span>
            </button>
            <div className={styles.breadcrumb} aria-label="Localização atual">
              <span className={styles.breadcrumbGroup}>{breadcrumb.group}</span>
              <span className={styles.breadcrumbSep} aria-hidden="true">
                /
              </span>
              <span className={styles.breadcrumbPage}>{breadcrumb.page}</span>
            </div>
          </div>

          <div className={styles.topBarRight}>
            <span className={styles.envIndicator} data-testid="env-indicator">
              <span className={styles.envDot} aria-hidden="true" />
              <span>Simulação local · Ativos fictícios</span>
            </span>
            <span className={styles.netIndicator}>Sepolia</span>
            <ThemeSwitcher />
          </div>
        </header>

        <main className={styles.main}>{children}</main>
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

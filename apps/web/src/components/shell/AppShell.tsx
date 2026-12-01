"use client";

import type { ReactNode } from "react";
import { ThemeSwitcher } from "./ThemeSwitcher";
import styles from "./AppShell.module.css";

export type WorkspaceSection = "intro" | "transfer" | "market" | "activity" | "rules";

export type EnvironmentKind = "local-simulation" | "sepolia-read" | "sepolia-session" | "market-anvil";

interface AppShellProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  showMarket?: boolean;
  activityCount: number;
  environmentKind: EnvironmentKind;
  environmentLabel: string;
  footerLeft?: ReactNode;
  footerRight?: ReactNode;
  politeAnnouncement?: string;
  assertiveAnnouncement?: string;
  suppressLiveRegion?: boolean;
  children: ReactNode;
  dialogs?: ReactNode;
}

export function AppShell({
  activeSection,
  onSelectSection,
  showMarket = false,
  activityCount,
  environmentKind,
  environmentLabel,
  footerLeft,
  footerRight,
  politeAnnouncement,
  assertiveAnnouncement,
  suppressLiveRegion = false,
  children,
  dialogs,
}: AppShellProps) {
  const navItems: ReadonlyArray<{ id: WorkspaceSection; label: string; badge?: number }> = [
    { id: "transfer", label: "Transferir" },
    ...(showMarket ? [{ id: "market" as const, label: "Mercado" }] : []),
    { id: "activity", label: "Atividade", badge: activityCount > 0 ? activityCount : undefined },
    { id: "rules", label: "Regras" },
  ];

  const dotClass =
    environmentKind === "sepolia-session"
      ? styles.dotSession
      : environmentKind === "sepolia-read" || environmentKind === "market-anvil"
        ? styles.dotRead
        : styles.dotLocal;

  return (
    <div className={styles.shell}>
      <a href="#conteudo-principal" className="skip-link">
        Ir para o conteúdo principal
      </a>

      <header className={styles.topHeader}>
        <div className={styles.topHeaderInner}>
          <button
            type="button"
            className={styles.brandButton}
            aria-label="LapLlace, abertura editorial"
            onClick={() => onSelectSection("intro")}
          >
            <span className={styles.brandMark} aria-hidden="true">
              L
            </span>
            <span className={styles.brandName}>LapLlace</span>
          </button>

          <nav className={styles.nav} aria-label="Navegação principal do produto">
            <ul className={styles.navList}>
              {navItems.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => onSelectSection(item.id)}
                    >
                      <span>{item.label}</span>
                      {item.badge !== undefined ? (
                        <span className={`${styles.navBadge} tabular-nums`}>{item.badge}</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className={styles.topRight}>
            <span className={styles.envIndicator} data-testid="env-indicator">
              <span className={`${styles.envDot} ${dotClass}`} aria-hidden="true" />
              <span>{environmentLabel}</span>
            </span>
            <ThemeSwitcher />
          </div>
        </div>
      </header>

      <main className={styles.main} id="conteudo-principal" tabIndex={-1}>
        <div className={styles.mainInner}>{children}</div>
      </main>

      {footerLeft || footerRight ? (
        <footer className={styles.footer}>
          <div className={styles.footerInner}>
            <div className={styles.footerSide}>{footerLeft}</div>
            <div className={styles.footerSide}>{footerRight}</div>
          </div>
        </footer>
      ) : null}

      {!suppressLiveRegion ? (
        <>
          <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
            {politeAnnouncement ?? ""}
          </div>
          <div role="alert" aria-live="assertive" aria-atomic="true" className="visually-hidden">
            {assertiveAnnouncement ?? ""}
          </div>
        </>
      ) : null}

      {dialogs}
    </div>
  );
}

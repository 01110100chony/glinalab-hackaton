"use client";

import Link from "next/link";
import { passportHref } from "../passport/passportLinks";
import { useLocale } from "../i18n/LocaleProvider";
import type { ReactNode } from "react";
import { SECTION_ICON_MAP } from "../ui/sectionIcons";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeSwitcher } from "./ThemeSwitcher";
import styles from "./AppShell.module.css";

export type WorkspaceSection =
  | "intro"
  | "home"
  | "transfer"
  | "market"
  | "activity"
  | "policies"
  | "reserve"
  | "economics"
  | "evidence";

type ShellSection = WorkspaceSection | "passport";

export type EnvironmentKind =
  | "local-simulation"
  | "sepolia-read"
  | "sepolia-session"
  | "market-anvil";

interface AppShellProps {
  activeSection: ShellSection;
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

interface NavGroup {
  id: string;
  label: string;
  items: ReadonlyArray<{ id: ShellSection; label: string; badge?: number }>;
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
  const { t } = useLocale();
  const isIntro = activeSection === "intro";

  const navGroups: NavGroup[] = [
    { id: "start", label: "", items: [{ id: "home", label: "Início" }] },
    {
      id: "operations",
      label: "Operações",
      items: [
        { id: "transfer", label: "Transferir" },
        ...(showMarket ? [{ id: "market" as const, label: "Mercado" }] : []),
        { id: "activity", label: "Atividade", badge: activityCount > 0 ? activityCount : undefined },
      ],
    },
    {
      id: "governance",
      label: "Governança",
      items: [
        { id: "policies", label: "Políticas" },
        { id: "reserve", label: "Lastro" },
      ],
    },
    {
      id: "analytics",
      label: "Análise e evidências",
      items: [
        { id: "economics", label: "Economia" },
        { id: "evidence", label: "Evidências" },
        { id: "passport", label: "Passaporte" },
      ],
    },
  ];

  const dotClass =
    environmentKind === "sepolia-session"
      ? styles.dotSession
      : environmentKind === "sepolia-read" || environmentKind === "market-anvil"
        ? styles.dotRead
        : styles.dotLocal;

  return (
    <div
      className={`${styles.shell} ${isIntro ? styles.shellIntro : styles.shellWithRail} ${activeSection === "home" ? styles.shellHome : ""} ${activeSection === "passport" ? styles.shellPassport : ""}`}
    >
      <a href="#conteudo-principal" className="skip-link">{t("Ir para o conteúdo principal")}</a>

      {!isIntro ? (
        <header className={styles.topHeader}>
          <div className={styles.topHeaderInner}>
            <div className={styles.brandCluster}>
              <button
                type="button"
                className={styles.brandButton}
                aria-label={t("LapLlace, abertura editorial")}
                onClick={() => onSelectSection("intro")}
              >
                <span className={styles.brandMark} aria-hidden="true">
                  L
                </span>
                <span className={styles.brandName}>LapLlace</span>
              </button>
              <span className={styles.brandTagline}>{t("Negociar · Governar · Verificar")}</span>
            </div>

            <div className={styles.topRight}>
              <span className={styles.envIndicator} data-testid="env-indicator">
                <span className={`${styles.envDot} ${dotClass}`} aria-hidden="true" />
                <span>{t(environmentLabel)}</span>
              </span>
              <ThemeSwitcher />
              <LanguageSwitcher />
            </div>
          </div>
        </header>
      ) : null}

      {!isIntro ? (
        <nav className={styles.railNav} aria-label={t("Navegação principal do produto")}>
          <div className={styles.railNavInner}>
            {navGroups.map((group) => (
              <div key={group.id} className={styles.navGroup}>
                {group.label && <span className={styles.navGroupLabel}>{t(group.label)}</span>}
                <ul className={styles.navList}>
                  {group.items.map((item) => {
                    const { id } = item;
                    const isActive = activeSection === id;
                    const { Icon } = SECTION_ICON_MAP[id];
                    return (
                      <li key={item.id}>
                        {id === "passport" ? (
                          <Link href={passportHref()} prefetch={false}
                            className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}
                            aria-current={isActive ? "page" : undefined} data-nav-section={item.id}>
                            <span className={styles.navLinkStart}>
                              <Icon size={15} className={styles.navIcon} aria-hidden="true" />
                              <span>{t(item.label)}</span>
                            </span>
                          </Link>
                        ) : <button
                          type="button"
                          className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}
                          aria-current={isActive ? "page" : undefined}
                          onClick={() => onSelectSection(id)}
                          data-nav-section={item.id}
                        >
                          <span className={styles.navLinkStart}>
                            <Icon size={15} className={styles.navIcon} aria-hidden="true" />
                            <span>{t(item.label)}</span>
                          </span>
                          {item.badge !== undefined ? (
                            <span className={`${styles.navBadge} tabular-nums`}>{item.badge}</span>
                          ) : null}
                        </button>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>
      ) : null}

      <main
        className={`${styles.main} ${isIntro ? styles.mainIntro : ""}`}
        id="conteudo-principal"
        tabIndex={-1}
      >
        <div className={`${styles.mainInner} ${isIntro ? styles.mainInnerIntro : ""}`}>
          {children}
        </div>
      </main>

      {!isIntro && (footerLeft || footerRight) ? (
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
            {t(politeAnnouncement) ?? ""}
          </div>
          <div role="alert" aria-live="assertive" aria-atomic="true" className="visually-hidden">
            {t(assertiveAnnouncement) ?? ""}
          </div>
        </>
      ) : null}

      {dialogs}
    </div>
  );
}

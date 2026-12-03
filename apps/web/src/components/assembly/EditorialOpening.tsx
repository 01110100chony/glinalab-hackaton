"use client";

import { useLocale } from "../i18n/LocaleProvider";
import { useEffect, useRef, useState } from "react";
import { passportHref } from "../passport/passportLinks";
import type { WorkspaceSection } from "../shell/AppShell";
import { LanguageSwitcher } from "../shell/LanguageSwitcher";
import { ThemeSwitcher } from "../shell/ThemeSwitcher";
import { ArrowUpRightIcon, CloseIcon, GitHubIcon, ListChecksIcon, RotateCcwIcon } from "../ui/Icons";
import { SECTION_ICON_MAP } from "../ui/sectionIcons";
import { D09ChecklistPanel } from "./D09ChecklistPanel";
import {
  LapLaceAssembly,
  type AssemblyPhase,
  type LapLaceAssemblyHandle,
} from "./LapLaceAssembly";
import { StrataVoxelField, type StrataVoxelFieldHandle } from "./StrataVoxelField";
import styles from "./EditorialOpening.module.css";

const LAPLLACE_GITHUB_URL = "https://github.com/01110100chony/glinalab-hackaton";
const DEMO_STEPS = [
  { label: "Transferir · ver o bloqueio", href: "/?view=transfer&recipient=blocked-jurisdiction" },
  { label: "Mercado · conferir a liquidação", href: "/mercado" },
  { label: "Políticas · testar uma mudança", href: "/?view=policies&fromPassport=g2-0712" },
] as const;

interface EditorialOpeningProps {
  active: boolean;
  onEnterWorkspace: () => void;
  onNavigateSection?: (section: WorkspaceSection) => void;
  primaryCtaLabel?: string;
  environmentFootNote?: string;
}

const MENU_SECTIONS: ReadonlyArray<{ id: Exclude<WorkspaceSection, "intro">; label: string }> = [
  { id: "home", label: "Início" },
  { id: "transfer", label: "Transferir" },
  { id: "market", label: "Mercado" },
  { id: "activity", label: "Atividade" },
  { id: "policies", label: "Políticas" },
  { id: "reserve", label: "Lastro" },
  { id: "economics", label: "Economia" },
  { id: "evidence", label: "Evidências" },
];

export function EditorialOpening({
  active,
  onEnterWorkspace,
  onNavigateSection,
  primaryCtaLabel = "Explorar demonstração",
  environmentFootNote = "Ativos fictícios",
}: EditorialOpeningProps) {
  const { t } = useLocale();
  const sectionRef = useRef<HTMLElement | null>(null);
  const assemblyRef = useRef<LapLaceAssemblyHandle | null>(null);
  const voxelRef = useRef<StrataVoxelFieldHandle | null>(null);
  const [phase, setPhase] = useState<AssemblyPhase>("idle");
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [checklistOpen, setChecklistOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!menuOpen && !checklistOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setChecklistOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [checklistOpen, menuOpen]);

  function handleReplay() {
    setChecklistOpen(false);
    voxelRef.current?.triggerWave();
    assemblyRef.current?.replay();
  }

  return (
    <section
      ref={sectionRef}
      className={styles.opening}
      aria-label={t("Apresentação LapLlace")}
      data-testid="editorial-opening"
      data-assembly-state={phase}
    >
      <StrataVoxelField ref={voxelRef} active={active} />
      <div className={styles.scrim} aria-hidden="true" />

      {/* Top-center floating Strata pill */}
      <div className={styles.topBar}>
        <div className={styles.floatingPill} data-build-layer="frame">
          <div className={styles.pillBrand}>
            <span className={styles.brandMark} aria-hidden="true">
              L
            </span>
            <span className={styles.pillName}>LAPLLACE</span>
          </div>

          <span className={styles.pillArrow} aria-hidden="true">
            →
          </span>

          <span className={`${styles.pillTag} mono-tech`}>{t("ATIVOS PERMISSIONADOS")}<span className={styles.pillCursor} aria-hidden="true" />
          </span>

          <div className={styles.pillControls}>
            <button
              type="button"
              className={`${styles.pillActionBtn} ${checklistOpen ? styles.pillActionBtnActive : ""}`}
              aria-pressed={checklistOpen}
              onClick={() => {
                setMenuOpen(false);
                setChecklistOpen((prev) => !prev);
              }}
              data-testid="landing-checklist-btn"
            >
              <ListChecksIcon size={14} />
              <span className={styles.pillActionLabel}>{t("Checklist D09")}</span>
            </button>

            <a
              href={LAPLLACE_GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.githubBtn}
              aria-label={t("Código do LapLlace no GitHub")}
              data-testid="landing-github-link"
            >
              <GitHubIcon size={15} />
              <span className={styles.githubLabel}>GitHub</span>
            </a>

            <ThemeSwitcher />
            <LanguageSwitcher />
            <button
              type="button"
              className={styles.menuBtn}
              aria-label={menuOpen ? t("Fechar menu de seções") : t("Abrir menu de seções")}
              aria-expanded={menuOpen}
              onClick={() => {
                setChecklistOpen(false);
                setMenuOpen((prev) => !prev);
              }}
              data-testid="landing-menu-btn"
            >
              {menuOpen ? (
                <CloseIcon size={15} />
              ) : (
                <span className={styles.hamburger} aria-hidden="true">
                  <span />
                  <span />
                </span>
              )}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            className={`${styles.floatingMenu} panel-enter`}
            aria-label={t("Navegação rápida do produto")}
            data-testid="landing-nav-menu"
          >
            {MENU_SECTIONS.map((item) => {
              const { Icon } = SECTION_ICON_MAP[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    setMenuOpen(false);
                    if (onNavigateSection) {
                      onNavigateSection(item.id);
                    } else {
                      onEnterWorkspace();
                    }
                  }}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{t(item.label)}</span>
                </button>
              );
            })}
          </nav>
        ) : null}
      </div>

      <div className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={`${styles.kicker} mono-tech`} data-build-layer="text">{t("Hacklab Glina · Desafio 09")}</p>
          <h1 className={styles.headline} data-build-layer="text" data-build-connect="1">LapLlace</h1>
          <p className={styles.positioning} data-build-layer="text">{t("Mercado permissionado com regras verificáveis.")}</p>
          <p className={styles.summary} data-build-layer="text">{t("Consulte por que uma transferência seria bloqueada, estude mudanças de política com IA e confira a liquidação na Sepolia.")}</p>

          <div className={styles.actions} data-build-connect="2">
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={onEnterWorkspace}
              data-testid="opening-enter-btn"
            >
              <span>{t(primaryCtaLabel)}</span>
              <ArrowUpRightIcon size={16} />
            </button>

            <button
              type="button"
              className={styles.replayBtn}
              onClick={handleReplay}
              data-testid="opening-replay-btn"
            >
              <RotateCcwIcon size={14} />
              <span>{t("Rever montagem")}</span>
            </button>
          </div>
          <p className={styles.environment}>{t(environmentFootNote)}</p>
          <nav className={styles.demoGuide} aria-label={t("Roteiro da banca em três passos")}>
            <p>{t("Roteiro da banca")}</p>
            <ol className={styles.demoSteps} role="list">
              {DEMO_STEPS.map(({ label, href }, index) => (
                <li key={href}>
                  <a href={href} className={styles.secondaryBtn}>
                    {index + 1}. {t(label)}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </div>

        <aside aria-label={t("Evidência de liquidação")} data-build-layer="frame">
          <a href={passportHref("g2-0712")} className={styles.heroEvidence} aria-label={t("Conferir Passaporte G2")}>
            <span className={`${styles.kicker} mono-tech`}>Sepolia · {t("Lote 0712")}</span>
            <span className={styles.evidenceHeadline}>{t("Três transferências no mesmo recibo")}</span>
            <span className={styles.evidenceLink}>{t("Conferir Passaporte G2")} <ArrowUpRightIcon size={15} aria-hidden="true" /></span>
          </a>
        </aside>
      </div>

      <D09ChecklistPanel
        open={checklistOpen}
        onClose={() => setChecklistOpen(false)}
        onEnterWorkspace={onEnterWorkspace}
        onNavigateSection={onNavigateSection}
        githubUrl={LAPLLACE_GITHUB_URL}
      />

      <LapLaceAssembly
        ref={assemblyRef}
        rootRef={sectionRef}
        section="intro"
        active={active}
        showRulers={false}
        onPhaseChange={setPhase}
      />
    </section>
  );
}

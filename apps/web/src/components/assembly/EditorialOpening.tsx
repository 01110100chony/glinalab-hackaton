"use client";

import { useEffect, useRef, useState } from "react";
import type { WorkspaceSection } from "../shell/AppShell";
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
      aria-label="Apresentação LapLlace"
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

          <span className={`${styles.pillTag} mono-tech`}>
            ATIVOS PERMISSIONADOS
            <span className={styles.pillCursor} aria-hidden="true" />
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
              <span className={styles.pillActionLabel}>Checklist D09</span>
            </button>

            <a
              href={LAPLLACE_GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.githubBtn}
              aria-label="Código do LapLlace no GitHub"
              data-testid="landing-github-link"
            >
              <GitHubIcon size={15} />
              <span className={styles.githubLabel}>GitHub</span>
            </a>

            <ThemeSwitcher />
            <button
              type="button"
              className={styles.menuBtn}
              aria-label={menuOpen ? "Fechar menu de seções" : "Abrir menu de seções"}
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
            aria-label="Navegação rápida do produto"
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
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        ) : null}
      </div>

      {/* Top-right editorial statement & live status */}
      <aside className={styles.topRightCopy} aria-label="Resumo da proposta" data-build-layer="text">
        <p className={styles.statement}>
          Transferências permissionadas, liquidação atômica e políticas verificáveis diretamente no
          ativo.
        </p>
        <p className={`${styles.statusLine} mono-tech`}>
          <span className={styles.statusDot} aria-hidden="true" />
          <span>EURf / USDf · COMPLIANCE DETERMINÍSTICO</span>
        </p>
      </aside>

      {/* Bottom-left monumental Strata headline + pill actions */}
      <div className={styles.bottomRow}>
        <div className={styles.heroCopy}>
          <p className={`${styles.kicker} mono-tech`} data-build-layer="text">
            INFRAESTRUTURA PERMISSIONADA — HACKLAB GLINA
          </p>
          <h1 className={styles.headline} data-build-layer="text" data-build-connect="1">
            Ativos sob rigor.
            <br />
            <em>Regras à vista.</em>
          </h1>

          <div className={styles.actions} data-build-connect="2">
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={onEnterWorkspace}
              data-testid="opening-enter-btn"
            >
              <span>{primaryCtaLabel}</span>
              <ArrowUpRightIcon size={16} />
            </button>

            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => (onNavigateSection ? onNavigateSection("market") : onEnterWorkspace())}
              data-testid="opening-market-btn"
            >
              <span>Explorar mercado</span>
            </button>

            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => {
                setMenuOpen(false);
                setChecklistOpen(true);
              }}
              data-testid="opening-checklist-btn"
            >
              <ListChecksIcon size={15} />
              <span>Competências D09</span>
            </button>

            <button
              type="button"
              className={styles.replayBtn}
              onClick={handleReplay}
              data-testid="opening-replay-btn"
            >
              <RotateCcwIcon size={14} />
              <span>Rever montagem</span>
            </button>
          </div>
        </div>

        <div className={`${styles.bottomRightHint} mono-tech`} data-build-layer="text">
          <span>MOVA O CURSOR · CLIQUE NOS BLOCOS</span>
          <span className={styles.envHint}>{environmentFootNote}</span>
        </div>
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

"use client";

import { useRef, useState } from "react";
import type { WorkspaceSection } from "../shell/AppShell";
import { ArrowRightIcon, ArrowUpRightIcon, CheckCircleIcon, RotateCcwIcon, ScanLineIcon } from "../ui/Icons";
import {
  LapLaceAssembly,
  type AssemblyPhase,
  type LapLaceAssemblyHandle,
} from "./LapLaceAssembly";
import styles from "./EditorialOpening.module.css";

interface EditorialOpeningProps {
  active: boolean;
  onEnterWorkspace: () => void;
  onNavigateSection?: (section: WorkspaceSection) => void;
  primaryCtaLabel?: string;
  environmentFootNote?: string;
}

export function EditorialOpening({
  active,
  onEnterWorkspace,
  onNavigateSection,
  primaryCtaLabel = "Explorar demonstração",
  environmentFootNote = "Ativos fictícios",
}: EditorialOpeningProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const assemblyRef = useRef<LapLaceAssemblyHandle | null>(null);
  const [phase, setPhase] = useState<AssemblyPhase>("idle");

  return (
    <section
      ref={sectionRef}
      className={styles.opening}
      aria-label="Apresentação LapLlace"
      data-testid="editorial-opening"
      data-assembly-state={phase}
    >
      <div className={styles.heroGrid}>
        <div className={styles.heroCopy}>
          <span className={styles.kicker} data-build-layer="text">
            Negociar · Governar · Verificar
          </span>
          <h1 className={styles.headline} data-build-layer="text" data-build-connect="1">
            Negocie ativos com
            <br />
            regras claras.
            <br />
            <em>Regras à vista.</em>
          </h1>
          <p className={styles.subtitle} data-build-layer="text">
            Uma negociação só acontece quando suas condições permitem. Entenda cada decisão,
            acompanhe suas consequências e verifique a evidência.
          </p>

          <div className={styles.actions} data-build-connect="3">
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
              className={styles.replayBtn}
              onClick={() => assemblyRef.current?.replay()}
              data-testid="opening-replay-btn"
            >
              <RotateCcwIcon size={15} />
              <span>Rever montagem</span>
            </button>
          </div>

          {onNavigateSection ? (
            <div className={styles.quickLinks} aria-label="Acesso direto às ferramentas">
              {(
                [
                  { id: "transfer", label: "Transferir" },
                  { id: "market", label: "Mercado" },
                  { id: "policies", label: "Políticas" },
                  { id: "evidence", label: "Evidências" },
                ] as const
              ).map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  className={styles.quickLinkBtn}
                  onClick={() => onNavigateSection(tool.id)}
                >
                  {tool.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className={styles.stage}>
          <div className={styles.dotField} aria-hidden="true" data-build-layer="leaf" />
          <div className={styles.previewCard} data-build-layer="frame" data-build-connect="2">
            <div className={styles.previewHead} data-build-layer="text">
              <span>Operação fictícia · Transferência</span>
              <span className="tabular-nums">EURf · 4 regras</span>
            </div>
            <div className={`${styles.previewValue} tabular-nums`} data-build-layer="text">
              30,00<span className={styles.previewUnit}>EURf</span>
            </div>
            <div className={styles.previewRoute} data-build-layer="leaf">
              <span className={styles.party}>
                <span className={styles.avatar} aria-hidden="true">
                  AN
                </span>
                <span>Ana · G-01</span>
              </span>
              <ArrowRightIcon size={16} className={styles.routeArrow} />
              <span className={styles.party}>
                <span>Bruno · G-02</span>
                <span className={styles.avatar} aria-hidden="true">
                  BR
                </span>
              </span>
            </div>
            <div className={styles.previewRules} data-build-layer="leaf">
              <span>
                <CheckCircleIcon size={13} /> Elegibilidade
              </span>
              <span>
                <CheckCircleIcon size={13} /> Jurisdição A→B
              </span>
              <span>
                <CheckCircleIcon size={13} /> Carência 7d
              </span>
              <span>
                <CheckCircleIcon size={13} /> Limite 25%
              </span>
            </div>
            <div className={styles.previewFoot} data-build-layer="text">
              <ScanLineIcon size={15} />
              <span>Decisão explicada e evidência verificável</span>
            </div>
          </div>
          <p className={styles.caption} data-build-layer="text">
            Composição ilustrativa · nenhum envio é realizado
          </p>
        </div>
      </div>

      <div className={styles.openingFooter} data-build-layer="frame">
        <span data-build-layer="text">01 / Preparar</span>
        <span data-build-layer="text">02 / Verificar e revisar</span>
        <span data-build-layer="text">03 / Acompanhar</span>
        <span data-build-layer="text">{environmentFootNote}</span>
      </div>

      <LapLaceAssembly
        ref={assemblyRef}
        rootRef={sectionRef}
        section="intro"
        active={active}
        onPhaseChange={setPhase}
      />
    </section>
  );
}

"use client";

import { useRef, useState } from "react";
import { ArrowRightIcon, ArrowUpRightIcon, RotateCcwIcon, ScanLineIcon } from "../ui/Icons";
import {
  LapLaceAssembly,
  type AssemblyPhase,
  type LapLaceAssemblyHandle,
} from "./LapLaceAssembly";
import styles from "./EditorialOpening.module.css";

interface EditorialOpeningProps {
  active: boolean;
  onEnterWorkspace: () => void;
  primaryCtaLabel?: string;
  environmentFootNote?: string;
}

export function EditorialOpening({
  active,
  onEnterWorkspace,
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
          <span className={styles.kicker}>Mercado permissionado</span>
          <h1 className={styles.headline} data-assembly-target="0">
            Ativos em
            <br />
            movimento.
            <br />
            <em>Regras à vista.</em>
          </h1>
          <p className={styles.subtitle}>
            Transferências claras. Regras explicáveis. Evidência em cada etapa.
          </p>

          <div className={styles.actions}>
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
        </div>

        <div className={styles.stage}>
          <div className={styles.dotField} aria-hidden="true" />
          <div className={styles.previewCard} data-assembly-target="1">
            <div className={styles.previewHead}>
              <span>Transferência</span>
              <span className="tabular-nums">EURf / 01</span>
            </div>
            <div className={`${styles.previewValue} tabular-nums`} data-assembly-target="2">
              30,00<span className={styles.previewUnit}>EURf</span>
            </div>
            <div className={styles.previewRoute} data-assembly-target="3">
              <span className={styles.party}>
                <span className={styles.avatar} aria-hidden="true">
                  AN
                </span>
                <span>Ana</span>
              </span>
              <ArrowRightIcon size={16} className={styles.routeArrow} />
              <span className={styles.party}>
                <span>Bruno</span>
                <span className={styles.avatar} aria-hidden="true">
                  BR
                </span>
              </span>
            </div>
            <div className={styles.previewFoot}>
              <ScanLineIcon size={15} />
              <span>Regras e evidências no mesmo lugar</span>
            </div>
          </div>
          <p className={styles.caption}>Composição ilustrativa / nenhum envio é realizado</p>
        </div>
      </div>

      <div className={styles.openingFooter}>
        <span>01 / Preparar</span>
        <span>02 / Verificar e revisar</span>
        <span>03 / Acompanhar</span>
        <span>{environmentFootNote}</span>
      </div>

      <LapLaceAssembly
        ref={assemblyRef}
        rootRef={sectionRef}
        active={active}
        onceKey="lapllace-intro-assembly-v1"
        revealWithClipPath={true}
        onPhaseChange={setPhase}
      />
    </section>
  );
}

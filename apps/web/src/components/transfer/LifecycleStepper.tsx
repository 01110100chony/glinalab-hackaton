"use client";

import { CheckIcon, XCircleIcon } from "../ui/Icons";
import styles from "./LifecycleStepper.module.css";

export type StepTone = "idle" | "active" | "done" | "warn" | "danger";

export interface LifecycleStepItem {
  id: string;
  label: string;
  stateLabel: string;
  tone: StepTone;
}

interface LifecycleStepperProps {
  steps: ReadonlyArray<LifecycleStepItem>;
  ariaLabel?: string;
  buildLayers?: boolean;
}

export function LifecycleStepper({
  steps,
  ariaLabel = "Etapas da operação",
  buildLayers = false,
}: LifecycleStepperProps) {
  return (
    <ol
      className={styles.stepper}
      aria-label={ariaLabel}
      data-testid="lifecycle-stepper"
      data-build-layer={buildLayers ? "frame" : undefined}
      data-build-connect={buildLayers ? "3" : undefined}
    >
      {steps.map((step, index) => {
        const toneClass =
          step.tone === "done"
            ? styles.stepDone
            : step.tone === "active"
              ? styles.stepActive
              : step.tone === "warn"
                ? styles.stepWarn
                : step.tone === "danger"
                  ? styles.stepDanger
                  : "";

        return (
          <li
            key={step.id}
            className={`${styles.step} ${toneClass}`}
            aria-current={step.tone === "active" ? "step" : undefined}
          >
            <span className={styles.index} aria-hidden="true">
              {step.tone === "done" ? (
                <CheckIcon size={11} />
              ) : step.tone === "danger" ? (
                <XCircleIcon size={11} />
              ) : (
                index + 1
              )}
            </span>
            <span className={styles.text}>
              <span className={styles.label}>{step.label}</span>
              <span className={styles.state}>{step.stateLabel}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

"use client";

import { forwardRef, useImperativeHandle, useRef, type ReactNode } from "react";
import type { WorkspaceSection } from "../shell/AppShell";
import { LapLaceAssembly, type LapLaceAssemblyHandle } from "./LapLaceAssembly";

interface SectionAssemblyStageProps {
  section: WorkspaceSection;
  active?: boolean;
  onceKey?: string;
  quiet?: boolean;
  className?: string;
  children: ReactNode;
}

export const SectionAssemblyStage = forwardRef<LapLaceAssemblyHandle, SectionAssemblyStageProps>(
  function SectionAssemblyStage({ section, active = true, onceKey, quiet = false, className, children }, ref) {
    const stageRef = useRef<HTMLDivElement | null>(null);
    const assemblyRef = useRef<LapLaceAssemblyHandle | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        replay: () => assemblyRef.current?.replay(),
        skip: () => assemblyRef.current?.skip(),
      }),
      [],
    );

    return (
      <div
        ref={stageRef}
        className={className ? `${className} panel-enter` : "panel-enter"}
        style={{ position: "relative" }}
        data-section-stage={section}
      >
        {children}
        {active && <LapLaceAssembly
          ref={assemblyRef}
          rootRef={stageRef}
          section={section}
          active={active}
          onceKey={onceKey}
          quiet={quiet}
          showRulers={!quiet}
        />}
      </div>
    );
  },
);

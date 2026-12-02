"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import type { LapLaceAssemblyHandle } from "../../components/assembly/LapLaceAssembly";
import { SectionAssemblyStage } from "../../components/assembly/SectionAssemblyStage";
import { AppShell, type WorkspaceSection } from "../../components/shell/AppShell";
import { MarketWorkspace } from "../../components/market/MarketWorkspace";
import { RotateCcwIcon } from "../../components/ui/Icons";

export default function MercadoPage() {
  const router = useRouter();
  const stageRef = useRef<LapLaceAssemblyHandle | null>(null);

  function handleSelectSection(section: WorkspaceSection) {
    if (section === "market") return;
    if (section === "intro") {
      router.push("/?view=intro");
      return;
    }
    router.push(`/?view=${section}`);
  }

  return (
    <AppShell
      activeSection="market"
      onSelectSection={handleSelectSection}
      showMarket={true}
      activityCount={0}
      environmentKind="market-anvil"
      environmentLabel="Mercado · Ativos fictícios"
      suppressLiveRegion={true}
      footerLeft={<span>Mercado secundário permissionado · EURf / USDf</span>}
      footerRight={
        <div style={{ display: "inline-flex", alignItems: "center", gap: "0.75rem" }}>
          <span>Sem escrow · liquidação atômica integral</span>
          <button
            type="button"
            onClick={() => stageRef.current?.replay()}
            data-testid="replay-workspace-assembly-btn"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.35rem",
              padding: "0.25rem 0.6rem",
              borderRadius: "var(--radius-btn)",
              border: "1px solid var(--border-subtle)",
              backgroundColor: "transparent",
              color: "var(--text-secondary)",
              cursor: "pointer",
            }}
          >
            <RotateCcwIcon size={13} />
            <span>Rever montagem</span>
          </button>
        </div>
      }
    >
      <SectionAssemblyStage ref={stageRef} section="market" active={true}>
        <MarketWorkspace onBackToTransfer={() => router.push("/")} />
      </SectionAssemblyStage>
    </AppShell>
  );
}

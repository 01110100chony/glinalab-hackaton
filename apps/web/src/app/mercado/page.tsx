"use client";

import { useRouter } from "next/navigation";
import { AppShell, type WorkspaceSection } from "../../components/shell/AppShell";
import { MarketWorkspace } from "../../components/market/MarketWorkspace";

export default function MercadoPage() {
  const router = useRouter();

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
      footerRight={<span>Sem escrow · liquidação atômica integral</span>}
    >
      <div className="panel-enter">
        <MarketWorkspace onBackToTransfer={() => router.push("/")} />
      </div>
    </AppShell>
  );
}

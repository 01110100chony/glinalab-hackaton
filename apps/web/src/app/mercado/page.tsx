"use client";

import { useLocale } from "../../components/i18n/LocaleProvider";
import { useRouter } from "next/navigation";
import { AppShell, type WorkspaceSection } from "../../components/shell/AppShell";
import { MarketWorkspace } from "../../components/market/MarketWorkspace";

export default function MercadoPage() {
  const { t } = useLocale();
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
      environmentLabel={t("Mercado · Ativos fictícios")}
      suppressLiveRegion={true}
      footerLeft={<span>{t("Mercado secundário permissionado · EURf / USDf")}</span>}
      footerRight={<span>{t("Sem escrow · liquidação atômica integral")}</span>}
    >
      <div className="panel-enter">
        <MarketWorkspace onBackToTransfer={() => router.push("/")} />
      </div>
    </AppShell>
  );
}

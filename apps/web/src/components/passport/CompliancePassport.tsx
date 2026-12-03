"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import { AppShell, type WorkspaceSection } from "../shell/AppShell";
import { CopyIcon } from "../ui/Icons";
import { EvidenceLayers } from "./EvidenceLayers";
import { PassportHero } from "./PassportHero";
import { ProofJourney } from "./ProofJourney";
import { PASSPORT_CASE_LABELS, PASSPORT_IDS, passportHref } from "./passportLinks";
import type { PassportModel } from "./passportModel";
import styles from "./CompliancePassport.module.css";

export function CompliancePassport({ passport }: { passport: PassportModel }) {
  const router = useRouter();
  const { t } = useLocale();
  const [share, setShare] = useState<"idle" | "copied" | "failed">("idle");

  function selectSection(section: WorkspaceSection) {
    router.push("/?view=" + section);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(passportHref(passport.id), location.origin).href);
      setShare("copied");
    } catch {
      setShare("failed");
    }
  }

  return <AppShell activeSection="passport" onSelectSection={selectSection} showMarket activityCount={0}
    environmentKind="sepolia-read" environmentLabel="Sepolia · Somente leitura" suppressLiveRegion>
    <div className={styles.passport} data-testid="compliance-passport" data-passport={passport.id}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>{t("Evidência de transação")}</p>
          <h1>Compliance Passport</h1>
          <p className={styles.tagline}>{t("Confira os movimentos e as evidências disponíveis.")}</p>
        </div>
        <button type="button" className={styles.shareAction} onClick={() => void copyLink()}>
          <CopyIcon size={15} aria-hidden="true" />{t(share === "copied" ? "Link copiado" : "Copiar link")}
        </button>
        <span className="visually-hidden" role="status">{t(share === "failed" ? "Use o endereço desta página para compartilhar." : share === "copied" ? "Link copiado" : "")}</span>
      </header>
      <nav className={styles.cases} aria-label={t("Selecionar operação histórica")}>
        {PASSPORT_IDS.map((id) => <Link key={id} href={passportHref(id)} prefetch={false} scroll={false}
          aria-current={id === passport.id ? "page" : undefined}>{t(PASSPORT_CASE_LABELS[id])}</Link>)}
      </nav>
      <div key={passport.id} className={styles.inspection}>
        <PassportHero passport={passport} />
        <ProofJourney passport={passport} />
        <EvidenceLayers passport={passport} />
      </div>
      <footer className={styles.disclaimer}>{t("Rastreabilidade técnica de ativos fictícios na testnet Sepolia.")}</footer>
    </div>
  </AppShell>;
}

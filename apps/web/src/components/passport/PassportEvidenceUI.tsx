import type { ReactNode } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import type { SiteLocale } from "../i18n/messages";
import { SEPOLIA_EXPLORER_TX_BASE } from "../integration/publicTransferClient";
import { ArrowUpRightIcon } from "../ui/Icons";
import type { EvidenceStatus, Hex } from "./passportModel";
import styles from "./CompliancePassport.module.css";

const STATUS_LABELS: Record<EvidenceStatus, string> = {
  "cross-checked": "Conferido",
  "transaction-bound": "Vinculada ao aceite",
  "historical-read": "Leitura histórica",
  documented: "Documentada",
  simulated: "Simulada",
  "not-reconstructed": "Não reconstruída",
  unavailable: "Indisponível",
};

export function EvidenceBadge({ state }: { state: EvidenceStatus }) {
  const { t } = useLocale();
  return <span className={styles.badge} data-evidence-state={state}>{t(STATUS_LABELS[state])}</span>;
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return <a href={href} target="_blank" rel="noreferrer" className={className ?? styles.inlineLink}>
    {children}<ArrowUpRightIcon size={14} aria-hidden="true" />
  </a>;
}

export function explorerReceipt(hash: Hex) {
  return SEPOLIA_EXPLORER_TX_BASE + hash;
}

export function formatBlock(number: string, locale: SiteLocale) {
  return BigInt(number).toLocaleString(locale);
}

export function formatUtc(value: string, locale: SiteLocale) {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
    hourCycle: "h23", timeZone: "UTC",
  }).format(new Date(value)) + " UTC";
}

export function logAnchor(logIndex: string) {
  return "passport-log-" + logIndex;
}

export function TechnicalLink({ target, children, label }: { target: string; children: ReactNode; label?: string }) {
  const hash = "#" + target;
  return <a href={hash} className={styles.inlineLink} aria-label={label} onClick={(event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const element = document.getElementById(target);
    if (!element) return;
    event.preventDefault();
    const details = element.closest("details");
    if (details) details.open = true;
    if (location.hash !== hash) history.pushState(history.state, "", hash);
    element.scrollIntoView({ block: "start", behavior: "instant" });
    element.focus({ preventScroll: true });
  }}>{children}</a>;
}

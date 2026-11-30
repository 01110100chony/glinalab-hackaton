import { AlertTriangleIcon, CheckCircleIcon, InfoIcon, XCircleIcon } from "./Icons";
import styles from "./StatusPill.module.css";

export type StatusTone = "ok" | "warn" | "danger" | "info" | "neutral";

interface StatusPillProps {
  tone: StatusTone;
  label: string;
  compact?: boolean;
}

function StatusIcon({ tone }: { tone: StatusTone }) {
  switch (tone) {
    case "ok":
      return <CheckCircleIcon size={14} />;
    case "warn":
      return <AlertTriangleIcon size={14} />;
    case "danger":
      return <XCircleIcon size={14} />;
    case "info":
    case "neutral":
      return <InfoIcon size={14} />;
  }
}

export function StatusPill({ tone, label, compact = false }: StatusPillProps) {
  return (
    <span className={`${styles.pill} ${styles[tone]} ${compact ? styles.compact : ""}`}>
      <StatusIcon tone={tone} />
      <span>{label}</span>
    </span>
  );
}

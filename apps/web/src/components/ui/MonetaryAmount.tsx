import type { Asset, UIntDec } from "@lapllace/contracts-api";
import { formatAtomsParts } from "../integration/atoms";
import styles from "./MonetaryAmount.module.css";

interface MonetaryAmountProps {
  atoms: UIntDec;
  asset?: Asset;
  emphasize?: boolean;
  className?: string;
}

export function MonetaryAmount({ atoms, asset, emphasize = false, className }: MonetaryAmountProps) {
  const parts = formatAtomsParts(atoms);

  return (
    <span className={`${styles.amount} tabular-nums ${emphasize ? styles.emphasize : ""} ${className ?? ""}`}>
      <span>{parts.whole},{parts.mainFraction}</span>
      <span className={styles.micro}>{parts.microFraction}</span>
      {asset ? <span className={styles.unit}> {asset}</span> : null}
    </span>
  );
}

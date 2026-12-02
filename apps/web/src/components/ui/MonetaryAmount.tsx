import { useLocale } from "../i18n/LocaleProvider";
import type { Asset, UIntDec } from "@lapllace/contracts-api";
import { decimalSeparator, formatAtomsParts } from "../integration/atoms";
import styles from "./MonetaryAmount.module.css";

interface MonetaryAmountProps {
  atoms: UIntDec;
  asset?: Asset;
  exact?: boolean;
  emphasize?: boolean;
  className?: string;
}

export function MonetaryAmount({
  atoms,
  asset,
  exact = false,
  emphasize = false,
  className,
}: MonetaryAmountProps) {
  const { locale } = useLocale();
  const parts = formatAtomsParts(atoms, locale);

  return (
    <span
      className={`${styles.amount} tabular-nums ${emphasize ? styles.emphasize : ""} ${className ?? ""}`}
    >
      {exact ? (
        <>
          <span>
            {parts.whole}{decimalSeparator(locale)}{parts.mainFraction}
          </span>
          <span className={styles.micro}>{parts.microFraction}</span>
        </>
      ) : (
        <span>{parts.compact}</span>
      )}
      {asset ? <span className={styles.unit}> {asset}</span> : null}
    </span>
  );
}

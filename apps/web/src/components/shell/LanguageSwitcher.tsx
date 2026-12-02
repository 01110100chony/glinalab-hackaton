"use client";

import { useLocale } from "../i18n/LocaleProvider";
import styles from "./ThemeSwitcher.module.css";

export function LanguageSwitcher() {
  const { locale, setLocale } = useLocale();
  const next = locale === "en" ? "pt-BR" : "en";

  return (
    <button
      type="button"
      className={styles.trigger}
      lang={next}
      aria-label={next === "en" ? "Switch to English" : "Mudar para português do Brasil"}
      onClick={() => setLocale(next)}
    >
      {next === "en" ? "English" : "PT-BR"}
    </button>
  );
}

"use client";

import { useLocale } from "../i18n/LocaleProvider";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { CheckCircleIcon, SlidersIcon } from "../ui/Icons";
import styles from "./ThemeSwitcher.module.css";

export type LapLlaceTheme = "deep-ocean" | "obsidian-mono" | "alabaster-mono";

const STORAGE_KEY = "lapllace-theme";
const THEME_EVENT = "lapllace-theme-change";

const THEME_OPTIONS: ReadonlyArray<{
  id: LapLlaceTheme;
  label: string;
  description: string;
  swatchBg: string;
  swatchAccent: string;
}> = [
  {
    id: "deep-ocean",
    label: "Grafite & Jade",
    description: "Tema editorial principal escuro",
    swatchBg: "#0C100E",
    swatchAccent: "#C5E8D5",
  },
  {
    id: "obsidian-mono",
    label: "Obsidian",
    description: "Monocromático escuro neutro",
    swatchBg: "#131316",
    swatchAccent: "#F4F4F5",
  },
  {
    id: "alabaster-mono",
    label: "Alabaster",
    description: "Monocromático claro editorial",
    swatchBg: "#F5F5F1",
    swatchAccent: "#13251A",
  },
];

function isValidTheme(value: string | null | undefined): value is LapLlaceTheme {
  return value === "deep-ocean" || value === "obsidian-mono" || value === "alabaster-mono";
}

function applyThemeToDocument(theme: LapLlaceTheme, instant = false) {
  const root = document.documentElement;
  if (instant) {
    root.dataset.themeSwitching = "true";
  }
  root.dataset.theme = theme;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", theme === "alabaster-mono" ? "light" : "dark");
  }
  if (instant) {
    void root.offsetHeight;
    window.requestAnimationFrame(() => {
      delete root.dataset.themeSwitching;
    });
  }
}

function readClientTheme(): LapLlaceTheme {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isValidTheme(stored)) return stored;
  } catch {
    // Storage unavailable; inspect attribute set before hydration.
  }
  const attr = document.documentElement.dataset.theme;
  return isValidTheme(attr) ? attr : "deep-ocean";
}

function subscribeTheme(onStoreChange: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && isValidTheme(event.newValue)) {
      applyThemeToDocument(event.newValue, true);
      onStoreChange();
    }
  };
  const handleCustom = () => onStoreChange();
  window.addEventListener("storage", handleStorage);
  window.addEventListener(THEME_EVENT, handleCustom);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(THEME_EVENT, handleCustom);
  };
}

function getServerTheme(): LapLlaceTheme {
  return "deep-ocean";
}

export function ThemeSwitcher() {
  const { t } = useLocale();
  const theme = useSyncExternalStore(subscribeTheme, readClientTheme, getServerTheme);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleSelect = (nextTheme: LapLlaceTheme) => {
    applyThemeToDocument(nextTheme, true);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextTheme);
    } catch {
      // Theme still applies to current document even when localStorage is blocked.
    }
    window.dispatchEvent(new Event(THEME_EVENT));
    setOpen(false);
    triggerRef.current?.focus();
  };

  const activeOption = THEME_OPTIONS.find((item) => item.id === theme) ?? THEME_OPTIONS[0];

  return (
    <div ref={containerRef} className={styles.container}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t(`Preferências de aparência (tema atual: ${activeOption.label})`)}
        onClick={() => setOpen((prev) => !prev)}
      >
        <SlidersIcon size={14} />
        <span className={styles.triggerLabel}>{t("Aparência")}</span>
      </button>

      {open ? (
        <div
          id={panelId}
          className={styles.popover}
          role="group"
          aria-label={t("Selecionar tema da interface")}
        >
          <p className={styles.popoverTitle}>{t("Tema")}</p>
          <div className={styles.optionList}>
            {THEME_OPTIONS.map((option) => {
              const pressed = theme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`${styles.optionButton} ${pressed ? styles.optionActive : ""}`}
                  aria-pressed={pressed}
                  aria-label={t(`Tema ${option.label}: ${option.description}`)}
                  onClick={() => handleSelect(option.id)}
                >
                  <span
                    className={styles.swatch}
                    style={{
                      backgroundColor: option.swatchBg,
                      borderColor: option.swatchAccent,
                    }}
                    aria-hidden="true"
                  >
                    <span className={styles.swatchDot} style={{ backgroundColor: option.swatchAccent }} />
                  </span>
                  <span className={styles.optionCopy}>
                    <span className={styles.optionName}>{t(option.label)}</span>
                    <span className={styles.optionDesc}>{t(option.description)}</span>
                  </span>
                  {pressed ? (
                    <span className={styles.activeIcon}>
                      <CheckCircleIcon size={15} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

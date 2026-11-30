"use client";

import { useEffect, useSyncExternalStore } from "react";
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
    label: "Deep Ocean",
    description: "Azul marinho e teal institucional",
    swatchBg: "#0D1B27",
    swatchAccent: "#2DD4BF",
  },
  {
    id: "obsidian-mono",
    label: "Obsidian",
    description: "Preto e grafite monocromático",
    swatchBg: "#111114",
    swatchAccent: "#F4F4F5",
  },
  {
    id: "alabaster-mono",
    label: "Alabaster",
    description: "Branco e cinza claro neutro",
    swatchBg: "#FFFFFF",
    swatchAccent: "#141418",
  },
];

function isValidTheme(value: string | null | undefined): value is LapLlaceTheme {
  return value === "deep-ocean" || value === "obsidian-mono" || value === "alabaster-mono";
}

function applyThemeToDocument(theme: LapLlaceTheme) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", theme === "alabaster-mono" ? "light" : "dark");
  }
}

function readClientTheme(): LapLlaceTheme {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isValidTheme(stored)) return stored;
  } catch {
    // Storage blocked; read from DOM attribute initialized before hydration.
  }
  const attr = document.documentElement.dataset.theme;
  return isValidTheme(attr) ? attr : "deep-ocean";
}

function subscribeTheme(onStoreChange: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && isValidTheme(event.newValue)) {
      applyThemeToDocument(event.newValue);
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
  const theme = useSyncExternalStore(subscribeTheme, readClientTheme, getServerTheme);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const handleSelect = (nextTheme: LapLlaceTheme) => {
    applyThemeToDocument(nextTheme);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextTheme);
    } catch {
      // Theme still applies to current document even when localStorage is unavailable.
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  };

  return (
    <div className={styles.wrapper} role="group" aria-label="Seletor de tema visual">
      {THEME_OPTIONS.map((option) => {
        const pressed = theme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            className={`${styles.button} ${pressed ? styles.active : ""}`}
            aria-pressed={pressed}
            aria-label={`Tema ${option.label}: ${option.description}`}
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
            <span className={styles.label}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

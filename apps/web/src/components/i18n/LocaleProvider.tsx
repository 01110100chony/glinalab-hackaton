"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { createTranslator, DEFAULT_LOCALE, LANGUAGE_COOKIE, siteMetadata, type SiteLocale, type Translator } from "./messages";

interface LocaleContextValue {
  locale: SiteLocale;
  setLocale: (locale: SiteLocale) => void;
  t: Translator;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: createTranslator(DEFAULT_LOCALE),
});

export function LocaleProvider({ initialLocale, children }: { initialLocale: SiteLocale; children: ReactNode }) {
  const [locale, updateLocale] = useState(initialLocale);
  const value = useMemo(() => ({
    locale,
    t: createTranslator(locale),
    setLocale(next: SiteLocale) {
      const secure = location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${LANGUAGE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
      document.documentElement.lang = next;
      document.title = siteMetadata[next].title;
      document.querySelector('meta[name="description"]')?.setAttribute("content", siteMetadata[next].description);
      updateLocale(next);
    },
  }), [locale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  return useContext(LocaleContext);
}

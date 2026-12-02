import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { LocaleProvider } from "../components/i18n/LocaleProvider";
import { LANGUAGE_COOKIE, resolveLocale, siteMetadata } from "../components/i18n/messages";
import "./tokens.css";
import "./globals.css";

async function getLocale() {
  return resolveLocale((await cookies()).get(LANGUAGE_COOKIE)?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  return siteMetadata[await getLocale()];
}

const themeInitScript = `(function(){try{var t=localStorage.getItem("lapllace-theme");if(t!=="deep-ocean"&&t!=="obsidian-mono"&&t!=="alabaster-mono"){t="deep-ocean";}document.documentElement.dataset.theme=t;}catch(e){}})();`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} data-theme="deep-ocean" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="dark light" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body><LocaleProvider initialLocale={locale}>{children}</LocaleProvider></body>
    </html>
  );
}

import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./tokens.css";
import "./globals.css";

const spaceGrotesk = localFont({
  src: [
    { path: "./fonts/space-grotesk-latin-ext-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/space-grotesk-latin-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/space-grotesk-latin-ext-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/space-grotesk-latin-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/space-grotesk-latin-ext-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/space-grotesk-latin-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-display",
  display: "swap",
});

const ibmPlexSans = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-latin-ext-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-ext-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-ext-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-sans",
  display: "swap",
});

const ibmPlexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-latin-ext-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-ext-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-ext-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LapLlace · Infraestrutura de Transferência Permissionada",
  description:
    "Mercado fictício permissionado de EURf e USDf para o Desafio 09 do Hacklab Glina 2026.",
};

const themeInitScript = `(function(){try{var t=localStorage.getItem("lapllace-theme");if(t!=="deep-ocean"&&t!=="obsidian-mono"&&t!=="alabaster-mono"){t="deep-ocean";}document.documentElement.dataset.theme=t;}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="pt-BR"
      data-theme="deep-ocean"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
    >
      <head>
        <meta name="color-scheme" content="dark light" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

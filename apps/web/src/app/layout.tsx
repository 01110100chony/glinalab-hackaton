import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "LapLlace · Infraestrutura de Transferência Permissionada",
  description:
    "Mercado fictício permissionado de EURf e USDf para o Desafio 09 do Hacklab Glina 2026.",
};

const themeInitScript = `(function(){try{var t=localStorage.getItem("lapllace-theme");if(t!=="deep-ocean"&&t!=="obsidian-mono"&&t!=="alabaster-mono"){t="deep-ocean";}document.documentElement.dataset.theme=t;}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="deep-ocean" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="dark light" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

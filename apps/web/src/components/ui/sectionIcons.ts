import type { ComponentType } from "react";
import type { WorkspaceSection } from "../shell/AppShell";
import {
  BarChart3Icon,
  FileCheck2Icon,
  FileSearchIcon,
  HistoryIcon,
  HomeIcon,
  LayoutDashboardIcon,
  RepeatIcon,
  SendHorizontalIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  type IconProps,
} from "./Icons";

export type SectionIconKey = WorkspaceSection | "passport" | "intelligent";

export interface SectionIconMeta {
  Icon: ComponentType<IconProps>;
  label: string;
  meaning: string;
}

export const SECTION_ICON_MAP: Record<SectionIconKey, SectionIconMeta> = {
  intro: {
    Icon: LayoutDashboardIcon,
    label: "Apresentação",
    meaning: "Visão geral do produto",
  },
  home: {
    Icon: HomeIcon,
    label: "Início",
    meaning: "Conversa, políticas e fontes do projeto",
  },
  transfer: {
    Icon: SendHorizontalIcon,
    label: "Transferir",
    meaning: "Movimento entre participantes",
  },
  market: {
    Icon: RepeatIcon,
    label: "Mercado",
    meaning: "Oferta, proposta e aceite",
  },
  activity: {
    Icon: HistoryIcon,
    label: "Atividade",
    meaning: "Acontecimentos e resultados",
  },
  policies: {
    Icon: SlidersHorizontalIcon,
    label: "Políticas",
    meaning: "Configuração e comparação",
  },
  reserve: {
    Icon: ShieldCheckIcon,
    label: "Lastro",
    meaning: "Cobertura e atestações",
  },
  economics: {
    Icon: BarChart3Icon,
    label: "Economia",
    meaning: "Formação do preço e comparação",
  },
  evidence: {
    Icon: FileCheck2Icon,
    label: "Evidências",
    meaning: "Prova e rastreabilidade",
  },
  passport: {
    Icon: FileSearchIcon,
    label: "Passaporte",
    meaning: "Inspeção de operações históricas",
  },
  intelligent: {
    Icon: SparklesIcon,
    label: "Modo Inteligente",
    meaning: "Análise consultiva",
  },
};

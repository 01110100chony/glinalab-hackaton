import type { WorkspaceSection } from "../shell/AppShell";

export interface AssemblyAgentSpec {
  name: string;
  darkColor: string;
  lightColor: string;
}

export interface AssemblyTabPreset {
  section: WorkspaceSection;
  onceKey: string;
  desktopAgents: number;
  mobileAgents: number;
  targetDurationMs: number;
  maxAutoMs: number;
  scanBurstMs: number;
  drawMs: number;
  fillMs: number;
  endFadeMs: number;
  showConnectors: boolean;
  agents: ReadonlyArray<AssemblyAgentSpec>;
}

export const ASSEMBLY_PRESETS: Record<WorkspaceSection, AssemblyTabPreset> = {
  intro: {
    section: "intro",
    onceKey: "lapllace-assembly-intro-v2",
    desktopAgents: 3,
    mobileAgents: 2,
    targetDurationMs: 1350,
    maxAutoMs: 1750,
    scanBurstMs: 90,
    drawMs: 145,
    fillMs: 110,
    endFadeMs: 220,
    showConnectors: true,
    agents: [
      { name: "Composição", darkColor: "#C5E8D5", lightColor: "#165B3F" },
      { name: "Tipografia", darkColor: "#7DD3FC", lightColor: "#0369A1" },
      { name: "Entrada", darkColor: "#E7CE9D", lightColor: "#9A6700" },
    ],
  },
  home: {
    section: "home",
    onceKey: "lapllace-assembly-home-v1",
    desktopAgents: 3,
    mobileAgents: 2,
    targetDurationMs: 1200,
    maxAutoMs: 1450,
    scanBurstMs: 80,
    drawMs: 130,
    fillMs: 95,
    endFadeMs: 190,
    showConnectors: false,
    agents: [
      { name: "Projeto", darkColor: "#C5E8D5", lightColor: "#165B3F" },
      { name: "Conversa", darkColor: "#7DD3FC", lightColor: "#0369A1" },
      { name: "Experimentos", darkColor: "#6EE7B7", lightColor: "#0F766E" },
    ],
  },
  transfer: {
    section: "transfer",
    onceKey: "lapllace-assembly-transfer-v2",
    desktopAgents: 3,
    mobileAgents: 2,
    targetDurationMs: 1350,
    maxAutoMs: 1750,
    scanBurstMs: 90,
    drawMs: 135,
    fillMs: 105,
    endFadeMs: 220,
    showConnectors: true,
    agents: [
      { name: "Participantes", darkColor: "#C5E8D5", lightColor: "#165B3F" },
      { name: "Quantia", darkColor: "#7DD3FC", lightColor: "#0369A1" },
      { name: "Regras", darkColor: "#6EE7B7", lightColor: "#0F766E" },
    ],
  },
  market: {
    section: "market",
    onceKey: "lapllace-assembly-market-v2",
    desktopAgents: 3,
    mobileAgents: 2,
    targetDurationMs: 1250,
    maxAutoMs: 1750,
    scanBurstMs: 120,
    drawMs: 155,
    fillMs: 140,
    endFadeMs: 220,
    showConnectors: true,
    agents: [
      { name: "Livro", darkColor: "#7DD3FC", lightColor: "#0369A1" },
      { name: "Proposta", darkColor: "#C5E8D5", lightColor: "#165B3F" },
      { name: "Liquidação", darkColor: "#E7CE9D", lightColor: "#9A6700" },
    ],
  },
  activity: {
    section: "activity",
    onceKey: "lapllace-assembly-activity-v2",
    desktopAgents: 2,
    mobileAgents: 1,
    targetDurationMs: 1050,
    maxAutoMs: 1550,
    scanBurstMs: 110,
    drawMs: 140,
    fillMs: 125,
    endFadeMs: 220,
    showConnectors: false,
    agents: [
      { name: "Linha temporal", darkColor: "#7DD3FC", lightColor: "#0369A1" },
      { name: "Evidência", darkColor: "#C5E8D5", lightColor: "#165B3F" },
    ],
  },
  policies: {
    section: "policies",
    onceKey: "lapllace-assembly-policies-v2",
    desktopAgents: 3,
    mobileAgents: 2,
    targetDurationMs: 1250,
    maxAutoMs: 1750,
    scanBurstMs: 120,
    drawMs: 150,
    fillMs: 135,
    endFadeMs: 220,
    showConnectors: true,
    agents: [
      { name: "Parâmetros", darkColor: "#C5E8D5", lightColor: "#165B3F" },
      { name: "Comparação", darkColor: "#7DD3FC", lightColor: "#0369A1" },
      { name: "Revisão", darkColor: "#E7CE9D", lightColor: "#9A6700" },
    ],
  },
  reserve: {
    section: "reserve",
    onceKey: "lapllace-assembly-reserve-v2",
    desktopAgents: 3,
    mobileAgents: 2,
    targetDurationMs: 1200,
    maxAutoMs: 1700,
    scanBurstMs: 120,
    drawMs: 145,
    fillMs: 130,
    endFadeMs: 220,
    showConnectors: true,
    agents: [
      { name: "Emitido", darkColor: "#7DD3FC", lightColor: "#0369A1" },
      { name: "Custódia", darkColor: "#C5E8D5", lightColor: "#165B3F" },
      { name: "Margem", darkColor: "#6EE7B7", lightColor: "#0F766E" },
    ],
  },
  economics: {
    section: "economics",
    onceKey: "lapllace-assembly-economics-v2",
    desktopAgents: 3,
    mobileAgents: 2,
    targetDurationMs: 1200,
    maxAutoMs: 1700,
    scanBurstMs: 120,
    drawMs: 145,
    fillMs: 130,
    endFadeMs: 220,
    showConnectors: true,
    agents: [
      { name: "Parâmetros", darkColor: "#7DD3FC", lightColor: "#0369A1" },
      { name: "Preço", darkColor: "#C5E8D5", lightColor: "#165B3F" },
      { name: "Comparação", darkColor: "#E7CE9D", lightColor: "#9A6700" },
    ],
  },
  evidence: {
    section: "evidence",
    onceKey: "lapllace-assembly-evidence-v2",
    desktopAgents: 2,
    mobileAgents: 2,
    targetDurationMs: 1100,
    maxAutoMs: 1650,
    scanBurstMs: 110,
    drawMs: 140,
    fillMs: 130,
    endFadeMs: 220,
    showConnectors: false,
    agents: [
      { name: "Provas", darkColor: "#C5E8D5", lightColor: "#165B3F" },
      { name: "Origem", darkColor: "#7DD3FC", lightColor: "#0369A1" },
    ],
  },
};

import {
  SEPOLIA_EXPLORER_TX_BASE,
  SEPOLIA_POLICY_DEPLOY_TX,
  SEPOLIA_REGISTRY_DEPLOY_TX,
} from "../integration/publicTransferClient.ts";

export type EvidenceCategory = "all" | "sepolia" | "anvil" | "tests" | "simulation";

export interface CatalogEvidenceItem {
  id: string;
  category: Exclude<EvidenceCategory, "all">;
  provenanceLabel: string;
  title: string;
  demonstrated: string;
  executedWhere: string;
  proofSummary: string;
  simulationBoundary: string;
  href?: string;
  linkLabel?: string;
}

const REPO_BASE = "https://github.com/01110100chony/glinalab-hackaton/blob/main";

export const RAILWAY_PUBLIC_URL = "https://glinalab-hackaton-production.up.railway.app/";
export const RAILWAY_CANDIDATE_SHORT = "10816ab";
export const REPO_BASE_COMMIT = "caa4a3f";

export const EVIDENCE_CATALOG: ReadonlyArray<CatalogEvidenceItem> = [
  {
    id: "sepolia-policy-deploy",
    category: "sepolia",
    provenanceLabel: "Sepolia confirmada",
    title: "Implantação da política inicial e limites",
    demonstrated:
      "Publicação das regras iniciais de teto de concentração (25%) e carência rígida (7 dias) para EURf e USDf.",
    executedWhere: "Testnet Sepolia (chainId 11155111) · Bloco 12.242.515",
    proofSummary: `Recibo confirmado (${SEPOLIA_POLICY_DEPLOY_TX.slice(0, 12)}…)`,
    simulationBoundary:
      "Ativos e participantes são inteiramente fictícios; não representa moeda ou valor mobiliário real.",
    href: `${SEPOLIA_EXPLORER_TX_BASE}${SEPOLIA_POLICY_DEPLOY_TX}`,
    linkLabel: "Abrir transação na Sepolia",
  },
  {
    id: "sepolia-registry-deploy",
    category: "sepolia",
    provenanceLabel: "Sepolia confirmada",
    title: "Implantação do registro de elegibilidade",
    demonstrated:
      "Publicação do registro de grupos, validade de habilitação e matriz direcional de jurisdições.",
    executedWhere: "Testnet Sepolia (chainId 11155111)",
    proofSummary: `Recibo confirmado (${SEPOLIA_REGISTRY_DEPLOY_TX.slice(0, 12)}…)`,
    simulationBoundary:
      "Lista de carteiras de demonstração gerada exclusivamente para o ambiente de teste.",
    href: `${SEPOLIA_EXPLORER_TX_BASE}${SEPOLIA_REGISTRY_DEPLOY_TX}`,
    linkLabel: "Abrir transação na Sepolia",
  },
  {
    id: "sepolia-market-manifest",
    category: "sepolia",
    provenanceLabel: "Sepolia confirmada",
    title: "Contrato do mercado secundário verificado",
    demonstrated:
      "Implantação e manifesto autenticado do livro de ofertas, propostas integrais e liquidação atômica.",
    executedWhere: "Testnet Sepolia (chainId 11155111) · Bloco 12.247.420",
    proofSummary: "27.225.583 gás verificados no manifesto público de mercado.",
    simulationBoundary:
      "Admissão pública em produção depende de perfis autorizados e janela operacional dedicada.",
    href: `${REPO_BASE}/docs/evidence/market-sepolia.md`,
    linkLabel: "Ver evidência no repositório",
  },
  {
    id: "railway-public-candidate",
    category: "simulation",
    provenanceLabel: "Runtime público + eth_call",
    title: "Demo pública publicada no Railway",
    demonstrated:
      "Acesso anônimo inicial, saúde da API (/api/health), leitura em consulta e persistência de estado em volume.",
    executedWhere: `Ambiente público Railway · candidato ${RAILWAY_CANDIDATE_SHORT}`,
    proofSummary: "HTTP 200 confirmado no domínio público e revisão física independente.",
    simulationBoundary:
      "Envios transacionais e sessões privadas permanecem bloqueados sem autorização do operador.",
    href: RAILWAY_PUBLIC_URL,
    linkLabel: "Abrir demo pública",
  },
  {
    id: "anvil-market-settlement",
    category: "anvil",
    provenanceLabel: "Anvil local (31337)",
    title: "Liquidação atômica completa e reversão no mercado",
    demonstrated:
      "Ciclo integral oferta → proposta → aprovações exatas → liquidação atômica e rollback total em falha de regra.",
    executedWhere: "Harness local Anvil (31337) com comprador e vendedor isolados",
    proofSummary: "Prova de execução reproduzível registrada para banca e validação humana.",
    simulationBoundary:
      "Executado em cadeia efêmera local (Anvil) antes do ensaio completo com perfis na Sepolia.",
    href: `${REPO_BASE}/docs/evidence/i20-anvil.md`,
    linkLabel: "Ver registro de execução Anvil",
  },
  {
    id: "anvil-policy-governance",
    category: "anvil",
    provenanceLabel: "Anvil local (31337)",
    title: "Impacto regulatório e reconsentimento após ativação revisada",
    demonstrated:
      "Redução do teto de 25% para 10% bloqueia proposta de 30 EURf e preserva 5 EURf exigindo novo consentimento.",
    executedWhere: "Registry revisado e comparador determinístico no Anvil (31337)",
    proofSummary: "Testes diferenciais entre política ativa e candidata no mesmo snapshot.",
    simulationBoundary:
      "Proposta e ativação revisada rodam apenas no piloto local; a interface consulta impacto em leitura.",
    href: `${REPO_BASE}/contracts/test/unit/PolicyChange.t.sol`,
    linkLabel: "Abrir suíte de governança",
  },
  {
    id: "anvil-reserve-pilot",
    category: "anvil",
    provenanceLabel: "Anvil local (31337)",
    title: "Supervisão de lastro e bloqueio de emissão sem cobertura",
    demonstrated:
      "Queda de cobertura ou expiração de atestado recusa novas emissões com zero movimentação na supply emitida.",
    executedWhere: "Contrato piloto isolado no Anvil (31337)",
    proofSummary: "Emissão até 90 unidades validada após nova observação atestada.",
    simulationBoundary:
      "Lastro é simulado para o ativo piloto isolado; EURf e USDf mantêm oferta fixa imutável.",
    href: `${REPO_BASE}/contracts/test/unit/BackedPilotToken.t.sol`,
    linkLabel: "Abrir suíte do piloto de lastro",
  },
  {
    id: "foundry-invariants-suite",
    category: "tests",
    provenanceLabel: "Suíte Foundry + invariantes",
    title: "Conservação de oferta, concentração por grupo e atomicidade",
    demonstrated:
      "256 sequências de 16 ações com semente fixa comprovando zero vazamento de saldo, concentração e rollback integral.",
    executedWhere: "Foundry test suite (execução local e integração contínua)",
    proofSummary: "Suíte de invariantes, regras de transferência, precificação e atomicidade.",
    simulationBoundary:
      "Provas finitas em casos testados; não constituem auditoria formal de segurança nem parecer jurídico.",
    href: `${REPO_BASE}/contracts/test/invariant/README.md`,
    linkLabel: "Ver metodologia de invariantes",
  },
];

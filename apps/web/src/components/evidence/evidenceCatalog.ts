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
  execution?: typeof I20_SEPOLIA_EVIDENCE;
}

const REPO_BASE = "https://github.com/01110100chony/glinalab-hackaton/blob/main";

export const RAILWAY_PUBLIC_URL = "https://glinalab-hackaton-production.up.railway.app/";
export const RAILWAY_CANDIDATE_SHORT = "1a94ade";

export const I20_SEPOLIA_EVIDENCE = {
  chainId: "11155111",
  candidate: "1a94ade",
  offerId: "1",
  proposalId: "1",
  termsHash: "0x48200f7f78c861b5a7260a6daf64531eb31123625d54e0523d51b34ff5f52176",
  totalCostWei: "489021875171556",
  receipts: [
    { action: "CREATE_OFFER", label: "Oferta #1", block: "12254909", hash: "0xf1f2a142100888e901a258f9837b0078062e8c5417862f58971fc95799884d54" },
    { action: "CREATE_PROPOSAL", label: "Proposta #1", block: "12254912", hash: "0x29bf4f1300b512395e78ef1c067999b5963ba8f821dd9d879618d0e136c5f4a1" },
    { action: "APPROVE_SPEND", label: "Autorização EURf", block: "12254914", hash: "0x5f4cb7eed0012828e54156307b2ee89d083932aac4c61631b52ab3da9a6cea86" },
    { action: "APPROVE_SPEND", label: "Autorização USDf", block: "12254916", hash: "0x0c61db4b9aaaeffb7ce73bd130fd5a354d110bbc813af2928105e5b58951b17e" },
    { action: "ACCEPT_PROPOSAL", label: "Aceite e liquidação", block: "12254919", hash: "0x6cef8bb258b5bc2abc05a594e9da82634cade56a6378ba6737023b36d04112de" },
  ],
  legs: [
    { from: "Vendedor", to: "Comprador", asset: "EURf", amountAtoms: "30000000" },
    { from: "Comprador", to: "Vendedor", asset: "USDf", amountAtoms: "31693200" },
    { from: "Comprador", to: "Tesouraria", asset: "USDf", amountAtoms: "646800" },
  ],
} as const;

export const EVIDENCE_CATALOG: ReadonlyArray<CatalogEvidenceItem> = [
  {
    id: "sepolia-i20-positive",
    category: "sepolia",
    provenanceLabel: "Sepolia confirmada",
    title: "I20 · Liquidação atômica confirmada",
    demonstrated: "Oferta, proposta, duas autorizações de gasto e aceite entre dois papéis isolados.",
    executedWhere: `Sepolia (chain ID ${I20_SEPOLIA_EVIDENCE.chainId}) · Runtime Railway ${I20_SEPOLIA_EVIDENCE.candidate}`,
    proofSummary: `Cinco recibos canônicos e evento TradeSettled. Custo total de ${BigInt(I20_SEPOLIA_EVIDENCE.totalCostWei).toLocaleString("pt-BR")} wei.`,
    simulationBoundary: "Ativos fictícios em testnet. O cenário de reversão disponível neste corte foi executado em Anvil.",
    href: `${REPO_BASE}/docs/evidence/market-sepolia.md#rodada-positiva-i20-na-sepolia`,
    linkLabel: "Ver saldos e evidência completa",
    execution: I20_SEPOLIA_EVIDENCE,
  },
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

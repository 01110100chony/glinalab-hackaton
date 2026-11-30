# Design System · Institutional Precision (LapLlace)

## 1. Diagnóstico do redesign e escolha de abordagem

### Problemas resolvidos frente à primeira entrega
- **Primeira dobra em `1440×900`:** a repetição de cabeçalho, banner e quatro cards altos empurrava quantidade e botão primário para fora da dobra. A nova faixa horizontal integrada e o Split Ledger colocam formulário, CTA principal e veredito de compliance inteiramente visíveis acima de `900px`.
- **Carditis e homogeneidade:** caixas aninhadas e bordas uniformes foram substituídas por um único container operacional dividido por linha fina (`--border-hairline`) e lista plana para as quatro regras.
- **Linguagem de produto e divulgação progressiva:** códigos internos (`U10`, `S01`, `P11`, `G3`, `I10`), rótulos em inglês e `atoms` saíram da camada primária, permanecendo acessíveis no Drawer de Auditoria Técnica e em parâmetros expansíveis.
- **Identidade por página:** `Transferências`, `Políticas vigentes` e `Histórico operacional` possuem cabeçalhos, layouts e ações próprias, sem repetição de métricas.

### Comparação das 3 abordagens avaliadas
1. **Split Ledger Workspace *(escolhida)*:** rail enxuta (`248px`) por capacidade, barra superior fina (`50px`) com breadcrumb + seletor discreto **Aparência**, faixa horizontal de posição e superfície unificada dividida ao meio (*Nova transferência* × *Verificação de compliance*). Equilibra foco transacional imediato e feedback determinístico em tempo real.
2. **Focused Single-Column:** coluna única centrada para o formulário, ocultando as quatro regras atrás de abas ou painéis secundários — descartada por reduzir a compreensão imediata da elegibilidade.
3. **Dense Operational Desk:** painel multi-bloco com histórico, regras e logs sempre abertos — descartada por reproduzir estética de dashboard administrativo genérico.

## 2. Tokens, paleta e tipografia

- **Paleta padrão (`deep-ocean` · Institucional):** canvas `#0C1117`, rail `#0A0F14`, superfície `#131C25`, superfície elevada `#1B2733`, divisores `#1E2833` / `#263340`, controles `#60768B` (>= 3:1 WCAG 1.4.11), texto `#E9EEF4` / `#A6B3C0` / `#8897A6` (>= 4.5:1 WCAG 1.4.3), acento `#38C6B0` reservado para ações primárias e seleção ativa.
- **Variantes neutras:** `obsidian-mono` (grafite escuro) e `alabaster-mono` (claro neutro) acessíveis pelo popover discreto **Aparência** na barra superior.
- **Tipografia self-hosted (SIL OFL 1.1):** `Space Grotesk` (títulos), `IBM Plex Sans` (leitura e controles) e `IBM Plex Mono` (`tabular-nums` para saldos, quantidades, hashes e códigos técnicos), com avisos preservados em [`OFL-NOTICES.txt`](../../apps/web/src/app/fonts/OFL-NOTICES.txt) e decisão final de Q10 registrada com A1.

## 3. Preparação para os próximos módulos

- **Mercado secundário:** estrutura de rail pronta para o módulo **Operações → Mercado secundário**, preservando tipografia tabular para cotação, deságio, spread, penalidade e líquido sem gráficos ornamentais.
- **Análise de impacto e Governança:** rail sob **Governança** e bloco de evolução em [`ActivePolicyView.tsx`](../../apps/web/src/components/transfer/ActivePolicyView.tsx) preparam comparação ativa vs. candidata (diferenciando impacto material de renovação de consentimento) e fluxo separado proposta → revisão → ativação.

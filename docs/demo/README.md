# LapLlace · Experiência Web de Transferência Permissionada

Esta documentação acompanha a interface **Institutional Precision** do LapLlace (Desafio 09 · Hacklab Glina 2026) na worktree `lapllace-a4` (`feat/frontend-core`, sincronizada sobre `555d34e`).

## Escopo e integridade dos dados

- **Ativos fictícios:** `EURf` e `USDf` com 6 casas decimais (`10^-6` atoms), sem valor monetário ou lastro real.
- **Modo local de demonstração:** em desenvolvimento ou com `LAPLACE_TEST_FIXTURES=1`, a interface utiliza a camada substituível [`transferFixtures.ts`](../../apps/web/src/components/integration/transferFixtures.ts) com aritmética inteira `BigInt`. Em build de produção sem essa flag, a página exibe o estado de preparação de rede sem fallback silencioso para simulação.
- **Proveniência honesta:** nenhum `txHash`, bloco de execução, `configHash` ou link de explorador é fabricado na simulação (`txHash: null`, `explorerUrl: null`).
- **Privacidade anônima:** nenhum cookie é criado no carregamento inicial; preferências visuais ficam em `localStorage` (`lapllace-theme`).

## Arquitetura de navegação e divulgação progressiva

- **Operações → Transferências:** posição integrada horizontal no topo + composição unificada em duas regiões (*Nova transferência* à esquerda e *Verificação de compliance* à direita), com ação principal e veredito das quatro regras integralmente operáveis na primeira dobra em `1440×900`.
- **Operações → Histórico:** ledger operacional dedicado com filtros (*Todos*, *Envios*, *Consultas*), estado vazio orientando a primeira transferência e acesso por linha ao drawer de evidências.
- **Governança → Políticas vigentes:** workspace próprio com parâmetros ativos, matriz direcional 4×4 acessível, parâmetros técnicos recolhíveis e separação clara entre compliance no ativo, penalidade comercial e allowance.
- **Camada técnica (Evidence Drawer):** concentração de `atoms`, `epochs`, `failureMask`, `availableAt`, `maxIncomingAtoms`, `configHash`, proveniência e payload JSON canônico com cópia direta.

## Verificação local

```powershell
npm run lint
npm run typecheck
npm run build
npm run test:unit
npm run test:api
npm run test:e2e
npm run test:a11y
```

## Evidências visuais antes e depois

- **Antes (`1440×900`):** [before-u10-1440.png](screenshots/before-u10-1440.png)
- **Depois — Primeira dobra (`1440×900`):** [after-transfer-1440-fold.png](screenshots/after-transfer-1440-fold.png)
- **Depois — Bloqueio de concentração e correção:** [after-transfer-blocked-1440.png](screenshots/after-transfer-blocked-1440.png)
- **Depois — Drawer técnico de evidências:** [after-evidence-drawer-1440.png](screenshots/after-evidence-drawer-1440.png)
- **Depois — Políticas vigentes (matriz 4×4):** [after-policies-1440.png](screenshots/after-policies-1440.png)
- **Depois — Histórico vazio orientando início:** [after-history-empty-1440.png](screenshots/after-history-empty-1440.png)
- **Depois — Histórico operacional populado:** [after-history-1440.png](screenshots/after-history-1440.png)
- **Temas neutros:** [after-obsidian-1440.png](screenshots/after-obsidian-1440.png) · [after-alabaster-1440.png](screenshots/after-alabaster-1440.png)
- **Responsivo (`768×1024` e `390×844`):** [after-tablet-768.png](screenshots/after-tablet-768.png) · [after-mobile-390.png](screenshots/after-mobile-390.png)

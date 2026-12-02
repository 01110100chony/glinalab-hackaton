# LapLlace · Experiência Web (Editorial Financeiro · Grafite & Jade)

Registro visual da entrega original de `feat/frontend-core` (worktree `lapllace-a4`, reconciliada com `main` `fdca3c0`). Para o fluxo público atual, use o [roteiro de 175 segundos](submissao-d09.md), o [registro da prévia](../evidence/preview-07-12.md) e as [capturas XML do Railway](../evidence/consultant-xml-railway.md#percursos-públicos).

## Direção visual, iconografia e movimento

- **Identidade:** *Editorial Financeiro — Grafite & Jade* (`#070D0B`, `#050A09`, `#0D1714`, `#14231E`, `#0F1A17`, `#F2F4EE`, `#C5E8D5`, `#B8DEF2`, `#EBD29D`, `#FFB5A8`), com os temas alternativos `Obsidian` e `Alabaster` validados em contraste AA.
- **Navegação com ícones (`AppShell` + `sectionIcons.ts`):** família unificada 24×24 estilo Lucide sem novas dependências (`Apresentação`, `Transferir`, `Mercado`, `Atividade`, `Políticas`, `Lastro`, `Economia`, `Evidências` e `Modo Inteligente`), indicador ativo estrutural além de cor, suporte a telas largas (`>= 1600px`) e zero overflow em `320px`, `390px`, `1440px` e `1680px`.
- **Landing interativa em blocos 3D como página inicial (`/` · `StrataVoxelField.tsx` + `EditorialOpening.tsx` + `D09ChecklistPanel.tsx`):** tela única `100dvh` inspirada em *Strata* com terreno arquitetônico de colunas em perspectiva 3D em Canvas 2D sem novas dependências, inclinação reativa ao cursor, elevação no hover, ondas ao clicar nos blocos, cápsula superior flutuante com link para o GitHub (`https://github.com/01110100chony/glinalab-hackaton`), aba infográfica interativa **Checklist D09** (12 competências em 4 pilares com origem de prova e atalhos diretos para cada módulo), seletor de aparência, menu rápido para todas as seções, adaptação automática aos 3 temas (`Grafite & Jade`, `Obsidian` e `Alabaster`) e quadro estático em `prefers-reduced-motion: reduce`. *(Nota de integração para A1/A5: como `/` agora abre na landing mantendo `0` chamadas HTTP e `0` cookies, `tests/public/lazy-allocation.test.ts` precisa entrar em `/?view=transfer` ou clicar em `opening-enter-btn` antes de acionar `"Consultar regras"`.)*
- **Cursores construtores (`LapLaceAssembly` + `assemblyPresets.ts` + `SectionAssemblyStage`):** mantidos exclusivamente na **Apresentação** (`intro`) e em **Transferir** (`transfer`) com 2–3 cursores em desktop (1–2 em mobile), ocultação real de blocos não construídos (`opacity: 0`, CLS = 0) e geração progressiva via `clip-path` + cursor de texto em todas as caixas principais (cabeçalho, saldos, formulário, veredito de regras e stepper), teto automático `<= 1800ms`, execução 1× por sessão (`sessionStorage`), replay voluntário via `"Rever montagem"` sem chamadas HTTP nem cookies, interrupção imediata ao interagir e estado final imediato em `prefers-reduced-motion: reduce`. As demais abas usam transição limpa de painel (`.panel-enter`).
- **Tipografia e dependências (Q10 / A4-I10):** pilhas de sistema (`system-ui`, `Georgia` no destaque editorial e `ui-monospace` em números tabulares e hashes), sem arquivos `.woff2` no bundle de runtime e sem alterações no `package.json`.

## Módulos P0, P1 e Evolução v2 entregues

1. **Transferências (`PublicTransfer` · `TransferWorkbench` · `ExecutionInspectorDrawer`):** leitura pública sem lease nem cookies via `GET /api/public/transfer`, regras `"A verificar"` antes da consulta ou após edições locais, identidade completa do destinatário preservada em `320px`, remoção de repetição da quantia no cabeçalho público, **Decision Inspector & Live Execution Monitor** sobre `@lapllace/contracts-api/execution-evidence` (`projectTransferEvidence` + `projectTransactionEvidence`) e atualização deduplicada em `Atividade`.
2. **Mercado secundário (`MarketWorkspace` · `SettlementVisualizer` · `MarketGateway`):** admissão por papel (`Escolha como participar`), paginação completa de `GET /api/offers`, **Settlement Visualizer** em 3 parcelas atômicas (modo ao vivo via `projectSettlementEvidence` ligado ao evento `TradeSettled` e modo referência histórica Sepolia `I20_SEPOLIA_EVIDENCE` candidato `1a94ade` claramente separado quando o livro está indisponível).
3. **Policy Studio Manual / Inteligente (`PolicyStudio` + `policyIntentClient.ts`):** alternador **Manual / Inteligente** sobre o mesmo formulário editável v1; modo Inteligente integrado ao contrato `POST /api/policy-intent` (`analyze`, `review`, `compare`, `history`), credencial Bearer estritamente em memória, aviso de edição manual pós-análise, revisão humana explícita obrigatória antes da comparação, histórico sanitizado da sessão e tratamento de `401/403/404/409/429/503` mantendo o modo Manual sempre operável.
4. **Reserve Monitor (`Lastro`):** destaque para quantidade emitida, custódia atestada e margem disponível com fórmula/unidade explícitas (`PILOT`), origem do cenário sempre visível e separação clara entre `PILOT` e `EURf`/`USDf`.
5. **Economics Lab (`Economia`) & Evidence Center (`Evidências`):** síntese direta em português (*"Comprador economiza…"*, *"Vendedor recebe … a mais / a menos"*), separação explícita entre carência regulatória e penalidade comercial, e 6 níveis de proveniência na central de evidências (incluindo rodada positiva Sepolia `1a94ade`).

## Validação humana (Q21 · 8–9 minutos)

1. Abrir a abertura editorial (`/?view=intro`) ou entrar em `/` e identificar em segundos os pilares **Negociar · Governar · Verificar**.
2. Em **Transferir**, alterar destinatário/valor e consultar as regras; comparar operação permitida e bloqueada (identificando motivo prático e solução sem jargão técnico).
3. Em **Mercado**, inspecionar oferta e decomposição de preço (bruto, spread, penalidade comercial, líquido vendedor, total comprador).
4. Em **Políticas** (`Policy Studio`), simular redução de teto de `25%` para `10%` e distinguir proposta bloqueada (`30 EURf`) da elegível que exige novo consentimento (`5 EURf`).
5. Em **Lastro** e **Evidências**, diferenciar pausa administrativa de cobertura insuficiente e localizar uma prova verificável na Sepolia vs um cenário em simulação local.

## Roteiro de pitch (<= 175 segundos · F11)

1. **0:00–0:20 · Problema:** regras regulatórias dispersas causam bloqueios opacos fora do ativo e incerteza operacional.
2. **0:20–0:45 · Transferência:** mostrar pré-verificação em **Transferir** com resultado dominante, concentração por grupo e explicação acionável sem exigir conhecimento de EVM.
3. **0:45–1:15 · Mercado e Economia:** apresentar livro secundário permissionado em **Mercado** com liquidação atômica sem custódia prévia e decomposição exata no **Economics Lab** (incluindo ponto em que deixa de compensar).
4. **1:15–1:45 · Governança (Policy Studio):** simular mudança de `25%` para `10%`, destacando proposta afetada por concentração vs proposta que permanece elegível exigindo novo consentimento.
5. **1:45–2:15 · Lastro (Reserve Monitor):** mostrar supervisão de cobertura do ativo piloto (`PILOT`), distinguindo recusa automática por falta de cobertura de pausa administrativa.
6. **2:15–2:55 · Evidências e fechamento:** abrir **Evidências** separando recibos confirmados na Sepolia (`11155111`), provas em Anvil (`31337`), candidato público no Railway (`10816ab`) e simulações consultivas locais.

## Evidência visual (`docs/demo/screenshots/`)

- Operação & Shell desktop/mobile: [`transfer-rail-1440.png`](screenshots/transfer-rail-1440.png), [`transfer-allowed-1366.png`](screenshots/transfer-allowed-1366.png), [`sprint-mobile-390.png`](screenshots/sprint-mobile-390.png), [`sprint-mobile-320.png`](screenshots/sprint-mobile-320.png)
- Abertura & Swarm construtivo: [`editorial-opening-swarm-1440.png`](screenshots/editorial-opening-swarm-1440.png), [`editorial-opening-swarm-mid-1440.png`](screenshots/editorial-opening-swarm-mid-1440.png), [`editorial-opening-settled-1440.png`](screenshots/editorial-opening-settled-1440.png), [`transfer-swarm-1440.png`](screenshots/transfer-swarm-1440.png), [`swarm-demo.webm`](screenshots/swarm-demo.webm)
- Mercado (admissão G2 e livro): [`market-admission-1440.png`](screenshots/market-admission-1440.png), [`market-g2-1440.png`](screenshots/market-g2-1440.png), [`market-u11-1440.png`](screenshots/market-u11-1440.png)
- P1 (Governança, Lastro, Economia, Evidências): [`policy-studio-g3-1440.png`](screenshots/policy-studio-g3-1440.png), [`reserve-monitor-1440.png`](screenshots/reserve-monitor-1440.png), [`economics-lab-1440.png`](screenshots/economics-lab-1440.png), [`evidence-center-1440.png`](screenshots/evidence-center-1440.png)
- Fluxo Sepolia & U10 anteriores: [`i10-public-allowed-1366.png`](screenshots/i10-public-allowed-1366.png), [`i10-public-blocked-1440.png`](screenshots/i10-public-blocked-1440.png), [`i10-public-evidence-1440.png`](screenshots/i10-public-evidence-1440.png), [`transfer-blocked-1440.png`](screenshots/transfer-blocked-1440.png), [`transfer-evidence-1440.png`](screenshots/transfer-evidence-1440.png), [`activity-1440.png`](screenshots/activity-1440.png), [`transfer-alabaster-1440.png`](screenshots/transfer-alabaster-1440.png)

## Verificação local

```powershell
node ./node_modules/typescript/bin/tsc --project tsconfig.json --noEmit
npm run lint
npm run build
node --test tests/unit/i10-transfer-read.test.ts tests/unit/contracts-api.test.ts tests/unit/policy-hash.test.ts tests/unit/economics-simulation.test.ts
npx playwright test --project api --workers=1
npx playwright test --project e2e --workers=1
npx playwright test --project a11y --workers=1
$env:LAPLACE_TEST_PUBLIC_VISIT="1"; npx playwright test --project public --workers=1
```

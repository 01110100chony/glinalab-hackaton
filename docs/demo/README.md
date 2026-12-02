# LapLlace · Experiência Web (Editorial Financeiro · Grafite & Jade)

Documentação operacional, visual e de demonstração do frontend do LapLlace (Desafio 09 · Hacklab Glina 2026) na branch `feat/frontend-core` (worktree `lapllace-a4`, reconciliada com `main` `f3cd0e3` em `0457603`).

## Direção visual e arquitetura

- **Identidade:** *Editorial Financeiro — Grafite & Jade* (`#070C0A`, `#050908`, `#0E1612`, `#15211B`, `#F1F1E9`, `#A6B3A9`, `#C5E8D5`, `#13251A`, `#FFB0A3`, `#E7CE9D`), com os temas alternativos `Obsidian` e `Alabaster`.
- **Arquitetura de informação agrupada (`AppShell`):** rail lateral institucional em desktop (`Operações`: `Transferir`, `Mercado`, `Atividade`; `Governança`: `Políticas`, `Lastro`; `Análise e evidências`: `Economia`, `Evidências`) e navegação responsiva agrupada abaixo de `68rem` com zero overflow em `390px` e `320px`.
- **Tipografia e dependências (Q10 / A4-I10):** pilhas de sistema (`system-ui`, `Georgia` no destaque editorial e `ui-monospace` em números tabulares e hashes), sem arquivos `.woff2` no bundle de runtime e sem novas dependências no `package.json`.

## Módulos P0 e P1 entregues

1. **Transferências (`PublicTransfer` · `TransferWorkbench`):** leitura pública sem lease nem cookies via `GET /api/public/transfer`, admissão explícita (`GET`/`POST /api/demo-sessions`), descarte da leitura pública após admissão, `POST /api/preflight`, envio por confirmação explícita (`POST /api/demo-actions`), leitura de tentativa e recibo com `X-Lapllace-Action-Scope: transfer`, retomada explícita com `X-Lapllace-Intent: recover-action` estritamente em `CREATED`/404 sem hash da própria sessão e trilha de ciclo em 3 etapas (`LifecycleStepper`).
2. **Mercado secundário (`MarketWorkspace` + `MarketGateway`):** admissão anônima por papel (`GET`/`POST /api/market-sessions`, sem consumo ao abrir a página, cobrindo `409` papel ocupado, `429` quota, `403` desafio expirado, `503` indisponível e retomada de admissão ambígua preservando o cookie do desafio), paginação completa de `GET /api/offers` por `cursor`, filtros por estado, memória de preço em atoms inteiros (bruto, spread, penalidade comercial separada de carência, líquido do vendedor, total do comprador e receita fictícia da estrutura), leitura de tentativa/recibo com `X-Lapllace-Action-Scope: market` e retomada explícita com a mesma chave.
3. **Policy Studio (`Políticas`):** controles locais para teto por ativo, carência e matriz direcional 4×4 sem disparar rede ao arrastar controles; revisão prévia e consulta a `POST /api/policy-impact` separando `affectedOfferIds` de `reconsentOfferIds`, além de cenário local rotulado (`25% → 10%`, margem `40 → 10 EURf`, propostas `5 EURf` e `30 EURf`).
4. **Reserve Monitor (`Lastro`):** leitor canônico `GET /api/reserve-pilot` com distinção explícita do ativo piloto isolado (`PILOT`) frente a `EURf`/`USDf` de oferta fixa, gauge radial de cobertura, barras proporcionais, separação entre `manualPause` e `automaticGuard` (`MISSING`, `EXPIRED`, `INSUFFICIENT`, `CLEAR`) e cenários locais rotulados em `503`.
5. **Economics Lab (`Economia`) & Evidence Center (`Evidências`):** reutilização direta de `simulateEconomics` (`@lapllace/contracts-api/economics`), vetores canônicos comparando mercado secundário vs hipóteses fictícias de entrada primária/resgate e ponto de equilíbrio do vendedor; central de evidências com 5 níveis de proveniência, provas verificáveis na Sepolia (`11155111`), Anvil (`31337`), demo pública Railway (`10816ab`) e registros da sessão.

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

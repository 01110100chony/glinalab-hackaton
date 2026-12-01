# LapLlace · Experiência Web (Editorial Financeiro · Grafite & Jade)

Documentação operacional e visual do frontend do LapLlace (Desafio 09 · Hacklab Glina 2026) na branch `feat/frontend-core` (worktree `lapllace-a4`, sincronizada com `main` `5e8891f`).

## Direção visual e arquitetura

- **Identidade:** *Editorial Financeiro — Grafite & Jade* (`#0C100E`, `#141A16`, `#1B231E`, `#2C3730`, `#F1F1E9`, `#A6B3A9`, `#C5E8D5`, `#13251A`, `#FFB0A3`, `#E7CE9D`), preservando os temas `Obsidian` e `Alabaster` com tokens coerentes.
- **Tipografia (Q10 / A4-I10):** pilhas de sistema (`system-ui`, `Georgia` apenas no destaque editorial da abertura e `ui-monospace` para hashes/atoms). Todas as importações de WOFF2 foram removidas de `apps/web/src/app/layout.tsx` (os arquivos físicos em `apps/web/src/app/fonts/` permanecem para coordenação de remoção com A1/A5).
- **Dependências novas:** nenhuma (`0` pacotes adicionados ao `package.json` / `package-lock.json`). Toda a composição, diálogos nativos (`<dialog>`), expansões (`<details>`) e a coreografia `LapLaceAssembly` (Canvas 2D + WAAPI) foram implementadas sem bibliotecas externas.

## Caminhos integrados

1. **Fluxo real Sepolia (`PublicTransfer` · I10):** entrada padrão em `/` (e `/?surface=public` quando `LAPLACE_TEST_FIXTURES=1`). Mantém leitura pública via `GET /api/public/transfer` sem lease nem cookies, admissão explícita (`GET` + `POST /api/demo-sessions` com `X-Lapllace-Intent: start-transaction`), descarte da leitura pública após reserva, `POST /api/preflight`, rejeição explícita de `source: "synthetic"`, confirmação separada via `POST /api/demo-actions` com `Idempotency-Key` persistida em `sessionStorage`, reconciliação de `UNKNOWN` (com e sem `txHash`, preservando chave após refresh e em `404` isolado) e confirmação somente por `receipt` terminal.
2. **Simulação local (`TransferWorkbench` · U10):** ativa em `/` quando `LAPLACE_TEST_FIXTURES=1` e `LAPLACE_G1_MODE=offline`, compartilhando `AppShell`, `EditorialOpening`, `LapLaceAssembly`, `RuleVerdict`, `ConcentrationIndicator`, `EvidenceDrawer`, `ConfirmTransferDialog`, `SessionActivityTable` e `ActivePolicyView`.
3. **Mercado secundário (`MarketWorkspace` · U11):** disponível na navegação (`Mercado`) e em `/mercado`. Consome `GET /api/offers` com paginação completa por `nextCursor` (verificando mesmo `snapshot.blockNumber`/`blockHash` e deduplicando ofertas, propostas e eventos `blockNumber:logIndex`), exibe decomposição econômica a partir de `proposal.data.terms`, separa `allowance` ERC-20 de elegibilidade cadastral e ausência de escrow, e apresenta estado honesto de indisponibilidade quando `/api/offers` retorna `503`/`401`.
4. **Abertura editorial e `LapLaceAssembly`:** acessível via marca `LapLlace`, botão `Apresentação` ou `/?view=intro`, além da construção hierárquica na tela de operação (`Transferir.`, replay via `Rever montagem`). Usa até 6 cursores no desktop (`Estrutura`, `Tipografia`, `Interface`, `Composição`, `Precisão`, `Evidência`) e 3 no mobile com física de molas de 2ª ordem: desenho diagonal de containers (`frame`) com guias CAD tracejadas, alças de vértice e chips `W × H`, digitação linha a linha com cursor I-Beam e máscara `polygon` em textos (`text`) e preenchimento progressivo em elementos folha (`leaf`). Executa no máximo uma vez por sessão (`sessionStorage`), suporta `Pular · Esc`, `Escape`, `prefers-reduced-motion` (inclusive mudança em tempo real), `visibilitychange`, `ResizeObserver`, `IntersectionObserver`, limpeza integral em React Strict Mode e zero efeitos colaterais de API/sessão.

## Evidência visual (`docs/demo/screenshots/`)

- Abertura / Swarm: [`editorial-opening-swarm-1440.png`](screenshots/editorial-opening-swarm-1440.png), [`editorial-opening-swarm-mid-1440.png`](screenshots/editorial-opening-swarm-mid-1440.png), [`editorial-opening-settled-1440.png`](screenshots/editorial-opening-settled-1440.png), [`transfer-swarm-1440.png`](screenshots/transfer-swarm-1440.png), [`swarm-demo.webm`](screenshots/swarm-demo.webm)
- Fluxo real I10 (transporte HTTP interceptado): [`i10-public-allowed-1366.png`](screenshots/i10-public-allowed-1366.png), [`i10-public-blocked-1440.png`](screenshots/i10-public-blocked-1440.png), [`i10-public-evidence-1440.png`](screenshots/i10-public-evidence-1440.png)
- Simulação local U10: [`transfer-allowed-1366.png`](screenshots/transfer-allowed-1366.png), [`transfer-blocked-1440.png`](screenshots/transfer-blocked-1440.png), [`transfer-evidence-1440.png`](screenshots/transfer-evidence-1440.png), [`activity-1440.png`](screenshots/activity-1440.png), [`rules-1440.png`](screenshots/rules-1440.png), [`transfer-alabaster-1440.png`](screenshots/transfer-alabaster-1440.png)
- Mercado U11 (transporte HTTP interceptado): [`market-u11-1440.png`](screenshots/market-u11-1440.png)
- Responsivo estreito: [`transfer-mobile-390.png`](screenshots/transfer-mobile-390.png), [`transfer-mobile-320.png`](screenshots/transfer-mobile-320.png)

## Verificação local

```powershell
npm run typecheck
npm run lint
npm run build
npm run test:unit
npm run test:api
npm run test:e2e
npm run test:a11y
$env:LAPLACE_TEST_PUBLIC_VISIT="1"; npx playwright test --project public
```

# LapLlace · Demo U10 (Transferência Permissionada Anônima)

Esta documentação descreve a jornada **U10** do LapLlace (Desafio 09 · Hacklab Glina 2026) na worktree `lapllace-a4` (`feat/frontend-core`).

## Escopo e honestidade do modo atual

- **Ativos fictícios:** `EURf` e `USDf` com 6 casas decimais (`10^-6` atoms), sem valor monetário, lastro ou cotação real.
- **Modo de dados em U10:** `development-fixture` (`origin: "fixture"`), servido pela camada substituível [`transferFixtures.ts`](../../apps/web/src/components/integration/transferFixtures.ts) com base em `fixtures/policy-v1.json`, `fixtures/demo-transfer.json` e `fixtures/policy_comparison_cases.json`.
- **Sem hashes inventados:** nenhum `txHash`, número de bloco de execução ou link de explorador Sepolia é fabricado no modo fixture (`txHash: null`, `explorerUrl: null`). A conexão com os endpoints reais (`/api/demo-sessions`, `/api/preflight`, `/api/demo-actions`, `/api/transactions/:hash`) pertence a **I10** após **S02/B10/B11**.
- **Sem cookies iniciais:** a entrada anônima em `/` não grava cookies; a preferência visual do seletor de temas fica apenas em `localStorage` (`lapllace-theme`).

## Roteiro rápido de avaliação

1. **Entrada imediata:** abrir `/` em aba anônima. O participante fictício **Ana (`P-0147`, Grupo `G-01`, Jurisdição `A`)** inicia com `150,000000 EURf` e `320,000000 USDf`, sem login nem carteira externa.
2. **Transferência permitida:** o cenário inicial (`30 EURf` → `Bruno · P-0286 · Jurisdição B`) passa pelas quatro regras e exibe a projeção de concentração (`15,00% → 18,00%`, abaixo do teto `25,00%`). Clique em **Revisar e transferir** e confirme no diálogo nativo para observar a atualização de saldo (`120,000000 EURf`) e o registro no histórico.
3. **Bloqueios acionáveis (1 clique cada):**
   - **Não aprovado (`Carla · P-0312`):** falha por `PARTY_NOT_APPROVED`.
   - **Jurisdição C (`Diego · P-0409`):** falha por `JURISDICTION_BLOCKED` na matriz `pairsMask=1632`.
   - **Concentração (`Érica · P-0518`):** soma `230,000000 EURf` em 2 carteiras (`180 + 50`); enviar `30 EURf` ultrapassa `25,00%` (`CONCENTRATION_LIMIT`) e oferece botão corretivo automático para o máximo adicional de `20,000000 EURf` (atingindo exatamente `25,00%`).
4. **Condições de borda (harness de fixture):** no acordeão *Simulador de borda e falhas de rede*, é possível testar `LOCKUP_ACTIVE` (carência de 7 dias), `APPROVAL_EXPIRED`, `POLICY_CHANGED` (proteção `A→B→A`), `TX_STATUS_UNKNOWN` + **Reconciliar estado**, `MINED_REVERT` (sem alterar saldos) e `RPC_UNAVAILABLE`.
5. **Regras vigentes e evidências:** a aba **Regras vigentes** mostra a matriz 4×4 decodificada de `pairsMask=1632`, e o **Evidence Drawer** expõe `failureMask`, bits ativos, proveniência e payload JSON canônico `DemoAction`.
6. **Seletor de temas:** alterne entre **Deep Ocean** (padrão azul-marinho/teal), **Obsidian** (preto e grafite monocromático) e **Alabaster** (branco e cinza claro neutro).

## Verificação local

Para abrir a bancada de fixtures localmente, defina `LAPLACE_TEST_FIXTURES=1` e execute `npm run dev` com o modo G1 offline. A configuração do Playwright habilita `LAPLACE_TEST_FIXTURES=1` no servidor isolado dos testes. A entrada normal abre em consulta pública e aguarda intenção explícita para reservar uma instância.

```powershell
npm run lint
npm run typecheck
npm run build
npm run test:e2e
npm run test:a11y
```

## Evidências visuais (screenshots reais)

- [u10-deep-ocean-allowed.png](screenshots/u10-deep-ocean-allowed.png) — Deep Ocean com transferência permitida e Policy Inspector
- [u10-deep-ocean-blocked.png](screenshots/u10-deep-ocean-blocked.png) — Bloqueio de concentração (>25%) com explicação acionável no Policy Inspector
- [u10-deep-ocean-blocked-evidence.png](screenshots/u10-deep-ocean-blocked-evidence.png) — Bloqueio de concentração com Evidence Drawer aberto
- [u10-obsidian-mono.png](screenshots/u10-obsidian-mono.png) — Tema monocromático escuro (Obsidian)
- [u10-alabaster-mono.png](screenshots/u10-alabaster-mono.png) — Tema monocromático claro (Alabaster)
- [u10-policy-rules.png](screenshots/u10-policy-rules.png) — Regras vigentes e matriz 4×4 de jurisdições
- [u10-mobile-390.png](screenshots/u10-mobile-390.png) — Layout responsivo em viewport móvel (390×844)

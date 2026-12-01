# LapLlace · Design System & Mapa de Componentes (Grafite & Jade)

## 1. Tokens semânticos (`apps/web/src/app/tokens.css`)

| Papel | Grafite & Jade (`deep-ocean`) | Obsidian (`obsidian-mono`) | Alabaster (`alabaster-mono`) |
| --- | --- | --- | --- |
| Canvas | `#0C100E` | `#0A0A0C` | `#F5F5F1` |
| Superfície | `#141A16` | `#131316` | `#FFFFFF` |
| Superfície elevada | `#1B231E` | `#1C1C21` | `#F8F8F5` |
| Painel recuado (veredito) | `#101612` | `#0F0F12` | `#F1F2EE` |
| Borda sutil | `#2C3730` | `#2A2A32` | `#D4D8D0` |
| Texto primário | `#F1F1E9` | `#F4F4F5` | `#131B16` |
| Texto secundário | `#A6B3A9` | `#B4B4BE` | `#3E4A42` |
| Marca / CTA primário | `#C5E8D5` / ink `#13251A` | `#F4F4F5` / ink `#0A0A0C` | `#13251A` / ink `#F4F7F5` |
| Bloqueio / Erro | `#FFB0A3` (bg `#2F1C18`) | `#FFB0A3` (bg `#2D1917`) | `#852219` (bg `#FDF0EE`) |
| Pendência / Aviso | `#E7CE9D` (bg `#2B2618`) | `#E7CE9D` (bg `#292316`) | `#694609` (bg `#FDF7E7`) |

- Pilhas de sistema (Q10): `--font-sans-stack`, `--font-serif-stack` (exclusiva para o itálico editorial *"Regras à vista."*), `--font-mono-stack` (exclusiva para hashes, atoms e payload técnico).
- Contraste WCAG 2.2 AA (`>= 4.5:1`) validado automaticamente em `tests/a11y/u10-transfer.test.ts` para os 3 temas + suporte `@media (forced-colors: active)`.
- Precisão financeira: `BigInt` + strings de atoms (`10^-6`), com `formatAtomsParts` exibindo forma compacta sem perda de precisão (`150,00` quando os dígitos finais são zero; `20,000001` sempre exato) e valor completo de 6 decimais na revisão e na evidência.

## 2. Mapa de componentes (`apps/web/src/components/`)

| Componente | Responsabilidade |
| --- | --- |
| `shell/AppShell.tsx` | Cabeçalho editorial compacto (`LapLlace`, navegação `Transferir`, `Mercado`, `Atividade`, `Regras`, indicador honesto de ambiente, `ThemeSwitcher`), landmark `<main id="conteudo-principal">` e rodapé discreto. |
| `shell/ThemeSwitcher.tsx` | Popover acessível de troca de tema sem cookies (`localStorage`), troca atômica sem transição piscante (`[data-theme-switching]`). |
| `assembly/LapLaceAssembly.tsx` | Motor isolado de construção hierárquica (Canvas 2D + física de molas de 2ª ordem, DPR `<= 1.5`, 6 cursores desktop / 3 mobile, desenho de `frame` pai antes dos filhos com réguas CAD, guias tracejadas, alças e chip `W × H`, cursor I-Beam digitando linha a linha com `polygon` para `text` e preenchimento para `leaf`, HUD compacto `Montando · built/total`, medição única em lote em `data-build-layer`, `onceKey`, `replay()`/`skip()`, `Escape`, `prefers-reduced-motion`, limpeza de `data-swarm-hide` e `clip-path`). Zero chamadas de API ou alteração de estado de negócio. |
| `assembly/EditorialOpening.tsx` | Abertura editorial inspirada em Fynora + campo pontilhado Enrolment em região única, título `Ativos em movimento. Regras à vista.`, cartão demonstrativo `30,00 EURf` (`Ana → Bruno`) e CTA `Explorar demonstração ↗` sempre clicável. |
| `transfer/ConcentrationIndicator.tsx` | Indicador de concentração por grupo com marca de base, barra projetada, linha de teto e escala declarada dinâmica (`>= 30%`, sem cortar projeções nem exibir barra verde em estado desconhecido). |
| `transfer/RuleVerdict.tsx` | Coluna direita unificada para todos os estados (`idle`, `checking`, `allowed`, `blocked`, `stale`, `unavailable`, `pending`, `confirmed`, `reverted`), ação corretiva inline antes de detalhes técnicos e `<details>Ver as quatro regras</details>`. |
| `transfer/ConfirmTransferDialog.tsx` | Diálogo nativo `<dialog>` (`showModal()`) de revisão explícita com valor exato em 6 decimais, contexto de política/rede, `Voltar` com foco inicial e retorno determinístico de foco ao fechar. |
| `transfer/EvidenceDrawer.tsx` | Sheet lateral contextual (`<dialog>`) com resumo legível primeiro, título fiel à fonte (consulta vs recibo vs simulação), detalhes técnicos expansíveis, cópia de JSON e link de explorador apenas para `txHash` real validado. |
| `transfer/TransferForm.tsx` | Compositor 55% da simulação local com valor protagonista (`48–64px`), seletor `EURf`/`USDf`, destinatário com monograma, CTA primário único e simulador de condições de borda recolhido. |
| `transfer/TransferWorkbench.tsx` | Fluxo completo de simulação local (`LAPLACE_TEST_FIXTURES=1`), onde o botão corretivo altera apenas o campo e invalida o veredito (sem envio automático). |
| `integration/publicTransferClient.ts` | Validadores puros e unitariamente testados de `/api/public/transfer`, `/api/demo-sessions` (rejeitando `synthetic`), `/api/preflight`, `/api/demo-actions` e `/api/transactions/:hash`. |
| `integration/PublicTransfer.tsx` | Fluxo real I10 na Sepolia com a mesma linguagem visual Grafite & Jade, leitura sem lease nem cookies, admissão serializada via `navigator.locks`, quantidade fixa de demonstração (`30 EURf/USDf`), journal em `sessionStorage` e reconciliação de `UNKNOWN`. |
| `transfer/SessionActivityTable.tsx` | Registro tabular responsivo (container query) distinguindo `Consulta` e `Envio`, filtros e estado vazio compacto (`Nenhuma transferência ainda.`). |
| `transfer/ActivePolicyView.tsx` | Política vigente com métricas editoriais (`25%`, `7 dias`, `A ↔ B`), matriz direcional `4×4` legível, separação conceitual (carência vs taxa comercial vs allowance) e parâmetros técnicos em `<details>`. |
| `market/MarketGateway.ts` & `market/MarketWorkspace.tsx` | Cliente e interface do mercado secundário U11 (`/mercado` e aba `Mercado`), com paginação `nextCursor` no mesmo snapshot, decomposição econômica dos `terms` do servidor, revisão explícita e indisponibilidade honesta em `503`/`401`. |

## 3. Medição de bundle e animação

- **Pacotes adicionados:** `0` (sem Tailwind, Radix, Motion, GSAP ou Three.js).
- **`LapLaceAssembly`:** 1 única leitura em lote de `getBoundingClientRect()` e `Range.getClientRects()` no início de cada execução, zero leitura de layout nem `setState` por frame no loop `requestAnimationFrame` (atualizações do HUD limitadas a ~65 ms), DPR limitado a `1.5`, encerramento completo do RAF e restauração do DOM ao concluir a construção ou em `Escape`, clique operacional, saída da aba, redimensionamento ou desmontagem.

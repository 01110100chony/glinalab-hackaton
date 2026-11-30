# Design System & Exploração Visual · U10

## 1. Comparação das direções visuais e escolha principal

| Critério | Direção A · Deep Ocean | Direção B · Institutional Atlas | Direção C · Signal Intelligence |
|---|---|---|---|
| Identidade e memorabilidade | Alta: azul-marinho profundo com acento teal/esmeralda transmite custódia institucional contemporânea | Boa, porém mais próxima de portais bancários tradicionais claros | Forte para telemetria/SOC, mas tende a soar excessivamente "terminal técnico" para banca não técnica |
| Legibilidade e contraste | Excelente em superfícies escalonadas (`#071018` → `#0D1B27` → `#132636`) com texto `#EDF5F9` | Excelente em ambientes muito iluminados | Risco de fadiga se o ciano saturado dominar superfícies |
| Capacidade para estados complexos | Separa com precisão neutros frios (superfície) dos sinais verde/âmbar/vermelho | Boa separação semântica, menos destaque de profundidade | Verde e ciano competem visualmente com o acento principal |
| Adequação ao LapLlace | **Escolhida como direção padrão**, alinhada à preferência do proprietário e às referências institucionais (Fireblocks, Linear, Stripe) | Incorporada conceitualmente na variante clara neutra | Elemento de precisão tabular aproveitado na tipografia monoespaçada |

### Temas disponibilizados no seletor (`ThemeSwitcher`)

1. **Deep Ocean (`deep-ocean`, padrão):** identidade autoral do LapLlace em azul-marinho profundo (`#071018` / `#0D1B27`), teal (`#2DD4BF`) e verde esmeralda para elegibilidade.
2. **Obsidian (`obsidian-mono`):** variante monocromática escura em preto e grafite neutro (`#09090B` / `#111114` / `#F4F4F5`), preservando sinalização semântica contida apenas nos indicadores de regra/erro.
3. **Alabaster (`alabaster-mono`):** variante monocromática clara em branco e cinza arquitetural (`#F3F4F6` / `#FFFFFF` / `#141418`), adequada a apresentações em projetor ou preferência por fundo claro.

## 2. Arquitetura de tokens, tipografia e acessibilidade

- **Tokens semânticos em camadas CSS (`@layer reset, tokens, base, components, utilities`):** definidos em [`tokens.css`](../../apps/web/src/app/tokens.css) e [`globals.css`](../../apps/web/src/app/globals.css) sem reset universal (`*`) e com sincronização automática de `<meta name="color-scheme">` e `color-scheme` nativo do navegador.
- **Fontes self-hosted (SIL OFL 1.1):** `Space Grotesk` (títulos), `IBM Plex Sans` (interface e leitura) e `IBM Plex Mono` (valores monetários tabulares, `atoms`, `configHash`, códigos de erro), carregadas via `next/font/local` sem chamadas externas em runtime. Licenças registradas em [`OFL-NOTICES.txt`](../../apps/web/src/app/fonts/OFL-NOTICES.txt).
- **Aritmética inteira na interface:** conversões de 6 casas decimais e projeções de concentração em [`atoms.ts`](../../apps/web/src/components/integration/atoms.ts) utilizam exclusivamente `BigInt` e strings decimais canônicas (`UIntDec`).
- **Acessibilidade (WCAG 2.2 AA):**
  - Nunca depende apenas de cor: todo status combina ícone, texto explícito e borda de alto contraste (>= 3:1).
  - Diálogos de confirmação e evidências usam `<dialog>` nativo com `.showModal()`, `closedby="any"` + fallback por ponteiro, reset de `returnValue` e `overscroll-behavior: contain`.
  - Erros de entrada usam `aria-invalid` sincronizado pós-interação, `aria-describedby` dinâmico e regiões `aria-live` centralizadas (`polite` e `assertive`).
  - Suporte nativo a teclado, `:focus-visible`, `@media (prefers-reduced-motion)` e `@media (forced-colors: active)`.

## 3. Fronteira substituível de integração

- Contratos tipados definidos em [`transferGateway.ts`](../../apps/web/src/components/integration/transferGateway.ts) reutilizando `@lapllace/contracts-api` (`DemoAction`, `ApiError`, `TransactionState`, `EvidenceOrigin`, `PolicyConfigJson`, `RECIPIENT_ROLES`).
- Todos os dados sintéticos ficam isolados em [`transferFixtures.ts`](../../apps/web/src/components/integration/transferFixtures.ts), prontos para substituição pelo cliente HTTP real em **I10**.

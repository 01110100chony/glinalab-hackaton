# 05 · Plano de execução e integração multiagente

**Planejamento em 29/11/2026. Fuso: America/Sao_Paulo.** Prazo oficial do PDF recebido: **04/12/2026, 23h59**; meta interna: **04/12, 18h** [E01, 9.3 e Anexo II]. Não há repositório, código, credenciais, deploy ou equipe humana efetivamente inspecionados. Planejar como início do projeto; aproveitar trabalho existente somente depois de revisão do diff e dos testes.

## 1. Ordem das próximas horas

1. **0–45 min:** integrador lê 01/03/04, registra ADRs e abre repositório próprio. Define as quatro regras, agrupamento, unidades, estados, preço, erros, papéis e ownership. Copia `execucao/AGENTS.md` para a raiz, preservando instruções já existentes se houver.
2. **45–120 min:** scaffold, lockfiles, contratos de interface e fixtures; primeiro contrato compila; página pública vazia responde; spike de RPC/testnet e acesso ao host. Em paralelo, identificar o host dos créditos JEV e um deployment Azure, sem colocar chave no chat.
3. **2–4h:** contrato de regras e token; pré-checagem e envio de uma transferência via serviço; UI usa o mesmo schema. QA prepara casos positivos/negativos e sinais de evidência antes de o código ficar pronto.
4. **4–6h:** integrar um caminho ponta a ponta, revisar falhas, começar a máquina de oferta/proposta. A primeira entrega não precisa conter IA nem tela de políticas.

Uma rodada curta de divergência adicional só é útil se revelar um bloqueio novo. Este pacote já escolheu uma tese. Não gastar o primeiro dia reabrindo stack, nome, logo ou desafio sem evidência material.

## 2. Cinco frentes e nove agentes lógicos

Agentes são funções de trabalho; não são nove participantes inscritos. O edital permite de uma a quatro pessoas por equipe, cada pessoa em apenas uma composição definitiva [E01, 5.5/7.1]. As cinco contas informadas não autorizam compartilhar credenciais, contornar quota ou misturar identidades. Usar cada acesso conforme sua autorização; paralelismo real depende do ambiente e do integrador.

| Frente | Agentes e responsabilidade | Propriedade principal |
|---|---|---|
| Arquitetura / integração | **A1** fecha interfaces, ADRs, prioridades e integração diária | `docs/`, `packages/contracts-api/`, ABI gerada, manifestos/lockfiles e merges |
| Blockchain | **A2** cuida de Registry/PolicyEvaluator/PolicyLens e revisa; **A6** implementa token/agrupamento; **A7** implementa mercado/economia | A2: `contracts/src/policy/`, `registry/`, `lens/`; A6: `token/`; A7: `market/`; testes correspondentes separados |
| Serviços / IA | **A3** faz sessões, viem, idempotência, persistência e APIs; **A8** faz adapters/evals | A3: `apps/web/src/app/api/`, `packages/server/`; A8: `packages/decision/`, `evals/dev*` e runner; sem signer |
| Produto / UX | **A4** faz telas e texto, recruta amostra viável e prepara pitch | `apps/web/src/components/`, páginas sem API, estilos, `docs/demo/` |
| QA / DevOps | **A5** CI, deploy, licenças, E2E e disponibilidade; **A9** revisão independente, invariantes, auditoria de evidências e holdout | A5: `tests/e2e/`, `infra/`, `.github/`; A9: `contracts/test/invariant/`, `evals/holdout*`, relatório de revisão |

Nenhum dono e subagente editam o mesmo arquivo simultaneamente. Mudança em schema, ABI pública, lockfile ou parâmetros econômicos é um pequeno PR de interface antes de alterações em consumidores. O integrador pode resolver escolhas rotineiras autorizadas; não precisa parar o trabalho para pedir nova permissão a cada refatoração.

## 3. Estrutura mínima do repositório a criar

| Diretório | Conteúdo |
|---|---|
| `contracts/src/{registry,policy,token,market,lens}/` | contratos do núcleo e consulta |
| `contracts/test/{unit,invariant}/`, `contracts/script/` | testes, setup e deploy próprio |
| `apps/web/` | Next.js, páginas, route handlers Node |
| `packages/contracts-api/` | JSON schemas/OpenAPI, tipos e enums canônicos |
| `packages/chain/`, `packages/server/`, `packages/decision/` | ABI/viem, persistência/sessões, assistência sem autoridade |
| `fixtures/`, `evals/`, `tests/e2e/` | cenários de regra/preço, dados de modelo, experiência anônima |
| `docs/adr/`, `docs/evidence/`, `docs/demo/` | decisões, provas observadas e roteiro |
| `infra/`, `scripts/`, `.github/workflows/` | operação simples, checks e CI |

**Escolha operacional:** npm workspaces e `package-lock.json`, com uma versão de Node fixada no G0 após confirmar compatibilidade. Foundry usa `contracts/foundry.toml` e dependências pinadas. Next em Node persistente + SQLite em volume; não serverless com disco efêmero. Um monorepo, uma rede pública de teste, um deploy principal e poucos módulos. A proposta não exige Kubernetes, filas distribuídas ou um orquestrador de agentes.

### Comandos que S00 deve tornar reais

`npm ci`; `npm run lint`; `npm run typecheck`; `npm run test:unit`; `npm run test:providers`; `npm run test:api`; `npm run test:e2e`; `npm run test:a11y`; `npm run build`; `npm run licenses:check`; `npm run fixtures:check`; `npm run evals`; `npm run chain:smoke`. Contratos: `forge fmt --root contracts --check`, `forge test --root contracts`, `forge snapshot --root contracts`.

Esses nomes são um **contrato do scaffold a implementar**, não scripts já presentes nem testes executados. Um script de teste não pode retornar sucesso vazio quando a suíte não existe. CI deve falhar se faltarem fixtures ou testes esperados. Os scripts de conferência econômica fornecidos no pacote validam apenas a especificação, não contratos futuros.

## 4. DAG e caminho crítico

```mermaid
flowchart TD
  S["S00/S01: base e interfaces"] --> C["C10/C11: regras e token"]
  S --> B["B10: sessão e gateway"]
  S --> U["U10: UI e fixtures"]
  C --> I1["I10: transferência em testnet"]
  B --> I1
  U --> I1
  I1 --> M["C20/B12/U11: mercado completo"]
  M --> I2["I20: liquidação e revogação"]
  I2 --> P["P10/P11: ensaio de política"]
  I2 --> Q["Q20: testes e usuários"]
  P --> F["F10/F11: evidência e submissão"]
  Q --> F
```

O spike de IA pode acontecer em paralelo à base; ele não está no caminho de I10/I20. O avanço para P10 depende de I20 aprovado. Não juntar nove branches divergentes em 03/12: integrar um comportamento real todos os dias.

## 5. Roadmap por dia e gates

| Data / marco BRT | Entrega verificável | Gate / regra de corte |
|---|---|---|
| **29/11, noite** | ADRs, repo, ownership, schemas, fixtures, licença inicial, spike rede/host/JEV/Azure | G0: um build e contrato mínimo; sem rede/host, resolver antes de qualquer P1 |
| **30/11, até 20h** | Transferência real permitida/negada, quatro regras, `transferFrom`, groupId, UI anônima | G1: I10 aprovado. Se falhar, concentrar A2/A3/A4/A5 no slice, suspender IA e ensaio |
| **01/12, até 20h** | Oferta, proposta, aceite integral, par EURf/USDf, custos, histórico e rollback por revogação | G2: I20 aprovado. Sem isso, todo diferencial cai; nenhum requisito do mercado é substituído por vídeo |
| **02/12, até 16h** | Ensaio v1/v2 pelo mesmo avaliador e snapshot, motivos e consentimento separado do impacto | G3: comparação reproduzível. Se falhar, manter mercado e evidência determinística simples |
| **02/12, até 20h** | Evals após revisão de rótulos; inferência real somente se acesso e ganho existirem | G-IA: schema/holdout/proveniência. Sem prova, retirar IA do pitch; backend continua disabled |
| **03/12, até 12h** | Recursos congelados; suíte crítica, roteiro, testes com 3–5 pessoas se viável | G4: só correções. Qualquer bug de atomicidade ou bypass bloqueia recurso e prioridade de marketing |
| **03/12, restante do dia** | Vídeo/slides, README, declaração IA, links e primeira submissão completa | Obter selo cedo se todos os campos e links estiverem reais; registrar estado |
| **04/12, até 18h** | Revisão anônima externa, revisão dos campos, composição, bônus e selo | Meta interna. Prazo oficial 23h59. Não esperar janela de mentoria para publicar |
| **05–07/12** | Manter repo, demo, vídeo e documentos públicos e operacionais | Reserva de gas/host; monitoramento manual ou automatizado pela própria equipe, sem alterar material substantivo fora das regras |

Se o início efetivo ocorrer depois da noite de 29/11, manter prazos externos e cortar extras. Não comprimir validação para acomodar lastro, múltiplos pares ou IA. Janelas do edital úteis para dúvidas: 30/11 10–12h, 02/12 18–19h, 03/12 19–21h e 04/12 18–21h; confirmar comunicados posteriores. Não há mentoria prevista para 01/12 [E01, 8.5].

## 6. Backlog executável

Legenda de cortes: **N** = não cortar, reduzir apresentação/automação; **G3** = cortar se ensaio falhar; **IA** = retirar do produto se spike/eval falhar; **P2** = não iniciar antes de gates aprovados. Todos os itens começam em **TODO**, exceto a preparação documental já fornecida. Aceite inclui revisão de outro agente. Os IDs de teste de 04/06 devem ser vinculados aos logs reais.

| ID / prioridade | Dependência / dono | Allowed paths | Escopo, aceite e saída | Comando de verificação a implementar/executar | Corte |
|---|---|---|---|---|---|
| S00 P0 | — / A1+A5 | manifestos, config, CI | workspace compila; scripts falham corretamente; inventário de dependências e versão Node | `npm ci`; depois `npm run build` | N |
| S01 P0 | S00 / A1 | `docs/`, `packages/contracts-api/`, `fixtures/` | congelar unidades/erros/políticas/estados; publicar versão 1 dos tipos e exemplos | `npm run fixtures:check` | N |
| S02 P0 | S00 / A5 | `infra/`, `contracts/script/` | confirmar chainId, bloco, faucet e deploy mínimo; gerar manifest de rede sem chave | `npm run chain:smoke` | N |
| C10 P0 | S01 / A2 | `registry/`, `policy/`, testes próprios | aprovação/validade/jurisdição/carência/cap; baseHash e configuração restrita | `forge test --root contracts --match-contract RulesTest` | N |
| C11 P0 | C10 / A6 | `token/`, testes token | `_update`, groupId, `transfer/transferFrom`; supply selada; duas wallets agregadas | `forge test --root contracts --match-contract GroupAccountingTest` | N |
| C12 P0 | C11 / A9 | `contracts/test/unit/TransferRoutes*` | tentativa fora da UI e allowance distinto; limites/self/zero documentados | `forge test --root contracts --match-contract TransferRoutesTest` | N |
| B10 P0 | S01/S02 / A3 | `packages/server/session*`, API sessão | sessão anônima e pool isolado; sem segredo no cliente; lease expira | `npm run test:api` | N |
| B11 P0 | C11/B10 / A3 | `packages/chain/`, API preflight/actions | ABI gerada, consulta e envio enumerado; receipt/erro com proveniência | `npm run test:api` e smoke próprio | N |
| U10 P0 | S01 / A4 | componentes e páginas de transferência | português claro, saldo, regras, ação e resultado; mocks só desenvolvimento | `npm run test:e2e` | N |
| I10 P0 | C12/B11/U10 / A1 | integração, sem edições concorrentes | navegador anônimo executa sucesso e falha em testnet; evidência do commit | `npm run chain:smoke` e `npm run test:e2e` | N |
| C20 P0 | C11/S01 / A7 | `market/`, testes oferta | oferta/propostas imutáveis, retirada/cancelamento/expiração, várias propostas | `forge test --root contracts --match-contract MarketRaceTest` | N |
| C21 P0 | C20 / A7 | preço e settlement | memória de preço exata, duas moedas + taxas, sem partial fill, termsHash | `forge test --root contracts --match-contract PricingTest` | N |
| C22 P0 | C21 / A9 | testes atomicidade/concorrência | revogação, policy/epoch stale, falta saldo/allowance/tesouraria; rollback total | `forge test --root contracts --match-contract AtomicityTest` | N |
| B12 P0 | C21/B11 / A3 | APIs mercado/eventos | oferta→proposta→aceite, indexação idempotente, estado reconciliado | `npm run test:api` | N |
| B13 P0 | B12 / A3 | idempotência/reconciliação | persistir intent/nonce/hash; UNKNOWN não reenvia; key/body divergente 409 | `npm run test:api` | N |
| U11 P0 | B12/U10 / A4 | mercado e recibos | preço por parcela, duas partes, ações e histórico; sinalizar sem reserva | `npm run test:e2e` | N |
| I20 P0 | C22/B13/U11 / A1 | integração | fluxo completo e revogação não liquidam parcialmente; acessível em testnet | `npm run test:e2e` + suíte contracts | N |
| Q10 P0 | S01 contínua / A5 | licenças/segredos/CI | lockfile, notices, inventário, nada copyleft incorporado ou secreto | `npm run licenses:check` | N |
| Q11 P0 | I10/I20 / A5 | E2E e operação | duas sessões não interferem; limite de gas, RPC lento e refresh tratados | `npm run test:e2e` | N |
| Q12 P0 | I20 / A9 | relatório e testes adversariais próprios | revisão independente dos invariantes; falhas críticas fechadas | `forge test --root contracts` | N |
| P10 P1 | I20 / A2 | `lens/`, testes comparação | ativo/candidato no mesmo contexto; preview sequencial de todas as pernas | `forge test --root contracts --match-contract PolicyComparisonTest` | G3 |
| P11 P1 | P10 / A3+A4 | API comparação e UI operador separadas | casos afetados, snapshot, dedup de oferta, stale consent separado; revisão | `npm run test:e2e` | G3 |
| P12 P1 | P10 / A2+A9 | governança e testes | candidata imutável; activation baseHash/role; relatório não é prova automática | `forge test --root contracts --match-contract PolicyChangeTest` | G3 |
| AI10 P1 | S00, paralelo / A8 | `packages/decision/`, docs spike | identificar host/deployment; uma chamada real e falhas; nenhuma chave em log | `npm run test:providers` + spike sintético | IA |
| AI11 P1 | AI10 / A8 | adapters, `evals/dev*` | DecisionProvider canônico, schema, timeout/recusa/disabled; Azure gerador separado | `npm run test:providers` | IA |
| AI12 P1 | AI11/P10 / A9 | `evals/holdout*`, relatório | revisar rótulos, congelar, medir 60 casos propostos sem vazamento; relatar erros | `npm run evals -- --split holdout` | IA |
| Q20 P1 | I20 / A9 | `contracts/test/invariant/` | conservação/atomicidade/uniqueness em sequências; publicar seeds/runs | `forge test --root contracts --match-contract SystemInvariantTest` | Preservar antes de extras |
| Q21 P1 | I20 / A4+A5 | `docs/validation/` | testar 3–5 pessoas; tempos/erros/feedback consentido, sem fabricar porcentagens | roteiro humano de 06 | Preservar antes de extras |
| E10 P1 | C21 / A7+A5 | fixtures/script economia | cenário favorável/desfavorável, arredondamento e sensibilidade reproduzíveis | `npm run fixtures:check` | versão mínima obrigatória |
| E11 P1 | Q20 / A5 | gas report | registrar configuração, gas por função e limites, sem estimativa de preço real | `forge snapshot --root contracts` | Cortar gráfico; manter dado se obtido |
| L10 P2 | G2/G3/G4 aprovados / A2 | módulo novo isolado | atestação sintética, validade/nonce/cobertura e pause de mint testados | suíte dedicada a definir antes de começar | P2, fora da entrega padrão |
| F10 P0 | I20/Q10/Q12 / A1+A5 | README/evidências | matriz liga requisitos a arquivos/hash/logs reais; declarações de IA/licenças | revisão checklist 06 | N |
| F11 P0 | F10 / A4 | vídeo/slides/página | roteiro<=175s, preço e prova legíveis, links públicos, dados fictícios | cronômetro + navegador anônimo | N |
| F12 P0 | F11 / líder humano | plataforma oficial | todos campos, composição/D09/check-in, selo; registro antes do prazo | revisão humana; sem envio por este pacote | N |

Subtarefas que precisem tocar arquivo alheio devolvem uma proposta de diff ao dono, não reescrevem o módulo. C10, C11 e C20 podem desenvolver contra interfaces congeladas, mas integração só passa quando os testes executam os contratos reais.

## 7. Git, worktrees e revisão

Criar um commit inicial coerente antes de abrir worktrees. Cada task usa branch única a partir de um SHA conhecido. Exemplos para um repositório já inicializado:

```bash
git worktree add ../lapllace-token -b feat/c11-token main
git worktree add ../lapllace-market -b feat/c20-market main
git worktree add ../lapllace-server -b feat/b10-server main
git worktree add ../lapllace-web -b feat/u10-web main
git worktree add ../lapllace-qa -b test/q12-independent main
```

Worktrees compartilham o repositório local, não credenciais, sessões de modelo ou mudanças não commitadas. Em máquinas distintas, usar clones e branches no remoto autorizado. Não construir automação entre contas para contornar limites. Não fazer force-push nem sobrescrever trabalho concorrente. O agente faz PR pequeno com problema, mudança, comportamento, testes realmente executados e limitações. A1 integra depois da revisão independente e reexecuta o slice.

`AGENTS.md` e prompts prontos estão em `execucao/`. Cada prompt contém objetivo, dependências, paths, aceite, comando, entrega e corte. A questão de “permissão para alterar interface” é coordenação entre agentes e dono, não um pedido automático ao usuário quando o escopo já está autorizado.

## 8. Handoff obrigatório

```yaml
task_id: C21
status: review # TODO, doing, blocked, review, verified, merged
base_commit: preencher_com_SHA_real
branch: feat/c21-settlement
commit: preencher_somente_se_existir
changed_paths: []
behavior_delivered: []
tests_run:
  - command: preencher_com_comando_real
    result: passed_failed_or_skipped
    evidence_path: caminho_do_log
interfaces_changed: []
known_limits: []
blockers: []
next_ready_tasks: []
```

Não usar `done` para mock, arquivo que compila sem teste da regra, inferência em replay ou deployment apenas local. Se teste falhar, conservar saída e reduzir a alegação. Se não puder executar por falta de chave, separar testes offline aprovados de smoke pendente.

## 9. Rotina de integração e contingência

Duas sincronizações curtas por dia: cada dono informa commit, comportamento verificável, teste, bloqueio e próxima dependência. O integrador mantém `STATUS.md`, uma prioridade do caminho crítico e um plano de corte. Uma falha crítica interrompe novos extras; não interrompe documentação ou UX que possam continuar independentemente.

Se a testnet falhar, verificar endpoint/chainId e um RPC alternativo da **mesma rede**, sem migração multichain tardia. Se pool de sessões esgotar, oferecer fila curta e reposição segura; evidências são apoio, nunca substituto do gate interativo. Não compartilhar carteira de outro visitante. Se IA falhar, revisão manual. Se ensaio falhar, mercado convencional completo. Se o núcleo falhar em 02/12, todo esforço restante vai para correção, acesso e evidência; vídeo não substitui demo funcional.

**Primeira atribuição concreta:** A1/S01, A5/S00+S02, A2/C10, A6/C11 após interface, A7/C20 contra schema, A3/B10, A4/U10, A8/AI10 paralelo e A9/C12+casos críticos. Despachar conforme slots realmente disponíveis, com um único dono de integração.

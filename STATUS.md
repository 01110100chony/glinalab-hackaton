# LapLlace · Estado de execução

S00/S01 permanecem em `review`. [Evidência local](docs/evidence/bootstrap-local.md) registra build, probe e checks. A base comum é `lapllace-g1-coordination-base` (`75e40f0`). A2, A3 e A5 retomaram suas frentes nos novos chats existentes do Run `run_36c015ebe447`. Veja o [handoff de retomada](docs/handoff/RECOVERY.md) para o estado recuperado das worktrees.

Esta tabela é o backlog vigente. IDs, critérios e cortes vêm do [plano v2](LapLlace_Execucao_v2/05_PLANO_EXECUCAO_MULTIAGENTE.md#6-backlog-executável). As dependências de construção local e aceite real estão separadas onde o contrato permite trabalho independente. Consulte [ownership](docs/operations/OWNERSHIP.md) e [orquestração](docs/operations/ORCHESTRATION.md). A4 recebe [I10 e o redesign manualmente](docs/handoff/A4-I10.md). O gate de licenças bloqueia a entrega e exige inventário do artefato efetivamente distribuído.

| ID | Dependências | Sessão responsável | Estado | Aceite e saída | Verificação | Corte |
|---|---|---|---|---|---|---|
| S00 P0 | — | A1+A5 | review | workspace compila; scripts falham corretamente; inventário de dependências e versão Node | `npm ci`; depois `npm run build` | N |
| S01 P0 | S00 | A1 | review | congelar unidades/erros/políticas/estados; publicar versão 1 dos tipos e exemplos | `npm run fixtures:check` | N |
| S02 P0 | S00 | A5 | [probe e smoke](infra/s02-sepolia.md#confirmação-do-bootstrapprobe-na-sepolia), [registries](docs/evidence/s02-g1.md#recibos-dos-registries), [registros](docs/evidence/s02-g1.md#seis-registros-confirmados) e [configurações](docs/evidence/s02-g1.md#cinco-configurações-confirmadas) confirmados; verificadores de [vínculos](infra/s02/g1-link-wallets.md), [tokens e funding](infra/s02/g1-finalize.md) integrados; primeiro vínculo passou no preflight e o lote aguarda autorização; manifesto e [volume remoto](infra/s02-sepolia.md#verificar-persistência-no-railway) pendentes | confirmar chainId, bloco, faucet e deploy mínimo; gerar manifest de rede sem chave; validar host Node e volume SQLite | `npm run chain:smoke` | N |
| C10 P0 | S01 | A2 | integrado · `fb0f6d3`; formato e Foundry 15/15 na integração | aprovação/validade/jurisdição/carência/cap; baseHash e configuração restrita | `forge test --root contracts --match-contract RulesTest` | N |
| C11 P0 | C10 | A2 | integrado · `30eb61a`; Foundry 27/27, formato e snapshot de gás verificados | `_update`, groupId, `transfer/transferFrom`; supply selada; duas wallets agregadas | `forge test --root contracts --match-contract GroupAccountingTest` | N |
| C12 P0 | C11 | A5 | integrado de `9f8ffad`; Foundry 65/65, incluindo 9 rotas, formato e snapshot aprovados | tentativa fora da UI e allowance distinto; limites/self/zero documentados | `forge test --root contracts --match-contract TransferRoutesTest` | N |
| B10 P0 | S01 para construir; S02 para ativar | A3 | [verificador do manifesto](docs/interfaces-v1.md#manifesto-de-implantação-g1) e bootstrap de `4d401e8` integrados; unit 38/38, API 4/4, build, typecheck e lint focado passaram; pool real aguarda seed confirmado, digest autorizado e provisionamento | sessão anônima e pool isolado; sem segredo no cliente; lease expira | `npm run test:api` | N |
| B11 P0 | C11/B10 | A3 | composição G1 integrada a `createDemoHttp`, com signer dedicado, quotas e reconciliação após expiração verificados por injeção. O checklist de A3 define o caminho de host. Ativação real aguarda S02, manifesto aprovado e provisionamento seguro | ABI gerada, consulta e envio enumerado; receipt/erro com proveniência | `npm run test:api` e smoke próprio | N |
| U10 P0 | S01 | A4 | integrado em `00452be`; build, lint e 10/10 Playwright; fixtures restritas a desenvolvimento e testes | português claro, saldo, regras, ação e resultado; mocks só desenvolvimento | `npm run test:e2e` | N |
| I10 P0 | C12/B11/U10 | A1 | U10, C12 e handlers de consulta integrados. A4 publicou o corte visual `039c77e` na própria branch e tem alterações locais em andamento. A [atribuição manual](docs/handoff/A4-I10.md) cobre o cliente de leitura e as fontes. Aceite aguarda integração do cliente, B11 ativo e evidência em Sepolia | navegador anônimo executa sucesso e falha em testnet; evidência do commit | `npm run chain:smoke` e `npm run test:e2e` | N |
| C20 P0 | C11/S01 | A2 | integrado · origem `a828df2`; Foundry 38/38, incluindo MarketRace 11/11 | oferta/propostas imutáveis, retirada/cancelamento/expiração, várias propostas | `forge test --root contracts --match-contract MarketRaceTest` | N |
| C21 P0 | C20 | A2 | integrado em `21b3abd`; Foundry 56/56; [teto RPC diagnosticado e estimativa comparada](docs/evidence/s02-gas.md#diagnóstico-glamsterdam-e-orçamento-revisado); Market sem broadcast até preflight em estado real | memória de preço exata, duas moedas + taxas, sem partial fill, termsHash | `forge test --root contracts --match-contract PricingTest` | N |
| C22 P0 | C21 | A5 | integrado de `fb802b5`; Foundry 72/72, incluindo 7 de atomicidade, formato e snapshot passaram | revogação, policy/epoch stale, falta saldo/allowance/tesouraria; rollback total | `forge test --root contracts --match-contract AtomicityTest` | N |
| B12 P0 | C21 e interfaces v1 para construir; B11 e implantação verificada para aceite real | A3 | [HTTP G2](docs/interfaces-v1.md#mercado-g2) integrado de `553f23b` com cursor vinculado, preflight e livro canônico. Percurso com contratos implantados validado em Anvil | oferta→proposta→aceite, indexação idempotente, estado reconciliado | `npm run test:api` | N |
| B13 P0 | persistência e executor B11 para construir; B12 para aceite do mercado | A3 | integrado e validado em Anvil após perda de resposta, com `UNKNOWN` sem reenvio, 409, recibo confirmado e leitura isolada por ator. Aceite público depende de I20 | persistir intent/nonce/hash; UNKNOWN não reenvia; key/body divergente 409 | `npm run test:api` | N |
| U11 P0 | U10 e interfaces com fixtures para construir; B12 para integração real | A4 | [atribuição manual](docs/handoff/A4-U11.md) pronta na base HTTP G2. Encaminhar após a entrega de I10 | preço por parcela, duas partes, ações e histórico; sinalizar sem reserva | `npm run test:e2e` | N |
| I20 P0 | C22/B13/U11 | A1 | [prova local](docs/evidence/i20-anvil.md) reproduzida por A1. Três pernas confirmadas e segundo aceite revertido após revogação, com estado preservado. U11, navegador e implantação aprovada pendentes | fluxo completo e revogação não liquidam parcialmente; acessível em testnet | `npm run test:e2e` + suíte contracts | N |
| Q10 P0 | S01 contínua | A5 | [pré-release Linux por SHA](infra/q10-ci-distribuicao.md#pré-release-linux-em-uma-execução) e seis novos vínculos integrados de `f092090`. O tar Windows histórico manteve 13 atribuições e 21 achados. `next-server`, `client-only`, WOFF2, 14 opcionais no lockfile e a prova Linux final seguem pendentes | lockfile, notices, inventário, nada copyleft incorporado ou secreto; CI hospedada e investigação dos opcionais LGPL sharp/libvips | `npm run licenses:check` | N |
| Q11 P0 | interfaces e fixtures para preparar; I10 e I20 para verificar cada percurso real | A5 | [matriz de aceite independente](infra/q10-matriz-i10-i20.md) integrada de `913d0ee`. Dois leases, timeout, refresh, reabertura e preservação de UNKNOWN passaram localmente. Aceite em dois navegadores na rede autorizada pendente | duas sessões não interferem; limite de gas, RPC lento e refresh tratados | `npm run test:e2e` | N |
| Q12 P0 | C21/C22 para iniciar revisão; I20 para fechar aceite | A5 | [matriz](infra/q10-matriz-i10-i20.md) cobre saldos, allowances, epochs e recibos. C12/C22 passaram 16/16 em revisão independente. Aceite aguarda I20 e suíte integral | revisão independente dos invariantes; falhas críticas fechadas | `forge test --root contracts` | N |
| P10 P1 | C21/C22 para construir em cenário local; I20 para aceitar no fluxo real | A2 | TODO; prioridade do P0 preservada | ativo/candidato no mesmo contexto; preview sequencial de todas as pernas | `forge test --root contracts --match-contract PolicyComparisonTest` | G3 |
| P11 P1 | P10 | A3+A4 | TODO | casos afetados, snapshot, dedup de oferta, stale consent separado; revisão | `npm run test:e2e` | G3 |
| P12 P1 | P10 | A2+A5 | TODO | candidata imutável; activation baseHash/role; relatório não é prova automática | `forge test --root contracts --match-contract PolicyChangeTest` | G3 |
| AI10 P1 | S00, paralelo | A3 | TODO | identificar host/deployment; uma chamada real e falhas; nenhuma chave em log | `npm run test:providers` + spike sintético | IA |
| AI11 P1 | AI10 | A3 | TODO | DecisionProvider canônico, schema, timeout/recusa/disabled; Azure gerador separado | `npm run test:providers` | IA |
| AI12 P1 | AI11/P10 | A5 | bloqueado até custódia reservada confirmada | revisar rótulos, congelar, medir 36 dev e 24 novos casos reservados sem vazamento; relatar erros | runner de holdout no ambiente reservado | IA |
| Q20 P1 | I20 | A5 | TODO | conservação/atomicidade/uniqueness em sequências; publicar seeds/runs | `forge test --root contracts --match-contract SystemInvariantTest` | Preservar antes de extras |
| Q21 P1 | I20 | A4+A5 | TODO | testar 3–5 pessoas; tempos/erros/feedback consentido, sem fabricar porcentagens | roteiro humano de 06 | Preservar antes de extras |
| E10 P1 | C21 | A2+A5 | TODO | cenário favorável/desfavorável, arredondamento e sensibilidade reproduzíveis | `npm run fixtures:check` | versão mínima obrigatória |
| E11 P1 | Q20 | A5 | TODO | registrar configuração, gas por função e limites, sem estimativa de preço real | `forge snapshot --root contracts` | Cortar gráfico; manter dado se obtido |
| L10 P2 | G2/G3/G4 aprovados | A2 | TODO | atestação sintética, validade/nonce/cobertura e pause de mint testados | suíte dedicada a definir antes de começar | P2, fora da entrega padrão |
| F10 P0 | evidência incremental para preparar; I20/Q10/Q12 para fechar | A1+A5 | TODO | matriz liga requisitos a arquivos/hash/logs reais; declarações de IA/licenças | revisão checklist 06 | N |
| F11 P0 | interfaces e evidência já disponível para preparar; F10 para fechar | A4 | TODO | roteiro<=175s, preço e prova legíveis, links públicos, dados fictícios | cronômetro + navegador anônimo | N |
| F12 P0 | F11 | líder humano | TODO | todos campos, composição/D09/check-in, selo; registro antes do prazo | revisão humana; sem envio por este pacote | N |

Os paths e entregas detalhadas estão no plano 05 e nos prompts de `execucao/prompts/`. `review` exige revisão de outra pessoa ou sessão antes de `verified`. Os comandos de etapas posteriores ganham cobertura funcional ao longo da implementação.

## Gates

| Gate | Marco BRT | Estado e critério |
|---|---|---|
| G0 | Bootstrap | Build, deploy mínimo confirmado e smoke Sepolia passaram. S02 aguarda verificação de persistência no Railway e manifesto. Q10 aguarda aceite de licenças e do artefato final. |
| G1 | 30/11 20h | I10 pendente. Regras on-chain, transfer e transferFrom, agregação por grupo e UI anônima em testnet. Suspender IA e ensaio se falhar. |
| G2 | 01/12 20h | I20 pendente. Oferta, proposta, aceite integral, preço, evidência e rollback. Suspender diferenciais se falhar. |
| G3 | 02/12 16h | Ensaio ativo/candidato no mesmo snapshot e avaliador. Cortar ensaio avançado se falhar. |
| G-IA | 02/12 20h | Acesso, rótulos revisados, freeze, schema e ganho. Sem evidência, assistência fica fora do pitch central. |
| G4 | 03/12 12h | Congelar recursos, validação crítica, acesso anônimo e roteiro. Priorizar defeitos de atomicidade e de política. |
| Submissão | 04/12 18h (meta interna) | Prazo de 23h59 BRT no edital recebido. F12 pertence ao líder humano. |

As datas vêm do pacote local recebido. O holdout original no histórico é inelegível para teste cego. A5 prepara um conjunto substituto em custódia privada conforme [protocolo de avaliação](evals/README.md). A1 integra commits acompanhados de evidência e revisa entregas de A5.

## Caminho crítico e blocos de execução

| Gate | Sequência de aceite | Trabalho independente do estado real |
|---|---|---|
| G1 | S02 configurações → vínculos → EURf/USDf e seed validado → manifesto, funding e volume verificados → ativação B10/B11 → I10 com transferência permitida e bloqueada em navegador anônimo | A3 prepara a integração do runtime verificado ao host. A4 fecha o cliente I10 e a revisão de fontes na mesma worktree. A5 consolida isolamento e gate físico do Q10. |
| G2 | Tokens e dependências reais → preflight isolado do Market e autorização → implantação verificada → B12/B13 + U11 → I20 com oferta, proposta, aceite, preço, histórico e rollback independente | HTTP e percurso Anvil integrados. A4 prepara U11 após I10. A5 dispõe da matriz de aceite para comparar dois contextos e recibos. |
| G3 | Confirmação de I20 → P10/P11 no mesmo snapshot e avaliador das pernas → P12 e verificação independente de versões, epochs, consentimento e revisão | A2 pode iniciar as fixtures do avaliador quando não houver P0 elegível no seu escopo. A3 e A4 preparam a apresentação do relatório pela interface congelada. Se G2 atrasar, preserve o P0 e aplique o corte do gate. |
| G4 | Freeze → Q10 do artefato Linux distribuído, Q11/Q12, smoke anônimo e roteiro → F10/F11 revisados → F12 pelo proprietário | A5 mantém a auditoria de licenças e evidência por SHA em paralelo. A1 consolida matriz e recibos ao longo dos gates. A4 prepara roteiro e evidências sem depender da versão final para começar. |

As revisões completas ficam nos gates. Cada bloco intermediário valida o risco alterado com testes focados. Agrupe pedidos de autorização de Sepolia quando houver parâmetros e tetos verificáveis para a fase. Preserve as dependências de recibo, os preflights individuais, a verificação independente e o gate Q10.

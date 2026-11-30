# AGENTS.md — LapLaceHackaton / LapLlace

## Contexto e aplicação

Este trabalho pertence ao projeto **LapLaceHackaton**; a solução e o time usam **LapLlace**, no Desafio 09 do Hacklab Glina 2026. Objetivo: entregar um mercado fictício de moedas tokenizadas com regras on-chain e evidência verificável, seguido do ensaio de impacto de mudança de política se os gates permitirem.

Este arquivo é um **artefato de instrução para implementação futura**. O pacote contém especificações e fixtures; sua presença não prova que há repositório, código funcional, deploy, teste de usuário ou API integrada. Ao adotá-lo em um repositório autorizado, preserve instruções superiores, instruções de usuário e AGENTS.md existentes. Não substitua controles de acesso, permissões ou obrigações mais fortes por este texto.

## Fontes canônicas

Leia os documentos `03_PROPOSTA_FINAL.md`, `04_ARQUITETURA_E_ESPECIFICACAO.md`, `05_PLANO_EXECUCAO_MULTIAGENTE.md` e `06_VALIDACAO_E_PONTUACAO.md` do pacote. Para IA, `execucao/providers/CONTRATOS_APIS.md` é o contrato canônico: `DecisionProvider.assess(DecisionRequest, AbortSignal): Promise<DecisionResult>`; Azure gerador usa `suggestCases` separado. Para avaliação, leia `execucao/evals/README.md`.

Requisitos de participação/submissão vêm do PDF oficial recebido, com precedência do edital em conflito documental. Enunciado ampliado e guia refinam a cobertura. Pages, proposta antiga e prompts históricos são rastreabilidade, não autoridade para reabrir stack ou ignorar o mercado. Conflitos materiais entre documentos vigentes devem ser registrados pelo integrador em ADR, preservando a origem.

## Decisões congeladas de partida

- Um monorepo; **npm workspaces + package-lock.json**. Fixar Node e versões compatíveis no G0. Não introduzir outro gerenciador ou lockfile paralelo.
- Next.js/TypeScript com Node, viem, Solidity/OpenZeppelin 5.x e Foundry toolchain. SQLite precisa de volume persistente; não presumir persistência em serverless efêmero.
- Um avaliador Solidity usado pela execução e pela consulta. TypeScript não reimplementa quatro regras para se tornar uma segunda autoridade.
- EURf/USDf fictícios, seis decimais, inteiros e strings JSON para quantias. Uma testnet confirmada no G0. Sem recursos reais.
- `groupId` sintético é participante; duas carteiras do mesmo grupo não contornam concentração. Grupo/jurisdição/epochs vêm do Registry.
- Carência do P0 usa o marco sintético por grupo/ativo fixado no cenário; recebimento de poeira não reinicia prazo. Não implementar carência por lote a partir de exemplos do dataset de IA.
- Ofertas/propostas imutáveis, múltiplas propostas integrais por oferta, aceite e liquidação na mesma transação; sem escrow, partial fill, AMM ou matching automático.
- Candidata de política exige configuração restrita, revisão autorizada e base esperada. Consulta preventiva, relatório e IA não autorizam transferência futura.

## Nove agentes lógicos, cinco frentes

| Agente | Dono principal | Allowed paths principais |
|---|---|---|
| A1 | Integração/arquitetura | `docs/`, `packages/contracts-api/`, ABI gerada, manifestos/lockfiles, merges |
| A2 | Policy/Registry/Lens | `contracts/src/policy/`, `registry/`, `lens/`, testes unitários correspondentes |
| A3 | Backend/sessões | `packages/server/`, `packages/chain/`, `apps/web/src/app/api/` |
| A4 | Produto/UX | `apps/web/src/components/`, páginas sem API, estilos, `docs/demo/`, validação de uso coordenada |
| A5 | QA/DevOps | `.github/`, `infra/`, `tests/e2e/`, scripts operacionais, licenças/deploy coordenados |
| A6 | Token/agrupamento | `contracts/src/token/`, testes unitários próprios |
| A7 | Mercado/economia | `contracts/src/market/`, testes próprios, fixtures econômicas coordenadas |
| A8 | IA/evals de ajuste | `packages/decision/`, `evals/dev*`, runner, `docs/ai/`; sem signer |
| A9 | Revisão independente | `contracts/test/invariant/`, testes independentes acordados, `evals/holdout*`, relatórios |

Essa tabela não autoriza dois agentes a editar simultaneamente arquivos compartilhados. O prompt de cada task restringe os paths. Mudança de interface, ABI, lockfile ou parâmetro econômico passa primeiro por um pequeno diff do dono e coordenação com A1. Coordenação entre agentes não é pedido de nova permissão ao usuário.

## Trabalho autônomo e integração

Execute leituras, branches/worktrees, edições, correções e verificações reversíveis já autorizadas sem reconfirmar cada passo. Preserve trabalho alheio; não faça force-push, descarte de alterações concorrentes ou mudança de audiência/deploy fora do escopo autorizado. Um bloqueio real deve indicar ação, motivo e alternativa concreta.

A1 mantém `STATUS.md` e despacha task IDs do documento 05. Cada task parte de um SHA conhecido, tem um dono, paths, aceite e condição de corte. Worktrees são criadas depois de um commit inicial coerente. Em máquinas distintas, usar clones/branches em remoto autorizado. Não criar um orquestrador de agentes nem compartilhar credenciais de contas para aumentar paralelismo.

PRs pequenos explicam problema, comportamento implementado, testes realmente executados e limitações. Não juntar tudo no último dia. A1 integra diariamente e reexecuta o slice relevante. Não instalar dependência sem versão/licença verificada e registro no lockfile; ferramentas de build e código incorporado devem ser identificados separadamente no inventário.

## Regras de correção e autoridade

1. Toda transferência positiva, inclusive `transferFrom`, aplica as regras no token. UI/preflight nunca são a única barreira.
2. `approve`/allowance é permissão de gasto; não é elegibilidade de participante.
3. Supply é inicializada e selada; não expor mint/burn/forcedTransfer de produção. Bootstrap também conserva agregados.
4. Aceite revalida política, epochs, janela econômica, prazos, saldos e allowances atuais. Mudança A→B→A não ressuscita consentimento antigo.
5. Todas as pernas liquidam ou tudo reverte, inclusive estado e allowance. Tesouraria respeita regras; não ganha bypass para fazer a demo passar.
6. Concentração usa saldo agregado e supply fixa; deconcentração e movimento intragrupo não são bloqueados por aumento inexistente.
7. Em HTTP, timeout após envio é UNKNOWN/pending até reconciliação. Não reenviar sem verificar hash/nonce/estado.
8. Sessões públicas são isoladas; não reciclar carteira/cenário com transação pendente. Nada de endpoint `to+data` arbitrário.
9. Modelo não recebe signer, ferramenta de ativação ou chave; desligar IA preserva o núcleo. `no_flag` não equivale a autorização.

## Evals e honestidade das evidências

O conjunto inicial tem 36 dev e 24 holdout, com rótulos **provisórios**. A8 ajusta apenas com dev; A9 controla o holdout. Antes de abri-lo, revisar rótulos e congelar dataset, prompts, modelos, limiares e baseline. Não usar saídas do holdout para ajustar e continuar chamando-o de teste cego. Vazamento deve ser registrado e resolvido com novo holdout ou limitação explícita.

Enviar somente `row.input` aos providers, jamais category/family/expected_route/rationale. Cenários do dataset não ampliam capacidades do contrato. Classificar coerência semântica é distinto de aceitar configuração implantável.

Separar fixture, replay, `eth_call`, transação enviada, confirmada e revertida. Não inventar txHash, log, feedback, custo, avaliação, selo ou integração. Transação revertida não preserva os eventos tentados; receipt e explicação têm fontes distintas. Não chamar teste finito de prova universal nem declarar conformidade regulatória/segurança de produção.

## Comandos e evidência

S00 deve tornar reais: `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run test:providers`, `npm run test:api`, `npm run test:e2e`, `npm run test:a11y`, `npm run build`, `npm run licenses:check`, `npm run fixtures:check`, `npm run evals` e `npm run chain:smoke`.

Contratos sempre usam raiz explícita: `forge fmt --root contracts --check`, `forge test --root contracts` e `forge snapshot --root contracts`. Comandos documentados são planejados até o scaffold implementá-los. Suíte inexistente ou script vazio não conta como passed. Testar primeiro risco do diff, depois gate relevante; não repetir suites sem necessidade concreta.

## Gates e corte

- G1 em 30/11: transferência com quatro regras, duas rotas, grupo e UI anônima.
- G2 em 01/12: mercado completo, preço e atomicidade. Sem isso, suspender extras.
- G3 em 02/12: ensaio pelo mesmo avaliador/snapshot e consentimento separado de efeito material; cortar se falhar.
- G-IA: acesso real, contrato, rótulos/revisão/freeze e benefício; sem prova retirar IA do pitch central.
- G4 em 03/12: congelar recursos e corrigir riscos. Meta de submissão 04/12 às 18h, prazo oficial 23h59, Brasília, sujeito a comunicados oficiais posteriores.

Não iniciar lastro/atestações, multichain, geração arbitrária de política, backend Rust novo ou otimização ornamental antes dos gates. Preservar acesso público, regras, mercado, preço, teste e evidência.

## Handoff obrigatório

```yaml
task_id: ID_DO_DOCUMENTO_05
status: review
base_commit: SHA_REAL_OU_PENDENTE
branch: BRANCH_REAL_OU_PENDENTE
commit: SHA_REAL_OU_PENDENTE
changed_paths: []
behavior_delivered: []
tests_run: []
interfaces_changed: []
known_limits: []
blockers: []
next_ready_tasks: []
```

Em `tests_run`, registrar command/result/evidence_path reais; usar skipped quando não executado. Documentos prontos não tornam tasks de implementação verified. Nenhum artefato autoriza enviar mensagens a terceiros ou submeter material em nome do participante fora do escopo explicitamente autorizado.

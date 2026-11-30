# D09 · Reconciliação da rodada de integração

Base remota e local de A1 verificada em `961d26f67e8edc615720f7840c0cc4cc23f4950b`. O candidato local posterior inclui a atualização do verificador S02, as evidências de Sepolia, a correção da fixture de mercado e os handoffs desta rodada.

| Bloco | Origem verificada | Integração ou evidência em A1 | Pendência de aceite |
| --- | --- | --- | --- |
| S02 / C21 | A2 `9578abb`, preflight `0d2658a` | Planejamento em `c0be9b1` e `d9bf330`, preflight em `5b0eb00`. Dos sete arquivos alterados desde a base comum de A2, três têm ajustes posteriores em main. Funding, manifesto e preflight Market conferidos em Sepolia. | Comandos e verificação do deploy Market, autorização própria, atores G2 e prova negativa de I10. [Evidência](s02-g1.md#funding-confirmado-e-manifesto-g1) |
| B10 / B11 | A3 `53b22e3`, host `3f79c60`, admissão `0a03e5e` | Host em `8055b4e` e admissão em `961d26f`. Dos dez arquivos alterados desde a base comum, três divergem pelos ajustes de host, runtime e testes de A1. | Ativação e recuperação explícita da tentativa sem hash. |
| B12 / B13 / I20 | A3 `553f23b` e `5ece8a4` | Runtime e rotas injetadas em Anvil integrados em `c0603a6`. Fixture corrigida para bruto 100, spread 2, penalidade 3, líquido 95 e total 100. Quatro testes focados passaram. | O adapter atual só admite chain ID 31337. Faltam a composição Sepolia nas rotas padrão e a prova no pacote distribuído. [Ensaio Anvil](i20-anvil.md) |
| U10 / I10 / U11 | A4 remoto `fb2d016`, checkpoint local `039c77e` | O remoto é ancestral de main. O checkpoint e as alterações locais de redesign estão preservados na worktree de A4. Em main, `PublicTransfer` é a entrada de produção e o workbench elaborado usa fixtures. | Publicar o checkpoint, ligar gateway real ao redesign, verificar I10 no navegador e então entregar U11. [Handoff I10](../handoff/A4-I10.md) · [Handoff U11](../handoff/A4-U11.md) |
| Q10 / Q11 / Q12 | A5 `f4570c7` | Os 28 commits exclusivos do histórico de QA resultam em quatro arquivos de delta desde `d8ff3a7`, todos idênticos em main. O experimento está integrado por `e83e357` e `658331b`. | Pré-release integral Linux por SHA, verificação dos bytes distribuídos e percursos independentes no alvo autorizado. [Q10](../../infra/q10-ci-distribuicao.md) |

Arquivos do delta de A5 conferidos: `infra/q10-build-without-sharp.md`, `infra/q10-ci-distribuicao.md`, `infra/q10/build_without_sharp.py` e `infra/q10/build_without_sharp_test.py`.

## Verificação e capacidade

- No run de main `46510729472`, `offline` passou e `licenses` falhou. O gate do lockfile local reproduziu 14 ocorrências da família sharp/libvips. A variante sem sharp continua registrada como experimento. O pacote integral precisa incluir inventário, atribuição de `client-only` e `next-server`, decisão sobre fontes e opcionais, digests, smoke e evidência de memória. [CI do SHA remoto](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46510729472)
- Sepolia tem uma instância de transferência com seed, funding e manifesto verificados. Railway ainda reporta `12d1e34` como último deploy. Há zero vagas transacionais confirmadas para público, QA, ensaio e banca. A instância única pode ser atribuída a uma janela autorizada. A aquisição consome a instância mesmo sem transferência. [Orçamento e perfis](../../infra/s02/pool-planner.md)
- A negativa no navegador encerra a ação no preflight. A matriz I10 também exige uma execução negativa operacional separada, com receipt canônico revertido, saldos e allowances preservados e nenhum evento de transferência do token. A2 mede o envelope e orçamento desse ensaio e A5 confere a evidência de forma independente. Nenhuma operação adicional decorre da autorização do seed. [Matriz](../../infra/q10-matriz-i10-i20.md)

## Blocos atribuídos

| Responsável | Paths | Dependências | Aceite e evidência |
| --- | --- | --- | --- |
| A2 · S02/C21/I10 · `ctx_35938c8a1d4c` | `infra/s02/market*`, `infra/s02/i10-negative*` | Recibos dos tokens e preflight real disponíveis. Autorizações próprias para criação e operação negativa. | Operador manual com envelope congelado, intento exclusivo, envio único, prova de runtime no recibo e testes. Para o revert I10, proposta com nonce, gás, taxas e saldo do signer. |
| A3 · B11/B12/B13 · `ctx_4fac06e5e3cf` | `packages/{server,chain}/src/**`, `apps/web/src/app/api/**`, testes B11/B12/B13 atribuídos | Interfaces atuais para construção. Market, catálogo e signer aprovados para aceite real. | Recuperação explícita com reivindicação atômica, revalidação e exclusão entre processos. Um GET 404 só informa ausência observada. `SIGNED`, `BROADCAST` e `UNKNOWN` seguem em reconciliação. A composição G2 deve validar manifesto, Market e seus vínculos, capacidades, signers, quotas e persistência, e ser exercitada pelas rotas padrão do build Next. |
| A4 · I10/U11 · manual | `apps/web/src/**` fora de API, `docs/demo/**` e testes reservados | Checkpoint do redesign primeiro. I10 funcional para iniciar U11. B12 e host aprovados para aceite real. | SHA publicado pelo proprietário, motivos e ações em português, evidência de consulta/envio/recibo e origem dos dados. Depois livro, oferta, proposta, aceite, preço e histórico no navegador. |
| A5 · Q10/Q11/Q12 · `ctx_3cb47acec37d` | `.github/**`, `infra/q10/**`, `infra/q10*.md`, testes independentes | Checkpoint de fontes e candidato por SHA. Autorizações e percursos I10/I20 para aceite em rede. | Receita reproduzível, inventário e relatório do pacote Linux distribuível, mantendo o bloqueio quando houver pendência. Verificar isolamento, recuperação e receipt canônico dos percursos críticos. |
| A1 · integração | `STATUS.md`, interfaces compartilhadas, fixture de mercado e evidências | Commits dos especialistas, Q10 antes de entrega, autorizações antes de ativação e gasto. | Candidato versionado e critérios de aceite verificados nas integrações. G1, G2 e Q10 permanecem registrados separadamente. |

Para I10, a estimativa do percurso permitido sustenta a proposta de um envio de 30 EURf com teto de 149.805 gas, max fee 1 gwei e custo de 0,000149805 SepETH. A operação negativa aguarda envelope próprio. Para o Market, a criação isolada medida tem proposta de 34.303.533 gas no nonce administrativo 25, taxa máxima de 100.000.016 wei/gas e teto de 0,003430353848856528 SepETH. O envio na Sepolia e a ativação no host dependem de aprovação. [Parâmetros verificados](s02-g1.md#preflight-isolado-do-market-em-sepolia)

## Verificações locais do candidato

| Comando | Resultado |
| --- | --- |
| `node --test --test-concurrency=1 tests/unit/*.test.ts` com os dois caminhos de artefatos Anvil apontando para `contracts/out` | 76 passaram, incluindo os dois percursos Anvil. Zero skipped. |
| `node --experimental-test-module-mocks --test infra/s02/g1-configure-groups.test.mjs infra/s02/g1-register-groups.test.mjs infra/s02/g1-seed-plan.test.mjs` | 18 passaram. |
| `forge test --root contracts --summary` | 77 passaram. `PricingTest` passou 6 de 6 no recorte focado. |
| `npm run typecheck`, `npm run lint`, `npm run fixtures:check` | Passaram no checkout local. |
| `node node_modules/next/dist/bin/next build apps/web --webpack` | Build local passou. |
| `playwright test --workers 1` e `playwright test --project public --workers 1` com `LAPLACE_TEST_PUBLIC_VISIT=1` para o segundo comando | 16 e 3 passaram. A prova pública automatizada usa respostas de teste. |
| `npm run licenses:check` | Falhou por 14 entradas de runtime que exigem revisão. A extração integral Linux deste candidato aguarda o bloco Q10. |

## Revisão independente integrada

O corte de A5 `3bce531` foi integrado como `318d723`. A matriz exige simulação negativa na UI com zero envios e recibo revertido da operação separada em I10 e I20. Passaram 18 testes Node focados de Q10/Q11/Q12 e 13 testes Python de empacotamento. A pré-release Linux integral continua pendente. A1 completou a [simulação e proposta de gasto para o revert I10](s02-g1.md#proposta-de-prova-operacional-negativa-i10) enquanto A2 aguarda retomada automática no Orca. A3 também permanece atribuído à sessão original.

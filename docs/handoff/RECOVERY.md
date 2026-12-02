# Retomada de C10, B10 e Q10

Registro histórico. Para retomar a execução, use [STATUS](../../STATUS.md) e a Task vigente no Run e as [regras vigentes](../operations/ORCHESTRATION.md).

Run `run_36c015ebe447`. Confirme branch, HEAD e arquivos locais antes de alterar código. Continue os deltas preservados, teste somente o que falta, faça commit pelos paths da atribuição e entregue o handoff com os IDs do preâmbulo. Evite reimplementar trabalho recuperado.

## A2 · C10 · Consolidar e testar a correção recuperada

- `A2-BLOCKCHAIN`, `feat/blockchain-core`, HEAD `9a9707ce1b296f252c2026ce1e52eca6020e9fd7`. Registries, regras e suíte original no commit. A revisão anterior exigiu que carência fora de uint64 seja rejeitada e que o mesmo núcleo aceite contexto explícito para o P10.
- As duas correções estão em `contracts/src/policy/TransferRules.sol` e `contracts/test/unit/Rules.t.sol`, sem commit. Blobs locais observados `630d46285cc53415ce1d1f622f6c42769c3816bd` e `27cf52c8a9bcd080c89d49a4bcd29d14151e45c2` antes de normalização de EOL. Preserve o wrapper ativo e as funções de coleta e avaliação pura.
- A1 verificou uma cópia dos arquivos com LF, sem alterar a worktree. `forge fmt --check` passou, e `RulesTest` passou 14/14, incluindo fronteira uint64 e paridade no mesmo snapshot. Confira se os arquivos ainda coincidem com os revisados e faça o commit da correção. Se o conteúdo mudar, rode os testes focados. Use a política LF de `.gitattributes` de `main` ao integrar. C11 depende da integração de C10.
- Task de correção `task_f431c73e1248`, dispatch `ctx_805bb54e0710` encerrado por interrupção. Reutilizar a Task na recuperação.

## A3 · B10 · Revisão do lease offline

- `A3-BACKEND`, `feat/backend-core`, HEAD `60acd9bda565363832819f9e038cc89bb159128d`. O lease SQLite, pool sintético, cookie e testes estão em `packages/server/src/session/leases.ts`, `apps/web/src/app/api/demo-sessions/route.ts` e `tests/api/demo-sessions.test.ts`. Há um `debug.log` local, fora da entrega.
- O handoff comprovou smoke SQLite. Typecheck/build falharam naquela instalação incompleta e Playwright encerrou com `spawn EPERM`. A1 conferiu o SHA `60acd9b` em cópia isolada com SQLite descartável. Passaram `npm ci --no-audit --no-fund --offline`, `npm run typecheck`, `npm run build` e `npm run test:api` (3/3).
- Na revisão, alinhe `expiresAt` do JSON ao formato v1, segundos UTC como string decimal. Preserve o `Date` usado no cookie. Garanta que a disputa HTTP seja repetível sobre banco descartável por execução. Mantenha as fronteiras e casos existentes. Entregue somente o delta corretivo e o resultado de typecheck, build e suíte API. S02 ainda condiciona pool real, aceite integral de B10 e início de B11.
- Task offline `task_5f4a23ff5fb1`, dispatch `ctx_e952bacf04e9` concluído pelo worker. O follow-up `task_1ef02ff52f01`, dispatch `ctx_c009dc362c11`, cobre somente as pendências de revisão.

## A5 · Q10 · Consolidar a investigação de distribuição

- `A5-QA`, `test/reliability-core`, HEAD `e710651b431164c23dbc46d37285588949aef794`. Esse commit contém a evidência parcial de S02, integrada em `main`. O relatório Q10 está em `infra/q10-ci-distribuicao.md`, sem commit. Seu blob local observado é `771403df01e98aa3878d1b2e97e2c6b663a9e366`. Preserve o `debug.log` local fora do commit.
- A1 confirmou o run hospedado `46353915439` sobre `75e40f0`, com job offline verde e licenses vermelho. O relatório recuperado identifica 14 entradas LGPL e uma estratégia de instalação sem opcionais para o runtime. Preserve essa análise.
- Complete a evidência com um ensaio isolado do pacote candidato, se a plataforma estiver disponível. Registre instalação, inventário, ausência ou presença dos binários no pacote efetivo, smoke, plataforma e limitações. Mantenha o gate de licenças bloqueante até uma decisão de A1. Host e artefato definitivo seguem dependentes de S02. Faça commit do relatório e do que for verificável neste ciclo.
- Task `task_7ede363c9f35`, dispatch `ctx_5a3df8941476` encerrado por interrupção. Reutilizar a Task na recuperação.

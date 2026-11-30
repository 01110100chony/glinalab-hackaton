# Vincular as quatro sessões ao Orca

Procedimento conferido com Orca CLI 1.4.282, `orca skills get orca-cli` e `orca skills get orchestration`. O proprietário escolhe as contas e inicia as sessões. A1 coordena no mesmo runtime local.

## Proprietário

Escolha uma conta autorizada antes de cada lançamento no seletor do Orca, ou com `orca account select --agent codex --account "<id-autorizado>"`. Pela CLI, a seleção afeta futuros lançamentos Codex nesse host. Use a superfície **Terminal** para obter um handle reutilizável. Na raiz do repo, por exemplo:

```powershell
orca worktree create --environment local --name lapllace-a2 --base-branch 9098b334b2381d6627b52df7d2314e56b6493d10 --branch feat/c10-policy --agent codex --surface terminal --json
```

Repita com os nomes `lapllace-a3`, `lapllace-a4` e `lapllace-a5` e as branches descritas nas atribuições. Em worktree já criada sem sessão, use `orca agent launch --environment local --worktree branch:<branch> --agent codex --surface terminal --json`. Valide o `git rev-parse HEAD`, a conta e o prompt de confiança em cada sessão. O retorno de lançamento informa `launch.outcome.handle`. Se precisar localizar a sessão, rode `orca terminal list --environment local --worktree branch:<branch> --json`.

## A1

Confira `orca orchestration run-current --environment local --json`. Se não houver Run do projeto, crie-o e registre os arquivos:

```powershell
orca orchestration run-create --environment local --objective "LapLlace · primeiro slice P0" --json
orca orchestration task-create --environment local --run <runId> --task-title C10 --spec-file docs/handoff/A2-C10.md --json
orca orchestration task-create --environment local --run <runId> --task-title "B10 preparo offline" --spec-file docs/handoff/A3-B10.md --json
orca orchestration task-create --environment local --run <runId> --task-title U10 --spec-file docs/handoff/A4-U10.md --json
orca orchestration task-create --environment local --run <runId> --task-title S02 --spec-file docs/handoff/A5-S02.md --json
```

Use o `taskId` retornado e o handle verificado de cada sessão já iniciada pelo proprietário:

```powershell
orca orchestration worker-start --environment local --run <runId> --task <taskId> --terminal <handle> --keep-open --json
orca orchestration worker-list --environment local --run <runId> --json
```

Com `--terminal`, omita `--agent` e `--worktree` para reutilizar a sessão. Execute uma vez por par tarefa/terminal. Em falha, siga `next` do recibo e a referência de recuperação da skill. Os workers usam `ask` e `worker_done` conforme o preâmbulo. A1 verifica diff, evidências e dependências em [STATUS.md](../../STATUS.md).

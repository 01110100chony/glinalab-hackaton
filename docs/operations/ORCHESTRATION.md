# Orquestração LapLlace

Use Orca nativo para A1, A2, A3 e A5. Máximo de três workers e quatro sessões Codex, profundidade 1, uma tarefa por especialista. A4 trabalha exclusivamente no aplicativo oficial Antigravity, operado pelo proprietário. Para A4, compartilhe somente a worktree Git independente, branch, schemas, fixtures, atribuição manual, commits e handoff manual. Codex não inicia, registra, envia input, inspeciona ou controla a sessão A4 por Orca, `agy`, UI, terminal, navegador, wrapper ou API.

## Preparação

1. A1 consulta `orca status --json`, `orca skills list`, `orca skills get orca-cli --full` e `orca skills get orchestration --full`. Sintaxe abaixo verificada no Orca CLI 1.4.282. Use a ajuda local quando a versão mudar.
2. Use o SHA compartilhado. A ref local `lapllace-g1-coordination-base` aponta para o commit inicial da rodada. Confira com `git rev-parse "lapllace-g1-coordination-base^{commit}"`. [Ownership](OWNERSHIP.md) lista branches; [STATUS](../../STATUS.md) determina o que pode avançar.
3. O proprietário seleciona as contas, configura modelo/effort e abre A2, A3 e A5 em worktrees Orca distintas, em Chat ou Terminal. Use o SHA informado por A1 como base no Orca. A4 tem worktree Git criada pelo proprietário no mesmo SHA e aberta manualmente no app oficial. A1 aguarda confirmação explícita das três sessões Codex.
4. Consulte `run-current` e `run-list`; reutilize somente Run identificado como LapLlace. `run-use --id <runId>` associa um Run existente. Na ausência, crie uma vez com `run-create --objective <objetivo>`. Use `--environment local --json` nas operações do Run.
5. Crie Tasks com `task-create --run <runId> --task-title "<ID e objetivo>" --spec-file <arquivo>`. Use o SHA literal na spec enviada. O início de C10, B10 offline e S02 depende de etapas já evidenciadas fora do Run. Para tarefas com pré-requisitos dentro do Run, `--deps` aceita IDs Orca em JSON. A1 valida o aceite antes de iniciar a dependente, mesmo quando Orca a listar como pronta. B10 offline concluído encerra só seu dispatch; o B10 completo segue condicionado a S02.

## Vinculação e execução

Após confirmação do proprietário, valide branch/SHA e descubra os handles por worktree, com `--environment local --json`.

- **Chat** Use `orca agent list --worktree branch:<branch>` e confirme a sessão Codex ociosa com `orca agent show orca_session_id:<id>`. Passe o endereço `orca_session_id:<id>` em `--terminal`. O Orca 1.4.282 aceitou esse formato para os três chats do projeto e confirmou o reaproveitamento da sessão no recibo.
- **Terminal** Use `orca terminal list --worktree branch:<branch>` e `orca terminal show --terminal <handle>`. Confirme ociosidade com `orca terminal wait --terminal <handle> --for tui-idle --timeout-ms 60000 --json`.

A1 em chat nativo usa a identidade de caller em `orca status --json`. Se outra versão recusar o endereço de chat, consulte o recibo e peça ao proprietário a migração para Terminal.

```powershell
orca orchestration worker-start --environment local --run <runId> --task <taskId> --terminal <handle> --keep-open --json
```

Passe `--terminal` e omita `--agent` e `--worktree`. A1 usa uma vinculação por tarefa e registra o dispatch retornado. Preserve a sessão no fim com `--keep-open`. Em falha, siga `next` e o guia de recuperação; faça handoff manual se a vinculação estiver indisponível. Preserve request IDs e evite reenvio por outro canal. O coordenador não aprova permissões dos workers. Ações sensíveis ou externas dependem de autorização humana quando aplicável.

## Entrega e coordenação

Worker lê AGENTS e a especificação da tarefa, confirma SHA/branch/paths, implementa, testa, corrige por até dois ciclos focados, faz commit e entrega o handoff abaixo. Use `ask` para bloqueio e envie exatamente um `worker_done` com IDs e instruções do preâmbulo, depois encerre o turno. Para falha que impede concluir a tarefa, use `--outcome failed`. Uma verificação realizada que detecta problema deve ter seu resultado real no handoff, de acordo com a semântica do Orca.

```powershell
orca orchestration send --type worker_done --task-id <taskId> --dispatch-id <dispatchId> --subject "<ID concluído>" --body-file <handoff> --outcome succeeded --json
```

Use a identidade `--from` fornecida no preâmbulo quando aplicável. A4 usa o mesmo YAML com entrega manual pelo proprietário e omite `dispatch_id`.

```yaml
task_id: ID_ORIGINAL
dispatch_id: ID_ORCA # omitir no handoff manual
status: review
base_commit: SHA
branch: BRANCH
commit: SHA
behavior_delivered: []
files_modified: []
tests_run:
  - command: COMANDO_REAL
    result: passed # failed ou skipped
    evidence_path: CAMINHO_OU_REFERENCIA
test_results: []
interfaces_changed: []
known_limits: []
blockers: []
next_ready_tasks: []
```

A1 opera por avisos de wake do Orca. Se o aviso exigir consulta, use `check` no próprio contexto; nesta versão o check de consumo marca o batch, e `--peek` só inspeciona. Processe a entrega inteira. ACK é para recibos legados que o pedirem. Use `worker-show`/ `worker-read --limit 50` quando precisar de contexto. Sem trabalho elegível, encerre o turno. Em terminal que exigir espera, trate 15 min como intervalo de supervisão humana; o wake nativo é suficiente no chat. Sem polls de fundo.

Revise o diff por critério de aceite, mande a revisão independente aplicável, rode somente a verificação do risco e integre em `main` quando aprovada. O estado do Orca descreve a execução; `STATUS.md` registra review, verified e merged. Mantenha a prioridade do Gate G1 e pause somente frentes afetadas por bloqueios locais.

## Modelos e orçamento

| Sessão | Recomendação inicial |
|---|---|
| A1, A2 | GPT-6.2 Sol High |
| A3, A5 | GPT-6.2 Sol Medium |
| A4 | Gemini Flash se disponível, padrão econômico |

Use Standard. Considere Sol Low para tarefas simples, Astra High para impedimentos materiais e Astra XHigh para auditorias críticas ou bugs persistentes. O proprietário confirma disponibilidade e ajustes no seletor de cada conta. Use as métricas oficiais e trate 80% da franquia como alerta sugerido. O proprietário decide pausas e gastos. Preserve acesso, identidade, sandbox e limites de provedores.

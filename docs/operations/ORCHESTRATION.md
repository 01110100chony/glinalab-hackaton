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

Cada especialista mantém uma Task ativa por bloco de funcionalidade. A especificação lista os IDs originais, paths, dependências de construção e aceite, pré-requisitos externos, testes e critérios de parada. O worker lê AGENTS e a especificação, confirma SHA/branch/paths e avança autonomamente pelos itens elegíveis do bloco. Se uma etapa depender de outro módulo, use interfaces congeladas e fixtures identificadas enquanto a dependência real não estiver disponível. Continue os itens independentes do mesmo bloco.

Use checkpoints ao entregar uma funcionalidade verificável, ao mudar o contrato com outro módulo ou diante de bloqueio que exija decisão. Execute testes focados nas mudanças e a suíte completa no gate. Após dois ciclos focados sem avanço, registre o impedimento e retome os itens independentes autorizados. Use `ask` para a decisão bloqueante e ceda o turno se a resposta for a única forma de avançar ou se o runtime exigir espera.

Ao terminar o bloco, consolide o handoff com IDs, commits, testes e resultados. Envie exatamente um `worker_done` para encerrar o dispatch. Use `--outcome failed` quando um bloqueio impedir a entrega prevista. Um checkpoint intermediário conserva o dispatch aberto. Depois do encerramento, prossiga com a próxima atribuição elegível que A1 já encaminhou e que o runtime já disponibilizou, na mesma sessão. Mantenha uma Task ativa por especialista e preserve a autorização, o ownership e os gates de cada bloco.

```powershell
orca orchestration send --type worker_done --task-id <taskId> --dispatch-id <dispatchId> --subject "<ID concluído>" --body-file <handoff> --outcome succeeded --json
```

Use a identidade `--from` fornecida no preâmbulo quando aplicável. A4 usa o mesmo YAML com entrega manual pelo proprietário e omite `dispatch_id`.

```yaml
task_id: ID_ORIGINAL
backlog_ids: [] # Quando o bloco cobre vários IDs, registre o estado e evidências de cada um no handoff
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

A1 opera por avisos de wake do Orca. Se o aviso exigir consulta, use `check` no próprio contexto. O check de consumo marca o batch e `--peek` só inspeciona. Processe a entrega inteira. ACK é para recibos legados que o pedirem. Use `worker-show` ou `worker-read --limit 50` quando precisar de contexto. Após cada handoff, integre e encaminhe os próximos blocos elegíveis, mantendo as frentes independentes em andamento. Ceda o turno quando restar somente espera, quando o runtime exigir ou quando houver limite do ambiente. No chat, use wake nativo, sem polls de fundo. Em terminal, trate 15 min como intervalo de supervisão humana. Preserve as sessões no limite de uso e aguarde a renovação prevista pelo Orca.

Revise o diff por critério de aceite, mande a revisão independente aplicável, rode somente a verificação do risco e integre em `main` quando aprovada. O estado do Orca descreve a execução; `STATUS.md` registra review, verified e merged. Mantenha a prioridade do Gate G1 e pause somente frentes afetadas por bloqueios locais.

A1 agrupa autorizações externas por fase coerente. Cada aprovação identifica rede, signer, alvos, funções, valores, nonces previstos, limites de gás, taxas, teto financeiro e dependências. Faça preflight individual antes de assinar, confira o recibo canônico e os efeitos antes de avançar e reconcilie `UNKNOWN` pelo intento existente. Divergência material interrompe a fase. Prepare fases futuras sem transmitir. Q10 e a revisão independente seguem bloqueantes no aceite aplicável. A4 recebe seus blocos e devolve os checkpoints manualmente pelo proprietário.

## Modelos e orçamento

| Sessão | Recomendação inicial |
|---|---|
| A1, A2 | GPT-6.2 Sol High |
| A3, A5 | GPT-6.2 Sol Medium |
| A4 | Gemini Flash se disponível, padrão econômico |

Use Standard. Considere Sol Low para tarefas simples, Astra High para impedimentos materiais e Astra XHigh para auditorias críticas ou bugs persistentes. O proprietário confirma disponibilidade e ajustes no seletor de cada conta. Use as métricas oficiais e trate 80% da franquia como alerta sugerido. O proprietário decide pausas e gastos. Preserve acesso, identidade, sandbox e limites de provedores.

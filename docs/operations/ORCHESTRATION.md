# Orquestração LapLlace

Use Orca nativo para A1, A2, A3 e A5. Máximo de três workers e quatro sessões Codex, profundidade 1, uma tarefa por especialista. A4 trabalha exclusivamente no aplicativo oficial Antigravity, operado pelo proprietário. Para A4, compartilhe somente a worktree Git independente, branch, schemas, fixtures, atribuição manual, commits e handoff manual. Codex não inicia, registra, envia input, inspeciona ou controla a sessão A4 por Orca, `agy`, UI, terminal, navegador, wrapper ou API.

## Preparação

1. A1 consulta `orca status --json` e os guias instalados de Orca CLI e orchestration. Identifique o caller, a worktree principal, o SHA de convergência e as sessões em [ownership](OWNERSHIP.md). Use [STATUS](../../STATUS.md) para escolher o próximo resultado funcional.
2. Consulte `run-current`, `run-list`, o coordenador anterior e `worker-list`. Reassocie o Run LapLlace com `run-use --id <runId>` após confirmar que a A1 anterior está ociosa. Confira `run-current`, consuma o inbox pendente e preserve qualquer despacho ativo. Use `--environment local --json` nas operações do Run. Crie um Run somente se faltar um reaproveitável.
3. Vincule cada sessão já autorizada assim que estiver disponível. Reutilize worktree, chat e checkpoint. O proprietário escolhe as contas e opera o Antigravity oficial para A4.
4. Crie uma Task por bloco de resultado com `task-create --run <runId> --task-title "<ID e objetivo>" --spec-file <arquivo>`. Inclua SHA literal, paths, itens elegíveis, limites, teste e critério de saída. Use `--deps` em JSON para insumo técnico indispensável à construção. Descreva condições de aceite externo na spec e mantenha trabalho independente no mesmo bloco.

## Vinculação e execução

Valide branch, SHA e disponibilidade da sessão autorizada, com `--environment local --json`.

- **Chat** Use `orca agent list --worktree branch:<branch>` e confirme a sessão Codex ociosa com `orca agent show orca_session_id:<id>`. Passe o endereço `orca_session_id:<id>` em `--terminal`. O Orca 1.4.282 aceitou esse formato para os três chats do projeto e confirmou o reaproveitamento da sessão no recibo.
- **Terminal** Use `orca terminal list --worktree branch:<branch>` e `orca terminal show --terminal <handle>`. Confirme ociosidade com `orca terminal wait --terminal <handle> --for tui-idle --timeout-ms 60000 --json`.

A1 em chat nativo usa a identidade de caller em `orca status --json`. Se outra versão recusar o endereço de chat, consulte o recibo e peça ao proprietário a migração para Terminal.

```powershell
orca orchestration worker-start --environment local --run <runId> --task <taskId> --terminal <handle> --keep-open --json
```

Passe `--terminal` e omita `--agent` e `--worktree`. A1 usa uma vinculação por tarefa e registra o dispatch retornado. Preserve a sessão no fim com `--keep-open`. Em falha, siga `next` e o guia de recuperação; faça handoff manual se a vinculação estiver indisponível. Preserve request IDs e evite reenvio por outro canal. O coordenador não aprova permissões dos workers. Ações sensíveis ou externas dependem de autorização humana quando aplicável.

## Entrega e coordenação

Cada especialista mantém uma Task ativa por bloco de funcionalidade. A especificação lista os IDs originais, paths, dependências de construção e aceite, pré-requisitos externos, testes e critérios de parada. O worker lê AGENTS e a especificação, confirma SHA/branch/paths e avança autonomamente pelos itens elegíveis do bloco. Se uma etapa depender de outro módulo, use interfaces congeladas e fixtures identificadas enquanto a dependência real não estiver disponível. Continue os itens independentes do mesmo bloco.

Use checkpoint quando houver resultado integrável, mudança de interface, decisão externa ou falha de integridade. Aplique a verificação por risco de [AGENTS.md](../../AGENTS.md). Em investigações sem progresso material, use 30–60 minutos como janela de decisão de abordagem, registre a lacuna real e avance no item independente. Use `ask` para decisões bloqueantes.

Feche o bloco quando terminar ou quando o trabalho restante depender de um bloqueio localizado. Envie exatamente um `worker_done` por despacho e use `--outcome failed` se o bloqueio impedir o resultado acordado. Checkpoints mantêm o despacho aberto. A1 prepara o próximo bloco elegível sem repetir contexto e vincula a mesma sessão quando a Task atual encerrar.

```powershell
orca orchestration send --type worker_done --task-id <taskId> --dispatch-id <dispatchId> --subject "<ID concluído>" --body-file <handoff> --outcome succeeded --json
```

Use a identidade `--from` fornecida no preâmbulo quando aplicável. A4 usa o mesmo YAML com entrega manual pelo proprietário e omite `dispatch_id`.

```yaml
block: ID_E_OBJETIVO
backlog_ids: []
base: SHA
branch: BRANCH
sha: SHA
behavior: []
tests: [] # comando, resultado, origem e referência quando necessária
limits: [] # bloqueios reais e escopo afetado
next: []
```

A1 opera por avisos de wake do Orca. Se o aviso exigir consulta, use `check` no próprio contexto. O check de consumo marca o batch e `--peek` só inspeciona. Processe a entrega inteira. ACK é para recibos legados que o pedirem. Use `worker-show` ou `worker-read --limit 50` quando precisar de contexto. Após cada handoff, integre e encaminhe os próximos blocos elegíveis, mantendo as frentes independentes em andamento. Ceda o turno quando restar somente espera, quando o runtime exigir ou quando houver limite do ambiente. No chat, use wake nativo, sem polls de fundo. Em terminal, trate 15 min como intervalo de supervisão humana. Preserve as sessões no limite de uso e aguarde a renovação prevista pelo Orca.

A1 é o integrador único. Revise o delta, faça a verificação proporcional e integre commits selecionados em `main`. Mantenha a ref e o par tar/relatório do candidato publicado separados da integração corrente e selecione o próximo SHA de release ao consolidar os deltas. O Orca registra a execução e `STATUS.md` distingue integração, validação local e aceite externo.

A1 agrupa autorizações externas por fase coerente. Cada aprovação identifica rede, signer, alvos, funções, valores, nonces previstos, limites de gás, taxas, teto financeiro e dependências. Faça preflight individual antes de assinar, confira o recibo canônico e os efeitos antes de avançar e reconcilie `UNKNOWN` pelo intento existente. Divergência material interrompe a fase. Prepare fases futuras sem transmitir. Q10 e a revisão independente seguem bloqueantes no aceite aplicável. A4 recebe seus blocos e devolve os checkpoints manualmente pelo proprietário.

## Modelos e orçamento

| Sessão | Recomendação inicial |
|---|---|
| A1, A2 | GPT-6.2 Sol High |
| A3, A5 | GPT-6.2 Sol Medium |
| A4 | Gemini Flash se disponível, padrão econômico |

Use Standard. Considere Sol Low para tarefas simples, Astra High para impedimentos materiais e Astra XHigh para auditorias críticas ou bugs persistentes. O proprietário confirma disponibilidade e ajustes no seletor de cada conta. Use as métricas oficiais e trate 80% da franquia como alerta sugerido. O proprietário decide pausas e gastos. Preserve acesso, identidade, sandbox e limites de provedores.

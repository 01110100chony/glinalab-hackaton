# Plano de chamada AI10

O executor aprovado usa somente `DEV-001.input` e as perguntas fixas de triagem. Confirme os destinos com a conta autorizada antes de fixar orçamento e prazo.

| Candidato | Destino fixado pelo adapter | O operador confirma |
| --- | --- | --- |
| Jev TypeSafe | `https://api.typesafe.ai/v1/systemone` | A conta, o host dos créditos e o ID do modelo |
| Jev Gateway | `https://jev-ai.org/api/v1/systemone/` | A conta, o host dos créditos e o ID do modelo |
| Azure Foundry Microsoft Decision | `https://<recurso>.services.ai.azure.com/providers/microsoft/v1/systemone` | A origem exata do recurso e o ID do deployment Microsoft Decision |

Escolha um adapter Jev conforme a conta e inclua o destino Azure somente se estiver confirmado. O teto é uma tentativa por provedor configurado, até duas tentativas por invocação. O prazo é compartilhado e dura no máximo oito segundos ou até o fim da aprovação, o que ocorrer primeiro. O executor recusa redirects e não faz retry.

## Registre o plano offline antes de aprovar

1. Configure apenas identificadores e origem, conforme o [README do executor](README.md#spike-local-ai10). Execute `node packages/decision/run-spike.ts` sem argumentos. O relatório devolve `planSha256`, `plannedCalls`, `providers` e `devId`.
2. Registre o digest de seus destinos confirmados, o total de tentativas, o teto financeiro aprovado e a validade UTC. Use `LAPLACE_SPIKE_APPROVAL_REF`, `LAPLACE_SPIKE_APPROVAL_PLAN_SHA256`, `LAPLACE_SPIKE_APPROVED_MAX_REQUESTS` e `LAPLACE_SPIKE_APPROVAL_UNTIL_UTC` somente após a aprovação. O executor verifica a referência, o escopo e a validade. A aprovação financeira permanece sob controle do operador.
3. No ambiente autorizado, injete as credenciais específicas de cada destino e execute `node packages/decision/run-spike.ts --live` uma vez. Guarde somente o resumo sanitizado do CLI, o SHA do código e o registro de aprovação sem credenciais. Sem uma resposta autenticada, o aceite permanece pendente.

## Evidência de configuração sintética

Os dois planos abaixo foram gerados offline com `placeholder-jev-model`, `placeholder-deployment` e `https://placeholder.services.ai.azure.com`. Ambos selecionam `DEV-001` e planejam duas tentativas. Os digests demonstram o formato do relatório com destinos fictícios. Gere o digest novamente ao substituir os placeholders.

| Jev escolhido | `planSha256` de fixture |
| --- | --- |
| `typesafe-jev` | `31dab2e1fcf67f87b078ed7d4d879ec186e66ddb7db8bc9b3e8644502d855dee` |
| `jev-ai-gateway` | `adce39877d16df8b6a2e8c563186c85be7a969df4764de73a4397055a992155e` |

## Perfil e smokes autorizados em 02/12/2026

O perfil da entrega usa o endpoint Responses do agente `agente-hacklab` com Luna para extração de parâmetros e o deployment `Decision-1.1` via Microsoft System One para avaliação semântica. Jev é uma alternativa. O inventário autenticado do projeto confirmou os deployments dos dois modelos. [Invocação de agentes Foundry](https://learn.microsoft.com/azure/foundry/agents/quickstarts/prompt-agent#chat-with-the-agent)

| Deployment e modelo retornado | Evidência |
| --- | --- |
| `Decision-1.1` / `microsoft-decision-1.1` | `b461e32`, caso sintético `DEV-001`, digest `41d0e3ecbf999a1d528829b192b6946293b272981cb818da1980940b946994b8`. Uma tentativa, HTTP 200, `assessed`, duração 1.631 ms, 327 tokens de entrada e 1 de saída. |
| Agente Foundry com Luna | Entra autenticado. A consulta do `agente-hacklab` retornou HTTP 200 e confirmou a versão `1` com `gpt-6-luna`. O primeiro POST retornou HTTP 400 `invalid_payload` para `instructions`. Após mover a tarefa para `input`, o reteste recebeu HTTP 400 `invalid_payload` para `text` em 796 ms. O conector agora inclui o esquema na mensagem e só propõe candidata após validação local. A geração no endpoint do agente segue pendente de aceite real. |
| `gpt-6-luna` · Chat Completions direto | `450f299`. Uma extração de intenção sintética em português, HTTP 200 e modelo `gpt-6-luna-2026-09-22`, 4.958 ms. Usou 375 tokens de entrada e 107 de saída. O validador local converteu três alterações e a revisão humana montou o payload P11 em memória. |
| `gpt-6-luna` · Decisions | Uma chamada `DEV-001`, HTTP 400 em 581 ms. O diagnóstico autorizado com um único predicado voltou a dar HTTP 400 em 735 ms, sem código ou parâmetro estruturado. Esse endpoint foi testado antes da correção do perfil e fica fora do aceite da entrega. |
| Jev · TypeSafe | A consulta oficial de modelos retornou HTTP 401 também após confirmar o emissor. O smoke de inferência aguarda credencial ativa. |

O smoke de Decision 1.1 verifica autenticação e contrato da resposta no caso dev. O smoke direto de Luna verifica a extração pelo deployment. A invocação do agente tem aceite próprio. A estimativa de qualidade e a avaliação reservada seguem o protocolo AI12. O fluxo de Policy Studio continua consultivo. [Microsoft Decision 1.1](https://learn.microsoft.com/azure/foundry/foundry-models/how-to/use-foundry-models-microsoft-decision) · [Azure OpenAI Decisions](https://learn.microsoft.com/azure/foundry/openai/how-to/decisions)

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

# Assistência semântica

O port `DecisionProvider` e o schema estão em `@lapllace/contracts-api`. Adapters e gerador entram em AI10/AI11, condicionados a acesso real e ao caminho crítico. O módulo não recebe signer.

## Spike local AI10

Na raiz do checkout, execute `node packages/decision/run-spike.ts` para validar a fixture sintética `DEV-001` e a configuração. Esse modo não lê chaves nem chama a rede. A saída informa `planSha256`, `plannedCalls` e os IDs dos adapters. Caminhos e casos de entrada são fixos no executor.

| Provedor opcional | Configuração de destino | Credencial, somente em execução |
| --- | --- | --- |
| Jev | `LAPLACE_SPIKE_JEV_PROVIDER` com `typesafe-jev` ou `jev-ai-gateway`, e `LAPLACE_SPIKE_JEV_MODEL` com o ID aprovado | `LAPLACE_SPIKE_JEV_KEY` da conta correspondente |
| Azure Foundry Microsoft Decision | `LAPLACE_SPIKE_AZURE_ORIGIN` com a origem HTTPS exata do recurso `*.services.ai.azure.com` e `LAPLACE_SPIKE_AZURE_DEPLOYMENT` com o deployment aprovado | `LAPLACE_SPIKE_AZURE_KEY` do recurso correspondente |

Após obter autorização de orçamento fora do executor, fixe `LAPLACE_SPIKE_APPROVAL_REF` com o identificador da aprovação, `LAPLACE_SPIKE_APPROVAL_PLAN_SHA256` com o digest mostrado no modo de validação, `LAPLACE_SPIKE_APPROVED_MAX_REQUESTS` com a contagem aprovada do plano e `LAPLACE_SPIKE_APPROVAL_UNTIL_UTC` em UTC no formato `AAAA-MM-DDTHH:MM:SS.000Z`. O registro externo de aprovação precisa cobrir o custo de uma tentativa em cada destino do plano. Esses valores vinculam a invocação à aprovação registrada pelo operador. O executor não autentica o aprovador nem consulta cobrança.

Injete as chaves no ambiente autorizado e execute `node packages/decision/run-spike.ts --live` uma vez por aprovação. O executor faz no máximo uma tentativa por provedor configurado, sem retry ou redirect, com prazo compartilhado de até oito segundos. Somente `DEV-001.input`, o modelo e as perguntas fixas do adapter seguem para o provedor. O resultado local contém status, duração e contadores de uso permitidos. Saída `0` indica validação ou todas as avaliações aceitas pelo adapter. Saída `1` indica bloqueio, recusa, indisponibilidade ou resposta inválida.

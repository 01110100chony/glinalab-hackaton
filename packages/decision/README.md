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

## Intenção sintética e Policy Studio

Reproduza o contrato com `node --test tests/providers/policy-intent.test.ts`. A função `createPolicyIntentReplay({generator, jev, luna?})` usa transportes de teste injetados e recebe `fixtureId`, política base v1 e `AbortSignal`. As fixtures são `eur-cap-10` e `eur-lock-ambiguous`. Nenhuma entrada livre ou dado pessoal faz parte do fluxo. Sem transporte, o adapter devolve `disabled`.

1. O gerador Azure em `/openai/v1/chat/completions` usa Structured Outputs para propor `PolicyConfig` v1. O validador compartilhado confere os limites de ABI, máscara, formato e unidades. O replay compara os campos com a base e rejeita mudanças fora do recorte e valores incompatíveis com a fixture.
2. Jev sinaliza ambiguidade ou inconsistência semântica. Luna é um avaliador opcional via `/openai/v1/decisions`, com o deployment em `model` e as alternativas do enum fixo. O adapter `azure-microsoft-decision` mantém seu endpoint System One. Os dois adapters Azure de decisão têm contratos REST distintos. [Azure OpenAI Decisions](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/decisions#select-from-fixed-options) · [Choice do TypeSafe](https://docs.typesafe.ai/primitives/choice)
3. O resultado tem `fixtureId`, `requestId`, `status`, `human_review_required: true`, proveniência de `generation` e `draft`. Quando disponível, `draft` contém `candidateConfig`, `diff: [{field,before,after}]` e `assessments` no DTO AI11. `needs_clarification` mantém o rascunho para ajuste humano. `needs_review` apresenta o diff para revisão. As probabilidades são sinais consultivos. A proveniência usa hashes, versão, modo `replay`, latência e contadores filtrados já existentes. O fingerprint SHA-256 do JSON normalizado é local ao replay.
4. Após revisar o rascunho e confirmar a base vigente, a pessoa escolhe as testemunhas do livro G2. `policyImpactInput(reviewedConfig, cases)` monta somente `{candidateConfig,cases}` para o `POST /api/policy-impact` existente. O P11 usa o lease G2 atual, autentica os casos e devolve o snapshot canônico. O replay não cria lease, chama o P11, aciona transações ou registra texto e respostas brutas. O runtime de ativação revisada continua separado.

A validação atual é por fixture e mocks. Disponibilidade, credenciais, custo, deployment e qualidade em Azure e TypeSafe seguem sujeitos aos gates AI10/AI11. O spike autenticado existente mantém seus destinos aprovados sem incluir Luna neste fluxo.

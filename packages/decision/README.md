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

Reproduza a regressão fixa com `node --test tests/providers/policy-intent.test.ts`. A função `createPolicyIntentReplay({generator, jev, luna?})` usa transportes de teste injetados e recebe `fixtureId`, política base v1 e `AbortSignal`. As fixtures são `eur-cap-10` e `eur-lock-ambiguous`. Sem transporte, o adapter devolve `disabled`.

1. O gerador Azure em `/openai/v1/chat/completions` usa Structured Outputs para propor `PolicyConfig` v1. O validador compartilhado confere os limites de ABI, máscara, formato e unidades. O replay compara os campos com a base e rejeita mudanças fora do recorte e valores incompatíveis com a fixture.
2. Jev sinaliza ambiguidade ou inconsistência semântica. Luna é um avaliador opcional via `/openai/v1/decisions`, com o deployment em `model` e as alternativas do enum fixo. O adapter `azure-microsoft-decision` mantém seu endpoint System One. Os dois adapters Azure de decisão têm contratos REST distintos. [Azure OpenAI Decisions](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/decisions#select-from-fixed-options) · [Choice do TypeSafe](https://docs.typesafe.ai/primitives/choice)
3. O resultado tem `fixtureId`, `requestId`, `status`, `human_review_required: true`, proveniência de `generation` e `draft`. Quando disponível, `draft` contém `candidateConfig`, `diff: [{field,before,after}]` e `assessments` no DTO AI11. `needs_clarification` mantém o rascunho para ajuste humano. `needs_review` apresenta o diff para revisão. As probabilidades são sinais consultivos. A proveniência usa hashes, versão, modo `replay`, latência e contadores filtrados já existentes. O fingerprint SHA-256 do JSON normalizado é local ao replay.
4. Após revisar o rascunho e confirmar a base vigente, a pessoa escolhe as testemunhas do livro G2. `policyImpactInput(reviewedConfig, cases)` monta somente `{candidateConfig,cases}` para o `POST /api/policy-impact` existente. O P11 usa o lease G2 atual, autentica os casos e devolve o snapshot canônico. O replay não cria lease, chama o P11, aciona transações ou registra texto e respostas brutas. O runtime de ativação revisada continua separado.

A validação atual é por fixture e mocks. Disponibilidade, credenciais, custo, deployment e qualidade em Azure e TypeSafe seguem sujeitos aos gates AI10/AI11. O spike autenticado existente mantém seus destinos aprovados sem incluir Luna neste fluxo.

### Texto sintético digitado, edição e comparação

Execute `node --test tests/providers/policy-review.test.ts` para reproduzir o caso em português com vários campos, ajuste pelo revisor, fallback e a ligação do operador com transportes simulados. `createLocalPolicyIntentAnalyzer(generator, assessor)` recebe pares `model`/`respond(body)` em memória. Selecione Jev, Azure OpenAI Decisions ou Microsoft Decision pelo `provider` do assessor. `analyze(texto, base, signal)` recebe até 2.000 caracteres de intenção sintética, uma base `PolicyConfig` v1 e um sinal de cancelamento. O fluxo faz uma geração e no máximo uma avaliação, sem retry. O modo local usa callbacks em memória.

O gerador propõe operações tipadas. O código converte percentuais representáveis em pontos-base e durações inteiras em segundos. Cada operação de jurisdição altera apenas o bit `from * 4 + to`, entre os IDs 1 e 3. Campo, unidade ou direção ausentes, valores fora dos limites e operações conflitantes ou incompatíveis não produzem candidato parcial. Um assessor pode sinalizar outras ambiguidades ou incompatibilidades semânticas. Indisponibilidade e recusa aparecem na proveniência e geram alerta. Mesmo com `no_flag`, a análise exige revisão humana.

| Etapa | Contrato local |
| --- | --- |
| Analisar | `version: "1"`, `analysisId`, `revision: 0`, `stage: "analysis"`, `baseline`, `humanReviewRequired`, `alerts`, `generation`, `assessment`, `generatedFingerprint`, `assessedFingerprint` e `candidate`. O candidato pode ser `null`. Quando presente, contém `config` normalizada v1, `source`, `fingerprint`, `diff` de campos e `directions` por par. Os fingerprints vinculam a evidência de geração e de avaliação às configurações originais. |
| Editar ou preencher manualmente | `reviewPolicyIntent(result, editedConfig)` valida a configuração completa e recalcula o diff contra a base. Preserva `analysisId`, incrementa `revision` e devolve `stage: "reviewed"`. Divergência com as configurações comprovadas gera `GENERATION_NOT_FOR_EDIT` e `ASSESSMENT_NOT_FOR_EDIT` conforme a evidência disponível. Para começar sem provedores, use `openPolicyIntent(base)`. |
| Comparar | No clique explícito do revisor, `reviewedPolicyImpactInput(review, "compare", cases)` monta o payload v1 para o P11 existente. O cliente usa o lease G2, confirma a política base vigente e fornece as testemunhas do livro. A função não envia requisição ou transação. |

Texto e respostas brutas permanecem no processo durante a análise. O contrato devolve somente a projeção e a proveniência AI11. Uma futura chamada autorizada deve usar um gate separado e um caso sintético fixado por digest, destinos, prazo e orçamento aprovados. O spike AI10 atual cobre seu próprio caso DEV-001. O fluxo de edição e o fallback manual ficam disponíveis com os provedores desativados.

#### Ligação do operador e handoff A4/P11

O operador injeta o gerador e um assessor no núcleo v1. O perfil pretendido usa o agente publicado Foundry com modelo Luna para extração e Microsoft Decision 1.1 no System One para avaliação. O port de extração `generator.extract(request, signal)` devolve `{status, provenance, value}`, com `value: {changes: [...]}` quando há rascunho. Use `createFoundryPolicyChangeProvider` com a URL Responses do agente e um token Entra para `https://ai.azure.com/.default`. O operador controla o caso sintético, o acesso e o transporte. A4 recebe a projeção local e o payload P11 após confirmação humana.

```ts
const analyze = createPolicyIntentAnalyzer({
  generator: createFoundryPolicyChangeProvider({
    model: "gpt-6-luna",
    agentEndpoint,
    access: { mode: "live", token: entraToken, transport: fetch },
  }),
  assessor: createDecisionProvider("azure-microsoft-decision", localAssessorConfig),
});
const analysis = await analyze(syntheticIntent, baseline, signal);

// Depois de revisar, envie a configuração editada ou aceite a sugestão intacta.
const review = reviewPolicyIntent(analysis, humanEditedConfig);

// Somente na ação de comparar. Use o lease G2 no POST /api/policy-impact existente.
const payload = reviewedPolicyImpactInput(review, "compare", selectedCases);
```

Execute o exemplo só no processo do operador. Testes do adaptador usam token fictício e transporte injetado. A mensagem do agente inclui o esquema para o JSON, e o LapLlace valida deterministicamente a candidata. O conector envia `tool_choice: "none"`, `store: false` e limite de 512 tokens e recusa saídas de ferramentas. O inventário do deployment e o smoke direto de Luna estão registrados no [plano AI10](AI10-call-plan.md). O endpoint do agente precisa de um token Entra ativo para aceite real. Jev TypeSafe é uma alternativa de assessor quando a credencial estiver pronta. O adapter Azure OpenAI Decisions continua disponível para testes de comparação com mocks. `generation` e `assessment` preservam `source_mode` e `latency_ms` dos adapters. `null` indica que a etapa não produziu um envelope utilizável. A proveniência histórica segue no resultado após edição, vinculada pelo fingerprint original. Compare somente quando o revisor escolher as testemunhas e a revisão vigente.

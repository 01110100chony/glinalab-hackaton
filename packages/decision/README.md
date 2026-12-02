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

### HTTP autenticado de Policy Studio v1

`POST /api/policy-intent` exige a origem HTTPS configurada, JSON e `X-Lapllace-Intent: policy-advisory` no modo público. Ative esse modo com `LAPLACE_POLICY_INTENT_PUBLIC=1` e uma chave exclusiva de 32 bytes em base64url em `LAPLACE_POLICY_INTENT_BROWSER_KEY`, no servidor. Um cookie assinado, `HttpOnly`, `Secure` e `SameSite=Strict`, isola o histórico consultivo por navegador por 24 horas. Análise e revisão públicas usam uma política de referência verificada do pool. O P11 com testemunhas de mercado exige uma sessão de mercado válida vinculada à análise. O handler mantém o modo anterior com cookie de mercado e Bearer autorizado para integrações existentes. Todo resultado usa `Cache-Control: no-store`.

| Body | Resposta HTTP 200 |
| --- | --- |
| `{"action":"analyze","text":"..."}` | `{schemaVersion:"1",reference,intent}`. `intent.stage` é `analysis` e `revision` começa em 0. Texto fictício com até 2.000 bytes UTF-8. |
| `{action:"review",analysisId?,revision?,candidateConfig}` | Mesmo envelope, com `intent.stage:"reviewed"` e revisão incrementada. Omita ID e revisão juntos para edição manual sobre a política vigente. |
| `{action:"compare",analysisId,revision,cases}` | O envelope P11 v1, para revisão explícita e de 1 a 12 testemunhas da sessão. |
| `{"action":"history"}` | `{schemaVersion:"1",studies:[{reference,intent}]}`, até 20 análises recentes da sessão autenticada. |
| `{"action":"reference"}` | `{schemaVersion:"1",reference,baseline}` com a leitura vigente, sem consumo de inferência ou criação de sessão. |

O DTO inclui alertas, candidata, diff, testemunhas de direção e proveniência. `generation` e `assessment` usam status e `provenance.source_mode` para separar origem live, replay e indisponibilidade. O fingerprint da candidata é SHA-256 do JSON normalizado. `reference.policyRef.configHash` é o hash on-chain da política vigente, conferido com os parâmetros ativos no bloco canônico. O relatório de P11 valida a mesma referência de política e de manifesto, inclusive o epoch. A revisão não ativa uma política.

Erros usam o envelope v1. HTTP 400 indica entrada inválida, 401 sessão inválida, 403 origem inválida, 404 análise fora do escopo, 409 revisão ou política stale, 429 análise em curso ou orçamento consumido e 503 indisponibilidade. O histórico e os rascunhos guardam somente projeções sanitizadas, sem texto bruto, credenciais ou payloads de provider.

O perfil pago começa desativado. Habilite `LAPLACE_POLICY_INTENT_LIVE=1` somente após confirmar destinatários e registrar o envelope aprovado. Configure `LAPLACE_POLICY_INTENT_APPROVAL_REF`, `LAPLACE_POLICY_INTENT_APPROVAL_UNTIL_UTC`, `LAPLACE_POLICY_INTENT_MAX_ANALYSES`, `LAPLACE_POLICY_INTENT_MAX_COST_MICROS` e `LAPLACE_POLICY_INTENT_COST_PER_ANALYSIS_MICROS`. Use micros da mesma unidade monetária do envelope e fixe a reserva superior para as duas chamadas. Em cada análise, o SQLite do G2 reserva a cota e o custo integral antes dos providers, inclusive se houver timeout ou recusa. O servidor mantém uma análise paga por volume em andamento, uma geração e uma avaliação por análise, sem retry, e um prazo total de até oito segundos. Cada request aos providers é limitado a 16 KiB e cada resposta a 64 KiB. Luna usa até 512 tokens de completion.

Provisione `LAPLACE_POLICY_INTENT_LUNA_ORIGIN` e `LAPLACE_POLICY_INTENT_LUNA_KEY` para Chat Completions de `gpt-6-luna`, e `LAPLACE_POLICY_INTENT_DECISION_ORIGIN` e `LAPLACE_POLICY_INTENT_DECISION_KEY` para System One de `Decision-1.1`. A revisão manual e o P11 continuam disponíveis sem chaves de inferência quando os demais requisitos de autorização e referência forem satisfeitos.

### XML auditável

O Consultor exporta eventos v1 com payload JCS e SHA-256. O importador separa inspeção determinística de interpretação paga. Use `POST /api/policy-intent` com `action: "interpret"`, `xml` e `X-Lapllace-Xml: 1`, no mesmo perfil anônimo já habilitado para análise. O servidor valida o documento e obtém a política atual antes de reservar a chamada. A candidata segue o contrato de revisão existente. [Esquema, limites e verificador](../../docs/operations/consultant-xml/README.md)

### Perguntas sobre o projeto

`POST /api/project-assistant` recebe `{question, history}` com o cabeçalho `X-Lapllace-Intent: project-assistant`, JSON e origem idêntica à do produto. Admitem-se até 800 caracteres na pergunta e quatro mensagens anteriores com papéis `user` ou `assistant`. A recuperação seleciona até quatro trechos. A resposta JSON pode trazer um resumo documental ou uma leitura direta da política de referência. No perfil Luna, a rota devolve NDJSON com os eventos `generating`, `delta` e `complete`. Se o Azure entregar JSON integral, chegam somente a espera e a resposta completa. Os IDs de fonte são conferidos contra os trechos recuperados. Solicitações de mudança continuam no contrato `/api/policy-intent`.

Pergunta, histórico e deltas ficam apenas na navegação e na requisição. O servidor conserva o contador de uso em `project_chat_grants`, separado do contador de políticas. O perfil usa a mesma origem e credencial Luna já configuradas no servidor, sem retry e com até 640 tokens de saída por pergunta. A rota devolve a base curada se o perfil estiver desativado, em uso, esgotado ou indisponível.

Para ativar a geração real, configure `LAPLACE_PROJECT_CHAT_LIVE=1` com `LAPLACE_PROJECT_CHAT_APPROVAL_REF`, `LAPLACE_PROJECT_CHAT_APPROVAL_UNTIL_UTC`, `LAPLACE_PROJECT_CHAT_MAX_QUESTIONS`, `LAPLACE_PROJECT_CHAT_MAX_COST_MICROS` e `LAPLACE_PROJECT_CHAT_COST_PER_QUESTION_MICROS`. Use a unidade monetária e o prazo do envelope correspondente. O perfil requer `LAPLACE_G2_PUBLIC_ORIGIN` HTTPS e o caminho persistente do SQLite existente. Nenhuma consulta reserva vaga transacional.

A lista permitida e as notas de curadoria ficam em [project-knowledge.json](../../docs/ai/project-knowledge.json). Revise cada afirmação e execute `node scripts/build-project-knowledge.mjs <SHA>` para extrair os trechos e gerar links fixados naquele commit. Confira a reprodução com `node scripts/build-project-knowledge.mjs --check`. O índice é compilado no app e pode ser consultado sem os provedores.

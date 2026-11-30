# JEV API e modelos no Azure Foundry — referências e decisões a validar

Data de consulta: 29/11/2026. O participante confirmou que JEV API é uma Decision API e que tem créditos nela e no Azure Foundry. A pesquisa pública encontrou o Jev AI (jev-ai.org), que parece corresponder à indicação; confirme que é o serviço da conta do participante. Nenhum endpoint autenticado foi chamado, nenhum saldo/deployment foi confirmado, e nenhuma chave é incluída neste pacote. Foundry de smart contracts (Forge/Cast/Anvil) é outra ferramenta, sem relação com o saldo Azure.

## JEV (Jev AI)

Fontes: [documentação](https://jev-ai.org/docs/), [decisions](https://jev-ai.org/docs/decisions/), [models](https://jev-ai.org/docs/models/), [authentication](https://jev-ai.org/docs/authentication/), [brief de integração](https://jev-ai.org/jev-api/).

A documentação descreve uma API de decisões tipadas, não chat: um `state` textual/JSON e até 20 perguntas por chamada; `noul` para estimativa binária, `choice` para categorias e `score` para níveis ordenados. A resposta inclui probabilidades. Modelos publicados na data: `jev-1.13` (default), `jev-1.14` (pinado) e `jev-latest` (alias móvel). Preferir versão pinada para evals. A página afirma latência típica e calibração; são descrições do fornecedor, não validação no domínio financeiro do LapLlace. Medir latência, qualidade, recusas, disponibilidade e custo reais.

Endpoint documentado: `POST https://jev-ai.org/api/v1/systemone/` (barra final evita redirecionamento). Bearer `JEV_API_KEY` exclusivamente no servidor. `questions` é objeto nome→questão; `choice.criteria` objeto de rótulos/descrições, `score.criteria` array de tiers. Validar tipos, limites, schema de retorno e política de retry/idempotência na documentação. Exemplo de payload **proposto, não executado**:

```json
{
  "model": "jev-1.14",
  "state": "Cláusula fictícia: só pode transferir depois de 30 dias. Configuração: carência de 30 dias a partir da emissão; o texto não define o marco inicial.",
  "questions": {
    "ambiguous_start": {"type":"noul","instructions":"O texto deixa indeterminado o evento que inicia a contagem da carência?"},
    "review_route": {"type":"choice","instructions":"Qual categoria de revisão melhor descreve a situação?","criteria":{"clarify":"Pedir esclarecimento sobre parâmetro ou marco inicial","review_policy":"Revisar incompatibilidade semântica clara","no_flag":"Não há lacuna aparente"}}
  }
}
```

A API usa probabilidades, não produz uma autorização contratual. Não utilizar resposta de IA para determinar se uma transferência é permitida, calcular concentração ou executar operações. Nunca incluir dados reais, PII ou chaves no `state`.

## Modelos no Azure AI / Microsoft Foundry

1. [Azure OpenAI Decisions API](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/decisions): documentação consultada descreve endpoint `/openai/v1/decisions`, `model` = nome da implantação compatível, `input` = evidência compartilhada, `questions` array, `predicate`, `choice`, `score`; `gpt-6-luna` indicado como suportado nessa API. Confirmar disponibilidade regional/recurso e créditos.
2. [Microsoft-Decision-1.1](https://learn.microsoft.com/azure/foundry/foundry-models/how-to/use-foundry-models-microsoft-decision): outra família de decision model no Foundry, com endpoint `<resource-endpoint>/providers/microsoft/v1/systemone`, `state` e perguntas nomeadas, tipos `noul`, `choice`, `score`. Não confundir com Azure OpenAI Decisions. Confirmar nome/versão e deployment no portal.
3. [Structured Outputs](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/structured-outputs): se for útil gerar JSON arbitrário com rascunho de política, usar modelo/endpoint que suporte schema estruturado. Não forçar a Decision API a produzir objeto de política ou parecer livre.
4. [Catálogo de modelos Foundry](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/overview): pesquisar modelos disponíveis, comparar custo, latência, região e termos. Não assumir que todo crédito cobre qualquer deployment.

## Proposta de integração, não obrigação

- `DecisionProvider` interno com input sintético, question-set versionado, `AdvisoryStatus` avaliado/revisão/indisponível, metadados de provider, deployment, versão, input hash, latência e usage observado. Adapter JEV e adapter Azure separados; validação de schema e timeouts; sem função de assinatura acessível ao modelo. Um primário e um comparador se houver ganho. Desligar ou degradar para revisão manual quando indisponível. O P0 não depende de IA.
- Usar JEV para triagem semântica e avaliações delimitadas; Azure para comparador independente e/ou extração estruturada de cláusulas, se a tarefa justificar. Considerar Microsoft-Decision no benchmarking. Não confundir consenso de modelos com prova; ambos podem errar de modo correlacionado.
- Spikes: confirmar endpoints, autorização, modelo/deployment, custo, limites e disponibilidade; chamada mínima com fixture; erros 401/402/429/timeout, outputs inválidos e abstinência. Testar modo disabled. Não divulgar segredo em PR/log, não rotacionar contas para contornar limites. Configurar limite por ambiente e sessão.
- Evals: dataset 30–50 exemplos sintéticos se viável; rótulos humanos e holdout, ambiguidades, inconsistências, parâmetros ausentes, combinação de cláusulas, entrada fora de escopo e instruções injetadas no texto. Comparar baseline manual/determinístico e cada provider; acurácia por classe, precisão/recall de flags, falsos negativos/positivos, taxa de revisão/abstinência, p50/p95, custo observado. Separar replay/cache de inferência real. Não inventar resultados.

Uso de créditos: proposta inicial de 50% evals e ajustes, 25% integração, 15% demo pública e 10% reserva — percentuais ilustrativos; o agente deve otimizar conforme saldo, custo e qualidade. Limitar requisições públicas. Nenhum modelo é autoridade final de execução ou responsável por ativar política.

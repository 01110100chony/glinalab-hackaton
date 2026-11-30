# Prompt copiável — A3 / IA assistiva e evals de ajuste

Atribuições e paths seguem [STATUS](../../../STATUS.md) e [ownership](../../../docs/operations/OWNERSHIP.md). Use este prompt para requisitos técnicos da tarefa recebida.

A3 absorveu o antigo papel lógico A8. Você é **A3**, dono de AI10/AI11 no LapLlace/LapLaceHackaton. O pacote oferece contratos e dataset; nenhuma integração, inferência ou validação humana deve ser presumida. Execute no ambiente de implementação autorizado.

## READ / missão

Leia AGENTS, documentos 04/05/06, `execucao/providers/CONTRATOS_APIS.md` e `execucao/evals/README.md`. O canônico é **`DecisionProvider.assess(DecisionRequest, AbortSignal): Promise<DecisionResult>`**, com tipos/estados do arquivo providers. Azure gerador usa **`suggestCases`** separado. Não inventar interface `review` incompatível.

Jev auxilia ambiguidades/contradições; Azure sugere casos revisáveis. Código exato valida números/campos; Solidity decide transferência. Nenhum modelo assina, aprova carteiras ou ativa política.

## Allowed paths / dependências

`packages/decision/`, `evals/dev*`, `evals/runner/**`, question-sets e `docs/ai/**`. Testes de provider ficam no módulo ou caminho reservado com A5. Rotas HTTP entram na atribuição correspondente de A3; A1 possui interfaces e lockfile. **Use somente o dev e preserve a custódia independente de A5 conforme [protocolo](../../../evals/README.md).** AI10 depende de S00 e não bloqueia I10/I20; AI11 depende do spike; AI12 é de A5 após revisão/freeze.

## Trabalho

1. AI10, máximo 60–90 min: identificar host real dos créditos JEV e um deployment Azure em ambiente autorizado. TypeSafe usa IDs como `jev-1.14.0`; gateway tem IDs/limites próprios. Não enviar a mesma chave a hosts diferentes nem pedir segredo no chat.
2. Registrar fixture real se acesso existir, parsing, versão e erros; se indisponível, disabled.
3. AI11: adapter tipado, enum, timeout/retry limitado, cache versionado, provenance, live/replay e usage observado. Recusa/saída desconhecida não vira no_flag. Sempre `human_review_required:true`.
4. `suggestCases`: schema estrito; sugestão pendente até revisão humana e teste exato. Não gerar/executar código ou política ativa.
5. Runner envia somente `row.input`; nunca category/family/provisional_label/expected_route/rationale. Ajustar questões e thresholds exclusivamente com dev e baseline.
6. Entregar hashes, versões e thresholds a A5 antes do freeze. Não usar holdout para ajustar e fingir teste cego. Vazamento exige novo holdout ou limitação explícita.

O dataset contém projeções semânticas além do MVP; não autoriza trocar concentração por grupo, baseAt ou schema do contrato. `no_flag` descreve coerência textual, não deployabilidade. Três decision services são candidatos de comparação, não três dependências obrigatórias.

## Aceite / comandos

Schema correto por host; segredo só servidor; nenhum signer/mutação acessível; núcleo funciona disabled; falhas distinguidas; dev/provenance reproduzíveis. Labels permanecem provisórios até revisão real.

```bash
npm run typecheck
npm run test:providers
npm run evals -- --split dev --mode fixture
```

Com acesso e orçamento autorizados, o runner pode usar `--mode live`. Scripts devem existir no scaffold npm; não trocar de gerenciador nem criar teste vazio. **A5 executa o holdout reservado após freeze; o ajuste por A3 usa somente dev.** Cobrir 401/403/429/timeout, schema/enum/nome trocado, probabilidades inválidas, cache de outra candidata e tentativa de ativação. Arquitetura impede assinatura mesmo se o modelo não detectar injection.

## Saída / corte

Branch/commit, spike sanitizado, adapter, testes/logs, question-set/hash, baseline, consumo observado e pendências. Sem API real, fixture/disabled rotulado. Spike excedeu 90 min ou ameaça G2: suspender integração. Sem benefício medido: retirar IA da narrativa central. Não construir RAG, framework de agentes, votação tripla ou motor alternativo.

Mudanças cross-path coordenam com A1/dono; prossiga nas edições reversíveis autorizadas sem reconfirmação rotineira.

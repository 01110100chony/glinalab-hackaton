# LapLlace · Resultado da rodada D09

**Branch** `feat/d09-product-excellence` · **Base** `a2d554885f29d72fa1eb3cac5905cb96ed4b513e` · **Recomendação** `RECOMMEND_REFINEMENT`

A PR #2 é a base do diff desta rodada por oferecer a entrada histórica do Mercado e a interpretação da frase da banca. A main pública `33b7c5cc6cb5a15b14c339fa0c6699c676c3cabd` é ancestral da base. O release observado no Railway conservou sua própria evidência e os links públicos da submissão. A revisão final de A5 segue necessária para integrar o acabamento. [Diagnóstico](d09-product-excellence-audit.md) · [Priorização](d09-product-excellence-roadmap.md) · [PR #2](https://github.com/01110100chony/glinalab-hackaton/pull/2)

## Entrega

| Mudança | Comportamento verificado |
| --- | --- |
| Transferir | O primeiro atalho preseleciona **Jurisdição bloqueada**. A consulta é acionada separadamente e o veredito exibe a regra e a orientação de selecionar destinatário em jurisdição permitida. |
| Mercado e Passport | O segundo atalho abre Mercado. A prova do lote 0712 fica disponível com 401 de leitura do livro. A soma do total de 32,34 USDf tem vínculo direto de 31,6932 USDf ao **Transfer #13**, que recebe foco e mostra 31.693.200 atoms. |
| Políticas | O terceiro atalho abre o estudo contextual do Passport. O exemplo preenche o pedido literal da banca, sem iniciar análise. No teste, o estudo preserva USDf, carência e jurisdições, muda de 25% para 10% em EURf, passa por revisão e apresenta a consequência local para 30 EURf. Ao voltar, a política histórica e o link do recibo permanecem iguais. |
| Pitch | A sequência passa a ser Transferir, Mercado/Passport e Políticas no roteiro, nas legendas e nos slides. O guia descreve o modo manual e a simulação local caso o consultor esteja indisponível. |
| Proveniência | A Central identifica `1a94ade` como um ensaio histórico e vincula o registro de promoção. O caso funciona em PT-BR e EN com JavaScript desabilitado. |

## Evidência e limites

- **PROVEN_LOCALLY.** Playwright passou 57 cenários de API, E2E e acessibilidade. A jornada nova usou um contexto anônimo recém-criado, teclado e mouse. A leitura G1 foi interceptada, Mercado recebeu 401 e os dados do Passport vieram do snapshot versionado. O teste permitiu apenas referência, análise e revisão simuladas do consultor, além das leituras G1 e G2. Emissão, ativação, admissão e envio ficaram fora das requisições do percurso. A suíte também cobre 503, perda de RPC e movimento reduzido.
- **PROVEN_ON_RAILWAY.** Em Chromium com todas as APIs da página interceptadas, a landing e o Passport publicado responderam 200. A versão publicada exibiu 32,34 USDf e o Transfer #13, com zero cookies naquele ensaio de leitura. A análise pública do consultor tem prova histórica bilíngue e pode depender de referência, janela, quota e disponibilidade. A rodada atual usou fixture no consultor e dispensou nova geração hospedada. Uma análise hospedada pode criar o cookie consultivo, separado da admissão operacional. [Aceite histórico do consultor](../evidence/consultant-xml-railway.md)
- **PROVEN_ON_SEPOLIA.** O histórico G2 usa o mesmo hash confirmado do lote 0712. O bloqueio de jurisdição no primeiro passo é uma consulta. A prévia histórica do Passport preventivo trata outra carteira, sem aprovação. [Prova G2 e gás](../evidence/s02-gas.md#e11--aceite-g2-do-lote-0712) · [Fechamento G1 e prévia](../evidence/d09-closeout.md)
- **SIMULATED.** A comparação em Políticas avalia casos sintéticos no cenário rotulado de referência mista. O estudo preserva o recibo histórico e fica sem publicação. A indisponibilidade de referência em um volume que ainda não inicializou as tabelas G2 é uma hipótese levantada por A3 na leitura do backend. A hipótese segue sem reprodução nessa configuração e depende do dono do backend.
- **Gates locais.** Build, lint, tipos, verificação de fixtures e licenças passaram. A suíte unitária registrou 145 aprovados de 149, quatro pulados. A suíte de provedores registrou 32 aprovados. O projeto Playwright de visita pública passou 3/3 ao apontar as verificações legadas de transferência para `/?view=transfer`, pois a base já abre a apresentação em `/`. Os avisos conhecidos de tracing do Next estão nos dois hosts de Mercado e antecedem o delta. Foundry isolado ficou fora desta rodada de apresentação. O gate Linux do candidato é acompanhado no GitHub.

### Comparação e capturas

Na landing publicada, **Abrir menu de seções → Transferir → selecionar jurisdição → Consultar regras** exige quatro acionamentos. No candidato, o atalho da banca e **Consultar regras** exigem dois. No Passport publicado, selecionar a perna do vendedor e abrir o evento exige dois acionamentos. No candidato, o valor na soma abre o evento em um. A contagem descreve ações na interface, sem inferência sobre tempo ou pontuação da banca.

| Captura | Ambiente |
| --- | --- |
| [Antes, desktop 1440](d09-product-excellence/landing-publicada-1440.png) | Landing do Railway, PT-BR, Grafite & Jade. |
| [Depois, desktop 1440](d09-product-excellence/landing-candidato-1440.png) | Build local, PT-BR, Grafite & Jade. |
| [Depois, celular 390](d09-product-excellence/landing-candidato-390.png) | Build local, PT-BR, Grafite & Jade. |
| [Depois, celular 320](d09-product-excellence/landing-candidato-320.png) | Build local, EN, Alabaster. Os controles da barra superior quebram em duas linhas e os atalhos ficam inteiros. |

A largura de 320 px foi verificada com as dimensões do botão de menu e a largura do documento, além da inspeção visual. O PDF regenerado foi renderizado e conferido nas cenas alteradas. [WCAG 2.2 · Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) · [Pitch em PDF](../demo/slides-d09.pdf)

## Revisão e integração

- **A1** implementou e executou os gates. **A2** decodificou independentemente os eventos históricos, conferiu a consulta G1 e confirmou a separação entre a candidata e a política do aceite. **A3** revisou o diff consultivo e o roteiro. O parecer resultou em uma alternativa manual documentada, verificação explícita da proveniência local e retorno ao mesmo recibo com a mesma política no E2E. **A5** recebeu o pedido de revisão adversarial no Orca em `msg_5797a62bbd09`. A entrega permanece na fila por limite de uso da sessão. O handoff é reproduzível pelo relatório e pelo teste `three-step D09`.
- O delta funcional está no frontend. Contratos, abordagens de envio e reconciliação, reservas, APIs, schemas, ABI, lockfile, CI e produção mantêm os insumos da PR #2. O exercício não consumiu vagas reais nem enviou transações. A validação de API reutilizou dados de teste isolados.
- Manter o acabamento em rascunho para revisão de A5 e gates do candidato. Se a PR #2 entrar antes, conferir a nova base e retargetar a PR de acabamento. O release submetido pode seguir pelo corte publicado e pelo pitch pronto da equipe.

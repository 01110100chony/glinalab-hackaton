# LapLlace · Diagnóstico competitivo D09

Em 03/12/2026 a main pública era `33b7c5cc6cb5a15b14c339fa0c6699c676c3cabd`. A main do checkout original, configurado para o espelho `glinalab-laplace`, estava em `69b17f55cbc2818ec44ab5a6a3cb1740088dd7ea`. A PR #2 estava aberta, sem conflito reportado pelo GitHub, em `a2d554885f29d72fa1eb3cac5905cb96ed4b513e`, com Bootstrap e Q10 verdes. O Railway respondeu HTTP 200 na landing, no Passport e no health de versão 1. A identificação de `33b7c5c` como runtime publicado vem do registro de promoção. [PR #2](https://github.com/01110100chony/glinalab-hackaton/pull/2) · [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/47131175682) · [Q10](https://github.com/01110100chony/glinalab-hackaton/actions/runs/47131166142) · [Fechamento do release](../evidence/d09-closeout.md)

O D09 pede quatro regras no ativo, negativa explicável em português, transferência entre verificados, mercado fictício com formação de preço, histórico e provas em testnet. O nível difícil acrescenta governança, testes por propriedades, gás, simulação econômica e lastro. O Anexo III distribui 20 pontos por Impacto, Criatividade, Validação, Relevância e Apresentação, com 10 adicionais pelo check-in elegível. O estado do bônus e o selo **Projeto enviado** dependem do portal da equipe. A submissão oficial encerra em 04/12 às 23h59 BRT. O freeze operacional registrado em `STATUS.md` foi às 12h BRT de 03/12, com janela para correções, acabamento, evidências, testes e pitch. [Edital e Anexo III](../../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026.pdf) · [Enunciado D09](../../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/D09_enunciado_integral_extraido.md) · [Estado operacional](../../STATUS.md)

## O que a PR #2 já cobre

O diff e o relatório do Dot cobrem o tratamento do 401 de leitura no Mercado, a liquidação histórica no cabeçalho, a passagem de Transferir aos comprovantes, o roteamento da frase da banca para análise, a explicação do denominador de concentração e a coerência de release. O relatório registra 78/100 no ensaio recebido, com navegador e provedores interceptados no reteste do candidato. A rodada atual parte desse candidato para poder usar seus links e seu classificador, com diff isolado. [Relatório da PR #2](d09-jury-feedback.md)

## Superfícies do produto

| Superfície | Evidência e maturidade da base | Lacuna ou oportunidade |
| --- | --- | --- |
| Landing | **PROVEN_ON_RAILWAY** · Entrada anônima, menu, checklist e montagem. | O caminho até a primeira consulta começa por um menu ou entrada genérica. Um roteiro curto ajuda a banca a repetir o pitch. Risco visual baixo com o layout existente. |
| Início | **PROVEN_ON_RAILWAY** · Entrada para perguntas, fontes e XML. | Mantém utilidade para exploração livre. Colocar o Copiloto no começo do roteiro desloca as provas do núcleo. |
| Assistente | **PROVEN_ON_RAILWAY**, **PARTIAL** · Respostas com fontes em PT-BR e EN em ensaios históricos. A formulação do Dot tem reteste focado da PR #2 com fixture. | Holdout e consistência em uso humano continuam abertos. O ganho imediato vem de reaproveitar a frase e o fluxo existentes. |
| Transferir | **PROVEN_ON_SEPOLIA** e **PROVEN_ON_RAILWAY** · Leitura pública e transferência G1 confirmada em caso separado. A jurisdição bloqueada tem `eth_call` e ação sugerida. | A negativa controlada por falta de aprovação segue **SIMULATED**. Mostrar explicitamente “consulta sem envio” e abrir a rota bloqueada por padrão reduz erro de percurso. |
| Mercado | **PROVEN_ON_SEPOLIA** e **PROVEN_ON_RAILWAY** · Oferta, proposta, duas autorizações, preço e aceite G2 do lote 0712, com histórico público. | Disponibilidade de escrita é operacional e variável. O caminho de avaliação pode usar o histórico confirmado sem admissão. A reversão integral do G2 tem prova em Anvil. |
| Políticas | **PROVEN_ON_RAILWAY** na geração e revisão consultivas ensaiadas. A comparação de impacto no produto é **SIMULATED** e a governança tem prova **PROVEN_LOCALLY**. | O pool segue sem vínculo do MarketLens. A explicação deve preservar a independência entre a candidata e a política histórica do recibo. |
| Economia | **PROVEN_LOCALLY**, **SIMULATED** · Cenários e regras de preço, comparação de venda e resgate. | Impacto em adesão ou economia de negócio permanece **NOT_VERIFIED**. |
| Lastro | **PROVEN_LOCALLY** · Oito testes do piloto Anvil de um ativo separado. Railway registrou 503 para o snapshot. | Lastro em Sepolia é **NOT_VERIFIED**. O piloto local sustenta a demonstração rotulada. |
| Evidências | **PROVEN_ON_RAILWAY** na apresentação do catálogo, que inclui provas Sepolia, Anvil e CI. | O item Railway de `1a94ade` precisa indicar o caráter histórico e apontar à fonte do ensaio. |
| Compliance Passport | **PROVEN_ON_RAILWAY** para a leitura. G1 e G2 **PROVEN_ON_SEPOLIA** nos recibos históricos. | O pagamento do vendedor fica a dois acionamentos na base. Elegibilidade histórica individual foi **NOT_IMPLEMENTED** como reconstrução e permanece identificada como tal. |
| XML auditável | **PROVEN_ON_RAILWAY** em exportação, reimportação, digest e estado `not-executed`. | O digest verifica integridade do conteúdo. A autoria é declarada e o XML permanece consultivo. |
| Navegação | **PROVEN_ON_RAILWAY** · Links e rotas públicas antes de qualquer admissão. | Há pontos de entrada independentes e ordem pouco evidente. Os três atalhos dão uma sequência sem bloquear a exploração livre. |
| Temas | **PROVEN_LOCALLY** · Tokens e suíte de Passport incluem mudança de tema e movimento reduzido. | O caminho novo precisa refluír em 320 e 390 px e manter foco visível nos temas testados. |
| Internacionalização | **PROVEN_ON_RAILWAY** no consultor e XML ensaiados nos dois idiomas, **PARTIAL** como cobertura geral. | Validar também rótulos, orientação e frase do roteiro em inglês no candidato. |

Fontes por camada e roteiro da prova. [Matriz D09](../evidence/d09-delivery-evidence.md) · [Rodada 0712](../evidence/preview-07-12.md) · [Aceite XML bilíngue](../evidence/consultant-xml-railway.md) · [Avaliação técnica do Passport](compliance-passport-assessment.md)

## Saúde do projeto

| Dimensão | Estado | Base do parecer |
| --- | --- | --- |
| Frontend | HEALTHY_WITH_WARNINGS | Navegação e estados principais exercitados. A aplicação publicada antecedia o refinamento da PR #2. |
| UX/UI | HEALTHY_WITH_WARNINGS | O Dot completou sete tarefas. Descoberta de prova motivou intervenção de acabamento. |
| Backend | HEALTHY_WITH_WARNINGS | Há prova de persistência e isolamento em ensaios. O fechamento registra um intento G1 em UNKNOWN, protegido. |
| Blockchain | HEALTHY_WITH_WARNINGS | Recibos G1 e G2 confirmados. Negativa controlada e aceite negativo em Sepolia seguem pendentes. |
| Segurança | HEALTHY_WITH_WARNINGS | Regras, atomicidade e isolamento têm verificações específicas de teste. Segurança de produção e conformidade regulatória permanecem fora da prova. |
| IA | HEALTHY_WITH_WARNINGS | Consultiva, com fontes e revisão, observada em PT-BR e EN. Holdout e efeito sobre banca sem medição. |
| Políticas | HEALTHY_WITH_WARNINGS | Revisão consultiva e comparação local disponíveis. Cobertura do Lens no pool pendente. |
| Compliance Passport | HEALTHY | Três casos explicitamente delimitados e rastreáveis. Os dois confirmados têm recibo, e o preventivo tem simulação sem envio. |
| Evidências | HEALTHY_WITH_WARNINGS | Artefatos canônicos disponíveis. A identificação do ensaio Railway antigo merece correção de apresentação. |
| Performance | NOT_VERIFIED | Houve histórico de tempo de leitura do Mercado e de resposta de serviços. Esta rodada carece de perfil de campo comparável. |
| Testes | HEALTHY_WITH_WARNINGS | Suites e cenários automatizados cobrem os invariantes e a navegação. Q21 humano segue aberto. |
| CI | HEALTHY | Bootstrap e Q10 verdes no SHA confirmado da PR #2. |
| Railway | HEALTHY_WITH_WARNINGS | Health e rotas públicas responderam. O snapshot de Lastro tem indisponibilidade documentada e a capacidade transacional pode variar. |
| Submissão | NOT_VERIFIED | Sete campos e pitch alternativo preparados. Gravação do portal, selo e bônus dependem de confirmação da equipe. |

O fechamento do D09, as provas de atomicidade e a matriz de aceite sustentam o parecer. [Fechamento](../evidence/d09-closeout.md) · [Atomicidade Anvil](../evidence/i20-anvil.md) · [Guia de submissão](../demo/submissao-d09.md)

# LapLlace · Seleção de melhorias D09

Prioridade da rodada após o freeze operacional de 03/12 às 12h BRT. O roteiro guiado pedido pela equipe é acabamento de uma experiência pública existente. O release submetido segue independente da avaliação desta branch.

| ID | Oportunidade | Benefício comprovável | Critério | Esforço | Risco | Prioridade |
| --- | --- | --- | --- | --- | --- | --- |
| P1 | Roteiro de três passos da entrada ao pitch | A banca chega à consulta bloqueada, ao histórico G2 e à simulação pelos atalhos que encontra no primeiro contato. | Relevância, Apresentação, Validação | Baixo | Baixo | HIGH_VALUE_LOW_RISK |
| P2 | Clique no valor do vendedor abre o evento | A banca parte da conta de 32,34 USDf e chega ao evento ERC-20 do vendedor em um acionamento. | Validação, Criatividade, Apresentação | Baixo | Baixo | HIGH_VALUE_LOW_RISK |
| P3 | Identificar corretamente o ensaio Railway na Central | A evidência de `1a94ade` fica vinculada ao registro histórico de promoção, com escopo verificável. | Validação, Apresentação | Baixo | Baixo | HIGH_VALUE_LOW_RISK |
| P4 | Pesquisa Q21 consentida | Observação independente de compreensão da negativa, do evento e do alcance da candidata. | Impacto, Validação | Moderado | Moderado | HIGH_VALUE_MODERATE_RISK |
| P5 | Novo modo da banca, canvas ou tour sobreposto | A jornada acabaria repetindo seções e exigindo mais estado de navegação e acessibilidade. | Apresentação | Moderado | Moderado | REJECTED |
| P6 | Ampliar o conhecimento do Copiloto nesta rodada | A PR #2 já corrige a falha observada pelo Dot. Sem avaliação independente nova, o benefício adicional é incerto. | Impacto | Moderado | Moderado | LOW_VALUE |
| P7 | Lastro, Lens ou negativa minerada adicionais | Expandiria a comprovação real e exigiria ações e configuração do núcleo protegidas nesta rodada. | Relevância, Validação | Alto | Alto | POST_HACKATHON |

### Como cada hipótese será julgada

- **P1.** A landing da PR #2 exige caminho indireto e escolha manual antes da consulta negativa. Atalhos em ordem, destino preselecionado e a mesma sequência no pitch conectam regras, prova e estudo. A banca deve conseguir reproduzir os três passos em um contexto novo. Os testes devem bloquear qualquer requisição de admissão ou escrita transacional e conferir que a revisão preserva os parâmetros além do teto de EURf.
- **P2.** O total e o evento já existem no Passport, porém o caso do vendedor requer selecionar a perna antes de abrir o evento. O vínculo direto usa o log do snapshot canônico e deixa a relação entre preço pago e evidência observável. A validação exige foco no log #13 e valor de 31.693.200 atoms, preservando a inspeção das demais pernas e o recibo do lote correto.
- **P3.** O rótulo genérico de runtime verificado induz leitura corrente de um SHA histórico. O catálogo passa a indicar o ensaio e abrir sua fonte de promoção. A validação compara o destino do link com o registro oficial e checa a apresentação nos dois idiomas.
- **P4.** A observação do Dot e as regressões automatizadas apontam problemas de descoberta. Uma rodada consentida verificaria se pessoas conseguem explicar a jurisdição, localizar o evento e distinguir simulação de publicação. A coleta requer participantes e execução por A5/equipe. [Protocolo Q21](../operations/Q21.md)

P1 e P2 compartilham o mesmo percurso e têm baixo custo de reversão. P3 corrige proveniência na própria fonte da interface e é independente. A PR #2 fornece a entrada histórica do Mercado e o tratamento do pedido regulatório. Nenhuma proposta selecionada altera permissões, contratos ou termos econômicos.

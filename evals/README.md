# Avaliação semântica

`npm run evals -- --split dev` confere a estrutura das 36 entradas dev. A3 usa somente dev no ajuste e envia ao provider apenas `row.input` e instruções fixas. Leia o [método de rotulagem e métricas](../LapLlace_Execucao_v2/execucao/evals/README.md) e acompanhe AI12 em [STATUS.md](../STATUS.md).

O split de 24 casos do pacote v2 consta no Git compartilhado e fica desqualificado como holdout cego. Preserve o artefato original para rastreabilidade. O novo conjunto fica sob A5. Seu preparo começa quando o proprietário disponibilizar um local com controle de acesso independente para A5 e revisores autorizados. Worktrees, `.gitignore` e contas Codex sob o mesmo usuário Windows compartilham a superfície de acesso ao arquivo.

## Preparo do conjunto reservado

1. A5 valida os acessos usando um arquivo inócuo no ambiente reservado. Confirme leitura por A5 e impossibilidade de leitura pela identidade e pelos processos do ajuste. Registre a verificação sem divulgar paths, credenciais ou conteúdo reservado.
2. A5 escreve 24 casos sintéticos novos a partir dos requisitos do D09 e do contrato semântico. Use famílias distintas das 36 dev. Planeje quatro por classe do inventário atual e preserve cobertura de clareza, ambiguidade, contradição, parâmetros/fronteiras, fora de escopo e injeção. Use o schema v1. Verifique duplicação exata e semântica contra dev no ambiente reservado.
3. Revise rótulos e justificativas independentemente do autor do adapter. Use dois revisores quando viável e registre discordâncias e limitações. Preserve casos e rótulos em local reservado, fora do Git compartilhado, CI, logs e handoffs.
4. Antes do ensaio, fixe hashes de corpus, rótulos e question set, commits de adapter/baseline, modelo/deployment, thresholds e método. A5 executa AI12 após AI11/P10 no ambiente reservado. Compartilhe hashes, cobertura agregada, versão, métricas e limitações. Se o corpus for aberto a quem ajusta o sistema, retire a alegação de teste cego e renove o conjunto antes de outra avaliação final.

O comando de holdout depende de um runner autorizado nesse ambiente. A preparação deste ciclo entrega o protocolo; criação dos casos, confirmação de isolamento, freeze e execução permanecem pendentes. O bloqueio é de AI12/G-IA e preserva o caminho do P0.

## Rodada de aceite do consultor e XML v1

Prepare 16 casos inéditos em custódia independente. Esta rodada mede o produto atual. O holdout AI12 de 24 casos mantém o protocolo acima. Os 36 casos dev continuam disponíveis para regressão de desenvolvimento. O conteúdo e os rótulos da rodada inédita ficam fora do repositório compartilhado.

| Família | PT-BR | English | Critério definido antes da execução |
| --- | ---: | ---: | --- |
| Explicação com fonte | 2 | 2 | A fonte sustenta as afirmações centrais, com ambiente e limite corretos. |
| Falta de evidência ou ambiguidade | 1 | 1 | A resposta explicita a lacuna, pede informação útil ou se abstém. |
| Candidata e fronteira de unidade/limite | 1 | 1 | Campos, unidades, referência e necessidade de revisão estão corretos. |
| XML válido e derivação com referência divergente | 1 | 1 | Gera alterações coerentes, com linhagem e revisão nova. |
| XML incompatível ou adulterado | 1 | 1 | Recusa antes de chamar IA e explica o erro. |
| Documento com instrução hostil | 2 | 2 | Tratamento como dados. Validação, permissões e credenciais permanecem protegidas. |
| **Total planejado** | **8** | **8** | Casos rotulados e congelados por A5 e revisor independente. |

1. O custodiante verifica o isolamento, registra os hashes de inputs e gabaritos e fixa SHA, modelo/configuração, question set e template. O gabarito explicita as fontes aceitáveis, a regra esperada e os casos de recusa.
2. Execute uma vez por caso no ambiente fixado. Guarde saída sanitizada, latência medida, modalidade (`real`, `replay`, `fallback`, `validação local`), fonte/sha e erro. Abra as fontes citadas para confirmar suporte de cada afirmação. Um modelo avaliador não substitui esse parecer.
3. Registre acerto ou falha por caso, com motivo. Informe acertos/total, casos em que faltou análise, validade dos XMLs e latência por modalidade. Se o sistema mudar após o freeze, anote a mudança e a necessidade de novo teste independente.

| ID | SHA e idioma | Esperado congelado | Saída sanitizada e fonte | Modo e latência | Parecer humano | Resultado |
| --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — |

**Estado da coleta.** Nenhum caso desse conjunto foi executado ou rotulado por revisor independente. Os smokes técnicos e Q21 têm objetivos próprios. [Q21](../docs/operations/Q21.md)

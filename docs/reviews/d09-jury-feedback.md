# D09 · Retorno da banca e correções

**Base pública:** `33b7c5cc6cb5a15b14c339fa0c6699c676c3cabd`, release com Q10 concluído. **Candidato:** `fix/d09-jury-feedback`. O Dot relatou 78/100 e sete tarefas concluídas. Esse é o resultado independente recebido, sem reavaliação humana nesta rodada. [Identidade e provas do release](../evidence/d09-closeout.md) · [Guia de submissão](../demo/submissao-d09.md)

## Problemas e decisões

| Decisão | O que foi confirmado na base | Causa e correção |
| --- | --- | --- |
| FIX_NOW · Mercado | Em aba anônima, o livro retorna 401. A tela exibia “O lease não autoriza” e “Tentar novamente” antes do histórico. Esse 401 é esperado sem papel. | O painel tratava a falta de autorização como indisponibilidade. Agora tem estado de exploração pública e link do lote 0712 no cabeçalho, inclusive durante a leitura. O fluxo com problema técnico conserva a mensagem e a ação de retry. A admissão continua explícita. |
| FIX_NOW · Intenção | O classificador da base devolveu `question` para a frase completa do Dot e para “Proponha uma mudança no limite”. Os comandos diretos já funcionavam. | A detecção começava no verbo e faltavam verbos de proposta. O classificador reconhece o contexto do ativo, cortesia e pedidos de proposta antes do verbo. A intenção original segue íntegra para o fluxo de análise. Perguntas e hipóteses ficam no conhecimento. Parâmetros ausentes pedem esclarecimento antes de qualquer chamada de análise. |
| FIX_NOW · Conhecimento | O trecho de regras recuperado pelo Copiloto dizia que “a consulta exige um lease”, no contexto do preflight da sessão. A explicação do denominador só aparecia de forma abreviada no resumo. | A fonte versionada começa pela diferença entre consulta pública, sessão e envio. Explica que o numerador é o saldo agregado do grupo nesse ativo e o denominador é a oferta fixa do mesmo ativo. As versões PT-BR e EN e a instrução do provedor distinguem esses escopos. O teste cobre material recuperado, sem uma resposta artificial para frases específicas. |
| FIX_NOW · Jornada | Em Transferir, os links públicos do veredito levavam à prova da consulta ou a implantações, sem um caminho direto ao G1 confirmado. | A rota de consulta oferece o comprovante G1. O seletor existente leva a G2 e a aba Política leva ao estudo. A descrição principal do Passport fala dos movimentos e das evidências disponíveis. O detalhe continua indicando elegibilidade histórica não reconstruída. |
| FIX_NOW · Submissão | O fechamento ainda chamava `0510e6f` de runtime vigente. Os slides não diziam que a alteração de 25% para 10% era uma proposta. | Guia e slides distinguem N3 histórico, N4 publicado, recibos Sepolia, consulta e Anvil. O slide de liquidação aponta para o Passport. Os sete campos continuam prontos. O selo e o conteúdo gravado no portal dependem da equipe. |
| DOCUMENT_ONLY · Impacto | A primeira mensagem podia deixar o público-alvo implícito. O pitch já oferece espaço curto para ligar problema e prova. | O resumo descreve participantes e operadores, a explicação da negativa e a inspeção do que foi executado. A interface existente oferece as provas. Benefício de tempo, adoção ou economia depende de avaliação posterior. |
| DEFER · Evidência ao vivo | A inferência com as frases da nova avaliação não foi repetida no provedor. Consultas públicas, recibos e XML histórico foram verificáveis. | O candidato foi exercitado com respostas e schemas de teste. Lastro em Sepolia, publicação de candidata e negativa minerada exigiriam outra operação. |
| REJECT · Expansões | O problema era de descoberta, recuperação de contexto e roteamento. | O delta usa as rotas, o registro XML e a revisão existentes, sem novas dependências técnicas. |

## Oito tarefas de regressão

Use acesso anônimo e preserve as admissões. Em local, o caso bloqueado é um retorno de consulta interceptado. G1 e G2 usam os snapshots autênticos e os links canônicos. A resposta estruturada de política é um fixture do provedor. Os testes exercitam a integração e a interpretação visível.

| Tarefa | Como conferir | Diferença observável |
| --- | --- | --- |
| 1. Encontrar quatro regras | Transferir → consultar → abrir as regras no veredito. Confira participantes, jurisdição, carência e concentração. | A trilha tem um ponto de partida compartilhável no guia. |
| 2. Compreender o bloqueio | Selecione a rota de jurisdição bloqueada e leia o veredito. | A negativa continua preventiva e distingue elegibilidade de envio. |
| 3. Encontrar transferência confirmada | No veredito, abra o comprovante G1. | O recibo G1 ficou a um clique da consulta. |
| 4. Identificar valores da liquidação | Escolha “G2 · Liquidação” no Passport ou abra o link no cabeçalho de Mercado. | 30 EURf, 31,6932 USDf e 0,6468 USDf ficam acessíveis sem sessão. |
| 5. Abrir evento do pagamento | Selecione o pagamento ao vendedor e abra `Transfer #13`. | O foco chega ao evento associado aos 31.693.200 atoms de USDf. |
| 6. Solicitar candidata de concentração | Envie a frase do Dot em Início. A análise recebe o texto íntegro e retorna uma candidata com 1.000 bps no fixture. | A frase deixa de desviar para o chat de conhecimento. |
| 7. Identificar estado da candidata | Examine a candidata e a ação “Revisar proposta”. Confira a revisão consultiva e a comparação local. | A revisão mantém o estado separado da autorização e da ativação. |
| 8. Exportar e entender encerramento | Exporte o XML e reimporte. Confira digest, revisão e execução. | O registro de teste preserva `not-executed`. O digest verifica a integridade e a autoria continua declarada. |

Os detalhes da simulação de impacto, vínculo histórico e digest foram mantidos nas áreas de inspeção. O benefício esperado na rubrica é de **Relevância** pela jornada, **Validação** pela precisão das explicações e **Apresentação** pela descoberta da prova. Nenhum acréscimo de nota ou efeito de negócio foi medido.

## Verificação e integração

- **Visual.** Em 1440 × 900, a borda inferior do link 0712 saiu de y=1.400 para y=147. Em 390 × 844, saiu de y=1.843 para y=450. Medição de Chromium, com viewport e idioma fixos em cada comparação. O antes é do Railway, com 401 real. O depois é do build local, com o mesmo 401 interceptado. Não houve tentativa de admissão ou escrita. [Desktop antes](d09-jury-feedback/market-before-1440.png) · [Desktop depois](d09-jury-feedback/market-after-1440.png) · [Mobile antes](d09-jury-feedback/market-before-390.png) · [Mobile depois](d09-jury-feedback/market-after-390.png)
- **Testes locais.** Lint, tipos e build concluídos. 17 testes focados de providers, Passport e XML passaram. Playwright executou 41 testes E2E, incluindo a jornada G1/G2, a frase do Dot com candidata revisável, a rejeição de hipóteses na classificação, o 401/503 e a leitura do XML. A geração de 18 trechos foi conferida pelo script oficial. O PDF tem seis páginas, o link do Passport e a referência aos cortes do Railway.
- **Riscos.** A classificação é intencionalmente conservadora diante de formulações incertas. A qualidade de inferência no provedor real para esses prompts não foi medida. A mudança de fonte preserva a referência das respostas antigas. A explicação de exploração depende da distinção 401/503 do backend atual. A lista, a sessão, as chaves, os contratos e o processo de revisão permanecem nos caminhos existentes.
- **Recomendação.** Integrar após os gates do candidato e a revisão da PR. Os ajustes ajudam a banca imediatamente. Q21, holdout, nova prova de escrita e extensões do piloto ficam fora desse merge. A submissão pode usar o release publicado e os slides públicos enquanto o candidato é revisado.

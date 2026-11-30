# 03 · Proposta final recomendada — LapLlace

**Desafio 09 — Transferência que só passa se puder.** Versão de planejamento 2, 29/11/2026. Este documento substitui as escolhas conflitantes da proposta anterior; os originais permanecem em `fontes/handoff/`. **Estado: especificado, não implementado nem validado em testnet.**

## 1. Tese de produto

**LapLlace permite negociar moedas fictícias sob regras verificáveis e mostra, antes da ativação de uma mudança, quais negociações seriam afetadas e por quê.**

Uma negociação pode ser válida quando nasce e deixar de ser válida antes do aceite. A carteira pode ser revogada, uma política pode mudar, o prazo pode expirar ou o saldo pode ser usado em outra operação. O problema não se resolve com um botão habilitado na interface. A regra precisa atuar no token; o preço precisa ser compreensível; a liquidação precisa revalidar as condições; o operador precisa enxergar o efeito das mudanças.

### Público e problema precisos

O usuário institucional é o **operador responsável por configurar e revisar regras de um mercado permissionado**. O usuário da jornada é o **participante fictício habilitado que vende ou compra moeda tokenizada de simulação**. O benefício proposto é reduzir surpresas de execução, tornar bloqueios explicáveis e produzir uma trilha que liga regra, caso e resultado.

A Glina se apresenta publicamente como camada tecnológica de estruturas patrimoniais internacionais, voltada a participantes institucionais e parceiros. Seu site descreve interoperabilidade e separa a infraestrutura técnica das atividades reguladas dos participantes [G01/G02]. É razoável inferir interesse potencial em componentes reutilizáveis de regras e governança; **não sabemos** se existe lacuna interna, se usam essa arquitetura ou se incorporariam o protótipo.

## 2. O produto que será construído

São três áreas da mesma aplicação, com um único domínio:

| Área | Decisão do usuário | Comportamento esperado |
|---|---|---|
| **Negociar** | Transferir diretamente ou publicar/responder a uma oferta | Carteiras de teste prontas; quatro regras no ativo; proposta com preço completo; aceite integral e liquidação atômica |
| **Revisar regras** | Entender uma mudança antes de ativá-la | Formulário restrito, v1/v2, operações afetadas, motivos e consequências; revisão humana; ativação autorizada |
| **Conferir evidências** | Ver o que ocorreu e reproduzir o cenário | Estado, hash, rede, política, memória de preço, testes e distinção entre consulta, simulação, inferência e transação |

Não é necessário construir um painel com muitos gráficos. A página principal deve oferecer um botão **“Experimentar com participantes fictícios”**, um mercado pequeno e um caminho guiado. A documentação de APIs fica em área técnica separada da experiência de quem só quer negociar.

## 3. Núcleo obrigatório e limites do cenário

O par escolhido é **EURf/USDf**, ambas moedas fictícias, com 6 casas decimais e sem valor monetário. Não são cotas reais, stablecoins resgatáveis nem representações de saldo bancário. Cotação, políticas, jurisdições, participantes e custos são inventados para demonstrar o D09 [E02].

O contrato aplica quatro regras em `transfer`, `transferFrom` e nas pernas da negociação: aprovação vigente; carência; limite de concentração; jurisdição sintética permitida. A aprovação de uma pessoa/carteira é separada de `allowance`, a autorização técnica de gasto. A concentração é agregada por `groupId` sintético para que duas carteiras do mesmo participante não contornem o teto. O fornecimento é fixado após a preparação do cenário, evitando mudar o denominador durante o experimento.

O mercado permite publicar oferta de venda, receber propostas de compra, aceitar uma proposta integralmente, retirar proposta, cancelar oferta, expirar e consultar histórico. Não há livro de ordens profissional, matching automático, parcial, crédito, alavancagem ou ativo real. A oferta não bloqueia fundos; a interface avisa que saldo e autorização serão conferidos de novo. A primeira liquidação válida vence; propostas concorrentes não têm garantia de execução.

## 4. Diferencial único: ensaiar a mudança no contexto da negociação

O operador abre uma proposta candidata. O sistema captura um bloco e monta contextos das negociações abertas. **O mesmo avaliador Solidity** recebe a política ativa e a candidata; a comparação informa quais decisões mudam, as regras responsáveis e o valor fictício envolvido. O relatório conserva versão/hash, inputs, estado e código do avaliador para permitir reprodução.

### Cena central

1. Ana oferece 30 EURf. Bruno possui 150 EURf somados em duas carteiras, numa oferta total de 1.000 EURf. Sua proposta é permitida com teto de 25%: ficaria com 180/1.000 = 18%.
2. O operador ensaia um teto de 15%. O sistema mostra que a proposta passaria a ser negada por concentração. A conta é determinística; não é feita pela IA.
3. O operador vê a cláusula e a regra correspondente. Se a cláusula diz “por participante”, uma configuração que considera apenas uma carteira é apontada para revisão. O agrupamento real do cenário impede essa fragmentação.
4. Após decisão humana, uma política candidata pode ser rejeitada ou ativada. Se for ativada, a proposta antiga precisa ser refeita com consentimento à nova versão; o contrato não executa com autorização antiga.
5. Em uma cena independente, a aprovação do comprador é revogada entre proposta e aceite. O contrato bloqueia, a oferta continua não liquidada e nenhum saldo de EURf ou USDf muda; permanece apenas o custo de gas da tentativa enviada à testnet.
6. Um participante elegível conclui uma proposta válida; o recibo mostra as duas moedas e o destino dos custos.

O produto não “garante ausência de regressões”. Ele detecta mudanças **nos casos e no estado analisados**. Cada proposta é avaliada independentemente no snapshot; negociações mutuamente exclusivas não são somadas como volume garantido. Dados históricos capturados manualmente ficam rotulados como cenário sintético. Testes, consultas e replay não são transações confirmadas.

### Contribuição frente aos precedentes

ERC-3643 e Tokeny já oferecem precedentes de ativos permissionados e negociação; OPA/Cedar/Fireblocks já oferecem precedentes de testes, análise e governança de políticas [T01–T08]. A contribuição proposta é a composição aplicada: **cláusula/configuração → negociação afetada → memória econômica → caso reproduzível → revisão → revalidação na liquidação**. Isso é melhoria incremental contextual. Não se alega novidade mundial, equivalência formal, certificação regulatória ou segurança de produção.

## 5. Economia do mercado, com a conta aberta

### Definições

`Q` é a quantidade EURf; `R` é a cotação de referência fictícia em USDf/EURf; `B` é o preço unitário proposto pelo comprador. O **deságio** é a diferença entre `R` e `B`, não uma cobrança adicional. O **spread comercial da estrutura** é uma retenção explícita do valor bruto da venda no mercado. A **penalidade comercial de saída** é outra retenção, só na janela econômica permitida anterior ao vencimento do ciclo fictício. Ambas são recebidas pela tesouraria fictícia.

O comprador paga o bruto e recebe todos os EURf. O vendedor recebe o bruto menos spread e penalidade. Não se soma spread ao comprador e depois se subtrai de novo como se fossem o mesmo custo. Gas é despesa de rede distinta: o demonstrador paga gas de testnet; ele não está embutido nos números abaixo.

### Exemplo canônico

Hipóteses escolhidas para esta demonstração, **não condições comerciais da Glina**:

| Parcela | Cálculo | Resultado |
|---|---|---:|
| Quantidade | `Q` | 30 EURf |
| Cotação de tela fictícia | `R` | 1,100000 USDf/EURf |
| Valor pela referência | `30 × 1,10` | 33,000000 USDf |
| Proposta do comprador | `B = 1,10 × (1 − 2%)` | 1,078000 USDf/EURf |
| Bruto negociado / débito do comprador | `30 × 1,078` | **32,340000 USDf** |
| Spread da estrutura | `1% × 32,34` | 0,323400 USDf |
| Penalidade na janela econômica | `1% × 32,34` | 0,323400 USDf |
| Líquido do vendedor | `32,34 − 0,3234 − 0,3234` | **31,693200 USDf** |
| Total da estrutura | `0,3234 + 0,3234` | **0,646800 USDf** |

Conservação de USDf: **32,340000 = 31,693200 + 0,646800**. Conservação de EURf: vendedor −30, comprador +30. Quantidades em unidades inteiras de `10^-6`; bruto e retenções arredondados para baixo; resíduo do cálculo é absorvido pelo líquido, definido por subtração. Não usar ponto flutuante em valores de execução.

### Por que cada parte poderia preferir esse caminho

Uma entrada primária hipotética de 30 EURf com spread de 1% sobre a referência custaria **33,33 USDf**. Comprar no secundário a 32,34 economizaria 0,99 USDf nesse cenário. Um resgate alternativo hipotético com spread de 2% e penalidade de 5% sobre 33,00 devolveria **30,69 USDf**; vender no mercado devolveria 1,0032 USDf a mais. A estrutura teria receita bruta fictícia de 0,6468 USDf na negociação, antes de custos operacionais desconhecidos.

As alíquotas comparativas são assumidas para explorar incentivos. O simulador deve incluir um cenário em que a venda **não compensa**: com deságio de 6%, bruto = 31,02; líquido após as mesmas retenções = 30,3996, inferior ao resgate de 30,69. O ponto de indiferença é calculado com inteiros para cada cenário; não se promete que todo investidor ganha.

O primário continua necessário para entrada/emissão inicial, quantidade que não existe no mercado, ausência de contraparte e condições de prazo. O secundário usa posições existentes; não cria oferta, comprador ou caixa para financiar novos ativos. Ainda pode haver canibalização. Se houver estoque abundante a preço menor e execução comparável, parte da demanda pode migrar. O projeto mostra essa condição na sensibilidade, em vez de alegar que taxas eliminam o risco. A busca por liquidez e retenção é hipótese comercial, não resultado de usuário ou prova de demanda.

### Carência e penalidade não se substituem

Na política fictícia, a carência rígida de 7 dias começa no marco de habilitação do participante para o ativo, explicitamente registrado. Antes da liberação, a transferência é proibida independentemente de preço ou taxa. Receber poeira não reinicia esse relógio; não se alega rastreamento de carência de cada lote adquirido. Depois da liberação e antes do fim do ciclo econômico de 30 dias, a venda no mercado pode cobrar a penalidade. No fim desse ciclo, a penalidade é zero e propostas com termos antigos devem ser renovadas.

A penalidade é uma condição do **serviço de negociação**, não um tributo universal sobre transferências. Transferências diretas continuam permitidas pelas quatro regras e não cobram os custos do Market. Não é possível, neste protótipo, provar que duas partes não combinarão uma venda fora dele. Essa limitação é incompatível com qualquer promessa de impedir evasão econômica global; não afeta a aplicação das quatro regras do ativo.

## 6. JEV e Azure: uso substantivo, condicionado a evidência

**Jev:** triagem de cláusulas ambíguas, contraditórias ou incompletas, além do linter determinístico de campos e unidades. **Azure generativo:** sugestões estruturadas de casos de fronteira e perguntas de revisão. O operador decide se a sugestão faz sentido; o contrato executa os casos parametrizados. O modelo não é a fonte do rótulo esperado em testes de segurança.

Há uma correção de fornecedor: Jev é desenvolvido pela TypeSafe; `jev-ai.org` é um revendedor que tem contrato próprio [A01/A02]. Confirmar em qual serviço estão os créditos antes de configurar o adapter. Azure OpenAI Decisions e Microsoft-Decision usam contratos diferentes; compará-los em eval se já estiverem disponíveis, sem transformar três integrações em obrigação. Detalhes e payloads em `execucao/providers/CONTRATOS_APIS.md`.

Nenhum modelo recebe signer, ferramenta de transação, permissão de atualizar política ou chave. Nenhum retorno como “aprovado” autoriza operação. Sem acesso, timeout, resposta inválida ou baixo ganho observado, o fluxo usa formulário, simulação e revisão humana. Inferência real, cache e replay são identificados separadamente.

## 7. P0, P1 e P2

| Prioridade | Entrega | Pronto quando | Corte |
|---|---|---|---|
| **P0** | Token/registro/quatro regras, agrupamento, transferências, mercado integral, preço, revalidação, erros, histórico, demo pública e testes críticos | Navegador anônimo conclui caminho válido e demonstra caminhos negados em testnet; contas e evidências conferem | Não cortar obrigação para manter extra; cortar escopo de UI e automação |
| **P1 principal** | Ensaio de v1/v2 sobre propostas, revisão e evidência; invariantes/fuzz; sensibilidade econômica; testes com pessoas | Caso afetado reproduzível pelo mesmo avaliador; nenhuma divergência sem resolução; evidências reais | Cortar ensaio se gate 02/12 falhar; preservar testes e validação do núcleo |
| **P1 assistivo** | Jev semântico e Azure sugestões | Spike real, conjunto rotulado revisado, holdout e falhas publicados; ganho frente ao baseline | Retirar IA do pitch se só houver replay ou se não agregar valor |
| **P2** | Atestação sintética/pausa de emissão, mais pares e recursos de operador | P0/P1 estáveis e extensão testada sem afetar invariantes | Corte por padrão; não começar após freeze |

## 8. Métricas e alegações permitidas

Para cada requisito, publicar um teste e uma evidência; para cada transação, conservar rede/endereço/hash/status; para economia, publicar os números e a fórmula; para políticas, comparar resultados no mesmo estado; para IA, relatar erros, abstenção, latência/custo observados e cobertura; para UX, testar 3–5 pessoas se viável. Não usar contagem de testes, tamanho da arquitetura ou quantidade de modelos como substituto de validação.

Metas internas: zero divergência não explicada entre ensaio e execução nos casos ensaiados; zero liquidação parcial/duplicada na suíte; participantes conseguem identificar preço líquido e próxima ação sem instrução do facilitador. **Ainda não há resultados dessas metas.** Não anunciar redução percentual de custo, tempo poupado, ROI, clientes ou probabilidade de Top 1 antes de medir.

## 9. Narrativa e versão de contingência

Mensagem do pitch: “A regra mudou enquanto a negociação estava aberta. LapLlace mostra o efeito antes da ativação e garante que a liquidação consulte as condições vigentes.” Mostrar as quatro regras em uma tela de política, uma transferência direta, o fluxo de proposta/aceite e o preço, depois o ensaio de mudança e uma falha por revogação. Encerrar com a transação válida e as evidências.

Se P1 cair, a versão entregue será **LapLlace — negociação fictícia com regras no ativo e preço transparente**. Ela ainda atende o núcleo do D09. O pitch não menciona IA ou ensaio como funcionalidades prontas se não estiverem comprovados. O diferencial que vale perseguir permanece um só: a mudança de regra tornada concreta numa negociação que o avaliador consegue entender e reproduzir.

# 01 · Diagnóstico, auditoria de requisitos e benchmark — LapLlace

## 0. Resultado executivo da revisão e benchmark

**Recomendação: manter D09 e construir o mercado completo antes do diferencial.** A proposta anterior encontrou uma tese útil, mas tinha quatro fragilidades: requisitos econômicos ainda sem contrato de dados; originalidade superestimada da regressão de políticas; dois motores de regra sujeitos a divergência; identidade incompleta do fornecedor JEV. A revisão corrige esses pontos e conserva a ambição de infraestrutura em uma contribuição demonstrável: ensaiar uma mudança sobre negociações abertas usando o mesmo avaliador Solidity da execução.

A tabela abaixo distingue capacidades documentadas de inferências do projeto. Não é uma lista de concorrentes do hackathon, não prova ausência de recursos em produtos comerciais e não autoriza copiar seus componentes. Referências completas, data e limites estão em [08_FONTES_E_DECISOES.md](08_FONTES_E_DECISOES.md).

| Precedente | O que a fonte primária demonstra | O que aproveitar | Implicação para originalidade / limite |
|---|---|---|---|
| ERC-3643 [T01] | Token permissionado, identidade e compliance em transferências | Semântica de elegibilidade e cobertura das rotas | Quatro regras on-chain não são invenção; não declarar implementação integral do padrão |
| T-REX [T02] | Implementação de ERC-3643; repositório consultado arquivado e sob GPL-3.0 | Estudo do padrão e comportamento descrito | Não copiar implementação incompatível; licença comercial não está disponível por presunção |
| ERC-1404 e ERC-1594 [T03/T04] | Diagnóstico de restrições / checagem de transferibilidade | Códigos estáveis e distinção entre consulta e execução | Preflight e erro legível são necessários ao D09, mas não bastam para um diferencial |
| Tokeny Billboard [T05] | Ofertas, negociação entre elegíveis e troca Delivery versus Delivery | Estados e atomicidade de duas pernas | Marketplace permissionado já existe; não repetir claims comerciais de eliminação absoluta de risco |
| Fireblocks Policies [T06] | Políticas de autorização, draft, validação e publicação | Separação de candidato/ativo, controles e trilha | Governança de mudança é precedente; não afirmar que o produto não simula políticas |
| OPA [T07] | Testes de política, casos parametrizados, cobertura e logs de decisão | Cultura de testes, casos e versionamento de evidência | “Regressão de compliance” isoladamente é denominação de prática conhecida; não adotar outro runtime para duplicar Solidity |
| Cedar / SymCC / Verified Permissions [T08] | Schema, simulação e análise de equivalência/subsunção com contraexemplos | Mostrar um caso concreto que diferencia versões | Nosso conjunto finito de cenários não equivale à verificação formal de Cedar |
| OpenZeppelin [T09] | ERC-20 e controle de acesso com implementação permissiva consultada | Primitivas de token e papéis, mediante versão/licença fixadas | Biblioteca reduz trabalho de base; não transfere garantia de segurança à aplicação |

**Diferença específica escolhida:** associar cláusula e versão a uma proposta de compra concreta, calcular o efeito da política candidata e explicar a consequência econômica, preservando consentimento e revalidação no aceite. O ensaio usa a mesma função Solidity, com estado e tempo explícitos. A IA sugere lacunas semânticas e casos para revisão, sem autoridade sobre operações. A combinação é uma melhoria aplicada ao D09, sem alegação de ineditismo global.

### Valor institucional: fato, inferência e desconhecido

O site institucional `glina.tech` estava acessível na revisão e apresenta a empresa como camada tecnológica para estruturas internacionais, parceiros e participantes regulados; o perfil institucional apresenta integração via API e white-label [G01/G02]. Isso atualiza o pacote anterior, que não conseguira abrir a home. O próprio site distingue conectividade técnica das atividades reguladas dos participantes. A homepage `glina.us` retornou erro ao mecanismo; isso não invalida o conteúdo primário que ficou acessível.

**Inferência de valor:** configuração testável e evidência de execução podem reduzir esforço de integração, revisão e suporte em estruturas com regras. Demonstrar API, dois cenários e revisão reproduzível sustenta a possibilidade técnica de reutilização. Não sustenta ROI, escala comercial ou interesse confirmado da Glina. Arquitetura interna, componentes já existentes, roadmap e intenção de contratar são desconhecidos; o edital 4.3 explicita que não serão fornecidos.

### Falhas prioritárias da proposta recebida

| Prioridade | Achado | Mudança decidida | Evidência que falta |
|---|---|---|---|
| Crítica | Mercado fixo/ativo único não concretizava oferta e proposta de compra | Par EURf/USDf; oferta, propostas, aceite integral, cancelamento, expiração e histórico | Fluxo em navegador e recibos reais |
| Crítica | Economia não tinha fórmula fechada nem incentivo confrontado | Memória numérica; cenário que compensa e outro que não; custos separados | Verificação aritmética fornecida neste pacote e execução futura no contrato |
| Crítica | Dupla lógica Rust/Solidity | Avaliador Solidity compartilhado, TypeScript orquestra | Paridade de contextos, duas pernas e simulação/execução |
| Alta | Concentração podia significar endereço em vez de pessoa | groupId sintético imutável e saldos agregados | Teste com duas carteiras do mesmo grupo |
| Alta | Pré-checagem podia ser tratada como autorização | Termos/versões consentidos + revalidação atual | Revogação, mudança de política e falha sem movimentar saldos |
| Alta | Simulação/regressão apresentada como novidade suficiente | Ensaio aplicado às propostas, com efeito econômico e caso reproduzível | Comparação funcional e tarefas de operador |
| Alta | JEV presumida a partir do nome comercial | Identificar host da conta; TypeSafe e gateway separados [A01/A02] | Spike autenticado; créditos e termos reais |
| Alta | Dependências e dados de demonstração não preparados | Gate de testnet, gas, runtime persistente e sessões isoladas | Acesso anônimo, concorrência e continuidade até resultado |
| Alta | Escopo avançado concorria com validação | Lastro P2; IA removível; freeze e testes de usuários | Gates objetivos cumpridos |
| Média | Notas 98/104 podiam soar como previsão | Cenários conservadores 79/91/70 antes do bônus | Julgamento real só pela banca |

As seções seguintes conservam a auditoria detalhada das fontes. Quando uma alternativa simplificada é mencionada, a especificação final dos documentos 03 e 04 prevalece como decisão de engenharia, sem modificar o texto do edital.

Data da auditoria: 29/11/2026. Revisão independente consolidada. As decisões finais estão em 03 e 04; as matrizes distinguem o planejamento anterior da evidência que falta produzir. Não há evidência de código, deploy, teste, saldo de API, resultado com usuário ou efetivação da submissão no pacote.

## 1. Base verificada e autoridade

Foi lido o PDF original de 15 páginas, com extração pelo `pypdf` e inspeção visual das páginas 10 (D09) e 13 (rubrica), além do screenshot `image(20261127-225902).png`. O screenshot é coerente com os cinco critérios de 20 pontos e o bônus; não contém todos os qualificadores do PDF. Também foram lidos README, enunciado integral extraído, guia D09, proposta atual, auditoria competitiva anterior e matriz de requisitos.

| Identificador | Fonte e localização | Autoridade / limite |
|---|---|---|
| E | `fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026.pdf`, revisão 27/11/2026; data original 19/10/2026 | Documento oficial fornecido. O item 19.7 faz o edital prevalecer sobre divulgação; item 19.9 declara a revisão substitutiva. Não foi possível confirmar alterações posteriores pela web. |
| D | `fontes/handoff/01_fontes_originais/D09_enunciado_integral_extraido.md`, extração da seção 9 de `Texto colado(1).txt` | Cópia textual fornecida da plataforma, não PDF oficial independente. É detalhamento funcional importante e deve orientar cobertura prioritária quando não contrariar E. |
| G | `fontes/handoff/01_fontes_originais/09-guia(1).md`, pesquisa/revisão 28/10/2026 | Material de apoio; o próprio guia afirma que as entregas exigidas ficam na aba Enunciado e ferramentas são opcionais. |
| I | `image(20261127-225902).png` | Apoio visual, coerente com E, sem mínimos e outros qualificadores. |
| P | `fontes/handoff/03_proposta/01_proposta_atual_refinada.md` e documentos anteriores | Hipóteses/planejamento, sem autoridade normativa ou evidência de execução. |

Identidade do PDF: SHA-256 `a7935580c83de23fb77c4d67c6f5d4d0515cc404b6f0e86a4c659d74f908b7c8`.

### Verificação pública atual

Em 29/11/2026, foram feitas buscas primárias por `site:hacklabglina.com "Edital" "2026"` e `site:hacklabglina.com "Transferência" "2026"`, com recência de 30 dias, e tentativa de abrir `https://hacklabglina.com/`. Não houve resultado indexado; a abertura retornou indisponibilidade do mecanismo de busca. Isso **não prova** que o sítio está fora do ar nem que não existem comunicados novos. A revisão de 27/11 é a última versão documental disponível neste pacote. Atualização final de edital/prazos deve ser verificada pelo participante na plataforma e no grupo oficial.

## 2. Conclusões que mudam a implementação

1. O projeto não pode se resumir a “token restrito + relatório de políticas”. O Anexo I exige transferência direta, mercado secundário fictício, preço explicado, erros acionáveis e teste unitário de cada regra. O enunciado detalha mercado de **moedas tokenizadas fictícias**, com oferta, proposta, aceite e histórico. A proposta recebida no handoff original reconhecia a lacuna, mas não a concretizava. Estados e matemática estão agora definidos em 03/04; implementação e evidências de execução continuam pendentes.
2. A demo deve funcionar no navegador anônimo, sem cadastro, login obrigatório, extensão, instalação ou dados pessoais. D09 não recebe exceção para exigir MetaMask: o edital menciona explicitamente acesso/carteira de teste pronta. Isso é checklist eliminatório, não uma conveniência de UX.
3. Uma execução avançada incompleta não ganha ponto de dificuldade. O D09 é classificado como difícil no Anexo I, mas o edital não impõe todas as extensões do nível difícil do texto da plataforma como checklist independente, nem prevê bônus por complexidade.
4. Carência obrigatória e penalidade econômica são conceitos distintos. A solução deve aplicar bloqueio absoluto até o fim da carência e, se houver penalidade depois disso, dar-lhe um horizonte contratual diferente e explícito. Pagar uma taxa não pode comprar o direito de ignorar uma regra que continua proibindo a transferência.
5. O problema do enunciado fala em concentração **por pessoa**. Um limite por carteira, sem hipótese de uma carteira por pessoa ou agregação, não equivale a isso. A decisão final é agregar saldos por groupId sintético imutável e testar duas carteiras da mesma pessoa fictícia. A relação 1:1 fica apenas como contingência expressamente limitada, se o agrupamento falhar no gate.
6. A pontuação mínima é separada: média de Validação >=12 **e** média de Relevância >=12. O bônus de abertura não compensa insuficiência em nenhuma delas. O cenário anterior de nota 104 é meta subjetiva, nunca projeção ou evidência.
7. A cessão patrimonial alcança o **Top 3**, embora só o primeiro receba dinheiro. Quem não é premiado mantém titularidade, mas outorga licença ampla não exclusiva à Glina. O portfólio técnico pós-cessão depende de autorização escrita, além da simples menção a participação/desafio/resultado.

## 3. Matriz de requisitos funcionais

Legenda: **E-obrigatório** = confirmado no edital; **D-prioritário** = detalhamento fornecido do enunciado, cobrir salvo esclarecimento oficial em contrário; **G-apoio** = prática recomendada de apoio; **Engenharia** = decisão necessária para concretizar segurança/clareza, sem fingir literalidade no edital; **Avançado** = extensão do nível difícil, condicional ao gate.

Em todas as linhas, “cobertura planejada” não significa “cobertura implementada”. A evidência de implementação está ausente no pacote.

| ID | Fonte / trecho curto | Classe | Evidência esperada | Estado no pacote original / lacuna | Ação |
|---|---|---|---|---|---|
| F01 | E p.10, D09: contrato em rede de teste | E-obrigatório | Endereço, rede, deploy tx, explorador e commit | Solidity/EVM escolhidos, rede não confirmada | Fechar uma testnet, compilar/deployar vertical slice cedo |
| F02 | E p.10: ao menos quatro regras | E-obrigatório | Quatro regras efetivas com casos passa/falha | Aprovação/carência/concentração/jurisdição propostas | Especificar regra, unidade, fronteira, precedência e erro |
| F03 | E p.10: transferência direta entre carteiras aprovadas | E-obrigatório | Sucesso e falha ao chamar contrato diretamente | Previsto, sem prova | Aplicar regras no token; nenhum bypass via UI/API |
| F04 | E p.10: mercado secundário fictício entre verificadas | E-obrigatório | Oferta negociada e liquidação em testnet | Preço fixo simplificado era insuficiente | Implementar oferta, proposta e aceite integral |
| F05 | E p.10: regra de preço explicada | E-obrigatório | Conta reproduzível na UI e documento | Proposta cita elementos sem fórmula congelada | Publicar componentes, pagadores, unidades e arredondamento |
| F06 | E p.10: erros legíveis com ação sugerida | E-obrigatório | Código técnico -> mensagem PT-BR -> próximo passo | Previsto em termos genéricos | Mapear enum estável e mostrar motivos combinados na pré-checagem |
| F07 | E p.10: testes unitários para cada regra | E-obrigatório | Arquivos de teste + comando + saída real ligada ao commit | Não há testes no pacote | Testar permitido/negado e limites; evitar mera contagem |
| F08 | D, “cenário ... câmbio: moedas tokenizadas fictícias” | D-prioritário | Par como EURf/USDf, rótulo fictício e saldos | Falta definição final de ativo e par | Não chamar moeda do mercado de cota de investimento |
| F09 | D, “publica uma oferta de venda” | D-prioritário | OfferCreated com quantidade, vendedor, expiração e histórico | Sem schema estável | Oferta imutável/versionada; sem venda parcial no P0 |
| F10 | D, “faz uma proposta de compra” | D-prioritário | Proposta distinta da oferta, com comprador/preço | Antigo botão comprar não cobre negociação | Implementar proposalId e termos exatos |
| F11 | D, “o vendedor aceita ou não” | D-prioritário | Só vendedor aceita proposta válida | Ainda conceitual | Validar ownership, proposta ativa e termos aceitos |
| F12 | D, “histórico das ofertas” | D-prioritário | Criada/proposta/cancelada/expirada/liquidada com txs | Banco/eventos não especificados | Indexar eventos; distinguir estados derivados de eventos |
| F13 | D, “cotação de tela” | D-prioritário | Referência, timestamp, fonte fictícia e validade | Sem esquema | Fixar snapshot; não chamar de cotação real |
| F14 | D, “spread da estrutura” | D-prioritário | Parcela e beneficiário do spread/taxa explícitos | Risco de confundir margem com desconto | Definir uma cobrança; não somar novamente o mesmo custo |
| F15 | D, “penalidade ... antes do prazo” | D-prioritário | Horizonte separado da carência, fórmula e pagador | Ambiguidade relevante | Carência bloqueia; penalidade só em janela permitida |
| F16 | D, argumento “por que ... vender ali a resgatar” | D-prioritário | Comparação numérica de saídas, hipóteses e limitações | Ainda promessa genérica | Simulação com cenários favorável/desfavorável; sem promessa de liquidez |
| F17 | D, “sem esvaziar a entrada de novos clientes” | D-prioritário | Distinção primário/secundário, fontes de incentivo e hipótese de capacidade | Não há evidência econômica real | Mostrar condições de utilidade e de canibalização; medir apenas simulação |
| F18 | D, aprovadas/bloqueadas “visíveis no explorador” | D-prioritário | Uma tx confirmada e uma revertida real com status e razão decodificada | Pré-checagem poderia ser confundida com tx | Registrar tx negada deliberada de teste; não prometer evento persistente no revert |
| F19 | D, “Nenhum dado pessoal ... blockchain” | D-prioritário | Payloads/contratos sem PII; endereços/estados sintéticos | Previsto | Não publicar documento, nome real ou hash de PII identificável |
| F20 | G, “inclusive transferências delegadas” | G-apoio / Engenharia crítica | Testes de transfer e transferFrom diretos | Previsto sem implementação | Guard central no caminho de atualização do saldo |
| F21 | G, revogação entre oferta/aceite | G-apoio / Engenharia crítica | Revogação -> aceite falha -> saldos e estado iguais | Cena proposta | Fazer revalidação no instante da liquidação |
| F22 | G, cancelamento e expiração | G-apoio / Engenharia | Testes cancel/expiry/exact boundary | Sem detalhes | Usar timestamp em segundos; definir `now >= expiresAt` como expirado |
| F23 | G, aceite duplo/concorrente | G-apoio / Engenharia crítica | Só primeira execução muda estado; segunda falha | Previsto | Máquina de estados e checks-effects-interactions; teste sequencial/concurrent tx |
| F24 | G, “Nunca ... cotas extras” | G-apoio / Engenharia crítica | Conservação por token; supply inalterado na negociação | Previsto | Testar débitos/créditos/taxas e rollback de todas as pernas |
| F25 | D/G, concentração por pessoa / carteira | D-prioritário + decisão | Teto, denominador, auto-transferência e agregação definidos | Conceito oscilante pessoa/carteira | Agregar por groupId imutável; duas wallets da mesma identidade no teste; 1:1 somente contingência declarada |
| F26 | D/G, jurisdição | Exemplo oficial escolhido / Engenharia | Relação permitida/negada, atributo ausente e atualização | Sem matriz final | Jurisdições sintéticas; não apresentar motor como parecer jurídico |
| F27 | D/G, carência | Exemplo oficial escolhido / Engenharia | Antes/no instante/depois; marco temporal contratual definido | Marco temporal aberto | Não usar só tempo de cadastro sem explicação |
| F28 | D, “regras ... atualizadas com segurança” | D-prioritário, detalhe avançado | Acesso restrito, versão, revisão e histórico | Governança proposta | Configuração restrita, role owner/revisor; sem LLM ativando política |
| F29 | D, regras configuráveis sem programar | Avançado | Formulário limitado -> revisão -> tx/admin com versionamento | Feature P1 | Evitar DSL livre/contrato gerado automaticamente |
| F30 | D/G, fuzzing e invariantes | Avançado | Relatório real de seeds/runs e invariantes | Proposto | Sequências revogação/negociação/transferência, não só valores isolados |
| F31 | D, análise de gás | Avançado | Gas snapshot por função/versão | Não feito | Incluir após núcleo estável; não prometer custo futuro real |
| F32 | D, economia “testada em simulação” | Avançado | Script/fixtures e saídas reproduzíveis | Não feito | Análise sensibilidade; hipóteses de demanda explicitadas |
| F33 | D, atestação e pausa de emissões | Avançado condicional | Custodiante sintético, fonte/validade, déficit/expiração bloqueiam mint | Alto risco de escopo | Só incluir após P0 e diferencial estáveis; não dizer “nível difícil completo” se faltar |
| F34 | G, “validade e fonte de confiança” de lastro | Avançado / Engenharia | Atestador autorizado, monotonicidade, stale -> fail closed | Ainda conceitual | Explicitar attestation != auditoria de reserva |
| F35 | P, regressão de política/IA | Hipótese estratégica | Casos v1/v2 + resultado reproduzível + humana + avaliação | Sem dados/integração | Não elevar ao mesmo nível de obrigação que F01–F19 |

## 4. Matriz de participação, submissão e desclassificação

| ID | Fonte / requisito | Classe | Evidência / checagem | Lacuna e ação |
|---|---|---|---|---|
| S01 | E p.2, 4.2: um desafio registrado | E-obrigatório | D09 na equipe definitiva | Confirmar na plataforma; agentes lógicos não são participantes |
| S02 | E p.2, 5.5 e p.3, 7.1: uma equipe por pessoa; 1–4 participantes | E-obrigatório | Composição definitiva | No plano original, nove agentes e cinco contas não equivaliam a nove pessoas inscritas. Cinco sessões substituíram essa topologia |
| S03 | E p.3, 7.3: composição/desafio/página às 23h59 04/12 | E-obrigatório | Registro final da plataforma | Mudanças posteriores sem efeito; preservar membro com check-in |
| S04 | E p.3–4, 9.2: nome e resumo | E-obrigatório | Campos completos e concisos | Preparar texto; não colar catálogo de stack |
| S05 | E p.3–4, 9.2/9.2-A(b): vídeo público ou slides | E-obrigatório | Link no campo vídeo; abre anonimamente | Vídeo <=3 min recomendado; slides/overlength afetam Apresentação, não desclassificam por duração sozinha |
| S06 | E p.4, 9.2-A(a): código público | E-obrigatório eliminatório | Repo acessível e fonte completo | Código não substitui demo; manter link até resultado |
| S07 | E p.4, 9.2-A(c,d): demo sem instalação/cadastro | E-obrigatório eliminatório | Teste real anônimo no navegador sem wallet externa | Oferecer botão/perfil/carteira fictícia pronta |
| S08 | E p.3, 9.2(vi): documentação técnica | E-obrigatório | O que faz, testar, stack, testes reais, limitações, fictícios, licenças | Publicar comandos executáveis; não inventar resultados |
| S09 | E p.3, 9.2(vii): declaração de IA | E-obrigatório | Ferramentas e finalidades | Declarar desenvolvimento com agentes e inferência do produto separadamente |
| S10 | E p.4, 9.2-A(c): links públicos até resultado | E-obrigatório eliminatório | Repo/demo/pitch/slides/docs sem permissão até 07/12 | Evitar expiração de créditos/sleep do host; reserva operacional |
| S11 | E p.4, 9.2-A(e): material sem linguagem imprópria | E-obrigatório eliminatório | Revisão de UI, testes demonstrados, texto/pitch | Fixture de prompt injection não precisa conter linguagem ofensiva |
| S12 | E p.4, 9.2-A(f): campos completos + selo | E-obrigatório eliminatório | Screenshot/registro do selo “Projeto enviado” | Link de pitch/slides necessário ao selo; placeholders não constituem entrega |
| S13 | E p.4, 9.3 + p.12: prazo 04/12 23h59 Brasília | E-obrigatório eliminatório | Confirmação da plataforma antes do prazo | Meta interna 18h; não há exceção por falha técnica do participante |
| S14 | E p.4, 9.4: autoria/licenças/termos de IA | E-obrigatório | Inventário completo de componentes, dados, imagens, gerados por IA | Termos devem permitir cessão/licença; crédito disponível não comprova isso |
| S15 | E p.4, 9.5 e p.6, 13.5: só componentes permissivos | E-obrigatório | Version pin + arquivo LICENSE + inventário transitivo | Não copiar T-REX ou outro copyleft; padrão/documentação não equivale à implementação |
| S16 | E p.4, 9.6: projeto prévio só com titularidade/evolução substancial declarada | E-obrigatório | Origem e diff se houver reutilização | Não incorporar ativos anteriores de alto valor sem deliberar sobre IP |
| S17 | E p.2, 4.3 e p.6, 13.7: sem arquitetura proprietária da Glina | E-obrigatório / limite de pesquisa | Declaração de independência | Não alegar acesso ou integração real com sistemas da empresa |
| S18 | E p.2, 4.4: dados fictícios declarados | E-obrigatório quando usados | Rótulos em demo/docs/pitch | Rotular moedas, cotações, carteiras, cláusulas e custódia |
| S19 | E p.3, 8.3 e p.13: +10 condicional | E-condição a verificar | Integrante definitivo com check-in ao vivo em 27/11 | Usuário informa que tem; não revalidado nem diferencial exclusivo |
| S20 | E p.13: VA/RE >=12 cada | E-regra de classificação | Evidências suficientes em ambos | Bônus não soma a médias mínimas |
| S21 | E p.4, 10.3 + p.13: desempate em ordem | E-regra de classificação | IM, CR, VA, RE, AP; depois primeiro selo | Entregar versão completa cedo, sem sacrificar correção |
| S22 | E p.2, 5.2: autorização de menor quando aplicável | E-condição a verificar | Anexo V recebido no prazo | Não presumir idade do participante; checklist “se aplicável” |
| S23 | E p.6, 14 e p.8, 18: sigilo/conduta/autoria | E-obrigatório | Sem material confidencial de mentoria, plágio ou fraude | Não gravar mentoria sem autorização; não abordar avaliador para influenciar |
| S24 | E p.2, 4.5 e p.8, 18(ix): testes ofensivos só laboratório próprio D10 | E-obrigatório | Testar apenas próprio protótipo/ambiente | Nada de pentest na Glina, plataforma, concorrentes ou terceiros |
| S25 | E p.5–6, 13.1/13.1-A/13.8: regimes de IP | E-obrigação contratual | Ciência e decisões de reutilização documentadas | Tratar Top 3 e não premiados separadamente |

## 5. Reconciliação e decisões recomendadas

### 5.1 O que é obrigação de qual fonte

O Anexo I usa “cotas” ao explicar o problema. O enunciado manda separar o mercado cambial fictício do produto de investimento. Não há necessidade de inventar um produto financeiro real para unificar palavras. Uma solução defensável é demonstrar a biblioteca de políticas no mesmo contrato de tokens fictícios, usar transferência direta e mercado EURf/USDf, e explicar que o mecanismo foi pensado para ativos permissionados. A tela e o pitch devem dizer claramente que são moedas de simulação e não cotas reais.

O edital exige “ao menos quatro regras”; a lista carteira/carência/concentração/jurisdição explica o problema e é o conjunto mais alinhado. Não há vantagem em substituir uma delas por um trivial saldo >0 só para contar quatro. As quatro escolhidas precisam atuar em transferências diretas, delegadas e liquidação.

As regras do nível difícil (configuração, fuzzing, gás, economia simulada, lastro) são descritas no enunciado como “ir além”. O Anexo I classifica o desafio inteiro como difícil, mas não detalha esse checklist. Portanto: cobrir P0 oficial e detalhamento econômico; priorizar revalidação, invariantes e governança; lastro só por gate. Se não implementar lastro, documentar extensão não implementada e não dizer “cumprimos integralmente todo o nível difícil”. Perguntar à mentoria sem paralisar P0.

### 5.2 Carência e penalidade: resolução operacional

Definir duas datas sintéticas por posição/cenário: `transferUnlockAt` e `economicMaturityAt`, com `transferUnlockAt < economicMaturityAt`.

| Tempo | Elegibilidade de transferência | Penalidade econômica |
|---|---|---|
| `now < transferUnlockAt` | Bloqueada, mesmo pagando taxa | Não há liquidação; apenas simulação explicativa |
| `transferUnlockAt <= now < economicMaturityAt` | Pode ser permitida pelas demais regras | Aplicar penalidade declarada se o desenho escolhido a atribui à saída nessa janela |
| `now >= economicMaturityAt` | Pode ser permitida pelas demais regras | Penalidade zero |

A escolha de usar esse horizonte é **decisão de engenharia/economia**, não instrução literal da Glina. Simular vendedor, comprador e estrutura com valores que fecham. A taxa de antecipação não substitui desconto da proposta, e spread não deve ser contado duas vezes. Explicitar se a penalidade se aplica à venda secundária, ao resgate primário ou a ambos, com casos diferentes; o texto do enunciado sugere que ela deve aparecer no preço do mercado. A hipótese recomendada é cobrá-la na venda durante a janela econômica permitida e compará-la ao custo alternativo de resgate.

### 5.3 Rejeição “visível” e eventos

`eth_call` / preflight não é transação e não produz hash de transação. Uma transação revertida registrada em testnet terá status de falha e poderá ter razão decodificável com ABI ou ferramenta, mas os eventos emitidos antes do revert não persistem. A evidência deve conter: entrada da pré-checagem (rotulada consulta), uma transação negada real controlada com tx hash/status e erro recuperado, uma aprovada real e recibo com eventos persistidos. Não produzir evento `TransferDenied` como se ele pudesse sobreviver ao revert.

### 5.4 Saldo, concentração e identidade

Para facilitar uma demonstração reproduzível, definir supply fixo por cenário e congelar a unidade do teto em basis points. Taxas devem ser contabilizadas como transferências reais para a carteira da estrutura ou parte do preço, nunca subtrações invisíveis que quebrem conservação. Uma identidade fictícia/carteira única simplifica concentração, mas precisa ser declarada como limitação; tokens fungíveis por pessoa exigiriam agregação por entidade no caso de múltiplas carteiras. Não usar país real e “juridicamente permitido” sem base: usar categorias/jurisdições fictícias autorizadas pela política demonstrativa.

## 6. Rubrica e implicações competitivas

| Critério (0–20) | Texto/foco do PDF p.13 | Implicação para LapLlace | Prova necessária |
|---|---|---|---|
| Impacto | Tamanho/quantidade/qualidade do problema, ajuda a pessoas | Componente útil a operador/parceiros, com clareza de problema | Cenário de uso e redução medida de esforço ou erros em pequena amostra; sem ROI inventado |
| Criatividade | Novidade **ou melhoria incremental** | Não é necessário alegar ineditismo global | Benchmark honesto e contribuição específica integrada |
| Validação | Viabilidade científica, entrega do prometido, mundo real | Segurança demonstrada, cálculos coerentes, limitações | Testes reproduzíveis, txs, evals, usuários; >=12 |
| Relevância | Responde ao D09, completude, viabilidade, amigabilidade | Mercado completo e demo acessível pesam mais que stack | Matriz requisito-evidência, sem instalações; >=12 |
| Apresentação | Página + pitch, história desafio/solução/importância | Começar por negociação e bloqueio compreensível | Roteiro <=180s, tela de preço, recibo e replay identificado |

Nota final = médias IM+CR+VA+RE+AP + PE (0/10), até 110. Todos os critérios valem 20; a ordem só afeta desempate. Dificuldade, número de agentes e linguagens não são critérios. Projetos simples de outros desafios podem superar LapLlace por validação/completude/clareza. Não existe base documental para calcular probabilidade de Top 1. Não comparar diretamente notas simuladas a resultados de concorrentes desconhecidos.

### Cenários subjetivos úteis, sem previsão

- **MVP completo e claro:** potencial de notas boas em Validação/Relevância, criatividade moderada se parecer apenas token permissionado com marketplace.
- **Execução forte com diferencial comprovado:** espaço para elevar Criatividade/Impacto sem reduzir Validação, se a cena de mudança de política gerar evidência reprodutível e economia/usabilidade estiverem corretas.
- **Ambicioso incompleto:** risco real de VA ou RE <12, ou desclassificação anterior à nota por demo inacessível. Bônus não corrige isso.

Exemplo conservador de pontuação para planejamento, supondo que o checklist eliminatório tenha sido cumprido. Não é avaliação do estado atual, não tem intervalo estatístico, não prevê colocação e não deve ser apresentado como nota provável:

| Cenário condicionado | IM | CR | VA | RE | AP | Base | Com bônus elegível | Justificativa |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| MVP completo, UX clara, núcleo convencional | 15 | 12 | 17 | 18 | 17 | 79 | 89 | Muito aderente, mas impacto/novidade ainda pouco diferenciados; provas funcionais sem extensa validação externa |
| Execução forte, diferencial integrado e evidências reais | 18 | 17 | 19 | 19 | 18 | 91 | 101 | Mercado/economia completos, mudança de política reproduzível, evals modestos e testes com usuários; 19–20 não são automáticos |
| Ambição alta, validação insuficiente | 15 | 16 | 10 | 13 | 16 | 70 | 80, **não classifica** | Arquitetura e conceito não substituem prova; VA fica abaixo de 12 |

Se a demo exigir extensão/login ou algum item 9.2-A falhar, a consequência é desclassificação anterior à pontuação, mesmo no cenário de 91. Uma melhoria em compreensão, evidência de uso ou benchmark pode alterar vários critérios, mas não permite calcular posição sem conhecer a banca e concorrentes. Para buscar notas superiores a esse cenário forte, as evidências devem sustentar a diferença, e não apenas aumentar os números da tabela.

## 7. IP, licenças e reconhecimento profissional

As observações abaixo descrevem o texto do edital fornecido; não concluem sobre validade jurídica ou interpretam direitos fora do documento.

| Situação | O que o texto determina | Implicação operacional |
|---|---|---|
| 1º lugar | R$ 15 mil divididos igualmente + cessão patrimonial total/exclusiva (12.1, 13.1) | Submeter apenas material sobre o qual o time tem direitos suficientes |
| 2º/3º | Visita institucional, sem dinheiro, **mesma cessão** (12.1, 12.4, 13.1) | Cessão não depende de prêmio em dinheiro |
| Não premiados | Titularidade mantida, licença à Glina não exclusiva, gratuita, mundial, irrevogável, indeterminada, incluindo exploração econômica (13.1-A) | Mesmo não ganhar não equivale a ausência de direitos concedidos |
| Top 3 após cessão | Publicar/divulgar/submeter novamente depende de autorização escrita; exceção para participação/desafio/resultado sem detalhe técnico (13.8) | Planejar pedido escrito de uso de material técnico em portfólio, sem presumir autorização |
| Repo público durante avaliação | Exigido até divulgação do resultado e expressamente permitido; depois poderá ser exigida privacidade/transferência (13.8) | Manter público até resultado; não tornar privado preventivamente |
| Nome/autoria | GLINA pode adaptar/divulgar com ou sem nome, nos termos de 13.6 | Prêmio não garante crédito público detalhado nem emprego |
| Ferramentas IA | Participante garante cessão/licenciamento de resultados conforme regime (9.4) | Checar termos de cada provedor e plano; disponibilidade de crédito não basta |

Os objetivos oficiais incluem identificar talentos (1.2), há membro técnico interno na banca (10.1), e existe prospecção facultativa com consentimento específico (17.1–17.4). Esses fatos tornam a entrega um contato técnico possível; não sustentam promessa de indicação, estágio ou contratação (8.4/12.5/17.4). Para o objetivo do usuário, evidências de arquitetura clara, trade-offs honestos, teste reprodutível e boa demo são mais úteis que adicionar complexidade para impressionar. Não contatar avaliadores para influenciar resultado (18.1-vii).

Licenças: fazer inventário da versão exata de dependências diretas/transitivas e distinguir software incorporado, ferramentas de build/teste, serviços via API e referências apenas conceituais. A proibição de copyleft é ampla no edital; dúvida sobre ferramenta não distribuída deve ser esclarecida por escrito, sem ocultar componente. Os exemplos ERC-3643 e T-REX exigem atenção: ler um padrão não autoriza copiar uma implementação sob licença incompatível. Manter notices exigidos mesmo em dependências permissivas. Não colocar uma licença MIT automática sobre todo o projeto só porque usou MIT em bibliotecas: titularidade/licenciamento do código próprio e obrigações do edital são questões distintas a deliberar.

## 8. Perguntas objetivas para a próxima mentoria

Não precisam bloquear implementação do núcleo. A próxima janela documentada após 29/11 é segunda-feira, **30/11, 10h–12h de Brasília**; depois 02/12 18h–19h, 03/12 19h–21h e 04/12 18h–21h. Não há mentoria em 01/12 (8.5).

1. “Para D09, confirmam que mercado de moedas fictícias com oferta/proposta/aceite é o detalhamento esperado do mercado secundário do Anexo I?”
2. “A atestação de lastro é extensão avançada ou requisito de completude obrigatório para D09? Se o núcleo completo vier com invariantes e governança, a ausência de lastro deve ser apenas limitação declarada?”
3. “Nossa carência bloqueia qualquer transferência até uma data; uma janela posterior permite vender com penalidade econômica até o vencimento. Essa interpretação cobre o exemplo de saída antecipada sem violar a carência?”
4. “No protótipo usamos uma carteira por identidade fictícia para o teto de concentração. Isso é suficiente para demonstrar a regra; ou esperam agregação entre carteiras da mesma pessoa?”
5. “Após Top 3, pode haver autorização escrita prévia para estudo de caso técnico e demonstração em portfólio? Quais conteúdos poderiam ser autorizados?”
6. “Há algum comunicado posterior ao PDF revisado em 27/11 que altere prazo, submissão ou interpretação de D09?”

Registrar resposta, data e canal; não gravar sessão sem autorização (14.3), nem transformar opinião informal de mentor em mudança automática de edital.

## 9. Checklist final com ordem de risco

1. Confirmar D09 e composição definitiva, check-in do integrante e condições de participação.
2. Abrir demo em janela anônima e máquina/perfil sem extensão; executar um caminho completo com conta/carteira de teste pronta.
3. Conferir quatro regras em transfer, transferFrom e cada perna relevante da liquidação; aceitar/revogar/cancelar/expirar/aceitar duas vezes.
4. Oferta -> proposta -> aceite -> recibo/histórico; preço e taxas fecham; carência e penalidade são distintas.
5. Repositório público, README reproduzível, inventário de licenças e declaração de IA; nenhuma chave ou dado pessoal.
6. Evidências reais ligadas a commit/rede/contrato; resultados de IA, usuários e métricas só se efetivamente coletados.
7. Pitch ou slides em link público no campo correto; vídeos não listados são permitidos, privados não.
8. Todos os campos preenchidos, selo “Projeto enviado”, registro antes da meta interna 04/12 18h; deadline oficial 23h59 BRT.
9. Links e serviços funcionando até divulgação de 07/12; limitar uso da demo para proteger testnet/créditos sem impor registro.
10. Documentar direitos/termos, extensões não implementadas e condições de portfólio após resultado.

**Recomendação final da auditoria:** preservar D09 e o diferencial de mudança de políticas somente como incremento; primeiro provar a negociação fictícia completa, as quatro regras e o acesso sem barreiras. O maior risco do pacote é planejamento sofisticado ainda sem evidência de produto e a lacuna da economia/negociação. O melhor ganho competitivo inicial é eliminá-los.

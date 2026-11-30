# 02 · Alternativas, crítica e decisão

**LapLlace / Hacklab Glina 2026 / D09. Decisão de produto em 29/11/2026, horário de Brasília.** Este documento recomenda o que implementar; não certifica software entregue. Fontes identificadas em [08_FONTES_E_DECISOES.md](08_FONTES_E_DECISOES.md).

## 1. Decisão executiva

Construir **um mercado fictício EURf/USDf com regras no ativo e um ensaio de mudanças de política aplicado às negociações abertas**. O operador deve conseguir responder: “Se eu ativar esta regra, quais propostas passam a ser bloqueadas, por qual motivo, e que valor fictício está envolvido?”. O investidor deve conseguir negociar, entender o preço e receber uma explicação acionável quando o contrato recusar a operação.

O diferencial é a ligação entre mudança, negociação afetada e execução verificável. Não é a existência isolada de whitelist, testes de políticas, marketplace, IA ou uma blockchain. A recomendação mantém o D09 e a identidade LapLlace, mas abandona a ambição de construir um motor genérico de compliance, um simulador Rust independente e vários serviços de IA como dependências do fluxo principal.

## 2. Divergência independente e critérios de seleção

A revisão foi dividida em três frentes independentes: requisitos e avaliação; contratos, liquidação e economia; APIs de decisão e precedentes de políticas. A convergência abaixo é uma decisão de projeto, não validação de clientes, opinião da banca ou consenso de especialistas externos.

As alternativas têm o **mesmo P0**: quatro regras, transferências direta e delegada, oferta/proposta/aceite, preço, histórico, testnet, testes e acesso público pronto. Uma alternativa que não entregue esse núcleo é descartada antes de comparar criatividade. Filtros adicionais: mostrar o benefício em até 35 segundos do pitch; produzir evidência reproduzível; operar sem IA; caber depois do gate do mercado em 01/12; não importar código incompatível.

| Alternativa | Problema e usuário | Vantagem específica | Precedentes e reutilização | Incremento estimado após P0 | Dependência / risco principal |
|---|---|---|---|---|---|
| A. Mercado com pré-checagem e recibo claros | Investidor que não entende preço ou bloqueio | Jornada simples e aderente; baixo risco de apresentação | ERC-1404/1594, ERC-3643 e Tokeny já cobrem restrição, diagnóstico e negociação | 4–8 horas de acabamento coordenado | Originalidade modesta; precisa de UX muito boa |
| **B. Ensaio de política sobre negociações abertas** | Operador que precisa mudar regras sem descobrir efeitos apenas na liquidação | Mostra o caso concreto afetado, regra, versão, snapshot e consequência econômica; usa o avaliador Solidity da execução | OPA, Cedar e Fireblocks demonstram que testar/versionar políticas é conhecido; aplicar ao livro fictício é a contribuição contextual | **12–20 horas de trabalho coordenado**, a confirmar pelo primeiro slice | Captura de estado, consentimento a versões e coerência do ensaio; escopo precisa ser estreito |
| C. Laboratório de incentivos e negociação | Operador/investidor que compara vender, resgatar e entrar no primário | Economia compreensível, sensibilidade a spread/penalidade/deságio e indicação de quando a operação deixa de fazer sentido | Tokeny demonstra negociação; o próprio D09 pede simulação econômica avançada | 8–14 horas | É fácil transformar premissas arbitrárias em uma falsa validação de liquidez; pode desviar para D02 |
| D. Atestações de cobertura e pausa de emissão | Operador que acompanha emissão contra custódia simulada | Demonstra déficit, validade de atestação e proteção da emissão | Extensão explicitamente descrita em E02/E03; não é invenção por si | 12–20 horas, incluindo testes | Nova fronteira de confiança; emissão dinâmica conflita com denominador fixo de concentração; reduz tempo de UX |
| E. Comprovante portátil de pré-autorização | Integrador que quer conferir decisão antes de enviar uma transação | Vincula intenção, prazo e versão a uma evidência verificável | Preflight e controles de transação já são estabelecidos | 12–18 horas | Assinaturas, replay e expiração aumentam complexidade; comprovante nunca substitui revalidação |

As horas são **orçamentos de planejamento**, não produtividade medida ou promessa. Nove agentes não convertem trabalho sequencial em nove vezes menos tempo. Os nove papéis desse cálculo histórico foram distribuídos entre cinco sessões conforme [ownership](../docs/operations/OWNERSHIP.md). O primeiro incremento funcional deve confirmar ou invalidar o orçamento.

### Pontuação ilustrativa de alternativas

Somente para comparar teses, supondo núcleo completo, execução competente e provas correspondentes. Não são notas do estado atual, previsões da banca ou estimativas de colocação. A pontuação da alternativa B exige o cenário forte descrito em 06; sem evidência, ela cai.

| Alternativa | Impacto | Criatividade | Validação | Relevância | Apresentação | Base /100 | Razão do trade-off |
|---|---:|---:|---:|---:|---:|---:|---|
| A | 15 | 12 | 17 | 18 | 17 | 79 | Núcleo claro e convencional |
| **B** | **18** | **17** | **19** | **19** | **18** | **91** | Conecta valor operacional, segurança e uma cena de produto fácil de comprovar |
| C | 17 | 16 | 17 | 19 | 18 | 87 | Forte narrativa econômica; validação de demanda continua ausente |
| D | 17 | 15 | 17 | 17 | 16 | 82 | Infraestrutura interessante, mas a atenção pode sair do mercado e da experiência |
| E | 16 | 15 | 17 | 17 | 16 | 81 | Mais complexidade criptográfica sem benefício proporcional para a demo |

Não somar estas notas a avaliações reais. O bônus é tratado à parte e depende da composição definitiva. Se concorrentes também o tiverem, não haverá vantagem relativa por esse fator [E01, Anexo III].

## 3. Por que B vence a comparação

**Tem um usuário e uma decisão concretos.** O operador já precisa governar as regras do mercado que estamos construindo. Não é necessário inventar outra jornada institucional. Uma mudança de concentração de 25% para 15% afeta uma proposta cujo comprador passaria a 18%; é possível mostrar o efeito antes da ativação e reproduzir o bloqueio depois.

**A prova usa o mesmo núcleo.** `PolicyEvaluator` em Solidity é chamado tanto pelas transferências quanto pelo ensaio. O serviço TypeScript obtém o estado por bloco, prepara cenários e apresenta resultados. Eliminar uma segunda implementação em Rust reduz uma fonte de bugs sem eliminar a profundidade técnica. Ainda é necessário verificar o coletor de estado, todas as pernas da troca e a correspondência entre o ensaio e a execução.

**A economia torna o efeito inteligível.** A tela mostra quantidade e valor fictício das propostas afetadas, junto das parcelas do preço. Não chama a soma de propostas de volume futuro nem contabiliza ofertas concorrentes duas vezes como negócios garantidos. O dano observado é uma mudança de elegibilidade sob premissas declaradas, não uma previsão de perda financeira.

**A IA tem um papel limitado e verificável.** Jev pode apontar que uma cláusula não define o início da carência ou se a concentração agrega carteiras da mesma pessoa. Um modelo Azure pode sugerir cenários de fronteira para revisão. O contrato continua sendo a autoridade. Sem ganho medido, retira-se a IA do pitch central, mantendo a tese de produto.

**Cabe numa redução honesta.** Se o ensaio completo atrasar, A continua sendo um produto coerente. Não há migração de desafio, nem necessidade de descartar o mercado implementado.

## 4. O que foi rejeitado e por quê

| Hipótese anterior / opção | Decisão | Motivo e condição para reconsiderar |
|---|---|---|
| Rust/Axum/Alloy obrigatórios | Retirar do caminho crítico | A identidade técnica da equipe não é requisito. Reconsiderar só se já houver módulo pronto, integrado e testado, com redução demonstrável de esforço |
| Simulador Rust e regras Solidity independentes | Rejeitar | Duplicação semântica e manutenção de paridade em cinco dias; usar a mesma função Solidity |
| Conformidade ERC-3643 integral | Não prometer | O edital exige comportamento; uma implementação parcial não pode usar o selo de conformidade. Estudar padrão e implementar escopo próprio permissivo |
| Copiar T-REX | Rejeitar | Repositório consultado sob GPL-3.0; edital veda copyleft [T02, E01 9.5/13.5] |
| IA para calcular concentração ou autorizar transferência | Rejeitar | Cálculo exato e autorização devem ser determinísticos; modelo não recebe poder de assinatura |
| Studio genérico com DSL, RAG e compilador de política | Rejeitar | Aumenta superfícies de erro e parece outro produto. Formulário restrito e quatro regras bastam |
| Ativar política automaticamente se testes passarem | Rejeitar | Uma amostra finita não prova correção universal; exige revisão humana e controle on-chain |
| Três modelos votando em toda operação | Rejeitar | Custo, latência e erros correlacionados; comparar offline e escolher um classificador |
| ZK, multichain, AMM, oráculo cambial real, custodiante real | Fora da entrega | Não são necessários ao D09 fictício e dificultam a comprovação |
| Lastro como peça obrigatória do pitch | Cortar por padrão | Só retorna após P0, ensaio e validação concluídos; não declarar nível avançado integral se faltar |
| Trocar para D06 por narrativa humana | Rejeitar nesta missão | D09 é âncora expressa; uma história de negociação afetada já oferece narrativa concreta |

## 5. Hipóteses que precisam ser medidas

H1: o ensaio reduz omissões ao revisar mudanças. Medir acertos, tempo e pedidos de ajuda em tarefas com e sem relatório. H2: a explicação de preço e bloqueio permite que uma pessoa identifique o próximo passo. Medir conclusão sem ajuda e compreensão, sem pedir ao participante que avalie tecnologia abstrata. H3: a triagem semântica acrescenta alertas úteis ao formulário determinístico. Comparar no holdout e publicar falhas. H4: a API de política/negociação poderia ser reutilizada por parceiros. Demonstrar um segundo cenário configurável; validar interesse em mentoria, sem presumir integração interna da Glina.

As hipóteses comerciais não ficam provadas por um exemplo numérico ou por cinco testes de usabilidade. O protótipo demonstra viabilidade técnica limitada e clareza de uso. Validação institucional exigiria interlocutor e contexto que ainda não existem no pacote.

## 6. Gates da escolha

1. **30/11, 20h BRT:** transferência permitida e negada em testnet, acessíveis pelo navegador. Sem isso, todo P1 fica suspenso.
2. **01/12, 20h:** oferta → proposta → aceite → duas moedas e taxas → recibo; revogação bloqueia e preserva saldos. Sem isso, cortar IA, ensaio avançado e lastro; conservar todo o núcleo econômico e os quatro controles.
3. **02/12, 16h:** o mesmo caso roda sob v1/v2 no mesmo snapshot e gera diff explicável, incluindo duas pernas. Se não passar, mostrar apenas matriz determinística de casos do núcleo; não chamar de ensaio de negociações.
4. **02/12, 20h:** spike de IA real e contrato do provedor comprovados. Sem acesso ou sem eval viável, usar revisão manual. Não transferir credenciais entre provedores de nome parecido.
5. **03/12, 12h:** freeze de recursos; só correções e evidências. O responsável pode cortar antes se o caminho crítico deteriorar.

O corte reduz **diferencial**, nunca transforma uma obrigação do edital em opcional. A contingência não permite demo só em vídeo, contrato apenas local ou eliminação da proposta de compra.

## 7. Recomendação firme

Primeiro implementar o núcleo D09, os dados canônicos e a função de regra compartilhada. Depois construir **uma única cena de mudança de política que afeta uma proposta aberta**. Se essa cena não ficar reproduzível até o gate, entregar o mercado completo com boa UX, testes e documentação. É preferível uma contribuição incremental comprovada a prometer uma infraestrutura geral sem conseguir demonstrar o contrato, a negociação e o preço.

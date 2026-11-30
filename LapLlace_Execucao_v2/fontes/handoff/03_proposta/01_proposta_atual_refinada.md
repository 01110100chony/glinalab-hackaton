# LapLlace — Policy Assurance Infrastructure

**Versão de trabalho para revisão independente, 29/11/2026.** Este documento consolida a última proposta das conversas (Policy Assurance Studio evoluído para Compliance Regression Intelligence) e a confronta com o enunciado detalhado D09 recuperado. É uma hipótese estratégica a ser refinada, não uma implementação ou decisão irrevogável. Ver `03_matriz_requisitos_e_lacunas.md` e `../PROMPT_MESTRE.md`.

## Tese e problema

Infraestrutura que transforma políticas de ativos tokenizados em regras executáveis, testa as consequências de sua alteração antes da ativação e assegura a aplicação verificável durante transferências diretas e negociação secundária. O problema não é somente verificar uma carteira: é garantir que a regra não possa ser contornada, que sua evolução seja segura e que pessoas entendam por que operações são bloqueadas. Uma solução reutilizável via API pode ser útil a operadores e parceiros institucionais da Glina; isto é uma hipótese derivada de seu posicionamento público, não uma necessidade interna comprovada.

**Proposta em uma frase:** IA ajuda a interpretar e revisar a intenção da política; o motor determinístico encontra divergências e regressões; um responsável autoriza a versão; contratos executam a política vigente e geram evidências de transferência e liquidação.

O D09 oficial, Anexo I p. 10, exige contrato de testnet com quatro regras, transferência direta, mercado secundário fictício entre carteiras verificadas, regra de preço explicada, erros legíveis com ação sugerida e unitários por regra. A versão detalhada copiada da plataforma adiciona especificidade: o mercado deve modelar moedas tokenizadas fictícias, oferta de venda, proposta de compra, aceite, histórico, cotação de tela, spread, penalidade de saída antecipada e argumento econômico. Não confundir a simplificação anterior (ativo único, preço fixo e aceite integral) com cumprimento dessa especificidade. O guia e enunciado detalhado indicam lastro, atestações, pausa de novas emissões, configuração sem programação, fuzzing, análise de gás e simulação econômica no nível difícil. Confirmar interpretação oficial; priorizar o fluxo principal completo e reconhecer o nível efetivamente entregue. O edital prevalece em conflito.

## Inovação candidata: inteligência de regressão de compliance

O mercado permissionado por si só não é novo: ERC-3643, Tokeny e outras plataformas já oferecem mecanismos semelhantes. O candidato a diferencial é a **gestão verificável de mudanças de política**, com uma cadeia de evidência cláusula → configuração versionada → casos de teste → diferença entre versões → revisão → regra ativa → execução. O benefício esperado é detectar ambiguidades, incompatibilidades ou efeitos indesejados antes de ativar regras e facilitar auditoria. O agente tem liberdade para propor abordagem melhor e deve comparar com policy-as-code e sistemas existentes.

Cenário institucional: um documento fictício define a carência, mas é ambíguo sobre o marco inicial (emissão, aquisição ou aprovação). A decision API encaminha o caso para esclarecimento. Após revisão da cláusula, uma política candidata especifica os parâmetros. Rust executa a mesma coleção de casos com a versão ativa e a candidata, identifica operações que mudam de resultado, fronteiras, razões e conflitos; casos inválidos impedem promoção automática. A aprovação humana explícita ativa a política por transação autorizada. Um investidor fictício publica proposta e negocia; uma revogação entre oferta e aceite é bloqueada pelo contrato, enquanto um caso permitido liquida e exibe recibo e preço. Se a IA cair, o núcleo continua funcional com revisão manual.

**Não vender como inovação:** comparar 15% e 25% por IA (cálculo trivial), usar blockchain apenas como log, usar IA para decidir elegibilidade ou movimentar fundos. O diferencial depende de interpretação de cláusulas genuinamente ambíguas, teste contrafactual/replay e rastreabilidade. A comparação numérica e os testes devem ser determinísticos. Não declarar novidade mundial, certificação regulatória ou prova de segurança formal sem evidência.

### Ilustração determinística de regressão

Versão A: concentração máxima de 25%; candidata B: 15%. Sob hipótese de todas as demais regras satisfeitas, a concentração após a operação nos seis casos é 17%, 13%, 24%, 10%, 15%, 27%. A permite os cinco primeiros; B permite 13%, 10%, 15%. Duas operações mudam de permitido para bloqueado; a última permanece bloqueada. É uma demonstração aritmética de diferença de comportamento, **não** um resultado real de testnet, dado da Glina ou previsão de mercado. Variações de lockup, jurisdição e revogação devem usar fixtures e mostrar todos os motivos pertinentes.

## Escopo proposto

| Nível | Funcionalidades | Critério de conclusão |
|---|---|---|
| P0 obrigatório | Token/registro/regras on-chain (aprovação vigente, carência, concentração, jurisdição); transferência direta e delegada; mercado secundário de moedas fictícias com oferta, proposta, aceite, cancelamento/expiração, histórico; preço e custos explícitos; revalidação no aceite; liquidação atômica; erros acionáveis; unitários por regra; demo pública sem cadastro/instalação e documentação. | Fluxos reais na testnet com dados fictícios, casos aprovados e negados, evidência da rede, preço conferível e checklist oficial. |
| P1 diferenciação | Configuração restrita/versionada por gestor; simulação comparativa de políticas em cenário fixo; regressões e evidência vinculada; triagem semântica e encaminhamento via JEV/Azure; revisão humana; invariantes e fuzzing; análise de gás; testes com usuários; simulação econômica simples do mercado de câmbio. | Comparação reproduzível v1/v2, revisão e execução, evals reais; operação continua sem IA. Cada incremento documentado e testado. |
| P1/P2 difícil condicional | Atestação de lastro sintético, comparação emissão vs custódia simulada, validade/autoridade da atestação e pausa automática de emissões; avaliar prioridade conforme enunciado, custo e impacto. | Não confundir atestação fictícia com auditoria de ativos reais. Demonstrar pausa, fronteiras, não afetar indevidamente transferências. |
| P2 | Geração de rascunho por modelos com Structured Outputs, análise de cenários econômicos mais ampla, multi-asset avançado. | Somente se P0 e diferencial escolhido estiverem estáveis. |
| Fora | Dinheiro/dados reais, KYC real, multichain, AMM próprio, produção regulada, arquitetura distribuída ornamental, framework de orquestração próprio. | Sem dependências nesses componentes. |

**Escolha de escopo a refinar:** usar par de moedas/ativos fictícios ou representação suficientemente clara de câmbio; oferta de venda, contraproposta e aceite podem ser simples (um lance ativo por vez, aceite integral). Não usar um mero botão de compra por preço fixo se isso eliminar a proposta do comprador. Modelar moedas/unidades, preços, saldos, custos e decisão de vender versus resgatar. A carência é uma restrição: penalidade não pode comprar exceção a regra que proíbe transferência; desenhar cenários coerentes (p.ex. carência de transferência já encerrada, penalidade de resgate antecipado em horizonte distinto, explicitamente fictícios). Não prometer que um mercado secundário cria demanda. Oferecer cálculo reprodutível e comparação de hipóteses sobre incentivo de cada parte. O agente deve especificar solução consistente e confrontá-la com o enunciado.

## Arquitetura de referência (revisável)

```mermaid
flowchart TD
  I[Investidor fictício] --> UI[Web TypeScript]
  O[Operador] --> UI
  UI --> API[Rust / Axum]
  API --> C[Alloy: consulta e envio restrito]
  C --> T[Token restrito / registry / policy Solidity]
  C --> M[Mercado e liquidação on-chain]
  M --> T
  API --> S[Simulador determinístico e regressão]
  S --> C
  API --> D[DecisionProvider: análise assistiva]
  D --> J[JEV API]
  D --> A[Modelos Azure Foundry]
  D --> E[Centro de evidências]
  S --> E
  C --> E
  O --> H[Revisão humana]
  H --> API
```

Stack inicial: Rust, Axum/Tokio, Alloy, Solidity + Foundry toolchain, biblioteca permissiva verificada (p.ex. versão adequada de OpenZeppelin), Next.js/TypeScript, CI e Playwright. Uma EVM testnet e monorepo. Se a integração Rust–EVM atrasar o núcleo, reduzir módulos ou adotar backend TypeScript; não preservar linguagem por vaidade. O simulador pode ser biblioteca pura Rust e fixtures. Alternativas Solana/Anchor e Arbitrum Stylus devem ser avaliadas somente se houver evidência de vantagem líquida e deploy/integração viáveis. Não assumir que a Glina use uma stack específica.

### Domínio, autoridade e invariantes

- Atores: vendedor/comprador verificados fictícios, gestor/admin autorizado, serviço de demo, revisor humano. Contextos: identidade/eligibilidade, políticas, transferências, negociação/liquidação, inteligência assistiva/evidência. Nenhum dado pessoal real.
- Registro de aprovação/validade/revogação; carência com unidade e marco inicial explícitos; concentração em basis points sobre denominador definido (preferir oferta fixa por cenário), com casos limite e auto-transferência; jurisdição sintética com combinações autorizadas e ausência de atributo negada. Definir como múltiplas regras falhas são exibidas, e ordem de erro estável.
- Token deve aplicar a mesma política em todos os caminhos expostos, incluindo transferFrom. Não basta bloquear UI. Admin possui papel restrito e registro de alterações. Emissão/queima/pausa, se presentes, têm semântica separada e testada.
- Estados mínimos de oferta/proposta: aberta, proposta pendente, aceita/liquidada, cancelada, expirada; o contrato deve validar saldo, allowance, preço/termos, estado e política/eligibilidade atual. Não autorizar pelo resultado de pré-checagem antiga. Se termos/versionamento material mudar, exigir nova revisão/aceite. Se pagamento, taxa ou entrega falhar, reverter o conjunto. Sem dupla liquidação, sem mint acidental. A política e recibo não dependem de IA.
- Cálculos em inteiros com escalas e arredondamento definidos; usar strings para inteiros grandes em JSON. Timestamps UTC/segundos, UI Brasília. Separar cotação de referência de preço ofertado, spread, desconto/deságio e penalidade; evitar dupla cobrança. O explorador deve apontar operações reais (revertidas podem não gerar eventos persistentes). A pré-checagem é consulta, não transação.
- Versionar políticas e ligar snapshot, configuração, caso, commit e resultado; simulador off-chain compara com o contrato sob fixtures equivalentes. Se divergir, é bug, não decisão alternativa. Rastrear quais casos mudaram e por quê. Aprovação humana explícita e controle de acesso on-chain; não expor chaves ou chamadas arbitrárias.

### Decision intelligence com créditos existentes

O usuário confirmou que **JEV API é uma decision API** e dispõe de créditos nela e em modelos Azure Foundry. Pesquisa pública identificou Jev AI: `POST https://jev-ai.org/api/v1/systemone/`, state + questions por nome, `noul/choice/score`; modelos pinados `jev-1.13`/`jev-1.14` e alias `jev-latest` conforme documentação consultada. Azure OpenAI Decisions oferece `predicate/choice/score` via `/openai/v1/decisions` com deployment compatível; Microsoft-Decision-1.1 é outra família documentada, com endpoint/esquema systemone distinto. Ver `../04_pesquisa/03_decision_apis.md` para detalhes e fontes. Confirmar a identidade do fornecedor JEV com o participante, termos, endpoint, créditos, deployment e versão; não fazer chamada real sem credenciais e autorização. Escolher um provedor primário e outro de comparação/contingência se demonstrar ganho. Nenhuma obrigação de usar todos os modelos.

Usos promissores: classificação de cláusulas por regra, detecção de texto insuficiente/ambíguo, provável divergência texto/configuração, encaminhamento de revisão, teste de fidelidade das mensagens. Modelos generativos no Azure podem propor parâmetros estruturados em JSON, com validação de esquema e revisão, mas não são necessários para P0. Manter `DecisionProvider` somente leitura; respostas ausentes, recusadas ou malformadas levam a revisão/manual. Normalizar tipos sem apagar proveniência, versão de modelo, questão, hash do input e resultado; não interpretar probabilidades como garantia jurídica ou segurança. Nunca passar PII, segredo ou ativo real. Limitar chamadas e custo; dataset sintético e testes de falhas. Evitar redundância entre JEV e Azure sem comparação controlada.

## Evidências e métricas propostas

| Alegação | Evidência necessária |
|---|---|
| Política não contornável | Teste direto e delegado, casos permitidos/negados e fronteiras de cada regra; testnet. |
| Mercado seguro no cenário | Revogação no aceite, cancelamento/expiração/aceite duplo, falhas e saldos antes/depois, liquidação atômica. |
| Preço explicado | Memória de cálculo, comparação venda/resgate, taxas e spread, exemplo real do fluxo fictício. |
| Gestão de mudanças | Política v1/v2, casos esperados, diff com razões, revisão, ativação e transação sob política ativa. |
| Valor da IA | Holdout rotulado, baseline, matriz de confusão, falsos negativos/positivos, abstinência, latência/custo, versão e análise de falhas; não depender da API para P0. |
| Usabilidade | 3–5 usuários ou amostra viável, tarefas de explicar bloqueio/preço, tempo, conclusão sem ajuda, limitações. |
| Reutilização | Interfaces documentadas e configuração de mais de um cenário sem alterar token; não alegar integração real com Glina. |
| Lastro condicional | Custodiante simulado, atestação versionada/autorizada/validade, cobertura e pausa demonstradas. |

## Gates e entrega

29/11: brainstorming divergente e convergente; especificações, scaffold, spikes de modelo/rede. 30/11: token/regras, primeira transferência ponta a ponta; 01/12: mercado completo com preço, proposta, aceite e recibo; se falhar, congelar P1/P2. 02/12: revalidação, evidências, regressão, Studio mínimo e evals se P0 estável; 03/12: testes, correções, pitch e congelamento; 04/12: revisão e submissão até 18h (meta interna), prazo oficial 23h59 BRT. Obter selo quando versão completa estiver pronta. Deixar links acessíveis até divulgação (07/12). Cinco frentes e subagentes com worktrees, contratos compartilhados e CI, não onze agentes alterando o mesmo código. As Pages espelhadas incluem planejamento e prompts históricos.

Narrativa proposta: «Uma política mudou enquanto uma negociação estava aberta. Em vez de transferir ilegalmente ou mostrar um erro opaco, LapLlace detecta mudanças antes de ativá-las, protege a liquidação e explica o que fazer.» Mostrar o D09 obrigatório primeiro, com fluxo de mercado e preço. Em seguida, a regressão/ambiguidade e evidência (20–30s se funcional). Pitch de até 3 min, alternativa sem Studio se não validado. Não gastar tempo com logos ou enumeração de stack.

**Estado real:** nenhuma inspeção de código, implantação, testes de usuários, métricas de IA ou quotas foi comprovada neste pacote. Top 1 é o objetivo e não uma promessa. O agente deve rever, pesquisar, comparar alternativas e escolher o melhor plano, inclusive substituir esta tese.

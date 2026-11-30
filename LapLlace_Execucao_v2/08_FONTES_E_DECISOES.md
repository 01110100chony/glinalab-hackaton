# 08 · Fontes, versões, limites e decisões

**Data da pesquisa: 29/11/2026. Fuso de planejamento: America/Sao_Paulo.** As fontes sustentam requisitos, capacidades documentadas e versões observadas. Não sustentam deploy, resultado de testes, interesse comercial, quota disponível ou nota prevista. Os arquivos originais foram preservados em `fontes/handoff/`; este pacote não altera as Pages nem a plataforma do evento.

## 1. Hierarquia documental e proveniência

| ID | Fonte | Local / página | Uso e limite |
|---|---|---|---|
| **E01** (também E em 01) | Edital nº 01/2026, revisão 27/11/2026 | [PDF original](fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026.pdf), 15 páginas | Autoridade: 19.7/19.9. Requisitos D09 p.10, rubrica p.13, entrega pp.3–4, IP pp.5–6, cronograma p.12. Leitura textual e inspeção visual das páginas 10/13 |
| **E02** (D em 01) | Enunciado detalhado fornecido | [Extração D09](fontes/handoff/01_fontes_originais/D09_enunciado_integral_extraido.md), da seção 9 de `Texto colado(1).txt` | Fonte fornecida pelo participante; não chamar de PDF independente. Oferta/proposta/aceite, moedas fictícias, economia e nível avançado |
| **E03** (G em 01) | Guia D09, revisão 28/10/2026 | [Guia original](fontes/handoff/01_fontes_originais/09-guia(1).md) | Apoio; afirma que o enunciado contém as exigências e ferramentas são opcionais |
| E04 | Imagem da banca | `fontes/handoff/01_fontes_originais/image(20261127-225902).png` | Conferida visualmente; critérios 20 e bônus 10, sem todos os qualificadores do PDF |
| E05 | Proposta/auditoria/matriz recebidas | `fontes/handoff/03_proposta/` | Hipóteses anteriores; sem código ou prova de execução |
| E06 | Espelhos offline das Pages | `fontes/handoff/02_pages/` | Consolidações com links canônicos, não exportação literal. Não foram atualizadas por esta revisão |
| E07 | Prompt mestre autorizado | [PROMPT_MESTRE_LapLlace.md](fontes/PROMPT_MESTRE_LapLlace.md) | Instrução do usuário; prevalece sobre prompt histórico. Pedido de análise e pacote, não autorização para submeter projeto inexistente |
| E08 | Histórico anterior | `fontes/handoff/05_historico/` | Benchmark/contexto; orientação histórica por D06 não substitui a âncora D09 |

SHA-256 do PDF recebido: `a7935580c83de23fb77c4d67c6f5d4d0515cc404b6f0e86a4c659d74f908b7c8`. A cópia integral no pacote permite conferir o texto, não certifica que não houve comunicado posterior.

A home do Hacklab não ficou acessível pelo mecanismo de pesquisa e as buscas no domínio não localizaram revisão posterior. **Isso não prova indisponibilidade do site nem ausência de atualização.** O participante deve conferir a plataforma e o grupo oficial no início e antes da submissão. Uma nota pública da USP corrobora o prazo 04/12, mas informa outro horário da abertura; por 19.7, prevalece o PDF fornecido com abertura às 19h. Não usar divulgação externa para alterar bônus ou horário oficial.

## 2. Contexto público da Glina

| ID | Fonte primária / URL | O que fundamenta |
|---|---|---|
| **G01** | [Glina — site institucional](https://glina.tech/) | Camada operacional para estruturas internacionais, parceiros institucionais, conectividade/interoperabilidade e separação das atividades reguladas dos participantes. Acessível nesta revisão |
| **G02** | [Perfil institucional](https://www.linkedin.com/company/glina/) | Autodescrição de infraestrutura, participantes regulados, API e acesso white-label. É comunicação da empresa, não validação externa de desempenho |
| G03 | [Hacklab Glina](https://www.hacklabglina.com/) | Endereço oficial do edital; conteúdo não recuperado nesta revisão |
| G04 | [Comunicado EESC-USP de 26/11/2026](https://eesc.usp.br/noticias/comunicados_s.php?guid=hacklab-glina-hackathon-online-com-premiacao-de-r-15-mil&termid=todos) | Corroboração pública do evento e deadline; fonte secundária de divulgação, subordinada ao edital |

Não há fonte de arquitetura interna, integração do LapLlace, problema operacional específico, receita, tamanho de mercado, pipeline de contratação ou promessa de estágio. Valor de integração, redução de retrabalho e interesse institucional são **hipóteses**. O próprio E01, 4.3, estabelece que a empresa não fornecerá tecnologia proprietária.

## 3. Precedentes técnicos verificáveis

| ID | Fonte primária | Capacidade relevante / decisão |
|---|---|---|
| **T01** | [ERC-3643](https://eips.ethereum.org/EIPS/eip-3643) | Interfaces de ativo permissionado e identidade. Referência de comportamento, sem alegar conformidade integral |
| **T02** | [T-REX](https://github.com/TokenySolutions/T-REX) | Implementação conhecida; GPL-3.0 na página consultada; não incorporar código. Repo consultado arquivado em 28/10/2025 |
| **T03** | [Discussão original ERC-1404](https://github.com/ethereum/EIPs/issues/1404) | Restrição com diagnóstico legível; precedente histórico. A URL no catálogo EIPS retornou 404, por isso usar issue original e não fingir estado Final |
| **T04** | [Discussão original ERC-1594](https://github.com/ethereum/EIPs/issues/1594) | Pré-checagem de transferibilidade e motivos. Proposta histórica; não confundir com certificação |
| **T05** | [Tokeny Billboard](https://docs.tokeny.com/docs/secondary-market-copy) | Ofertas, negociação entre elegíveis e DvD. O LapLlace não repete claims de eliminação universal de risco |
| **T06** | [Fireblocks Policies](https://fireblocks.readme.io/docs/set-transaction-authorization-policy) e [draft](https://fireblocks.readme.io/reference/updatedraft) | Precedente de políticas, revisão e publicação; não integrar serviço comercial sem acesso próprio |
| **T07** | [OPA Policy Testing](https://www.openpolicyagent.org/docs/policy-testing) e [decision logs](https://www.openpolicyagent.org/docs/management-decision-logs) | Casos de teste, parametrização e trilha. Usar ideias sem um segundo motor de runtime |
| **T08** | [Cedar validation](https://docs.cedarpolicy.com/policies/validation.html), [SymCC](https://github.com/cedar-policy/cedar/blob/main/cedar-policy-symcc/README.md), [AWS test bench](https://docs.aws.amazon.com/verifiedpermissions/latest/userguide/test-bench.html) | Schema, simulação, equivalência/subsunção e contraexemplos. Nosso ensaio de casos finitos não é prova formal |
| **T09** | [OpenZeppelin ERC20](https://docs.openzeppelin.com/contracts/5.x/api/token/erc20), [controle de acesso](https://docs.openzeppelin.com/contracts/5.x/access-control), [MIT](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/master/LICENSE) | Primitivas e hook 5.x; revisão da licença da versão instalada ainda exigida |
| T10 | [ERC-7943](https://eips.ethereum.org/EIPS/eip-7943) | Interface uRWA com checagens/controles; alternativa moderna. Não importar forcedTransfer nem alegar conformidade parcial |
| T11 | [ERC-20](https://eips.ethereum.org/EIPS/eip-20) | Allowance, transfer, transferFrom e eventos; aprovação de gasto não é elegibilidade |
| T12 | [viem simulateContract](https://viem.sh/docs/contract/simulateContract) | Preflight de execução sem persistência; não garante que estado futuro ficará igual |
| T13 | [Foundry invariants](https://www.getfoundry.sh/guides/invariant-testing), [gas](https://www.getfoundry.sh/forge/gas-tracking) | Testes de sequências e consumo observado; testes não constituem auditoria independente |
| T14 | [Solidity security](https://docs.soliditylang.org/en/latest/security-considerations.html) | Reentrância, dados públicos e fronteiras de confiança |
| T15 | [Base eth_chainId](https://docs.base.org/base-chain/api-reference/ethereum-json-rpc-api/eth_chainId) | Base Sepolia 84532. A rede é candidata até RPC/bloco/faucet/deploy/explorer serem testados pelo implementador |

[T16] [FAQ da GNU sobre ferramentas GPL](https://www.gnu.org/licenses/gpl-faq.html#CanIUseGPLToolsForNF) sustenta a distinção geral entre usar compilador e incorporar código ao produto. Não determina a interpretação específica da organização sobre o edital; conservar o inventário separado e o esclarecimento pendente quando necessário.

Os links de padrão/documentação são usados como referências, não como permissão indiscriminada para copiar implementação. Licença de site, SDK, biblioteca e serviço remoto são camadas distintas. Não inferir que a licença de um repositório conhecido cobre outro package do mesmo fornecedor.

## 4. JEV, Azure e diferenças de contrato

| ID | Fonte primária | Conclusão verificada / limite |
|---|---|---|
| **A01** | [Jev AI About](https://jev-ai.org/about/) | O site se declara revendedor; não é o desenvolvedor original do modelo |
| **A02** | [TypeSafe System One](https://docs.typesafe.ai/api/system-one) e [models](https://docs.typesafe.ai/models) | Fornecedor original; `https://api.typesafe.ai/v1/systemone`; modelos publicados incluem `jev-1.14.0`/`jev-1.13.0`. Conta real desconhecida |
| A03 | [Gateway decisions](https://jev-ai.org/docs/decisions/) e [models](https://jev-ai.org/docs/models/) | Contrato próprio em `https://jev-ai.org/api/v1/systemone/`, aliases/limites próprios; não transferir chave entre hosts |
| A04 | [TypeSafe Noul](https://docs.typesafe.ai/primitives/noul), [Choice](https://docs.typesafe.ai/primitives/choice), [Score](https://docs.typesafe.ai/primitives/score), [Confidence](https://docs.typesafe.ai/confidence) | Tipos de resposta e confiança derivada da distribuição. Avaliar empiricamente no domínio; não tratar como garantia jurídica |
| **A05** | [Azure OpenAI Decisions](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/decisions) | `/openai/v1/decisions`, `input`, perguntas em array, `predicate/choice/score`. Página consultada: modelo `gpt-6-luna`, rollout exclui East US2; deployment real precisa existir |
| **A06** | [Microsoft-Decision-1.1](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/use-foundry-models-microsoft-decision) | Endpoint provider Microsoft `.../providers/microsoft/v1/systemone`, `state`, perguntas nomeadas e `noul/choice/score`; GA documentada não prova quota ou crédito da conta |
| **A07** | [Azure Structured Outputs](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/structured-outputs) | JSON schema para geração; diferente de Decision API. Modelo/deployment compatível precisa ser confirmado |
| A08 | [TypeSafe terms](https://typesafe.ai/legal/terms) | Termos gerais podem ceder a acordo específico de produto. Não resolvem sozinhos direitos dos outputs e cobertura dos créditos |

Payloads e interfaces completos em [CONTRATOS_APIS.md](execucao/providers/CONTRATOS_APIS.md). Nenhuma requisição autenticada foi feita nesta revisão. Identidade da conta JEV, deployment/região Azure, saldo, limites, custo observado, terms/output rights e desempenho permanecem pendentes. Não escolher um provider pelo nome parecido, nem considerar que ter crédito permite automaticamente qualquer modelo do catálogo.

## 5. Baseline de versões e licenças a congelar

Versões abaixo foram observadas em fontes primárias; não foram instaladas ou testadas juntas. Fixar versões exatas no G0, registrar checksums/lockfiles e revisar advisories. Se o pin mudar, atualizar o registro e refazer build/smoke. Não usar `latest` nos resultados de eval.

| Componente | Versão de referência observada | Evidência / licença geral | Falta verificar |
|---|---|---|---|
| Next.js |16.4.6|[Release](https://github.com/vercel/next.js/releases/tag/v16.4.6); [MIT](https://github.com/vercel/next.js/blob/canary/license.md)|Node/React/TS compatíveis, tag/tarball e transitivas |
| viem |2.58.8|[Release](https://github.com/wevm/viem/releases/tag/viem@2.58.8); [MIT](https://github.com/wevm/viem/blob/main/src/LICENSE)|Lock e dependências efetivas |
| OpenZeppelin Contracts |5.7.0|[Releases](https://github.com/OpenZeppelin/openzeppelin-contracts/releases); T09 MIT|Tag/imports instalados; não houve build local dessa versão |
| Foundry toolchain |1.10.1|[Release](https://github.com/foundry-rs/foundry/releases/tag/v1.10.1), [repo](https://github.com/foundry-rs/foundry); MIT/Apache-2.0|Binário/checksum, forge-std e configuração exata |
| Solidity compiler |0.8.39|[Changelog](https://github.com/argotorg/solidity/blob/develop/Changelog.md), [repo](https://github.com/argotorg/solidity); GPL-3.0 da ferramenta|EVM target, buglist; distinguir ferramenta de build de código incorporado, esclarecer se organização aplicar leitura mais ampla |
| OPA / Cedar |Não instalados|[OPA](https://github.com/open-policy-agent/opa), [Cedar](https://github.com/cedar-policy/cedar); Apache-2.0|Referências conceituais, fora do runtime selecionado |
| TypeSafe SDK |Não selecionado; HTTPS nativo preferido|[SDK JS](https://github.com/typesafe-ai/typesafe-sdk-js), [Python](https://github.com/typesafe-ai/typesafe-sdk-python); MIT geral|Só auditar versão/transitivos se for importado |
| OpenAI Node SDK |Opcional; HTTPS nativo é suficiente ao spike|[Repo](https://github.com/openai/openai-node); Apache-2.0 geral|Compatibilidade de API, versão exata e termos do serviço |
| Node/React/TypeScript/SQLite binding/Playwright e demais deps |A fixar no scaffold|Não há árvore instalada neste trabalho|Licença de cada versão, dependências transitivas, assets/notices e SBOM |

O uso de ferramenta licenciada e a incorporação de sua implementação ao produto não são a mesma operação; não extrapolar isso para autorizar copyleft no artefato. O gate exige inventário separado de runtime, build/dev, assets/dados e serviços. **Não existe SBOM aprovada neste pacote.** Unknown/custom license e copyleft incorporado bloqueiam liberação até substituição ou esclarecimento formal. É uma verificação de execução, não pedido para interromper esta análise.

## 6. Registro das decisões assumidas

| ADR | Decisão da revisão | Razão / o que a invalidaria |
|---|---|---|
| ADR01 | Manter D09/LapLlace | Âncoras expressas; não migrar desafio por preferência do agente |
| ADR02 | EURf como base, USDf como cotação; sentido inverso fora do P0 | Cobre par explicitamente modelado sem ambiguidade de unidades; só ampliar após testes |
| ADR03 | Token restrito próprio sobre primitives permissivas; sem ERC-3643 completo | Edital é funcional; reduz deps/licenças e prazo |
| ADR04 | Next/TS/viem; nenhum Rust novo | Menos integração e duplicação; reconsiderar somente por módulo existente pronto e melhor |
| ADR05 | PolicyEvaluator e preview sequencial Solidity compartilhados | Evita lógica de regra reimplementada em TS/Rust; bugs de contexto continuam exigindo teste |
| ADR06 | groupId sintético, duas wallets no teste, supply fixa | Concentração por participante; impedir fragmentação e denominador móvel |
| ADR07 | Carência desde marco de habilitação por grupo/ativo | Regra fictícia explícita, sem carência por lote; esclarecer em mentoria |
| ADR08 | Penalidade do serviço de mercado em janela econômica distinta | Não compra exceção à carência; não impede side payment ou transferência direta fora do serviço |
| ADR09 | Oferta sem escrow, múltiplas propostas integrais | Simplicidade; saldo não é reservado e execução revalida |
| ADR10 | PolicyRef com hash+activationEpoch, epochs de elegibilidade | Evita consentimento antigo em mudança A→B→A |
| ADR11 | Candidata em calldata na Lens, hash ABI canônico separado de candidateId | Permite comparar no snapshot sem depender de registro posterior |
| ADR12 | Revisão explícita, proponente diferente do revisor técnico | Papel não basta; mesma pessoa com duas chaves não vira revisão humana independente |
| ADR13 | Um classificador de decisão; Azure gerador de casos separado | Função mensurável; comparar candidatos offline sem dependência tripla |
| ADR14 | Lastro fora da entrega padrão | Extensão avançada, nova autoridade de custódia; manter núcleo e validação |
| ADR15 | Meta 04/12 18h, freeze 03/12 12h | Margem operacional; não altera prazo oficial |
| ADR16 | Cenários de nota 79/91/70, bônus separado | Ilustrar consequências; nenhum modelo estatístico de vitória |

## 7. Pendências e quem resolve

**Líder / canal oficial:** confirmar comunicado posterior, D09 registrado, composição/check-in, interpretação da carência/penalidade e extensão de lastro; solicitar autorização escrita para eventual portfólio técnico pós-cessão e tratar ativos pré-existentes. Não foi enviada mensagem neste trabalho.

**Integrador/DevOps:** verificar repositório existente, credenciais próprias, deploy, runtime, chainId, recursos de gas/RPC e disponibilidade até 07/12. Conferir licenças exatas e termos de ferramentas/outputs.

**IA/QA:** identificar host dos créditos, deployment Azure e orçamento; revisar os 60 rótulos provisórios, congelar perguntas/thresholds antes do holdout, executar e publicar métricas reais. O dataset é semente de trabalho, não gabarito validado ou benchmark externo.

**Produto:** validar as tarefas com 3–5 pessoas, medir erros/tempo sem exagerar generalização; regravar pitch e ajustar texto de plataforma ao que efetivamente foi entregue.

## 8. Estado de evidência no encerramento desta revisão

Existem: auditoria do material fornecido; fontes públicas verificadas; proposta e especificações; planejamento e prompts; dataset sintético com rótulos provisórios; exemplos e conferência aritmética/documental. Não existem neste trabalho: código do produto implementado, integração autenticada, resultado de modelo, contrato implantado, transação real, teste de usuário ou submissão. O checklist de 06 e os gates de 05 impedem converter planejamento em alegação de resultado.

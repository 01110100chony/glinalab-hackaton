# LapLlace Compliance Passport · Parecer técnico e de produto

Branch `feat/compliance-passport-0712` a partir de `69b17f55cbc2818ec44ab5a6a3cb1740088dd7ea`, com código em `b118e5343b5285284a98bbdfe60c9abf7707f1a9`. A branch experimental fica em um worktree próprio. A revisão trata do build experimental e das operações históricas do lote 0712.

## A. A ideia foi implementada?

**Sim, para os três casos históricos selecionados.** A rota pública de leitura abre na liquidação G2 e também apresenta o comprovante de transferência G1 e a prévia de negativa. O usuário escolhe um movimento no mapa, abre o log correspondente e pode comparar o snapshot com o retorno atual de um RPC. A navegação oferece URLs diretas e funciona sem uma sessão transacional.

O recorte do produto é um catálogo de casos fixos. Histórico arbitrário por hash, reconstituição de estados dentro de um bloco e atestação jurídica estão fora do escopo demonstrado.

## B. A implementação corresponde ao conceito?

O mesmo passaporte liga intenção, referência de política, elegibilidade disponível, execução, movimentos e fontes. A interação mais importante acontece no mapa G2. Selecionar o pagamento ao vendedor realça a transferência de 31,6932 USDf e leva diretamente ao `Transfer #13` do recibo do aceite. O total de 32,34 USDf liga o pagamento de 31,6932 USDf à receita de 0,6468 USDf da tesouraria. O Market aparece como coordenador do aceite e as linhas representam transferências diretas entre carteiras.

Nas camadas seguintes, o leitor encontra os eventos decodificados, os tópicos, os dados brutos e as fontes externas. O passaporte conserva as lacunas ao longo da jornada. A política G2 está vinculada ao aceite e as avaliações individuais no instante da execução continuam sem reconstrução.

## C. Qualidade visual e impacto

| Captura do Chromium | O que permite avaliar |
| --- | --- |
| [G2 · 1440 × 810 · PT-BR · Grafite & Jade](compliance-passport/g2-desktop-1440-pt.png) | Enquadramento 16:9, leitura dos três valores, papéis e proveniência no primeiro quadro. |
| [G2 · 1440 px · EN · Alabaster](compliance-passport/g2-desktop-1440-en-light.png) | Contraste no tema claro, seleção da trilha e leitura da política ao expandir o contexto. |
| [G1 · 390 px · PT-BR · Grafite & Jade](compliance-passport/g1-mobile-390-pt.png) | Navegação compacta, evento único e tabela dos saldos observados. |
| [G2 · 320 px · EN · Grafite & Jade](compliance-passport/g2-mobile-320-en.png) | Leitura das quantias, foco na tesouraria e ajuste em largura reduzida. |
| [Detalhe técnico G2 · 320 px · EN](compliance-passport/g2-tech-320-en.png) | Hashes completos, quantia inteira e foco no log da tesouraria. |
| [Negativa · 1440 px · EN · Obsidian](compliance-passport/blocked-desktop-1440-en-obsidian.png) | Identificação imediata de simulação e ausência de um recibo de envio. |

A hierarquia começa pelo valor transferido, põe as pernas no mesmo campo de visão e abre os detalhes após seleção. O mapa usa a paleta e a tipografia do LapLlace com três cores consistentes para os movimentos. A posição das setas e os rótulos também mostram a direção. A composição pode ilustrar o pitch com o recorte 16:9, seguida ao vivo pela seleção de uma perna e pela abertura do log.

A trilha horizontal requer deslocamento em 320 px. As setas do teclado, Home e End permitem chegar às seis etapas. Os detalhes técnicos são densos por natureza e usam quebra de linhas para os hashes completos. A animação de entrada e o traço da perna são curtos, com o estado final disponível imediatamente em movimento reduzido. A opinião sobre originalidade, hierarquia e impacto é julgamento especializado a partir das capturas e da inspeção. Testes com a banca e métricas de compreensão ainda estão indisponíveis.

## D. A auditabilidade é verdadeira?

### G2 · aceite no bloco 12.258.734

| Valores exibidos | Prova |
| --- | --- |
| 30 EURf do vendedor ao comprador | `Transfer #12` no token base. |
| 31,6932 USDf do comprador ao vendedor | `Transfer #13` no token de cotação. |
| 0,6468 USDf do comprador à tesouraria | `Transfer #14` no token de cotação. |
| Total de 32,34 USDf | Soma exata de `31693200 + 646800 = 32340000` unidades inteiras de seis casas. Confere com a proposta e com os campos do `TradeSettled #15`. |
| Política, época 1 | A referência no calldata de aceite confere com a política consentida na proposta e com o Registry no bloco do recibo. O hash dos parâmetros é recomputado com o utilitário canônico. |

O recibo final gastou 664.095 gas. Oferta, proposta e as duas autorizações aparecem como transações próprias. PublicNode e thirdweb devolveram os mesmos campos de recibo e os mesmos logs para os cinco hashes. A captura confirmou a inclusão do aceite na posição do bloco e comparou o calldata. As consultas por hash à thirdweb ligaram o Market aos tokens, à tesouraria e à proposta cujo `termsHash` bate com o evento. O relatório original contém as leituras de saldos G2. Esta versão confere os valores econômicos pelos eventos e pela proposta. [Recibo G2](https://sepolia.etherscan.io/tx/0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd) · [Relato 0712](../evidence/preview-07-12.md#g2--mercado) · [Cinco recibos e gás](../evidence/s02-gas.md#e11--aceite-g2-do-lote-0712)

### G1 · transferência no bloco 12.259.730

O `Transfer #73` e o calldata registram 30 EURf. O remetente passou de 150 para 120 EURf, o destinatário de 100 para 130 EURf e a oferta emitida ficou em 1.000 EURf. As leituras de saldo incluídas no passaporte são do fim do bloco pai e do fim do bloco do recibo. A thirdweb forneceu o conjunto completo e o PublicNode respondeu HTTP 403 para parte das chamadas históricas. A prévia por hash do bloco pai retornou máscara 0 nos dois RPCs. A referência de política G1 vem da configuração retornada pelo Registry nas duas bordas do bloco. A prova exata do estado de elegibilidade imediatamente antes da transação no bloco permanece indisponível. [Recibo G1](https://sepolia.etherscan.io/tx/0xae36dd0c56fa02af17ae2c0c2ea435b6e334bf2679fed52a7e3b323b56ba0c0d) · [Dados do fechamento](../evidence/g1-0712-closeout.json)

### Negativa, testes locais e XML

A negativa vem do pré-voo sem assinatura em 12.260.000. O retorno decodifica `TransferRestricted(3, 2, …)` e a prévia documenta zero logs. A interface mostra o bloco consultado, a referência de política declarada nessa prévia e o gás da simulação. O comprovante de envio permanece indisponível para esse cenário. [Prévia negativa](../evidence/g1-negative-0712-public2-preview.json)

As fontes versionadas apontam para a revisão da documentação e para testes locais. Endereços dos contratos positivos e identificação dos ativos vêm das leituras por hash, ao passo que o escopo versionado do lote descreve a preparação operacional. Nenhum vínculo foi encontrado entre um XML de consultoria e as duas transações históricas. O Policy Studio mantém a edição, revisão, comparação e exportação XML existentes. A referência na URL identifica a origem do estudo. O comparativo local é um cenário contrafactual e não comprova impacto com MarketLens no pool.

### Conferência reproduzível

- Compare o [snapshot do módulo](../../apps/web/src/components/passport/passport-0712.snapshot.json) com `eth_getTransactionReceipt`, `eth_getTransactionByHash` e `eth_getBlockByNumber`. Os cinco hashes G2 e o hash G1 estão no próprio arquivo.
- A coleta de recibos terminou em `2026-12-03T04:12:14.677Z` no PublicNode e em `2026-12-03T04:12:17.504Z` na thirdweb. As consultas de política, saldos G1 e proposta G2 começaram em `2026-12-03T04:13:26Z`. Use `eth_call` com `{blockHash, requireCanonical: true}`, no Market, nos tokens ou no Registry conforme a finalidade. `activePolicyConfig`, `getProposal(1,1)`, `previewTransfer`, `balanceOf` e `totalSupply` são as funções relevantes. As observações dos ativos também estão carimbadas no snapshot.
- Na aplicação, abra **Evidência técnica → Revalidar recibo**. A consulta do navegador lê apenas a rede, o bloco, o recibo e a transação da operação selecionada. Os logs são comparados integralmente. Uma resposta ausente ou divergente é apresentada à parte, e a fonte histórica continua disponível. As leituras de política e saldos ficam no snapshot histórico.

## E. Riscos

| Área | Avaliação |
| --- | --- |
| Regressão e acoplamento | O delta comum passa pelo shell, pelo Evidence Center e pelo contexto inicial do Policy Studio. A rota entra antes da construção do workbench de operação. O risco de conflito está concentrado nesses pontos de integração. |
| Manutenção | Novos casos exigem capturar e conferir logs, vincular blocos e registries e revisar os rótulos. Um catálogo por transação é adequado para o piloto. O histórico dinâmico exigiria um fluxo de ingestão e revisão próprio. |
| Desempenho e dependências | O build usa os pacotes e ABIs existentes. Decodificação no servidor, SVG/CSS no cliente e revalidação explícita limitam trabalho no navegador. A latência da consulta depende do RPC público. Nenhuma medição de campo está disponível. |
| Acessibilidade | Há navegação por teclado, seleção com texto e forma, foco explícito ao abrir o log e suporte a movimento reduzido. Safari, Firefox e leitores de tela físicos ainda carecem de revisão. |
| Interpretação da prova | O nome do produto pode sugerir certificação. A interface apresenta prova de execução técnica de ativos fictícios e distingue confirmação, política, consulta e hipótese. A apresentação deve preservar essa linguagem. |
| Release | A promoção requer selecionar o SHA como novo candidato e verificar o artefato Linux pelo procedimento Q10 aplicável. O runtime da submissão permanece congelado no checkpoint documentado. |

## F. Recomendação para o release

**RECOMMEND_MERGE**

O recorte histórico entrega valor verificável no pitch com baixa exposição para o núcleo transacional. A banca pode inspecionar um aceite real e seus eventos mesmo quando as vagas de demonstração estiverem ocupadas. O fluxo de verificação cabe no mesmo ambiente que já apresenta o mercado, a consulta de regras e o Policy Studio.

A recomendação é para integração revisada da branch experimental. Para um novo release oficial, a equipe seleciona o candidato e aplica o gate Q10 ao artefato antes de qualquer promoção. O pitch deve chamar a atenção para o vínculo entre valores e eventos e para os limites da verificação histórica por regra.

## G. Avaliação quantitativa

| Dimensão | Peso | Pontos | Fundamentação |
| --- | ---: | ---: | --- |
| Fidelidade e integridade das evidências | 30 | 28 | Logs reais, conservação inteira, calldata e política por hash. Os estados internos por regra ficaram sem reconstrução. |
| Qualidade visual e impacto demonstrável | 25 | 23 | Mapa legível com foco por perna e recorte 16:9. Em telas estreitas, etapas posteriores ficam fora da primeira dobra. |
| Clareza e usabilidade | 20 | 17 | A progressão liga valores a logs e fontes. A inspeção técnica concentrada exige rolagem em 320 px. |
| Integração com o produto existente | 15 | 14 | Shell, navegação, idiomas, temas e Policy Studio reaproveitados. O piloto oferece três passaportes históricos fixos. |
| Testes e robustez | 10 | 8 | Validação automatizada, visual e de rede, com cobertura de navegador restrita ao Chromium. |
| **Total** | **100** | **90** | Julgamento especializado com base nas evidências registradas. |

## Reprodução local

Use as versões do repositório, Node 24.14.1, npm 11.11.0 e Python 3.12 ou superior.

```sh
git switch feat/compliance-passport-0712
python -B scripts/materialize-next.py
npm ci
npm run build
npm run start --workspace @lapllace/web -- --hostname 127.0.0.1 --port 3191
```

No worktree dedicado ao Passport, a branch já está selecionada.

- [G2 para o pitch](http://127.0.0.1:3191/?view=passport&operation=g2-0712). Abra **Pagamento ao vendedor → Transfer #13** e depois **Política**.
- [G1 para o pitch](http://127.0.0.1:3191/?view=passport&operation=g1-0712). Abra **Liquidação** para comparar saldos, depois **Elegibilidade** para ler a consulta do bloco pai.
- [Prévia de negativa](http://127.0.0.1:3191/?view=passport&operation=blocked-0712). Abra **Evidência técnica** para ver o retorno da simulação.
- **Explorar mudança de política** preserva o link de retorno. **Usar sugestão de teto de 10%** preenche a proposta de estudo no consultor existente.

## Verificações observadas

| Gate | Resultado observado |
| --- | --- |
| Materialização do Next, lint, TypeScript e build | Passaram no Windows. O Turbopack emitiu dois avisos de rastreamento de arquivos no backend de mercado, fora do delta. |
| `npm run test:unit` | 145 passaram e 4 opt-in ficaram em skip na execução padrão. Os seis casos específicos do Passport também passaram separadamente. |
| `npm run test:providers` | 30 passaram com mocks. A validação estrutural das 36 linhas dev passou. |
| Playwright no Chromium | 55 passaram, incluindo 9 casos do Passport e os projetos API, E2E e acessibilidade. Foram exercitados teclado, movimento reduzido, links diretos, viewport estreita e retorno RPC divergente ou indisponível. |
| Foundry e ABI | `forge fmt --root contracts --check`, 96 testes de `forge test --root contracts`, `forge snapshot --root contracts --check` e o gate de ABI passaram. |
| Anvil no loopback | Os testes de integração G1 e G2 passaram. O teste de lastro opt-in ficou em skip. |
| Fixtures, licenças e diff | Passaram, com zero novas dependências. |
| Verificação ao vivo de leitura | O Chromium recebeu do PublicNode respostas que conferem com bloco, recibo, calldata e logs de G1 e G2. A última observação direta aconteceu em 03/12/2026 às 04h54 UTC. |
| Linux | O workflow Bootstrap da branch executa o gate hospedado para o commit de código. O empacotamento Q10 de promoção está fora desta demonstração. [Execução Linux do código](https://github.com/01110100chony/glinalab-hackaton/actions/runs/47039277009) |

A rota Passport operou sem chamadas à API transacional ou cookies na jornada anônima verificada. Na Sepolia, o trabalho usou métodos públicos de leitura. O consumo de vagas G1/G2 foi zero. A main e o runtime Railway da submissão foram preservados.

Para repetir o teste de interface após o build, instale o Chromium com `npx --no-install playwright install chromium` e execute `npx --no-install playwright test --workers 1`. Os testes atuais estão em [E2E do Passport](../../tests/e2e/compliance-passport.spec.ts) e [verificação de dados](../../tests/unit/compliance-passport.test.ts).

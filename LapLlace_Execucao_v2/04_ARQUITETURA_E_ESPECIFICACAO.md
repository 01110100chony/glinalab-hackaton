# 04 — Arquitetura e especificação de execução

**LapLlace · D09 · baseline proposto em 29/11/2026.** Estado: especificação, sem implementação inspecionada ou deploy comprovado. Valores e personagens são fictícios. Este documento define a autoridade dos contratos e os casos de teste que devem existir antes de qualquer alegação de funcionamento.

[STATUS](../STATUS.md) registra a execução. Consulte a [topologia vigente](../docs/operations/OWNERSHIP.md) para integrar e a [custódia do novo holdout](../evals/README.md) para IA.

## 1. Decisão de arquitetura

Um monorepo, uma aplicação Next.js/TypeScript com route handlers Node, viem para EVM, contratos Solidity, Foundry toolchain para testes e deploy, SQLite em volume persistente e uma testnet EVM. Base Sepolia é a candidata; só congelar após verificar RPC, explorer, faucet e compatibilidade do deploy. Não presumir disponibilidade de créditos ou contas.

**Escolha central:** o avaliador determinístico é uma biblioteca Solidity única usada por execução e simulação. TypeScript monta chamadas, apresenta razões e conserva evidência. JEV e Azure só analisam material fictício e retornam assistência tipada, sem acesso às chaves ou poder de ativar políticas.

Não iniciar backend Rust novo, proxy de upgrade, AMM, mecanismo multichain, orquestrador de agentes, cadastro real, OCR, oracle de mercado real, reservas reais ou emissão dinâmica. A arquitetura não é uma implementação integral dos padrões ERC-3643 ou ERC-7943; utiliza ERC20 com restrições próprias, documentadas e testadas.

```mermaid
flowchart TD
  UI["Web: investidor e operador"] --> APP["Next.js / Node"]
  APP --> DB["SQLite persistente"]
  APP --> RPC["viem / RPC da testnet"]
  RPC --> MARKET["Mercado: ofertas e propostas"]
  MARKET --> TOKEN["EURf e USDf restritos"]
  TOKEN --> REG["Elegibilidade e políticas"]
  TOKEN --> EVAL["PolicyEvaluator Solidity"]
  RPC --> LENS["Consulta de política candidata"]
  LENS --> EVAL
  APP --> AI["DecisionProvider sem assinatura"]
  AI --> PROVIDERS["JEV e Azure: adapters próprios"]
```

O SQLite exige uma instância Node com volume persistente, backup/exportação e acesso serializado. Não instalar esse desenho em funções serverless com disco efêmero. Se o host escolhido não suporta isso, migrar armazenamento para banco gerenciado antes de publicar; não fingir persistência por cache de memória.

## 2. Domínio: atores, comandos e agregados

| Contexto | Atores e agregados | Comandos | Eventos/resultados |
|---|---|---|---|
| Elegibilidade | Administrador, participante sintético, carteira | registrar grupo, vincular carteira, aprovar/revogar, definir jurisdição fictícia | GroupConfigured, WalletLinked, EligibilityChanged |
| Ativo/regras | Titular e token restrito | aprovar gasto, transferir, transferir por delegação | Approval, Transfer; erro tipado |
| Negociação | Vendedor, comprador, oferta, proposta | ofertar, propor, retirar/rejeitar proposta, cancelar, aceitar | OfferCreated, ProposalCreated, ProposalWithdrawn/Rejected, OfferCancelled, TradeSettled |
| Revisão | Proponente, revisor, política candidata | registrar candidata, comparar, revisar, ativar | PolicyProposed, PolicyActivated; relatório fora da cadeia |
| Evidência | Avaliador/operador | consultar snapshot, reproduzir caso, exportar recibo | evidência com origem e limites |

**Linguagem obrigatória:** participante é um grupo fictício; carteira é endereço técnico; aprovação de participante é elegibilidade; allowance é autorização de gasto ERC20; proposta não é liquidação; preflight não é autorização permanente; cotação de referência não é preço contratado; taxa, penalidade e deságio são linhas distintas; atestação não é auditoria.

O modelo não representa pessoa real. Usar `groupId` aleatório/sintético, nunca hash de CPF ou documento real. Jurisdições A/B/C também são sintéticas. Não transmitir documentos pessoais para modelos ou blockchain.

## 3. Fluxos de usuário

### 3.1 Investidor

1. Abrir a URL em aba anônima, sem extensão e sem criar conta.
2. Iniciar cenário público e escolher o papel fictício de vendedor/comprador.
3. Ver EURf/USDf, elegibilidade, carência, limite e histórico.
4. Fazer transferência direta; ver preflight, ação sugerida quando negada e receipt quando enviada.
5. Publicar oferta de venda integral; outro papel propõe quantidade/preço dentro daquela oferta.
6. Vendedor examina a conta exata, validade e versão, então aceita ou rejeita.
7. Se estado/política mudou, revisar e produzir nova proposta quando necessário. Se a regra atual negar, o contrato reverte e nenhum saldo parcial fica alterado.
8. Ver extrato do trade com todas as pernas, custos e link do explorer.

### 3.2 Operador de políticas

1. Abrir conjunto de negociações pendentes e política ativa.
2. Preencher configuração candidata limitada; análise semântica opcional sinaliza cláusula ambígua.
3. Comparar candidata/ativa no mesmo bloco, ver operações que mudam, regra e valor de referência afetado.
4. Abrir caso concreto, consultar limites e repetir seu diagnóstico.
5. Rejeitar candidata ou registrar revisão e ativá-la com chave/papel autorizado e base esperada.
6. Renovar propostas cujo consentimento ficou desatualizado; verificar resultado real.

### 3.3 Administrador

Configura apenas participantes fictícios, aprovações, chaves/papéis de teste e cenários. Não exerce poder oculto de mover saldos ignorando regras. Inicializa supply e encerra bootstrap. Chave admin não pertence ao adapter de IA nem ao endpoint público genérico.

## 4. Contratos, estados e propriedade dos dados

| Componente | Dados e comportamento | Autoridade |
|---|---|---|
| EligibilityRegistry | groupId, carteiras vinculadas, aprovação, validUntil, jurisdição, epochs | papel de elegibilidade; vínculo de carteira imutável |
| PolicyRegistry | configurações imutáveis e limitadas, candidateId, configHash, activePolicyRef | proponente registra; ativador autoriza com base esperada |
| RestrictedCurrency ×2 | saldo ERC20, groupBalance, fixedSupply, baseAt por grupo/ativo, hooks | supply inicial só no bootstrap; depois sem mint/burn público |
| PolicyEvaluator | função pura de decisão e dados auxiliares | nenhuma escrita nem chave |
| RestrictedMarket | ofertas, propostas imutáveis, economia, aceite atômico | seller/buyer autenticados por msg.sender no contrato |
| PolicyLens/consultas | constrói contexto e compara configuração candidata | somente view; mesmo avaliador |

Não incluir upgradeable proxy ou troca arbitrária do endereço do avaliador. Configuração não é bytecode, regex executável ou programa gerado pelo modelo. Sem `forcedTransfer`, recovery, bridge ou outro caminho que dispense as regras.

### 4.1 Estruturas conceituais a congelar no G0

```solidity
// Assinaturas de especificação; completar tipos e validar limites no G0.
struct GroupState {
    bool approved;
    uint8 jurisdiction;   // 0 unknown; 1..3 sintéticas
    uint64 validUntil;    // UTC epoch seconds, exclusive
    uint64 epoch;         // invalida compromissos quando estado material muda
}

struct AssetPolicy {
    uint16 maxConcentrationBps;
    uint64 lockDurationSeconds;
}

struct PolicyConfig {
    uint16 formatVersion;
    AssetPolicy eur;
    AssetPolicy usd;
    uint16 allowedPairsMask; // matriz 4x4; linha/coluna 0 sempre negadas
}

struct Decision {
    uint256 failureMask;
    uint64 availableAt;
    uint256 maxIncomingAtoms;
    bytes32 configHash;
    uint64 activationEpoch;
}
```

Campos obrigatórios de `TransferContext`: asset, from, to, fromGroupId, toGroupId, amount, fromBalance, recipientGroupBalance, fixedSupply, timestamp, group states, flags de carteiras e baseAt. A montagem do contexto usa a mesma função em execução e consulta. TS não recompõe aprovação com uma segunda tabela de regras.

### 4.2 Identidade e concentração por participante

`walletGroup[address]` só é definido uma vez. Duas carteiras podem apontar para o mesmo grupo; `groupBalance[token][group]` é atualizado a cada movimento. Alterar a aprovação ou jurisdição do grupo afeta todas as suas carteiras. Suspender apenas uma carteira é um controle adicional e não revoga o grupo inteiro. Toda mudança material de elegibilidade do grupo incrementa groupEpoch, e de uma carteira incrementa walletEpoch; compromissos guardam ambos, impedindo revogação→reaprovação de ressuscitar consentimento antigo.

O P0 inclui teste com duas carteiras do mesmo grupo. Se o grupo ainda não foi registrado, negar. Se o vínculo tivesse de ser migrado em uma extensão futura, exigiria operação própria com conservação de agregados; esse recurso não existe no P0.

Concentração usa supply fixa do ativo. Não usar floating point nem denominator configurável no meio da execução. Quando uma política reduz o teto abaixo da posição atual, permitir saída/deconcentração e transferências intragrupo que não aumentam o agregado; negar novo aumento acima do teto. A posição existente não é confiscada nem regularizada automaticamente.

## 5. Quatro regras e fronteiras exatas

| Regra | Decisão | Fronteira/teste |
|---|---|---|
| Elegibilidade | Ambos os grupos aprovados, wallets vinculadas/não suspensas e `now < validUntil` | `now==validUntil` já nega; ausência de dado nega |
| Carência | `now >= baseAt[asset][fromGroup] + lockSeconds` | `T−1` nega, `T` permite se outras regras passam |
| Concentração | Se agregado do recebedor aumenta, `after <= floor(fixedSupply * capBps / 10000)` | exatamente no teto permite; um atom acima nega |
| Jurisdição | Par origem→destino permitido na matriz sintética | unknown sempre nega; assimetria da matriz deve ser testada |

**Parâmetro inicial proposto:** carência rígida de 7 dias desde um marco de habilitação sintético por participante/ativo. `baseAt` é definido no bootstrap/cadastro do cenário e não se reinicia ao receber poeira. Esta é uma simplificação explícita: não é contabilidade de lotes nem carência reiniciada por cada aquisição. Não modificar seu significado silenciosamente entre tela, teste e contrato.

A janela econômica de 30 dias pertence ao ciclo comercial do cenário e é independente da carência. Estar disposto a pagar penalidade nunca libera uma transferência antes dos 7 dias.

`approve(spender,amount)` não aprova participante. O spender do mercado não precisa ser titular do ativo: o token avalia from/to, preserva allowance normal e só o mercado configurado conduz a liquidação. Outras transferências delegadas têm a mesma política. Market rejeita amount zero; o comportamento ERC20 para zero/self-transfer deve ser documentado/testado sem criar exceção para transferência positiva.

### 5.1 Hook e erro

Usar OpenZeppelin ERC20 5.x e `override _update`. Todas as customizações de transferências/mint/burn passam ali; o hook da versão 4.x não deve ser copiado de tutorial antigo. Ramo de emissão inicial precisa atualizar agregados corretamente e só funcionar durante bootstrap. Ramo de transferência real chama o avaliador antes de aplicar saldo.

`failureMask` permite todos os motivos; erro principal segue ordem estável: endereço/vínculo, elegibilidade, jurisdição, carência, concentração, demais condições financeiras. O pré-check do mercado também pode listar saldo/allowance/termos expirados. UI não precisa mostrar detalhes de stack ou ABI ao investidor.

| Código semântico | Mensagem em português | Ação |
|---|---|---|
| PARTY_NOT_APPROVED | Uma das carteiras precisa de aprovação vigente. | Rever cadastro fictício com o operador. |
| APPROVAL_EXPIRED | A aprovação venceu. | Renovar aprovação e refazer a pré-checagem. |
| LOCKUP_ACTIVE | A transferência fica disponível em data/hora X. | Aguardar o prazo; taxa não libera antecipação. |
| CONCENTRATION_LIMIT | A posição ultrapassaria o teto; máximo adicional X. | Reduzir quantidade ou revisar cenário. |
| JURISDICTION_BLOCKED | Este par de jurisdições não está permitido. | Consultar política; não sugerir burlar cadastro. |
| ALLOWANCE_TOO_LOW | Falta autorização de gasto para esta operação. | Autorizar o valor informado, separado de elegibilidade. |
| POLICY_CHANGED | A política mudou desde a proposta. | Rever termos e criar/confirmar nova proposta. |
| ECONOMIC_WINDOW_CHANGED | A janela de custos mudou. | Recalcular e enviar nova proposta. |
| OFFER_TERMINAL | A oferta já foi liquidada/cancelada/expirou. | Consultar histórico e outra oferta. |

## 6. Negociação: oferta, proposta e aceite integral

### 6.1 Oferta

`offerId`, seller, baseToken, quoteToken, baseAmountAtoms, referenceQuoteId, referenceRateMicros, referenceObservedAt, expiresAt, offeredPolicyRef, nonce, status. Somente o par ordenado baseToken=EURf e quoteToken=USDf no P0; rejeitar orientação inversa e token arbitrário. `base != quote`, quantidade positiva, vendedor é msg.sender. O preço de referência é fixo/fictício e explicitamente datado; não é um oracle de mercado nem cotação atual.

Sem escrow: publicar não trava saldo. O vendedor pode gastar os tokens antes; a execução sempre revalida saldo/allowance. Não mostrar “reservado” se não há reserva.

### 6.2 Proposta

Várias propostas por oferta, cada uma integral, imutável, com buyer, grossQuoteAtoms, spreadAtoms, penaltyAtoms, sellerNetAtoms, totalBuyerAtoms, expiresAt, consentedPolicyRef, economicsVersion/hash, economicWindowEnd, participantEpochs e termsHash. Alterar preço ou termos cria nova proposta. Sem partial fill, matching engine ou leilão automático.

O contrato calcula custos a partir dos parâmetros fixos aceitos; o site não fornece livremente um sellerNet incompatível. Uma proposta antiga nunca recebe nova taxa por alteração silenciosa do operador. Antes da maturidade, limitar prazo ao fim da janela econômica e verificar a fronteira no contrato; após a maturidade, usar penalidade zero e prazo normal, sem cap temporal passado.

`termsHash` inclui chainId, market address, offerId, proposalId, seller, buyer, base/quote tokens, quantidade, preço bruto, spread, penalidade, líquido, prazo, policyRef(configHash+activationEpoch), participantEpochs e economicsVersion. Isso não é assinatura off-chain complexa no P0: transações on-chain registram intenção e aceite.

### 6.3 Estados

```mermaid
stateDiagram-v2
  [*] --> Aberta
  Aberta --> Liquidada: aceite integral válido
  Aberta --> Cancelada: vendedor cancela
  Aberta --> Expirada: prazo atingido
  Aberta --> Aberta: proposta criada ou retirada
  Liquidada --> [*]
  Cancelada --> [*]
  Expirada --> [*]
```

Expirada é condição derivada de timestamp; nenhum cron é necessário para impedir execução. Proposta: LIVE, WITHDRAWN, REJECTED ou SETTLED; estados derivados EXPIRED, STALE_POLICY e INVALIDATED_BY_OFFER_STATE. Ao liquidar a oferta, propostas concorrentes ficam inexequíveis pelo estado da oferta sem loop de invalidação.

Não há estado ACCEPTED persistente aguardando pagar: aceite e liquidação acontecem na mesma transação. Uma tentativa que reverte não muda o estado aberto.

### 6.4 Sequência on-chain do aceite

1. Verificar vendedor, oferta/proposta existentes, abertas/vivas, quantidade, ativos e prazos.
2. Verificar termsHash, política ativa esperada, epochs materiais dos participantes e versão/janela econômica. Mudança material exige novo consentimento; um snapshot antigo nunca é autorização.
3. Consultar elegibilidade atual de vendedor, comprador e tesouraria; montar deltas completos por token e grupo. Validar saldo e allowance totais. Pré-checar o conjunto, não cada pagamento isolado no mesmo snapshot ignorando soma.
4. Marcar oferta e proposta como settled antes de chamadas externas; aplicar `nonReentrant`.
5. `EURf.transferFrom(seller,buyer,baseAmount)`.
6. `USDf.transferFrom(buyer,seller,sellerNet)`.
7. `USDf.transferFrom(buyer,treasury,spread+penalty)`.
8. Cada token avalia regras em seu `_update`; uma falha reverte tudo, inclusive estados e consumo de allowance anteriores. Emitir TradeSettled só no sucesso.

O mercado aceita apenas os dois tokens próprios, sem fee-on-transfer, rebasing ou callbacks externos. Tesouraria é grupo distinto do comprador e vendedor no P0; sua elegibilidade e concentração são reais dentro do cenário, sem bypass amplo. Comprador e vendedor não podem ser mesmo grupo. Isso simplifica a interpretação e a soma de deltas.

Corridas: transações são ordenadas. Se aceite conclui primeiro, cancelamento ou segundo aceite nega; se cancelamento/revogação conclui primeiro, aceite nega. Testar ambas as ordens e não atribuir atomicidade a uma trava HTTP.

## 7. Economia exata do cenário

EURf e USDf têm 6 decimais. `amountAtoms`, `rateMicros` e `quoteAtoms` são inteiros; JSON usa strings para evitar perda de precisão. Timestamp é UTC epoch seconds, UI em Brasília. Basis points usam denominador 10000.

### 7.1 Parâmetros de demonstração, não preços reais

- Quantidade: 30 EURf.
- Cotação de referência fictícia: 1,10 USDf/EURf.
- Lance: 1,078 USDf/EURf, deságio de 2% sobre a referência.
- Spread/tarifa do serviço: 1% do valor bruto, pago pelo vendedor via desconto no recebimento.
- Penalidade comercial do serviço de negociação antes do fim do ciclo de 30 dias: 1% do bruto; após isso, 0%. Carência rígida de transferência já encerrada.
- Comprador paga o bruto; a estrutura recebe spread+penalidade; vendedor recebe o restante. Taxas de gas da testnet ficam em linha separada, sem conversão inventada em USDf.

| Linha | Cálculo | USDf |
|---|---|---:|
| Referência | 30 × 1,10 | 33,000000 |
| Deságio negociado | 33 × 2% | 0,660000 |
| Bruto do lance | 30 × 1,078 | 32,340000 |
| Spread/tarifa serviço | 32,34 × 1% | 0,323400 |
| Penalidade comercial | 32,34 × 1% | 0,323400 |
| Vendedor líquido | 32,34 − 0,3234 − 0,3234 | 31,693200 |
| Estrutura recebe | 0,3234 + 0,3234 | 0,646800 |
| Comprador paga | 31,6932 + 0,6468 | 32,340000 |

```text
grossQuote = floor(baseAtoms * rateMicros / 1_000_000)
spread = floor(grossQuote * spreadBps / 10_000)
penalty = floor(grossQuote * penaltyBps / 10_000)
sellerNet = grossQuote - spread - penalty
buyerTotal = grossQuote
treasuryTotal = spread + penalty
```

Conservar exatamente `buyerTotal == sellerNet + treasuryTotal`; resíduos do floor ficam no líquido por construção. `spreadBps + penaltyBps <10000`, bruto positivo e líquido positivo. Não aplicar deságio outra vez ao bruto já negociado. Não usar `Number` JS para multiplicação de valores on-chain.

### 7.2 Comparação econômica e limitação

Entrada primária simulada: 33,00 + 1% spread = **33,33 USDf**. Resgate antecipado simulado: 33,00 − 2% spread − 5% penalidade, ambos calculados sobre 33 = **30,69 USDf**. Nesse conjunto de hipóteses, secundário melhora recebimento do vendedor em 1,0032 e reduz custo do comprador em 0,99; a estrutura recebe 0,6468. Esses números não são cotação, tarifa, produto ou margem observada da Glina.

**Escopo da penalidade:** é condição comercial do serviço Market. Não é regra universal aplicada a toda alienação do ativo. Uma transferência direta sem negociação continua permitida se cumprir as quatro regras; o protótipo não detecta side payments e não pode alegar impedir evasão de custos fora do serviço. Confirmar com mentoria se esse escopo satisfaz a interpretação do enunciado. Se esperarem cobrança universal em toda transferência, isso exigirá outro desenho econômico/contratual; não esconder a limitação.

Cotação/spread/penalidade são fixados na proposta. Antes da maturidade, sua validade termina no menor entre prazo da oferta, prazo do comprador e maturityAt. A partir da maturidade, propostas novas usam penalidade zero e prazo normal min(oferta, comprador), sem limitar pelo maturityAt já passado. No instante de maturidade, a proposta antiga não liquida com penalidade stale; a nova proposta recalcula e pode ser válida imediatamente. Testar T−1, T e T+1 para criação e aceite. Antes da carência, nenhuma proposta liquida, qualquer que seja o custo.

O argumento para preservar primário é hipótese: o secundário depende de contraparte e estoque existente; o primário pode oferecer disponibilidade/volume da emissão. Simular situações em que o secundário perde atratividade e admitir potencial de canibalização. Não chamar soma de ofertas de demanda, receita ou liquidez garantida.

## 8. Política candidata: comparação, testemunha e ativação

### 8.1 Avaliador e prévia sequencial compartilhados

`PolicyEvaluator.evaluate(policy,context)` é usado pelo hook real, pela consulta ativa e pela consulta candidata. O contexto contém os mesmos campos e semântica. No mercado, compartilhar também `SettlementPlan.build(...)`, `TransferContextLib` e `SettlementPreview.run(policy,snapshot,steps)`, todos em Solidity. A execução de `acceptProposal` reutiliza o plano e a validação sequencial; cada `transferFrom` real mantém sua própria guarda no token.

`MarketLens.previewTrade(PolicyConfig candidateConfig, offerId, proposalId)` recebe a configuração candidata em calldata. Valida seus limites, calcula o configHash canônico e lê o estado necessário em uma chamada no bloco escolhido. Isso evita consultar, no passado, uma candidata registrada apenas depois desse bloco. Lens, tokens e registries precisam já existir no bloco; RPC sem acesso ao estado histórico retorna snapshot indisponível, sem trocar silenciosamente por latest.

O estado temporário em memória é indexado por token+endereço e token+groupId. Executar a sequência exata: EURf vendedor→comprador; USDf comprador→vendedor líquido; USDf comprador→tesouraria. Em cada passo, verificar política/saldo/allowance usando o estado temporário já atualizado e aplicar débitos, créditos, agregados e consumo de allowance. Preservar allowance infinita conforme ERC20 da versão adotada. Se qualquer passo falha, nenhum delta parcial pode ser apresentado como liquidação válida.

Caso crítico: comprador com 31,70 USDf e allowance 31,70. O líquido 31,6932 e a taxa 0,6468 cabem isoladamente nesse snapshot, mas o total 32,34 não cabe. A prévia conjunta e o aceite real devem negar. Testar também a falha de concentração/eligibilidade da tesouraria na última perna e o rollback do EURf.

Esta composição restringe-se aos dois tokens próprios, sem callbacks, rebasing ou taxas internas. Não é prova de equivalência de todo bytecode EVM. A pré-checagem da execução ativa completa usa também `simulateContract(acceptProposal)`. Testes diferenciais com snapshot/revert no Foundry comparam a Lens e a execução real, inclusive primeira razão/ordem de erro quando isso for alegado.

Todas as leituras de comparação usam o mesmo blockNumber, timestamp, supply, saldos e elegibilidade. A Lens pode devolver block.number/timestamp; o serviço obtém blockHash via RPC e confere coerência/reorg. `blockhash(block.number)` não é usado como hash do próprio bloco. Uma diferença por ler latest em momentos distintos não é regressão de política.

#### Identidade e proteção contra A→B→A

`configHash = keccak256(abi.encode(domain,chainId,policyRegistry,formatVersion,eurPolicy,usdPolicy,allowedPairsMask))`. Definir bytes32 domain constante e ordem/tipos exatos no G0; usar mesmo encoder no viem. Não usar hash de JSON textual como substituto. `candidateId` é outro identificador administrativo e pode conter nonce/proponente; o configHash não depende de data de registro, bloco ou proposalNonce.

`ActivePolicyRef = {configHash, activationEpoch}`. Cada ativação incrementa epoch, inclusive retorno aos parâmetros de uma configuração antiga. Ofertas/propostas, revisão, relatório e expectedBase vinculam ambos os campos. A regra A→B→A não torna válida uma proposta consentida na primeira A. Onde o texto menciona versão ou política esperada, a comparação inclui esse par, nunca somente hash.

### 8.2 Relatório por negociação

Campos: comparisonId, schemaVersion, chainId, blockNumber, blockHash, contract addresses/codeHashes, oldPolicyRef, candidateConfigHash, basePolicyRef, fixtureVersion, sourceCommit, offerId/proposalId, action, inputs, resultOld/resultCandidate, reasonMasks, availableAt/maxIncoming, economic terms, independentCase=true, reportHash.

Exemplo sintético canônico: supply EURf 1000, comprador 150 agregado em duas carteiras, quantidade 30; resultado projetado 180/1000=18%; teto 25% permite e teto 15% nega. Outro caso 120+30=15% deve passar no limite. Mostrar a razão e o valor máximo adicional, não apenas “IA detectou risco”.

**Candidata não é política ativa.** O painel mostra impacto antes da autorização. Se houver seis casos, a contagem deriva desses seis casos testados; não inventar percentual de queda em produção.

### 8.3 Evitar inflação de impacto

Casos da primeira versão são independentes no snapshot. Duas propostas pela mesma oferta não podem somar duas vezes o estoque. Reportar ofertas únicas afetadas e intervalos/valor representativo por oferta, ou fornecer regra de deduplicação. Não afirmar que todas as propostas elegíveis liquidariam juntas, pois disputam saldo e contrapartes.

Mesmo propostas sem mudança material precisam renovar consentimento após activationEpoch mudar. O relatório retorna materialResult, administrativeResult e requiresReconsent. A análise material ignora apenas o impedimento administrativo de consentimento antigo para avaliar a hipótese; a execução real nunca o ignora. A tela tem duas colunas: “resultado muda pela regra” e “revisão de consentimento necessária”. O segundo grupo pode ser maior; não confundir isso com regressões de compliance.

### 8.4 Revisão e ativação

`proposePolicy(config,expectedBaseRef)` valida parâmetros, calcula o mesmo configHash ensaiado e registra candidata imutável com proposer. `reviewPolicy(candidateId,reportHash,snapshotRef,expectedBaseRef)` exige REVIEWER_ROLE, aprovação explícita e `msg.sender != proposer`. Contas com ambos os papéis não podem autoaprovar uma candidata própria. `activatePolicy(candidateId,reviewId,expectedActiveRef)` exige ACTIVATOR_ROLE, revisão aprovada correspondente e igualdade de configHash+activationEpoch da base. Configuração alterada cria outra candidata e outra revisão. Registrar revisor, candidato, base, relatório e momento nos eventos.

Contas distintas controladas pela mesma pessoa demonstram separação técnica de papéis; não constituem revisão humana independente. No cenário público, qualquer ação de operador autorizada fica isolada naquela instância e em configurações enumeradas/limitadas. Não criar endpoint aberto com poder sobre políticas globais.

O hash do relatório vincula o artefato; não prova que os testes passaram. A validação determinística e a revisão humana continuam necessárias. Nenhuma resposta de modelo pode produzir uma revisão aprovada, ativação ou assinatura.

ExpectedBase impede corrida de política, não congela saldos nem elegibilidade desde o relatório. Mostrar idade/bloco da análise, conferir mudanças materiais e refazer a comparação antes da revisão quando houver atualização relevante. A liquidação revalida tudo no estado vigente, mesmo depois de uma revisão correta.

O caso pode ser reproduzido por consulta e, após ativação autorizada, por transação real de teste. Candidata rejeitada não precisa ser ativada só para demonstrar valor. Consulta view não é transação, e o teste finito não prova ausência de regressões universais.

## 9. Contrato HTTP e dados

As rotas abaixo são baseline para `packages/contracts-api`/OpenAPI; proprietário do schema é o integrador. HTTP não replica decisões dos contratos.

| Rota | Entrada | Resposta/controle |
|---|---|---|
| GET `/api/config` | — | rede, endereços, ABI/schema version, decimais, modo live/replay |
| POST `/api/demo-sessions` | scenario enum | sessão anônima, papéis fictícios, validade e limites |
| GET `/api/offers` | sessionId/cursor | ofertas/propostas com estado derivado e bloco observado |
| POST `/api/preflight` | action enum/args tipados | razões, custos, policyRef, blockHash; sem assinatura |
| POST `/api/demo-actions` | action enum/args + Idempotency-Key | txHash/status ou erro; targets/seletores enumerados |
| GET `/api/transactions/:hash` | hash pertencente ao cenário | receipt, status, links e proveniência da explicação |
| POST `/api/policy-comparisons` | candidata limitada/casos | relatório por caso em snapshot; limites de tamanho |
| POST `/api/decision-reviews` | texto fictício + tipo de pergunta | saída tipada/abstinência; provider provenance |
| GET `/api/evidence/:id` | id | relatório/recibo e fontes |
| POST `/api/operator/policies/activate` | candidateId/reviewId/expectedBaseRef | autorização de operador obrigatória; somente instância isolada e capacidade enumerada na demo, sem login externo do avaliador |

Erro API padrão: `{code,message,action,details,requestId,retryable}`. `details` contém números em strings e enum estáveis; não stack trace ou segredo. Timeout pós-envio retorna status UNKNOWN/pending e instrução de reconciliação, nunca “falhou, tente de novo” sem checar nonce/hash.

### 9.1 Idempotência

Chave vinculada a sessionId+rota+bodyHash. Mesmo key/body reutiliza status/hash; key com outro body dá 409. Estados: CREATED, SIGNED, BROADCAST, MINED_SUCCESS, MINED_REVERT, UNKNOWN. Persistir antes de envio; serializar nonces por signer. Reconciliar receipt/nonce/estado antes de reemitir. A oferta on-chain continua sendo o controle final contra duplo settlement.

### 9.2 Tabelas mínimas SQLite

`demo_sessions(id,scenario_id,created_at,expires_at,status)`; `scenario_accounts(scenario_id,role,address,key_ref)`; `action_requests(id,session_id,idempotency_key,body_hash,state,tx_hash,nonce,...)`; `observed_events(chain_id,block_hash,tx_hash,log_index,payload)`; `policy_reviews(id,base_hash,candidate_hash,snapshot_hash,review_state,report_hash,...)`; `model_runs(id,provider,model_version,prompt_version,input_hash,result,latency_ms,usage_json,status)`.

Private keys não são conteúdo de key_ref: key_ref aponta para configuração secreta do servidor. Logs/eventos têm chave de unicidade chainId+txHash+logIndex e guardam blockHash para detectar reinclusão/reorg. Estado exibido é reconciliado com a rede. Banco não inventa saldo quando RPC falha.

## 10. Sessões públicas e chaves

Usar pool pequeno de cenários previamente preparados, com carteiras de teste sob controle do servidor. Público não instala wallet. Só ações enumeradas no cenário atribuído podem ser assinadas. Limitar valores, gas, frequência, duração e número de transações. Chave do operador separada e nunca acessível ao público/IA. Não disponibilizar endpoint `to+data` arbitrário.

Isolar visitantes: não permitir que dois deles compartilhem a mesma carteira, política mutável ou oferta. Preferir pool de instâncias de cenário pré-semeadas, com fila curta e reposição após expiração segura de leases. Esgotamento mostra espera e evidências como apoio; evidências sozinhas não satisfazem o gate de demo interativa. Publicar somente após teste de visitantes simultâneos que consigam executar o fluxo completo. Não reciclar instância até reconciliar transações pendentes; preparar nova instância/endereços, sem fingir reset de blockchain. Não resetar uma sessão ativa. Política candidata pública é somente view; para ativar, usar cenário isolado com fluxo autorizado ou demonstração preparada do operador.

Nenhuma credencial em `NEXT_PUBLIC_*`, repo, `.env.example`, fixture, log, screenshot ou prompt. A interface deve revelar o caráter fictício das carteiras, sem apresentar isso como custódia para investidores reais.

## 11. DecisionProvider e modelos

O contrato interno não deve esconder diferenças de APIs:

O contrato canônico é `DecisionProvider.assess(DecisionRequest, AbortSignal): Promise<DecisionResult>`, especificado em `execucao/providers/CONTRATOS_APIS.md`. Usar exatamente seus tipos e estados; não criar uma segunda interface `review` incompatível. O gerador Azure usa `suggestCases` separado. Jev classifica ambiguidade/contradição em material fictício; Azure sugere cenários revisados, sem gerar parâmetros de política ativa.

JEV/TypeSafe, o gateway revendedor, Microsoft-Decision e Azure OpenAI Decisions têm adapters explícitos. Confirmar host dos créditos e modelo/deployment; não portar `noul`/`predicate` ou uma chave entre hosts. Saída inválida, recusa, timeout e indisponibilidade produzem estado próprio e revisão manual. A análise não dispõe de signer, endpoints de mutação ou ferramentas.

Timeout, orçamento e retry limitado são configuráveis após spike; logging guarda versão, latência, origem live/replay e uso observado. Sem preço/uso confirmado, custo fica desconhecido. Nenhum score representa conformidade jurídica, risco de fraude ou probabilidade de acerto validada no domínio.

Evals obrigatórios antes da demo IA: conjunto rotulado separado de holdout, ambiguidades, ausência de parâmetro, contradições, fora de escopo e prompt injection; comparar baseline/manual, erros críticos, abstinência, latência e custo. Mercado e relatório determinístico devem funcionar com ambos providers indisponíveis.

## 12. Evidências e observabilidade

Exibir estados distintos: **consulta preventiva**, **transação enviada**, **confirmada**, **revertida**, **resultado desconhecido**, **replay**. Uma transação revertida não deixa os eventos que tentou emitir. Seu receipt tem status, não necessariamente motivo amigável. A explicação deriva de erro decodificado em preflight/trace ou teste reproduzível, com origem rotulada.

Para cumprir evidência no explorer, preparar sucesso e revert real na testnet. Uma estimativa de gas pode impedir envio do caso inválido; teste intencional com gas explícito usa somente contratos/carteiras próprios e moeda de teste. Não executar teste ofensivo em terceiros.

`eth_call` no bloco do receipt pode observar estado diferente do ponto exato dentro do bloco; não alegar reprodução perfeita sem tracing/snapshot adequado. Guardar input, snapshot, commit, política, rede, blocos e hash. Gas medido vem do receipt/forge snapshot e inclui configuração; não substituir por número estimado de marketing.

Healthcheck discrimina app, SQLite, RPC e modelo. Logs estruturados incluem requestId, cenário opaco, action, txHash, policyRef, latency, status e code. Não publicar conteúdo de segredo. Queda de IA não causa indisponibilidade do mercado; queda RPC impede novas confirmações e abre evidência previamente verificada, rotulada como replay.

## 13. Plano de testes por risco

| ID | Risco e aceite | Teste/comando de referência |
|---|---|---|
| T-RULE-01 | cada regra permite e nega, incluindo fronteiras | `forge test --root contracts --match-contract RulesTest -vvv` |
| T-ROUTE-01 | transfer e transferFrom têm mesma restrição | `forge test --root contracts --match-contract TransferRoutesTest -vvv` |
| T-GROUP-01 | duas wallets não contornam concentração; aggregate conserva | `forge test --root contracts --match-contract GroupAccountingTest -vvv` |
| T-LOCK-01 | carência T−1/T/T+1; dust não reinicia; aprovação vencida | `forge test --root contracts --match-contract TimeBoundaryTest -vvv` |
| T-MKT-01 | oferta/proposta/aceite/histórico com DvD atômico | `forge test --root contracts --match-contract MarketSettlementTest -vvv` |
| T-MKT-02 | allowance/saldo/treasury falha e tudo reverte | `forge test --root contracts --match-contract AtomicityTest -vvv` |
| T-MKT-03 | aceite duplo, cancelamento, retirada, expiração | `forge test --root contracts --match-contract MarketRaceTest -vvv` |
| T-POL-01 | revogação entre preflight/aceite e política stale negam | `forge test --root contracts --match-contract PolicyChangeTest -vvv` |
| T-ECON-01 | contas exatas, floor, limites e fronteira de 30 dias | `forge test --root contracts --match-contract PricingTest -vvv` |
| T-EVAL-01 | ativa/candidata usam mesmo evaluator/contexto | `forge test --root contracts --match-contract PolicyComparisonTest -vvv` |
| T-INV-01 | sequências aleatórias preservam invariantes | `forge test --root contracts --match-contract SystemInvariantTest -vvv` |
| T-API-01 | idem key evita novo envio; timeout reconcilia | script `npm run test:api` a criar no G0 |
| T-AI-01 | malformed/timeout/injection não alcança signer | script `npm run test:providers` a criar no G0 |
| T-E2E-01 | visitante anônimo conclui fluxo sem cadastro | script `npm run test:e2e` com Playwright a criar |
| T-A11Y-01 | teclado, foco, contraste, erros por texto | script `npm run test:a11y` e inspeção manual |

Os nomes são contratos de execução do plano, não comandos já existentes. O integrador deve criá-los no scaffold e manter README executável. Guardar seed/runs/versão em fuzzing e não confundir cobertura com prova de segurança.

### Invariantes P0

1. Transferência conserva totalSupply e soma de saldos por token.
2. groupBalance é a soma de suas carteiras e vínculo não migra silenciosamente.
3. Toda transferência positiva respeita elegibilidade, jurisdição e carência ativos; o teto é exigido quando o agregado do destinatário aumenta, sem impedir movimento intragrupo ou deconcentração.
4. Trade liquida uma vez, integralmente, ou reverte integralmente.
5. EUR debitado=EUR creditado; USD do comprador=líquido vendedor+custos estrutura.
6. Oferta/proposta terminal não revive; relógio não depende de job.
7. Candidata não muda activePolicyRef sem papel, revisão e base esperada.
8. Models não possuem nem alcançam signer ou ativador.
9. Preflight não substitui decisão no instante da liquidação; mudança A→B→A não revalida consentimento antigo.

## 14. Versões e licenças: baseline observado, ainda não instalado

| Componente | Versão primária observada em 29/11/2026 | Licença geral observada | Gate |
|---|---|---|---|
| Next.js | 16.4.6 | MIT | instalar/pinar, Node/React compatíveis, audit de deps e build host |
| viem | 2.58.8 | MIT | fixar no lockfile, revisar transitivas |
| OpenZeppelin Contracts | 5.7.0 | MIT | conferir tag/tarball e imports mínimos |
| Foundry toolchain | 1.10.1 | MIT/Apache-2.0 | binário/checksum, forge-std e seed fixos |
| Solidity compiler | 0.8.39 | GPL-3.0 do compilador | separar ferramenta de build de biblioteca incorporada; conferir interpretação edital |

Foundry 1.10.1 declara suporte ao solc 0.8.39. Solidity 0.8.39 corrige bugs recentes; não copiar um pin antigo sem revisar buglist. Escolher `evm_version` suportada na rede, em vez de assumir que o default do compilador novo funciona. Não declarar que as versões acima foram testadas juntas.

A licença do compilador não torna automaticamente todo programa compilado copyleft; o ponto prático do edital é confirmar distinção entre ferramentas e código incorporado. Não incorporar T-REX GPL. Não declarar “todas as dependências são permissivas” sem inspecionar lockfile, transitivas, fontes e assets. O README deve preservar notices e inventário de terceiros.

## 15. Gates e cortes

**G0:** schema/ABI/unidades/erros congelados; build local, rede e um deploy mínimo; licenças e versões pinadas; credenciais em ambiente privado. **G1 até 30/11:** quatro regras, duas rotas diretas, sucesso/revert e UI; sem isso não iniciar diferencial. **G2 até 01/12:** mercado completo, preço e atomicidade; se falhar, congelar IA/estúdio avançado. **G3:** comparação em snapshot com negociação afetada e witness reproduzível; avaliar IA só depois. **G4:** anonimato de acesso, testes/erros/evidência e roteiro congelados.

Cortar primeiro modelos redundantes, geração de parâmetros, automação de revisão, lastro/atestações, dashboards extras e otimizações de gas. Preservar regras, mercado de duas moedas, explicação, conta, revalidação, teste e acesso público.

## Referências técnicas primárias

- [OpenZeppelin ERC20 5.x](https://docs.openzeppelin.com/contracts/5.x/api/token/erc20): hook `_update` e métodos ERC20.
- [OpenZeppelin access control](https://docs.openzeppelin.com/contracts/5.x/access-control): papéis e controle administrativo.
- [viem simulateContract](https://viem.sh/docs/contract/simulateContract): preflight sem persistência.
- [ERC-3643](https://eips.ethereum.org/EIPS/eip-3643) e [ERC-7943](https://eips.ethereum.org/EIPS/eip-7943): precedentes; não alegar implementação integral.
- [T-REX](https://github.com/TokenySolutions/T-REX): implementação GPL-3.0 não adotada.
- [Tokeny Billboard](https://docs.tokeny.com/docs/secondary-market-copy): precedente de ofertas/elegibilidade/DvD.
- [Next 16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6), [viem 2.58.8](https://github.com/wevm/viem/releases/tag/viem@2.58.8), [OZ releases](https://github.com/OpenZeppelin/openzeppelin-contracts/releases), [Foundry 1.10.1](https://github.com/foundry-rs/foundry/releases/tag/v1.10.1), [Solidity blog](https://www.soliditylang.org/blog/): versões observadas; confirmar ambiente final.

As decisões de engenharia deste documento são recomendações próprias, não exigências adicionais do edital nem alegações sobre a arquitetura interna da Glina.

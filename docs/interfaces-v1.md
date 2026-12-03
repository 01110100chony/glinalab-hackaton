# Interfaces v1

A [especificação de interfaces](../LapLace_Execucao_v2/execucao/INTERFACES.md) define seletores, campos HTTP, hash de política e economia. A [arquitetura](../LapLlace_Execucao_v2/04_ARQUITETURA_E_ESPECIFICACAO.md) define ciclos de vida e critérios de revalidação. A [ADR 0001](adr/0001-bootstrap.md) fixa as escolhas de integração do bootstrap.

- `@lapllace/contracts-api` publica os tipos v1, erros, origens de evidência, estados e unidades. O subpath `/validation` expõe validação de política, sessão, ações públicas e assistência. Os [schemas](../packages/contracts-api/schemas/) podem ser consumidos separadamente.
- [PolicyTypes.sol](../contracts/src/interfaces/PolicyTypes.sol) publica os tipos Solidity compartilhados. O [encoder de viem](../packages/chain/src/policy-hash.ts) serializa o domínio, rede, endereço do Registry e configuração por `abi.encode`. Gere as [ABIs de transferência](../packages/chain/src/abi/transfer.ts) e a [ABI do Market](../packages/chain/src/abi/market.ts) com `forge build --root contracts` e `node scripts/generate-transfer-abis.mjs`. O modo `--check` confere os arquivos versionados com o build Foundry.
- [Fixtures v1](../fixtures/) são exemplos sintéticos de política, preço, concentração e requisições da UI. As quantidades JSON em atoms são strings decimais. Casos de aprovação e simulação dependem da implantação real.
- `DecisionProvider.assess(request, signal)` usa a entrada e a proveniência de [CONTRATOS_APIS.md](../LapLlace_Execucao_v2/execucao/providers/CONTRATOS_APIS.md). O gerador `suggestCases` usa contrato separado em AI10/AI11. O bootstrap congela o schema da sugestão; a chamada do provedor depende do spike.

Mudanças em formato, domínio, seletor, unidade ou contrato HTTP passam por A1 antes de consumidores dependerem delas.

## Sessão de demonstração

A página inicial abre em leitura. `GET /api/public/transfer?asset=EURf&recipientRole=approved` simula 30 unidades na instância de referência aprovada pelo operador. Aceita as duas moedas e os quatro papéis de destinatário. Com manifesto e RPC verificados, retorna `mode: "public-read"`, `origin: "eth_call"`, snapshot, política, saldos, decisão material e resultado da simulação. Consultas iguais podem compartilhar o snapshot por 15 segundos. A resposta independe do cookie e não concede autorização para envio. Sem referência verificada, o HTTP é 503. Os recibos publicados de implantação permanecem acessíveis.

Somente no clique para iniciar a experiência, o navegador faz `GET /api/demo-sessions`. HTTP 204 prepara um cookie de admissão opaco, sem reservar instância. Em seguida, envia `POST /api/demo-sessions` na mesma origem, com `Content-Type: application/json`, `X-Lapllace-Intent: start-transaction` e `{scenario: "transfer"}`. HTTP 201 devolve `{scenario, expiresAt, source}` e emite o cookie de lease `HttpOnly`. O fluxo real exige `source: "real"` e descarta o resultado de exploração ao mudar de contexto. Consulte novamente `POST /api/preflight` no lease antes de oferecer a confirmação. A preparação do envelope no servidor repete as verificações da própria instância.

`expiresAt` é expresso em segundos UTC. Repetir a aquisição com a mesma admissão ativa recupera a reserva original e a mesma expiração. Admissão inválida recebe 403, admissão consumida recebe 409, limite por janela recebe 429 e esgotamento do pool ou indisponibilidade recebe 503. Todas as respostas de admissão usam `no-store`. O modo offline explícito preserva a resposta de teste `source: "synthetic"`.

## Consulta pública e regras de transferência

Em Transferir, a consulta pública (`GET /api/public/transfer`) é uma leitura sem lease e sem envio. O preflight transacional (`POST /api/preflight`) exige lease e revalida a operação na instância da sessão antes de confirmar o envio.

O teto de concentração compara o saldo agregado do grupo em um ativo com a oferta fixa desse mesmo ativo. Mudar o teto preserva a oferta emitida. O avaliador também verifica habilitação da carteira, carência e rota de jurisdição.

## Preflight HTTP de transferência

Envie `POST /api/preflight` na mesma origem de `POST /api/demo-sessions`. O navegador transporta o cookie `HttpOnly` do lease. O body contém somente `action: "TRANSFER"` e `args` com `asset`, `recipientRole` e `amountAtoms`. A consulta exige um lease real ativo com a reserva e o manifesto conferidos no servidor. O ambiente sem configuração verificada retorna indisponibilidade e mantém as fixtures restritas a desenvolvimento e testes.

Uma decisão consultada retorna HTTP 200 com `Cache-Control: no-store` e os seguintes campos.

| Campos | Semântica |
|---|---|
| `schemaVersion`, `action`, `requestId`, `origin`, `chainId` | `"1"`, `"TRANSFER"`, UUID, `"eth_call"` e `"11155111"`. |
| `snapshot`, `policyRef` | `{manifestHash, blockNumber, blockHash, blockTimestamp}` e `{configHash, activationEpoch}` do bloco canônico observado. |
| `materialResult` | `{allowed, failureMask, primaryReason, availableAt, maxIncomingAtoms, reasons}`. Máscara em decimal e códigos de motivo conforme as regras. `primaryReason` é nulo para máscara zero. `availableAt` usa segundos UTC e é zero quando a regra não indica espera. |
| `administrativeResult` | `{allowed, code}` da simulação da chamada `transfer`. Código nulo em sucesso, `TRANSFER_RESTRICTED` para restrição material ou `BALANCE_TOO_LOW` para saldo insuficiente. |
| `asset`, `recipientRole`, `amountAtoms` | Ação enumerada avaliada. |
| `sender`, `recipient`, `supplyAtoms` | Cada participante tem `{groupId, balanceAtoms, groupBalanceAtoms}` para o ativo consultado. `supplyAtoms` é a oferta fixa. Valores são strings decimais. |

HTTP 400 indica entrada inválida, 401 um lease ausente ou expirado, 403 um lease fora da instância verificada e 503 `SNAPSHOT_UNAVAILABLE` ou `RPC_UNAVAILABLE`. O envelope de erro segue `ApiError`. O retorno pode mostrar uma transferência permitida ou bloqueada no snapshot, sem recibo, hash de transação ou confirmação de execução.

## Manifesto de implantação G1

O manifesto v1 contém `schemaVersion: "1"`, `chainId: "11155111"`, `blockNumber` em string decimal, `blockHash` e `instances`. Cada instância contém um `instanceId` único de transferência no catálogo privado e `targets` com os quatro papéis `EURf`, `USDf`, `eligibilityRegistry` e `policyRegistry`. Cada alvo tem `address` e `codeHash` em hexadecimal. `codeHash` é o Keccak-256 do runtime completo observado no bloco de seed, incluindo imutáveis e metadados.

S02 verifica os recibos de deploy, os saldos e o seed antes de o operador fixar o SHA-256 dos bytes UTF-8 exatos do manifesto na configuração confiável. O contrato usa esse digest com prefixo `0x` como `manifestHash`. O manifesto descreve dados públicos da implantação. A configuração privada mantém catálogo, referências de chave e transporte. O verificador B10 só retorna `verifiedManifest` após autenticar os bytes e confirmar o vínculo do catálogo no bloco canônico, com confirmação adicional.

## Envio e recibo HTTP de transferência

`POST /api/demo-actions` aceita o mesmo payload `TRANSFER` do preflight, cookie do lease real e cabeçalho `Idempotency-Key`. Repita a mesma chave apenas com o mesmo payload. O sucesso devolve `{requestId,status,txHash?}`. HTTP 202 indica `CREATED`, `SIGNED` ou `BROADCAST`. HTTP 200 pode devolver replay terminal já persistido. O hash só aparece depois de `SIGNED`. Em envio ambíguo, HTTP 202 usa `ApiError` com código `TX_STATUS_UNKNOWN`, `requestId` da ação e detalhes com `status: "UNKNOWN"` e `txHash`, quando conhecido. Acompanhe pelo hash. Se a resposta do envio se perder, faça `GET /api/demo-actions` com o cookie e o mesmo `Idempotency-Key`. A consulta devolve o estado persistido no lease, inclusive o hash quando disponível. HTTP 404 mantém a tentativa indeterminada no cliente.

HTTP 422 indica negativa de preflight e traz código da regra ou de saldo, origem `eth_call`, bloco, manifesto, política, máscara, motivo principal, `availableAt` e `maxIncomingAtoms`. HTTP 409 retorna `IDEMPOTENCY_CONFLICT` se a mesma chave receber outro payload, ou `TX_STATUS_UNKNOWN` para outra ação bloqueada por uma pendência da instância. Entradas inválidas recebem 400, sessão ausente ou expirada 401, sessão fora da instância 403 e falha de configuração, estado ou RPC 503.

Para retomar uma tentativa sem hash, consulte primeiro por GET. Um retorno `CREATED` ou 404 pode oferecer retomada explícita, limitada à sessão original, à mesma chave e ao mesmo payload persistido. Após ação do usuário, envie `POST /api/demo-actions` com `X-Lapllace-Intent: recover-action` e `Content-Type: application/json`. O servidor exige origem HTTPS configurada, revalida a operação e reivindica a execução de forma atômica. Uma reivindicação concorrente em curso responde 202 com o mesmo estado. `SIGNED`, `BROADCAST`, `UNKNOWN` e recibos terminais só permitem consulta e replay de estado. O GET isolado jamais reserva ou executa a operação.

`GET /api/transactions/:hash` exige o mesmo lease ativo. HTTP 200 devolve `{requestId,status,txHash,receipt}`. O recibo terminal tem `{origin: "receipt", status: "success" | "reverted", blockNumber, blockHash}`. Para estados não terminais, `receipt` é nulo. Hash alheio ou ausente recebe 404. A rota lê a confirmação persistida pelo reconciliador. Todas as respostas usam `Cache-Control: no-store`. A ativação real depende do bootstrap autorizado, do manifesto e do signer dedicado.

Nos dois GETs, o cliente envia `X-Lapllace-Action-Scope: transfer` ou `X-Lapllace-Action-Scope: market` a partir do cenário da tentativa. Preserve esse vínculo ao recuperar após refresh. Com um único cookie de lease, o servidor ainda infere o escopo se o cabeçalho estiver ausente. Dois cookies sem escopo, escopo inválido ou cookie de lease duplicado retornam 400 `INVALID_INPUT`. Com escopo explícito, somente o lease selecionado pode autenticar a leitura. Ausência, expiração ou erro no lease selecionado jamais consulta o outro diário. O GET da tentativa continua exigindo a chave de idempotência original. O POST escolhe o cenário pela ação v1.

## Mercado G2

O corte local usa a ABI Foundry do C21, Anvil 31337 e uma instância com capacidades distintas para `seller` e `buyer`, emitidas pelo servidor e vinculadas ao conjunto de contratos. A tesouraria recebe as taxas. Quem compra emite e retira propostas e concede allowance de USDf. Quem vende abre e cancela ofertas, rejeita e aceita propostas e concede allowance de EURf. O backend resolve ator, endereços, spender e alvo a partir da instância reservada. O cliente envia apenas a ação e os argumentos enumerados de `DemoAction`. A interface pública de sessão de transferência e o cenário `transfer` continuam válidos. A emissão de leases de mercado em Sepolia exige configuração própria de papéis, manifesto verificado e signers autorizados.

### Admissão anônima G2

O contrato de admissão foi validado localmente no corte A3 `974ce06`. Veja o estado de integração e a ativação do host em [STATUS](../STATUS.md).

- `GET /api/market-sessions` devolve 204 e prepara um challenge em cookie HttpOnly, Secure e SameSite=Strict, sem reservar vaga.
- `POST /api/market-sessions` exige a mesma origem, JSON `{"role":"buyer"}` ou `{"role":"seller"}` e `X-Lapllace-Intent: start-transaction`. HTTP 201 devolve `{role,expiresAt,source:"real"}` e o cookie HttpOnly `lapllace_market` do papel concedido. `expiresAt` é uma string com segundos Unix.
- O primeiro POST reserva o par da instância configurada. O segundo papel requer outro challenge e compartilha o vencimento de até cinco minutos. O mesmo challenge e papel recuperam a capacidade original. Abra dois contextos independentes. O par é de uso único.
- As respostas usam `Cache-Control: no-store`. HTTP 400 indica entrada inválida, 403 falha de intenção, origem ou challenge, 409 papel ocupado ou claim incompatível, 429 quota da janela e 503 configuração, janela ou instância indisponível.

### Livro e ações

`GET /api/offers` usa o lease da instância e aceita somente um `cursor` opaco opcional ligado à mesma instância e ao snapshot canônico. Uma página devolve `{schemaVersion, origin, chainId, snapshot, policyRef, offers, proposals, balances, history, nextCursor}`. `schemaVersion` vale `"1"` e `origin` vale `"eth_call"` para os dados de estado. O cursor ausente lê o snapshot corrente. `nextCursor` é nulo quando a página esgota o histórico. Em reorg ou perda do snapshot, devolva `SNAPSHOT_UNAVAILABLE`. A paginação deve preservar a ordem dos logs e os limites de consulta, inclusive quando houver mais de um evento por bloco.

O runtime pode incluir `session: {role, rehearsal?}` no livro autenticado. Use `role` para recuperar a perspectiva do lease ativo após recarregar a página. Quando `rehearsal.state` for `open`, o vendedor recebe `offerExpiresAt` e o comprador recebe `proposalRequestedExpiresAt` se o passo estiver no perfil aprovado. Esses prazos têm unidade de segundos Unix em string e entram literalmente no payload. O estado `closed` omite os prazos. Conclua a leitura somente com cursor esgotado e a mesma sessão, cadeia e manifesto em todas as páginas.

| Campo | Projeção |
|---|---|
| `policyRef` | Política ativa do `PolicyRegistry` vinculado, lida no mesmo bloco. |
| `offers` | `{id, state, data}` por oferta observada. `data` contém os campos nomeados de `Market.getOffer`. |
| `proposals` | `{id, offerId, state, data}` por proposta observada. `data` contém os campos nomeados de `Market.getProposal`, incluindo `terms` com bruto, spread, penalidade, líquido, total e `termsHash`. |
| `balances` | `seller` e `buyer`, cada um com EURf e USDf em `{balanceAtoms, allowanceAtoms}` para spender Market. |
| `history` | `{event, details, blockNumber, blockHash, txHash, logIndex}` de logs canônicos do Market, em ordem crescente de bloco e índice. |

Inteiros de estado, valores econômicos e timestamps seguem as strings decimais de v1. Preserve os estados de oferta e proposta da ABI e a memória de preço da proposta. O corte atual retorna até 20 eventos por página e consulta até 32 blocos. Continue enquanto `nextCursor` estiver preenchido, inclusive quando a página vier vazia. Um cursor de outro lease recebe 400.

`POST /api/preflight` consulta a ação enumerada para o ator autorizado. HTTP 200 devolve `{schemaVersion,requestId,action,origin,chainId,snapshot,policyRef,administrativeResult}`. Em `administrativeResult`, `code` é nulo quando `allowed` é verdadeiro. `POST /api/demo-actions` e `GET /api/transactions/:hash` usam os envelopes de estado, idempotência e recibo da transferência, com o nome da ação de mercado em erros. HTTP 422 de uma ação indica negativa observada e preserva bloco, manifesto, política e código da chamada. Use `Cache-Control: no-store`. Hash persistido e recibo canônico governam a reconciliação. `UNKNOWN` mantém a pendência reservada e segue sem reenvio.

No harness Anvil, o controlador entrega `lapllace_market` como cookie `HttpOnly` por ator, em contextos distintos. A composição padrão do Next retorna indisponibilidade para o livro até provisionamento explícito. [Percurso G2 reproduzido em Anvil](evidence/i20-anvil.md)

## Comparação local de políticas P10

O consumidor usa a ABI Foundry de `MarketLens`, em `packages/chain/src/abi/lens.ts`. Use `compareTrade(candidateConfig, offerId, proposalId)` para o par ativo/candidato ou `previewTrade` para a decisão individual. Fixe o bloco e confira seu hash canônico pelo RPC; se a leitura histórica falhar, devolva indisponibilidade do snapshot. Cada avaliação aplica as três pernas em sequência sobre sua própria cópia dos mesmos saldos, agregados e allowances.

O resultado identifica configHash, PolicyRef ativa, bloco e timestamp. `materialAllowed` resume as pernas financeiras. `failedStep` usa índices 0–2 e vale 255 em sucesso. Exiba código administrativo e `requiresReconsent` separadamente. O aceite executável exige simulação da chamada do Market com o ator correto. A prova diferencial atual é local.

## Projeção local de comparação P11

O contrato para A4 é `POST /api/policy-impact` na rota padrão do Next. O harness fornece o Lens para testes locais. A rota retorna 503 sem Lens configurado e verificado. A publicação real depende da configuração do Lens e do gate G3. O cliente envia `{candidateConfig, cases: [{offerId, proposalId}]}`, com a configuração v1 e 1 a 12 testemunhas, IDs positivos em strings decimais. Nenhum endereço ou bloco é selecionado pelo cliente. A comparação de ofertas da instância usa o cookie G2 existente e não reserva outro lease.

HTTP 200 usa `Cache-Control: no-store` e devolve `{schemaVersion, requestId, origin, chainId, snapshot, policyRef, candidateHash, cases, affectedOfferIds, reconsentOfferIds, humanReviewRequired}`. A versão vale `"1"`, a origem vale `"eth_call"` e a revisão humana é obrigatória. Cada caso tem `offerId`, `proposalId`, `steps`, `active`, `candidate` e `materialChanged`. Cada passo contém os enums `asset`, `from`, `to` do Lens e `amountAtoms`. Cada decisão traz `material` com `allowed`, `code`, `failedStep`, `availableAtoms`, `requiredAtoms`, `failureMask`, `primaryFailure`, `availableAt`, `maxIncomingAtoms`, e `administrative` com `code` e `requiresReconsent`. `failedStep` é nulo em sucesso, senão um índice de 0 a 2. Derive a idade da evidência do timestamp em segundos no snapshot. Os conjuntos de IDs omitem duplicatas. Mudanças materiais e necessidade de consentir novamente têm indicadores separados.

HTTP 400 cobre entrada inválida, 401 indica lease ausente ou expirado e 503 indica comparação indisponível ou testemunha sem verificação. Apresente o resultado como consulta de política, com fonte e bloco, sem oferecer envio ou ativação a partir do relatório.

## Projeção local de evidência de execução

O módulo `@lapllace/contracts-api/execution-evidence` projeta dados v1 já validados para Decision Inspector, timeline, Evidence Center e LapLlace Flow. Use as respostas autenticadas do mesmo escopo e a ação original. O módulo é local ao consumidor. O contrato HTTP continua v1.

| Projetor | Dados de entrada e interpretação |
| --- | --- |
| `projectTransferEvidence` | Use o preflight G1 e os respectivos participantes, quantidade, ativo e cenário. `evaluator.kind="aggregate"` representa uma leitura de `previewTransfer`. As quatro regras derivam da máscara agregada e ficam `UNOBSERVED` se ela for incoerente. `simulation` representa a simulação distinta de `transfer`. O bloco, a política, os saldos e a margem pertencem ao snapshot. Use endereços apenas se estiverem confirmados no vínculo da instância. |
| `projectTransactionEvidence` | Use o estado persistido da tentativa, com o `requestId` e o hash originais. Consulte o recibo no mesmo lease e escopo. O hash e o ID devem coincidir, assim como estado e status do recibo. Preserve o último estado válido quando um poll chegar atrasado ou trouxer uma combinação incoerente. Descarte respostas após troca de lease ou tentativa. `UNKNOWN` indica reconciliação pendente. Registre somente transições vistas pelo polling existente. Use o modo `fixture` ou `replay` para dados de ensaio rotulados. |
| `projectSettlementEvidence` | Use a oferta e a proposta do livro no mesmo snapshot e o `termsHash` correspondente. O projetor mapeia `totalBuyerAtoms` para `buyerTotalAtoms` e soma spread e penalidade para a perna da tesouraria, como `Market.acceptProposal`. Anexe o preflight de `ACCEPT_PROPOSAL` vinculado à proposta, aos termos, ao manifesto e à mesma origem, com seu próprio snapshot. As três pernas em `plan.kind="conceptual"` descrevem a ordem do contrato. `event` surge apenas de `TradeSettled` observado no histórico canônico, com IDs, termos, montantes, hash e bloco compatíveis com o recibo do aceite. |

Use `fixture`, `replay` e `eth_call` nas leituras aplicáveis. Use `event` para o log e `receipt` para a confirmação. Informe saldo anterior e posterior somente com duas leituras identificadas por bloco. Um recibo revertido confirma o desfecho da transação. A causa vem da simulação ou evidência de execução disponível. Os dados HTTP atuais omitem trace, gás e tempos internos.

Os exemplos executáveis em [execution-evidence.test.ts](../tests/unit/execution-evidence.test.ts) rotulam os snapshots como `fixture`. Uma máscara decimal `96` marca carência e concentração como violadas no agregado. Um `UNKNOWN` sem recibo mantém o inspetor de liquidação sem evento.

# S02 · Planejamento do pool por perfil de catálogo

O planejador prepara os envelopes candidatos offline. A publicação de novos catálogos exige revisão do A1. Os comandos anteriores de G1 e suas autorizações continuam em vigor para o lote a que pertencem.

## Entradas locais

Mantenha `inventory.json`, `artifacts.json` e os resultados em diretório privado fora de Git e de qualquer pasta estática do frontend. No Windows, restrinja os arquivos com ACL antes de usá-los. O inventário contém:

| Campo | Conteúdo |
| --- | --- |
| `schemaVersion`, `chainId` | Strings `"1"` e `"11155111"` |
| `serviceId` | Identificador de um único serviço com catálogos por perfil. |
| `pricing` | `maxFeePerGas` e `maxPriorityFeePerGas` das operações administrativas. `usageMaxFeePerGas` é o teto por gas para as ações dos participantes. Todos em wei. |
| `instances[]` | Uma entrada por implantação, conforme abaixo |

Cada `instance` contém exatamente:

- `instanceId` único e `profile` igual a `public`, `qa`, `ensaio` ou `banca`.
- `deployer: { address, keyRef, nextNonce }`. O mesmo deployer pode administrar várias instâncias se seu endereço e referência coincidirem e os segmentos de nonce forem contíguos. Cada plano posterior indica `priorSegment` para ordenar a revisão também entre perfis. Confirme `latest=pending` antes de cada operação.
- `senderKeyRef` referencia o signer dedicado da transferência e, se houver mercado, do comprador. Cada referência é uma string opaca `key:<UUIDv4>` já mapeada pelo operador. O planejador só compara as referências.
- `wallets` aceita apenas o endereço público de `sender`, acrescido do endereço público de `approved` quando houver Market. Nesse formato, o planejador deriva as carteiras passivas. Para usar vínculos explícitos, informe os oito endereços de `sender`, `approved`, `approved-aux`, `not-approved`, `blocked-jurisdiction`, `concentration-target`, `concentration-aux` e `reserve`.
- `groups` aceita marcos comuns `{ eurBaseAt, usdBaseAt }` com IDs derivados ou um objeto por grupo titular `{ groupId, eurBaseAt, usdBaseAt }`. Os dois auxiliares compartilham os grupos dos titulares. Use `validUntil` no nível da instância. IDs explícitos são bytes32 não nulos. Validade e marcos são segundos Unix.
- `funding: { senderWei, sellerWei }` contém os valores nativos. O valor do vendedor é zero sem Market. Cada saldo precisa cobrir as ações previstas para aquele ator.
- `market: null` prepara somente a transferência. Para mercado, use `{ sellerKeyRef, reference, economics }`. A referência e os parâmetros econômicos seguem o [preflight do Market](market-preflight.md). `approved` atua como vendedor, `sender` como comprador e `concentration-target` como tesouraria. Essa atribuição usa grupos diferentes e deixa a posição inicial USDf do vendedor abaixo do teto de entrada.

Use strings decimais para inteiros em JSON. Os IDs de grupo, endereços CREATE, carteiras participantes e referências de signers participantes são exclusivos no inventário inteiro. A derivação de passivos e grupos inclui chain ID, deployer, endereços públicos dos signers participantes, identidade da instância, tipo e papel. Endereços derivados servem como destinos passivos. O procedimento não gera chaves. Chaves e tokens de autenticação ficam na configuração do operador, fora dos arquivos.

`artifacts.json` contém caminhos locais absolutos para os JSONs Foundry nas chaves `eligibilityRegistry`, `policyRegistry`, `token` e `market`. Use artefatos revisados de ambos os registries. `token` e `market` usam as cópias congeladas do ensaio em `s02-market-21b3abd/contracts/out`. O planejador rejeita divergências no hash de criação ou ABI do token e confirma o template com os imutáveis. Use `market: null` quando todas as entradas tiverem `market: null`.

## Planejar ou simular orçamento

```powershell
node infra/s02/pool-planner.mjs plan $inventoryFile $artifactsFile $newPlanDirectory
node infra/s02/pool-planner.mjs simulate 100000016 1000000000
```

`plan` grava `<newPlanDirectory>/<perfil>/plan.json` com argumentos, calldata, hash, dependências, nonce, envelope, endereço CREATE esperado, posições e orçamento. Também grava `catalog.draft.json`, compatível com o formato v1 e com todos os registros `unavailable`. Os quatro diretórios são perfis do mesmo serviço.

Operações de bootstrap têm nonces completos do deployer. A janela de economia e os papéis de mercado devem passar pela revisão G2. Approvals, criação de oferta e proposta, e aceite pertencem à etapa de uso do mercado. Seus nonces e termos dependem dos participantes, dos recibos anteriores e do livro naquele momento. As reservas de uso aparecem separadamente no orçamento.

### Referência para 3, 5 e 10 instâncias novas

A projeção usa 100.000.016 wei/gas para deploy e transferências de funding e 1 gwei/gas como teto ilustrativo de uso. O `sender` precisa de **299.610 gas** para duas transferências permitidas. Com Market, precisa de **3.527.417 gas** para essas transferências, aprovação USDf e proposta. O vendedor precisa de **3.188.603 gas** para oferta, aprovação EURf e aceite. Multiplique pelo teto de uso para obter o funding mínimo por ator. O dispêndio de preparação soma taxas de deploy, taxas das transferências de funding e valores creditados. O gas de uso consome esses créditos. O piloto já provisionado tem teto próprio para o ensaio positivo e o negativo.

O cenário de referência reserva uma instância por perfil de QA, ensaio e banca. As restantes ficam no catálogo público habitual. O inventário operacional declara sua distribuição. Para dar dois acessos independentes à banca, reserve duas instâncias de banca.

| Instâncias totais | Público habitual | Gas deploy G1 | Gas deploy Market adicional | Teto transferência com funding | Teto com Market e funding |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 0 | 144.024.648 | 102.910.599 | 0,015379068816837840 SepETH | 0,045053043075850896 SepETH |
| 5 | 2 | 240.041.080 | 171.517.665 | 0,025631781361396400 SepETH | 0,075088405126418160 SepETH |
| 10 | 7 | 480.082.160 | 343.035.330 | 0,051263562722792800 SepETH | 0,150176810252836320 SepETH |

O seed usa os tetos atualizados do piloto na Sepolia. O Market usa 34.303.533 gas de teto condicional a partir da estimativa isolada de 27.442.826. Cada transferência de funding tem referência de 259.239 gas. Reestime cada operação antes da autorização e mantenha o teto de fee de uso do runtime dentro de `usageMaxFeePerGas`. Provisionamento dos deployers, probe já existente, saídas adicionais e execuções extras ficam fora da projeção. [Evidência G1/C21](../../docs/evidence/s02-g1.md) · [Ensaio do G1 no Anvil](g1-seed-plan.md)

## Reconciliação e catálogo verificado

A etapa abaixo é somente leitura e ocorre após os recibos. Forneça os mesmos inventário e artefatos. A entrada `evidence.json` contém `{ chainId, serviceId, profile, blockNumber, blockHash, receipts }`. `receipts` contém uma entrada por instância selecionada, com o hash de transação de cada operação do plano. Escolha um bloco canônico único após o seed das instâncias selecionadas, antes do uso. O runtime deve conseguir ler o bloco e seu sucessor.

```powershell
# SEPOLIA_RPC_URL aponta para transporte HTTPS aprovado com leitura canônica.
$env:PUBLIC_INSTANCE_IDS = $confirmedBancaIds # IDs do perfil, separados por vírgula
node infra/s02/pool-readiness.mjs $inventoryFile $artifactsFile banca $receiptEvidenceFile $newVerifiedDirectory
```

O verificador reabre transações e recibos, confere dados, valor, remetente, alvo, nonce, taxas, status, canonicidade e runtimes. No snapshot, confere vínculos, grupos, posições, funding e prévia de transferência. Depois chama `verifyG1Manifest` e valida os bytes exatos do manifesto. Só produz arquivos após todas as verificações.

A saída tem `manifest.json`, `manifest.sha256` e `evidence.json` daquele perfil, com referências de signer somente no catálogo privado. Para `public` e `banca`, `PUBLIC_INSTANCE_IDS` seleciona exclusivamente IDs verificados do perfil e gera `catalog.json` e manifesto com os mesmos IDs. QA e ensaio recebem o catálogo verificado separado `catalog.reserved.json` para execução controlada. O verificador recusa `PUBLIC_INSTANCE_IDS` nesses perfis. Monte esse arquivo exclusivamente no ambiente do ensaio; o serviço público recebe apenas o catálogo da janela pública ou da banca.

Para a janela da banca, monte catálogo, manifesto e digest de `banca` na configuração existente do mesmo serviço e mantenha o mesmo volume SQLite, inclusive o histórico de instâncias consumidas. A entrada anônima usa a URL já submetida e o fluxo existente, sem conta, configuração ou instalação pelo avaliador. Antes e depois da janela, mantenha ou restaure um catálogo `public` verificado com capacidade para o fluxo anônimo, preservando o acesso exigido pelo edital. A operação depende da configuração, dos signers dedicados e do volume aprovados no B10/B11. Evidência de Market confirma a implantação. Leases G2 aguardam o gate próprio. [Ativação do runtime](../../docs/operations/RAILWAY.md#ativação-de-g1) · [Edital 9.2-A](../../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026_texto_extraido.txt)

## Testes locais

```powershell
$env:S02_TEST_FROZEN_OUT = $reviewedFoundryOut
node --test infra/s02/pool-planner.test.mjs
```

Os testes constroem fixtures de 3, 5 e 10 instâncias e verificam os receipts, saldos e isolamento com RPC simulado.

### Preparar signers locais

O proprietário pode preparar EOAs dedicadas com Foundry em um diretório privado existente fora de Git, com acesso limitado à sua conta. O script solicita a senha do keystore no terminal, reaproveita o arquivo criptografado no mesmo caminho e retorna os endereços e referências para o inventário. O operador provisiona separadamente o provider do host com os signers participantes do perfil verificado. Mantenha o keystore administrativo fora do host.

```powershell
./infra/s02/prepare-instance-signers.ps1 -PrivateDirectory $diretorioPrivado -InstanceId qa-1,ensaio-1,banca-1 -WithMarket banca-1 -WhatIf
```

Remova `-WhatIf` apenas para gerar os keystores locais desejados. A geração dispensa RPC, financiamento e implantação. Antes da ativação, a reconciliação lê o estado no snapshot e na cabeça canônica, incluindo a época de política e os nonces confirmado e pendente de cada participante financiado. O operador mantém custódia exclusiva antes da ativação e descarta qualquer candidato com um intento assinado fora do runtime. Uma assinatura ainda guardada localmente não é observável via RPC.

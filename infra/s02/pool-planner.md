# S02 · Planejamento do pool isolado por host

O planejador prepara os envelopes candidatos offline. A publicação de novos catálogos exige revisão do A1. Os comandos anteriores de G1 e suas autorizações continuam em vigor para o lote a que pertencem.

## Entradas locais

Mantenha `inventory.json`, `artifacts.json` e os resultados em diretório privado fora de Git e de qualquer pasta estática do frontend. No Windows, restrinja os arquivos com ACL antes de usá-los. O inventário contém:

| Campo | Conteúdo |
| --- | --- |
| `schemaVersion`, `chainId` | Strings `"1"` e `"11155111"` |
| `hosts` | Objeto com `public`, `qa`, `ensaio` e `banca`. Cada valor é um identificador distinto de host ou implantação privada. |
| `pricing` | `maxFeePerGas` e `maxPriorityFeePerGas`, em wei |
| `instances[]` | Uma entrada por implantação, conforme abaixo |

Cada `instance` contém exatamente:

- `instanceId` único e `host` igual a uma das quatro chaves de `hosts`.
- `deployer: { address, keyRef, nextNonce }`. Esse endereço dedica-se à instância e será administrador de elegibilidade e proponente de política. `nextNonce` reserva a sequência de preparação, sujeita a confirmação de `latest=pending` antes de cada operação.
- `senderKeyRef` referencia o signer dedicado da transferência e, se houver mercado, do comprador. Cada referência é uma string opaca `key:<UUIDv4>` já mapeada pelo operador. O planejador só compara as referências.
- `wallets` contém os oito endereços públicos não nulos das chaves `sender`, `approved`, `approved-aux`, `not-approved`, `blocked-jurisdiction`, `concentration-target`, `concentration-aux`, `reserve`.
- `groups` contém as mesmas chaves, exceto as duas auxiliares. Use `{ groupId, eurBaseAt, usdBaseAt }` para cada grupo e `validUntil` no nível da instância. Os `groupId` são bytes32 não nulos. Os grupos auxiliares são os mesmos dos titulares definidos pelo seed. Validade e marcos são segundos Unix.
- `funding: { senderWei, sellerWei }` contém os valores nativos. O valor do vendedor é zero sem mercado.
- `market: null` prepara somente a transferência. Para mercado, use `{ sellerKeyRef, reference, economics }`. A referência e os parâmetros econômicos seguem o [preflight do Market](market-preflight.md). `approved` atua como vendedor, `sender` como comprador e `concentration-target` como tesouraria. Essa atribuição usa grupos diferentes e deixa a posição inicial USDf do vendedor abaixo do teto de entrada.

Use strings decimais para inteiros em JSON. O validador recusa propriedades extras, IDs de host e instância repetidos, colisões entre operadores, carteiras (incluindo auxiliares), endereços CREATE e referências de signer em todo o inventário. Os IDs de grupo são exclusivos inclusive entre instâncias. Chaves e tokens de autenticação ficam na configuração do operador, fora dos arquivos.

`artifacts.json` contém caminhos locais absolutos para os JSONs Foundry nas chaves `eligibilityRegistry`, `policyRegistry`, `token` e `market`. Use artefatos revisados das duas primeiras funções. `token` e `market` usam as cópias congeladas do ensaio em `s02-market-21b3abd/contracts/out` para verificar metadados e imutáveis completos. Use `market: null` quando todas as entradas tiverem `market: null`.

## Planejar ou simular orçamento

```powershell
node infra/s02/pool-planner.mjs plan $inventoryFile $artifactsFile $newPlanDirectory
node infra/s02/pool-planner.mjs simulate 100000016 296976000000000 350000000000000
```

`plan` grava `<newPlanDirectory>/<host>/plan.json` com argumentos, calldata, hash, dependências, nonce, envelope, endereço CREATE esperado, posições e orçamento. Também grava `catalog.draft.json`, compatível com o formato v1 e com todos os registros `unavailable`. Os quatro hosts têm diretórios separados. Somente `public` pode produzir `catalog.json` para o runtime anônimo depois de verificado. Monte apenas o arquivo desse host no serviço público. QA, ensaio e banca continuam indisponíveis no formato anônimo, mesmo após verificação, e exigem infraestrutura de acesso autenticado antes do uso.

Operações de bootstrap têm nonces completos do deployer. A janela de economia e os papéis de mercado devem passar pela revisão G2. Approvals, criação de oferta e proposta, e aceite pertencem à etapa de uso do mercado. Seus nonces e termos dependem dos participantes, dos recibos anteriores e do livro naquele momento. As reservas de uso aparecem separadamente no orçamento.

### Referência para 3, 5 e 10 instâncias novas

A projeção abaixo usa teto ilustrativo de 100.000.016 wei/gas e funding de 296.976.000.000.000 wei por `sender`. O acréscimo de mercado inclui 350.000.000.000.000 wei de funding ilustrativo por vendedor. Os totais incluem as taxas das próprias transferências de funding. Confira saldo e faça nova estimativa por operação na rede antes de pedir autorização.

O cenário de capacidade reserva uma instância por host de QA, ensaio e banca. As restantes ficam no host público. O inventário operacional declara sua própria distribuição.

| Instâncias totais | Disponíveis ao público após verificação | Gas de transferência e seed | Gas incremental de Market | Teto transferência com funding | Teto com Market e funding |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 0 | 144.216.633 | 122.158.971 | 0,015390365319909600 SepETH | 0,028734036086896608 SepETH |
| 5 | 2 | 240.361.055 | 203.598.285 | 0,025650608866516000 SepETH | 0,047890060144827680 SepETH |
| 10 | 7 | 480.722.110 | 407.196.570 | 0,051301217733032000 SepETH | 0,095780120289655360 SepETH |

O seed usa os tetos do piloto G1, incluindo limites Anvil dos dois tokens. Cada instância reserva duas transferências de até 148.488 gas cada. O Market usa 34.303.247 gas de teto condicional sobre a estimativa sintética isolada de 27.442.597. O restante reserva uma execução de oferta, proposta, dois approvals e aceite. Funding é contabilizado à parte, a 259.239 gas por operação. Os tetos orçamentários incluem a reserva de gas de uso e o crédito nominal das carteiras. O custo efetivo será composto pelo gas consumido e pelos créditos efetivamente transferidos. Provisionamento dos deployers, probe já existente, saídas adicionais e execuções extras ficam fora da projeção. [Evidência G1](../../docs/evidence/s02-g1.md) · [Evidência C21](../../docs/evidence/s02-gas.md) · [Ensaio do G1 no Anvil](g1-seed-plan.md)

## Reconciliação e catálogo verificado

A etapa abaixo é somente leitura e ocorre após os recibos. Forneça os mesmos inventário e artefatos. A entrada `evidence.json` contém `{ chainId, hostId, blockNumber, blockHash, receipts }`. `receipts` é um objeto com uma entrada para cada `instanceId` do host, que mapeia cada `id` de operação de `plan.json` para seu hash de transação. Escolha um bloco canônico único após o seed de todas as instâncias do host e antes dos ensaios. O runtime deve conseguir ler o bloco e seu sucessor.

```powershell
# SEPOLIA_RPC_URL aponta para transporte HTTPS aprovado com leitura canônica.
node infra/s02/pool-readiness.mjs $inventoryFile $artifactsFile public $receiptEvidenceFile $newVerifiedDirectory
```

O verificador reabre transações e recibos, confere dados, valor, remetente, alvo, nonce, taxas, status, canonicidade e runtimes. No snapshot, confere vínculos, grupos, posições, funding e prévia de transferência. Depois chama `verifyG1Manifest` e valida os bytes exatos do manifesto. Só produz arquivos após todas as verificações.

A saída tem `manifest.json`, `manifest.sha256` e `evidence.json` daquele host, sem referências de signer no manifesto. O catálogo público verificado fica em `catalog.json`. Os outros hosts recebem `catalog.reserved.json` com `unavailable`. Evidência de Market confirma a criação e o runtime, enquanto leases G2 aguardam catálogo e gate próprios. A habilitação do host público também depende de configuração autorizada, signer dedicado e volume do B10/B11. [Ativação do runtime](../../docs/operations/RAILWAY.md#ativação-de-g1)

## Testes locais

```powershell
$env:S02_TEST_FROZEN_OUT = $reviewedFoundryOut
node --test infra/s02/pool-planner.test.mjs
```

Os testes constroem fixtures de 3, 5 e 10 instâncias e verificam os receipts, saldos e isolamento com RPC simulado.

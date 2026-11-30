# S02 · Revisão das cinco configurações G1

A autorização atual cobre os seis `registerGroup`. As cinco chamadas abaixo aguardam autorização própria depois dos seis recibos canônicos e da reconciliação dos grupos. A fonte dos bytes é o plano já materializado pelo A1 em `.local/coordination/g1-sepolia-seed-plan.json`, com digest `0xe6632e4395aa270e96ac6f4bf5634183c3ac6355a6ff6ab53d741ff0d3bf190a`. A revisão offline conferiu os bytes completos das cinco chamadas e seus hashes, gerando cada calldata com a ABI Foundry e os argumentos derivados do grupo registrado e dos papéis do cenário. O SHA-256 de `JSON.stringify(artifact.abi)` é `5f3e976adfc5f3df97df966fdaceecdac1e1bf183a6b9aa3d33ab5ecff3ecc9e`. [Plano, autorizações e recibos](../../docs/evidence/s02-g1.md#plano-do-seed-na-sepolia)

## Argumentos e efeitos esperados

A assinatura ABI é `configureGroup(bytes32,bool,uint8,uint64)` e seu seletor é `0x9d5700e7`. Em cada linha, use o `groupId` indicado, a aprovação e jurisdição da tabela e `validUntil=1798608000` (30/12/2026 05:20 UTC). Antes da chamada, cada grupo deve ter `(approved, jurisdiction, validUntil, epoch) = (false, 0, 0, 1)`. Depois, o getter deve devolver `(approved, jurisdiction, 1798608000, 2)` com os valores da linha. Cada configuração altera o estado inicial, inclusive a de `not-approved`, que mantém `approved=false` e ganha jurisdição A e validade. A jurisdição C de `blocked-jurisdiction` mantém o bloqueio A→C pela política v1. A validade é exclusiva para transferências de grupos aprovados.

| Passo | Grupo | `groupId` | `approved` | Jurisdição | Keccak-256 do calldata |
| ---: | --- | --- | --- | --- | --- |
| 7 | `sender` | `0x6d960fcb3bf9b7268960b72bc0e055fdd3247c813e66dda275a32964e1aee42d` | `true` | 1 (A) | `0x14bae9b89b5186b625c4856d2c901c91118f67dd969599fe93c3a80349c93203` |
| 8 | `approved` | `0x38d157de73397790bdcd687b419b94428bf77ee71b2f2b716abfb67caa3df97f` | `true` | 2 (B) | `0xc9f107293f7edc476235f384891481b612f7d1fa340da9a8e78b53cc82df3586` |
| 9 | `not-approved` | `0xb071759bec9fabe52288afed134599ccf1de18a04e8690551f6a06961a034244` | `false` | 1 (A) | `0x1b9d64426678394d16dad5f07b05f69681b12cb29cf5b97d7ec9b8629ba7fda7` |
| 10 | `blocked-jurisdiction` | `0x524ddceec4e163c44ab4d0dbacc0f09d9ecdd07e338e8fa33d7985ef2e0b9bcb` | `true` | 3 (C) | `0xa8d4e86bdfd60041ee214bf10be24ce8e25b1730825735843f89280a1ee276f3` |
| 11 | `concentration-target` | `0xbd00fd6ce57e0008561412e1cabd2be1fbe8df6d5bb611e8195a4eebcf027bc8` | `true` | 1 (A) | `0xee2bdeb15866b95a138358e1c4779fe1e23f801b3cdd8c736cc9cda1436d90df` |

Cada recibo bem-sucedido deve conter `GroupConfigured(bytes32,bool,uint8,uint64,uint64)` emitido pelo EligibilityRegistry, com `topic0=0x4c6d9144e5339217120755db4458042845d0fdd31b6cc81ff3ce42b0b400c8db`, `groupId` indexado e campos da tupla final no corpo do log. Compare o evento com `groupState` no bloco do recibo e confira `baseAt(groupId, 0)` e `baseAt(groupId, 1)`, ambos `1795324800` antes e depois. `reserve` permanece no estado de registro, epoch 1. [Implementação do Registry](../../contracts/src/registry/EligibilityRegistry.sol)

Para reproduzir a igualdade offline com Cast, para cada linha codifique `cast calldata 'configureGroup(bytes32,bool,uint8,uint64)' <groupId> <true-ou-false> <jurisdição> 1798608000`. Compare byte a byte com `steps[order-1].calldata` no plano original e use `cast keccak` sobre esses bytes para verificar `calldataKeccak256`.

## Referência de gás do ensaio Anvil

Anvil 1.10.1 em Amsterdam, chain 31337, base `fe931640fcda287564cbb8a40f0f8ffe7581c903`. As cinco estimativas ocorreram depois dos seis registros locais, uma por bloco de referência, com recibos bem-sucedidos. Mesmos papéis, função, aprovação, jurisdição e validade. Os IDs de grupo, endereços e estado eram sintéticos. Cada limite do ensaio foi `ceil(estimativa × 1,25)`. [Ensaio G1 e origem de local-plan.json](../../docs/evidence/s02-g1.md)

| Grupo | Nonce Anvil | Bloco estimativa → recibo | Gas estimado | Gas efetivo | Limite Anvil |
| --- | ---: | --- | ---: | ---: | ---: |
| `sender` | 8 | 8 → 9 | 32.199 | 32.199 | 40.249 |
| `approved` | 9 | 9 → 10 | 32.199 | 32.199 | 40.249 |
| `not-approved` | 10 | 10 → 11 | 32.324 | 32.324 | 40.405 |
| `blocked-jurisdiction` | 11 | 11 → 12 | 32.175 | 32.175 | 40.219 |
| `concentration-target` | 12 | 12 → 13 | 32.199 | 32.199 | 40.249 |
| **Total** | | | **161.096** | **161.096** | **201.371** |

A evidência granular está em `steps` de `s02-g1/local-plan.json`, do despacho `ctx_51e9d3424cb4`, com hashes dos blocos, transações e calldata local. Esses limites são do ensaio. O limite e a taxa de cada operação Sepolia ainda dependem das medições abaixo.

## Dados para o envelope independente de Sepolia

1. Confirme os seis registros na cadeia 11155111 conforme o procedimento em uso. Inclua os seis hashes de transação e bloco, confirmações, nonce e estados do grupo. Confira o runtime e o administrador do EligibilityRegistry, a política v1 ativa e o estado inicial dos cinco grupos e da reserva no snapshot. Confira se a validade cobre a janela da demonstração. [Procedimento de registro](g1-register-groups.md)
2. Após o sexto recibo, estime **cinco chamadas isoladas** com `eth_estimateGas` no snapshot canônico, sem mudanças de estado ou overrides. Use o calldata do plano, `from=0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2`, `to=0xBaEbB717f54Ded36DE4e8fA9fc668D78dD9CdD6C`, EIP-1559, value zero e access list vazia. Leia nonces `latest` e `pending`; se os seis registros consumiram 3–8 e nenhuma outra transação interveio, ambos devem ser 9. Para a comparação no snapshot pós-registros, use o nonce corrente em cada simulação independente. Registre bloco e hash, nonce, saldo, base fee, tip proposta e estimativa de cada chamada.
3. Monte a proposta com nonces previstos 9–13 na ordem do plano, condicionados à ausência de transações intervenientes. Se mantiver a margem do ensaio, use `ceil(estimativa Sepolia × 1,25)` por chamada. Defina max fee de cada passo com os dados observados e folga explícita. A reserva proposta é a soma de `limite × max fee` das cinco chamadas. Compare com o saldo e encaminhe digest, snapshot, hashes dos calldata e envelopes ao proprietário para autorização independente. Nenhum teto Sepolia foi calculado neste despacho.
4. Depois da eventual autorização, reestime uma chamada por vez com nonce `latest=pending`, estado e taxas correntes, após confirmação do passo precedente. Divergência de nonce, estado ou teto pede revisão do A1. Compare no recibo a identidade da transação, o evento, a época e os marcos. Vínculos, funding, tokens e Market ficam para etapas próprias.

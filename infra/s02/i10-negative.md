# I10 · Evidência operacional da transferência negada

Execute a leitura com o manifesto G1 original e um RPC Sepolia com suporte a `eth_simulateV1`. Esta ação opera fora da interface pública. Ela usa a carteira dedicada comprovada pelo recibo de funding e identifica os destinatários vinculados do seed no estado canônico. O controle positivo reproduz 30 EURf para `approved`. Cada `eth_simulateV1` recebe uma única chamada, `validation: true` e o mesmo bloco pai, sem overrides. O código ABI retornado e os parâmetros do revert são comparados com `previewTransfer` no snapshot.

```powershell
node infra/s02/i10-negative.mjs $g1Manifest
node --test --test-isolation=none infra/s02/i10-negative.test.mjs
```

## Leitura em Sepolia

PublicNode, chain ID `11155111`, bloco `12246169`, hash `0x8604ca7b7353e268e207683f87ceaa10adea3ef3dbdcf3794b37f65848b95dbf`. O funding confirmado de **296.976.000.000.000 wei** está integralmente disponível em `0x9C0b98B39c731717041f87EDdFC43bd1ebCE4864`. O nonce foi 0 no snapshot, em `latest` e em `pending`. O token é `0xF25502f3C145667A48D1BbC44cca5266778Fe8f4`. Ambas as simulações usam 30.000.000 átomos, zero valor, EIP-1559, versão de política v1 e epoch 1.

| Cenário | Destinatário | Resultado | Gas medido | Limite (+25%) |
| --- | --- | --- | ---: | ---: |
| Negada | `0x15DBeed8cc4197da6EbfEE834C7dFf0897FD1D62` | `TransferRestricted(3, 2, 1795929600, 210000000)`, retorno revertido e sem logs | 70.173 | 87.717 |
| Controle permitido | `0xDD569136a924783E48558DE87D64e6E68a4730fc` | `true`, máscara zero | 118.790 | 148.488 |

No snapshot a base fee confirmada e pendente é 8 wei/gas. Proposta para revisão separada da negativa: nonce 0 se ainda livre, max fee 100.000.016, prioridade 100.000.000 e teto **8.771.701.403.472 wei**. O calldata é `0xa9059cbb00000000000000000000000015dbeed8cc4197da6ebfee834c7dff0897fd1d620000000000000000000000000000000000000000000000000000000001c9c380`. Ao reservar o permitido até **1 gwei/gas**, o saldo necessário para ambas é **157.259.701.403.472 wei**. A folga antes das duas operações é **139.716.298.596.528 wei**. Se o I10 público usar o nonce 0 primeiro, refaça a leitura e revise a negativa para o nonce seguinte após o recibo. Mantenha exclusão operacional com o signer do runtime e confira a presença da reserva e a política corrente antes de qualquer assinatura.

O resultado disponível é uma simulação validada. Um recibo futuro requer autorização separada e reconciliação pelo hash, nonce e bloco canônico. Compare `status=0`, ausência de logs e saldos EURf dos participantes antes e depois. Use o revert ABI desta leitura para a causa da falha, pois o recibo não contém os dados do revert. A evidência do navegador anônimo continua dependente do gate I10.

## Bloqueio operacional G2

O candidato Market tem a tesouraria fixada no construtor. Use os grupos disjuntos abaixo e preserve a tesouraria como destinatário passivo. A regra de separação impede usar a mesma carteira ou grupo para seller, buyer e tesouraria. `approved-aux` pertence ao grupo de `approved`, e `concentration-aux` ao da tesouraria. [Grupos e alocações](g1-seed-plan.md)

| Papel candidato | Grupo no snapshot | EURf / USDf | SepETH em wei |
| --- | --- | --- | ---: |
| Buyer `sender` | `0x6d960fcb3bf9b7268960b72bc0e055fdd3247c813e66dda275a32964e1aee42d` | 150 / 320 | 296.976.000.000.000 |
| Seller `approved` | `0x38d157de73397790bdcd687b419b94428bf77ee71b2f2b716abfb67caa3df97f` | 100 / 110 | 0 |
| Tesouraria `concentration-target` | `0xbd00fd6ce57e0008561412e1cabd2be1fbe8df6d5bb611e8195a4eebcf027bc8` | 180 / 140 | 0 |

Provisionamento mínimo para o piloto: A1 confirma controle por signer dedicado do endereço de `approved` e preserva exclusão no uso de `sender` pelo runtime I10. A tesouraria pode receber USDf sem signer nem gas para esta liquidação. Confirme controle da tesouraria separadamente se a demonstração exigir movimentar o crédito. Caso `approved` seja só um destino passivo, o funding nativo por si só não resolve: encontre um seller controlável já vinculado ao grupo elegível, ou revise vínculo e rota de tokens para uma nova carteira B, com autorização independente. O saldo observado do grupo B em EURf é 150 e o da tesouraria em USDf é 140. A rota deve caber nos limites e epochs no momento da proposta e do aceite.

Ao preço de revisão de 100.000.016 wei/gas, o orçamento referencial do [planejador](pool-planner.md) reserva **318.860.351.017.648 wei** para o seller (`approve`, oferta e aceite) e **322.780.751.644.912 wei** para o buyer (`approve` e proposta), sem contar o I10. Ambos exigem funding adicional para esses tetos, ainda antes de preservar o saldo necessário para I10. Reestime cada ação com Market confirmado e contas reais. O snapshot prova os saldos e grupos. O controle de cada signer ainda depende de A1.

Com as duas reservas I10 acima e antes de qualquer gasto, a diferença do buyer é **183.064.453.048.384 wei**. A do seller é o teto inteiro. Esses valores excluem as taxas das transações de funding. Se G2 tiver acesso público simultâneo ou independente, use instância e signers separados do I10.

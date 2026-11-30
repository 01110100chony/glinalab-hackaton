# S02 · Sepolia e host Node

Base verificada na branch `test/reliability-core`: `75e40f0eb0f1d627dc1732954b38491f7fa7d0df`. A tag `lapllace-g1-coordination-base` resolve para o mesmo commit.

| Critério | Evidência e resultado |
|---|---|
| RPC Sepolia | O smoke de S00 leu chain ID 11155111 e bloco 12241130, hash `0xdbc9e4ccb0054d4246ee220848f060e2043ffeb2cad2c379811b39d766fb34dc`, via PublicNode. [Evidência local](../docs/evidence/bootstrap-local.md) |
| Conta autorizada e faucet | A atribuição não identifica um signer autorizado e o ambiente não fornece configuração de Sepolia. Faucet e saldo de teste seguem sem verificação. |
| Deploy e manifesto | Bloqueados pela falta de signer autorizado e saldo de teste verificado. O teste Foundry de S00 observou `atomScale() == 1000000` localmente. |
| Smoke com endereço | Skipped. Depende do endereço do deploy confirmado. |
| Host Node com SQLite | Node 24.14.1 disponível localmente, com persistência SQLite local registrada em S00. Nenhum host externo ou volume autorizado foi identificado na atribuição ou na configuração disponível. [Evidência local](../docs/evidence/bootstrap-local.md) |

## Evidência pendente para A1

1. O proprietário confirma o signer de teste e disponibiliza acesso seguro fora do Git, além de autorizar o faucet aplicável. Verifique chain ID 11155111 e saldo de teste antes de enviar o deploy de `contracts/src/bootstrap/BootstrapProbe.sol:BootstrapProbe` a partir da base verificada.
2. Confirme o recibo de sucesso e o bytecode no bloco do recibo. Em caso de timeout após envio, reconcilie hash, nonce e estado antes de outro envio. Entregue a A1 rede, chain ID, número e hash do bloco do recibo, endereço do probe, hash confirmado da transação e commit fonte. Registre a origem do faucet sem dados da conta.
3. Configure `SEPOLIA_SMOKE_CONTRACT_ADDRESS` com o endereço confirmado e rode `npm run chain:smoke`. Registre o bloco e hash observados pelo smoke e o retorno `1000000` do `eth_call`. O bloco do smoke pode ser posterior ao bloco do recibo.
4. O proprietário identifica o host autorizado e disponibiliza acesso ao processo Node e ao volume. Configure `LAPLACE_SQLITE_PATH` sob o ponto de montagem persistente. Em banco descartável no mesmo volume, grave um valor sintético, reinicie ou recrie a instância mantendo o volume, releia o valor e registre a verificação. Observe também a resposta de `/api/health` do processo Node. Remova o banco descartável depois do ensaio.

G0 permanece aberto. O acompanhamento de Q10 segue em atribuição própria.

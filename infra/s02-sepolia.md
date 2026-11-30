# S02 · Sepolia e host Node

Base verificada na branch `test/reliability-core`: `75e40f0eb0f1d627dc1732954b38491f7fa7d0df`. A tag `lapllace-g1-coordination-base` resolve para o mesmo commit.

| Critério | Evidência e resultado |
|---|---|
| RPC Sepolia | O smoke de S00 leu chain ID 11155111 e bloco 12241130, hash `0xdbc9e4ccb0054d4246ee220848f060e2043ffeb2cad2c379811b39d766fb34dc`, via PublicNode. [Evidência local](../docs/evidence/bootstrap-local.md) |
| Conta autorizada e faucet | A atribuição não identifica um signer autorizado e o ambiente não fornece configuração de Sepolia. Faucet e saldo de teste seguem sem verificação. |
| Deploy e manifesto | Bloqueados pela falta de signer autorizado e saldo de teste verificado. O teste Foundry de S00 observou `atomScale() == 1000000` localmente. |
| Smoke com endereço | Skipped. Depende do endereço do deploy confirmado. |
| Host Node com SQLite | Node 24.14.1 e persistência SQLite local verificados. O ensaio abaixo confirmou leitura em um segundo processo. O host externo com volume autorizado segue pendente. |

## Ensaio local de deploy e persistência

No SHA `7d800248d5bfc5b2a82ad9567642d805d0bbbb30`, A1 implantou o `BootstrapProbe` em Anvil loopback, chain ID 31337, com a conta de teste local. O recibo no bloco 1 confirmou o contrato e `cast call` no bloco do recibo retornou `1000000` para `atomScale()`.

- Endereço local `0x5FbDB2315678afecb367f032d93F642f64180aa3`.
- Transação local `0x75fa9f0a20d0752fa05e4714100b3469dc82c4b677b39b9a9e1bd7af9b3274f0`.
- Hash do bloco local `0xd4e68a8db06ecb69d389991c78cbe80b70f34e709b5e139d863b6ad6a973da1f`.

Com o helper `openDatabase`, um processo Node gravou um valor sintético e encerrou. Outro processo abriu o mesmo arquivo descartável e confirmou o valor. O ensaio cobre Anvil e filesystem local. O deploy e a persistência no volume externo continuam pendentes.

## Evidência pendente para A1

1. O proprietário confirma o signer de teste e disponibiliza acesso seguro fora do Git, além de autorizar o faucet aplicável. Verifique chain ID 11155111 e saldo de teste antes de enviar o deploy de `contracts/src/bootstrap/BootstrapProbe.sol:BootstrapProbe` a partir da base verificada.
2. Confirme o recibo de sucesso e o bytecode no bloco do recibo. Em caso de timeout após envio, reconcilie hash, nonce e estado antes de outro envio. Entregue a A1 rede, chain ID, número e hash do bloco do recibo, endereço do probe, hash confirmado da transação e commit fonte. Registre a origem do faucet sem dados da conta.
3. Configure `SEPOLIA_SMOKE_CONTRACT_ADDRESS` com o endereço confirmado e rode `npm run chain:smoke`. Registre o bloco e hash observados pelo smoke e o retorno `1000000` do `eth_call`. O bloco do smoke pode ser posterior ao bloco do recibo.
4. O proprietário identifica o host autorizado e disponibiliza acesso ao processo Node e ao volume. Configure `LAPLACE_SQLITE_PATH` sob o ponto de montagem persistente. Em banco descartável no mesmo volume, grave um valor sintético, reinicie ou recrie a instância mantendo o volume, releia o valor e registre a verificação. Observe também a resposta de `/api/health` do processo Node. Remova o banco descartável depois do ensaio.

G0 permanece aberto. O acompanhamento de Q10 segue em atribuição própria.

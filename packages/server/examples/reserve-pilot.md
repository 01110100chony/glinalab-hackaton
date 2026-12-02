# Reserve Monitor · piloto local L10

O token de demonstração de A2 em `72292c1` é separado de EURf/USDf fixos. O monitor usa `backedPilotTokenAbi`, gerada no Foundry e integrada em `3583fa9`. Na composição server-only, `createViemReserveReader(client, codeHash)` usa o hash de runtime aprovado. Passe o endereço e a rede esperados ao monitor. Este corte disponibiliza funções server-only e teste em Anvil 31337. A API pública atual continua dedicada aos contratos v1 existentes.

## Leitura de uma única altura

`createReserveMonitor(...).snapshot()` usa `attestation()`, `totalSupply()`, `mintPaused()`, `custodian()` e `minter()` no mesmo `blockHash` com `requireCanonical`. O adaptador confere o runtime e o leitor confere o hash do bloco pela altura antes de devolver `origin: "eth_call"`, `chainId`, `target`, `snapshot` e a projeção. Erro, reorg ou divergência de contrato retornam indisponibilidade no consumidor. Não preencha lacunas com dados de `latest` de outra leitura.

- `attestation` vale `null` no estado inicial do contrato. Quando presente, `coverageAtoms`, `observedAt`, `validUntil` e `nonce` são strings decimais. `snapshot.blockTimestamp` fornece a hora da avaliação em segundos Unix.
- `headroomAtoms` é a diferença positiva entre lastro declarado e `totalSupplyAtoms`, com piso zero. `manualPause` vem do contrato. `automaticGuard` indica `MISSING`, `EXPIRED`, `INSUFFICIENT` ou `CLEAR`. Igualdade entre oferta e lastro significa cobertura suficiente e capacidade zero.
- `mintCapacityAtoms` é o teto global por lastro e pausa. A elegibilidade do destinatário, a concentração por grupo e o papel `minter` ainda são verificados pelo contrato. Apresente a declaração como lastro simulado.

## Comparar e publicar no piloto

`createLocalCustodianService(...).prepare(candidate)` compara o estado observado com a declaração proposta e entrega `expectedBlockHash`, sem escrita. O nonce segue `current + 1`, `observedAt` é positivo, monotônico e não futuro, e a validade deve superar a hora do snapshot. Um operador separado, vinculado à conta `custodian` em Anvil 31337, pode confirmar `publish(candidate, expectedBlockHash)`. O serviço revalida o snapshot e delega a submissão de `attest` ao operador injetado. `submitted` traz apenas um hash para acompanhamento. Aguarde o recibo e atualize o monitor em uma nova leitura canônica. Em resultado incerto, o operador deve reconciliar antes de outra tentativa.

A emissão pertence ao `minter` separado. Pausar emissão pertence ao administrador do Registry do piloto. Nenhuma dessas escritas está disponível no serviço de custódia ou nas rotas públicas. O próximo corte de A1 pode ligar o consumidor de leitura após publicar a ABI e aprovar o contrato HTTP do piloto.

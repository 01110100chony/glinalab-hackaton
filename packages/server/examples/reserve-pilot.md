# Reserve Monitor · piloto local L10

O token de demonstração de A2 em `72292c1` é separado de EURf/USDf fixos. O monitor usa `backedPilotTokenAbi`, gerada no Foundry e integrada em `3583fa9`. Na composição server-only, `createViemReserveReader(client, codeHash)` usa o hash de runtime aprovado.

## Contrato HTTP para A4

Use `GET /api/reserve-pilot` sem parâmetros ou sessão. HTTP 200 traz a projeção descrita abaixo, com `origin: "eth_call"`, `chainId`, `target`, `snapshot`, `custodian` e `minter`. A resposta inclui status e valores observados, inclusive quando ainda não há atestação ou a emissão está pausada. HTTP 400 devolve `{"code":"INVALID_INPUT"}` quando a URL tem parâmetros. HTTP 503 devolve `{"code":"SNAPSHOT_UNAVAILABLE"}` com configuração ausente, divergência ou erro de leitura. Todas as respostas usam `Cache-Control: no-store`. Em 503, apresente a indisponibilidade do piloto. Nenhuma ação de custódia ou emissão é exposta por essa rota.

O operador configura um único piloto no servidor com `LAPLACE_RESERVE_PILOT_CHAIN_ID` (`31337` local ou `11155111` Sepolia), `LAPLACE_RESERVE_PILOT_RPC_URL` em HTTPS, `LAPLACE_RESERVE_PILOT_ADDRESS`, `LAPLACE_RESERVE_PILOT_RUNTIME_HASH` (Keccak-256 do runtime completo), `LAPLACE_RESERVE_PILOT_CUSTODIAN` e `LAPLACE_RESERVE_PILOT_MINTER`. Os papéis e o token são endereços distintos. Testes locais podem injetar o transporte, inclusive Anvil em loopback. A configuração do host exige HTTPS também para `31337`. Sem configuração, a rota fica indisponível.

## Leitura de uma única altura

`createReserveMonitor(...).snapshot()` usa `attestation()`, `totalSupply()`, `mintPaused()`, `custodian()` e `minter()` no mesmo `blockHash` com `requireCanonical`. O adaptador confere o runtime e o leitor confere o hash do bloco pela altura antes de devolver `origin: "eth_call"`, `chainId`, `target`, `snapshot` e a projeção. Erro, reorg ou divergência de contrato retornam indisponibilidade no consumidor. Não preencha lacunas com dados de `latest` de outra leitura.

- `attestation` vale `null` no estado inicial do contrato. Quando presente, `coverageAtoms`, `observedAt`, `validUntil` e `nonce` são strings decimais. `snapshot.blockTimestamp` fornece a hora da avaliação em segundos Unix.
- `headroomAtoms` é a diferença positiva entre lastro declarado e `totalSupplyAtoms`, com piso zero. `manualPause` vem do contrato. `automaticGuard` indica `MISSING`, `EXPIRED`, `INSUFFICIENT` ou `CLEAR`. Igualdade entre oferta e lastro significa cobertura suficiente e capacidade zero.
- `mintCapacityAtoms` é o teto global por lastro e pausa. A elegibilidade do destinatário, a concentração por grupo e o papel `minter` ainda são verificados pelo contrato. Apresente a declaração como lastro simulado.

## Comparar e publicar no piloto

`createLocalCustodianService(...).prepare(candidate)` compara o estado observado com a declaração proposta e entrega `expectedBlockHash`, sem escrita. O nonce segue `current + 1`. `observedAt` deve ser estritamente maior que o anterior e não pode estar no futuro. A validade deve superar a hora do snapshot. Um operador separado, vinculado à conta `custodian` em Anvil 31337, pode confirmar `publish(candidate, expectedBlockHash)`. O serviço revalida o snapshot e delega a submissão de `attest` ao operador injetado. `submitted` traz apenas um hash para acompanhamento. Aguarde o recibo e atualize o monitor em uma nova leitura canônica. Em resultado incerto, o operador deve reconciliar antes de outra tentativa.

A emissão pertence ao `minter` separado. Pausar emissão pertence ao administrador do Registry do piloto. Nenhuma dessas escritas está disponível no serviço de custódia ou nas rotas públicas.

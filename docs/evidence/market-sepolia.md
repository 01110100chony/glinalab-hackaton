# C21 · Market confirmado na Sepolia

O proprietário assinou e enviou a criação no nonce 25. A1 executou somente `& '.local/coordination/market-owner.ps1' -Mode Check`. O operador conferiu o intento persistido, a transação EIP-1559, a inclusão canônica e o runtime conforme o artefato congelado. A leitura registrou 80 confirmações e nonces administrativo `latest` e `pending` iguais a 26. [Transação Sepolia](https://sepolia.etherscan.io/tx/0x97c7bfd4f9fa3213bf68121f4e169b476db2d02f0d06b50a338d2d5e5a09ef35)

| Campo | Valor |
| --- | --- |
| Rede e Market | Sepolia 11155111 · `0x75637e82DC059ffF67A3623fD74CE62fc92182a7` |
| Bloco | 12.247.420 · `0x8040e886545f4cb8b0a8f505ac1e0fe829af250ad466c53aa2bc734b8d502e27` |
| Keccak256 calldata | `0x6c98f49817a5d6735df4cb72b3d052a596fa61c74332050db4a003ccae309fa8` |
| Keccak256 runtime | `0x4bb2fe068c3d67564d13ebdbcfd2cffbebf40e9d334b993aa6dfe4da3cb77108` |
| Gas e preço efetivo | 27.225.583 gas · 100.000.009 wei/gas |
| Custo efetivo | 2.722.558.545.030.247 wei dentro do teto aprovado de 3.430.353.848.856.528 wei |

A1 calculou SHA-256 `681c635d21e6d78ca7791086c30be0ecda59b220d41cad0726f794993d1533bc` sobre o [manifesto G2](market-sepolia.manifest.json) em UTF-8 com LF. O parser de produção e `createLocalMarketAdapter(...).verify()` aprovaram manifesto, runtimes e vínculos dos cinco contratos, administradores, grupos dos três participantes, política ativa epoch 1, bloco canônico e seu sucessor. Leituras no bloco por hash confirmaram economia v1, início UTC 1795996800, fim 1798588800, spread 100 bps e penalidade antecipada 100 bps. O transporte de arquivo limitou uma chamada concorrente após HTTP 429 no primeiro ensaio. [Verificador do manifesto](../../packages/chain/src/market-local.ts)

As leituras da cabeça mostraram buyer com 296.976.000.000.000 wei e seller com saldo nativo zero, ambos com nonces 0. O manifesto identifica os papéis on-chain. Custódia do seller, funding, approvals e aceite de I20 seguem etapas separadas. O piloto partilha o remetente G1 com o comprador G2 e deve ser operado em fases exclusivas. [Autorizações operacionais](../operations/SEPOLIA-G1-G2-AUTHORIZATION.md)

## Manifesto operacional após o seed do seller

Vínculo e seed do seller dedicado foram reconciliados na Sepolia. O [manifesto do piloto](market-sepolia-pilot.manifest.json) preserva a identidade da instância, os contratos, os grupos e a política. Atualiza o seller para `0xB26Bb1511526631C5f36591495B567274661034b` e fixa o bloco canônico do seed 12.247.952. A1 passou os bytes UTF-8 com LF pelo parser de produção e executou `createLocalMarketAdapter(...).verify()` contra a Sepolia. O SHA-256 autenticado para `manifestSha256` é `d3214066df584a9cec77f926806f3aefd473d0b92f4c0ce0311276ea4cc4f7f6`. O manifesto anterior continua como evidência do bloco de implantação. Funding, capacidade de execução e aceite I20 seguem em etapas próprias. [Recibos e saldos](../operations/SEPOLIA-G1-G2-AUTHORIZATION.md#custódia-i20-e-próximo-lote)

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

## Rodada positiva I20 na Sepolia

Em 02/12, o runtime `1a94ade` no Railway emitiu um par privado de sessões na instância `g2-market-sepolia-pilot`. O digest comercial autorizado foi `0xeabfef6513cd19bf99d44ef81f40f052ead5aaba913bbc0ee6e3c54761291be3`, com teto de 643.504.802.960.752 wei. O carregamento inicial da interface do Mercado excedeu o tempo de espera antes de qualquer submissão. A1 reutilizou o mesmo par nos endpoints da aplicação em dois contextos Chromium. O preflight precedeu cada envio. A janela fechou às 02h44m34s BRT. O lease expirou durante a espera do quinto recibo, confirmado depois diretamente na rede, com bloco e sucessor canônicos. [Deploy Railway](https://railway.com/project/49a82319-688d-487b-82ca-acfe0bd0ceb5/service/5a2f5880-d91f-42da-8410-3cd6d7c26b7b?id=a6df848f-4a98-49ba-9bbd-c7ac2e8454a3)

| Ação | Bloco | Gas | Recibo Sepolia |
| --- | ---: | ---: | --- |
| Oferta #1 | 12.254.909 | 1.569.411 | [Oferta](https://sepolia.etherscan.io/tx/0xf1f2a142100888e901a258f9837b0078062e8c5417862f58971fc95799884d54) |
| Proposta #1 | 12.254.912 | 2.302.222 | [Proposta](https://sepolia.etherscan.io/tx/0x29bf4f1300b512395e78ef1c067999b5963ba8f821dd9d879618d0e136c5f4a1) |
| Approval EURf | 12.254.914 | 128.285 | [Approval EURf](https://sepolia.etherscan.io/tx/0x5f4cb7eed0012828e54156307b2ee89d083932aac4c61631b52ab3da9a6cea86) |
| Approval USDf | 12.254.916 | 128.285 | [Approval USDf](https://sepolia.etherscan.io/tx/0x0c61db4b9aaaeffb7ce73bd130fd5a354d110bbc813af2928105e5b58951b17e) |
| Aceite e liquidação | 12.254.919 | 762.015 | [Aceite](https://sepolia.etherscan.io/tx/0x6cef8bb258b5bc2abc05a594e9da82634cade56a6378ba6737023b36d04112de) |

O evento `TradeSettled` vinculou a oferta e a proposta aos termos `0x48200f7f78c861b5a7260a6daf64531eb31123625d54e0523d51b34ff5f52176`. Os três eventos `Transfer` e as leituras dos saldos no bloco pai e no bloco do aceite confirmaram 30 EURf do vendedor ao comprador, 31,6932 USDf do comprador ao vendedor e 0,6468 USDf do comprador à tesouraria. As cinco transações custaram 489.021.875.171.556 wei. A rodada reutilizou os fundings existentes.

A leitura por hash do bloco do aceite confirmou as duas allowances em zero. Com a janela fechada, o SQLite do volume de produção registrava as cinco ações como `MINED_SUCCESS`.

### Diagnóstico do navegador

O Railway registrou `GET /mercado` com 200 em 19 ms às 02h39m41s BRT, seguido pela única leitura inicial de `GET /api/offers`, com 503 em 359 ms. A interface aguardava o papel, que dependia de uma leitura bem-sucedida do livro, e encerrou a espera antes da primeira ação. Na mesma instância, os dois preflights seguintes responderam em 131 ms e 148 ms. O 503 ocorreu antes do polling. A origem interna do 503 segue sem confirmação. Em reprodução separada no Chromium, paginação longa também atrasou a exibição do papel, e a página 40 com cursor foi recusada como livro incompleto. [Deploy Railway](https://railway.com/project/49a82319-688d-487b-82ca-acfe0bd0ceb5/service/5a2f5880-d91f-42da-8410-3cd6d7c26b7b?id=a6df848f-4a98-49ba-9bbd-c7ac2e8454a3)

A rodada gastou parte do lease de cinco minutos na inicialização e na retomada. O aceite já havia sido enviado quando o lease expirou, com o último recibo ainda pendente na interface. O emissor privado passa a conceder cinco minutos adicionais para consulta do próprio recibo. A assinatura mantém o limite original. A interface oferece a consulta mesmo quando o livro já está fechado, e o recibo permanece escopado ao mesmo ator e instância. Esse recurso entra em novas emissões privadas.

### Ensaio visual local

O ensaio opt-in `LAPLACE_TEST_G2_VISUAL_NEXT=1` usa o standalone, Anvil local e dois contextos Chromium com papéis separados. Cada oferta, proposta, approval e aceite começou por um controle da interface. O aceite mostrou confirmação e o evento `TradeSettled` no histórico. O teste usa origem aprovada de fixture para simular o proxy HTTPS. Nenhuma transação Sepolia foi reenviada. [Ensaio G2](../../tests/unit/b11-g1-host-anvil.test.ts)

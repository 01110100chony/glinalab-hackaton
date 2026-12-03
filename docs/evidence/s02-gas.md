# S02 · Estimativas de gás antes do deploy

A2 estimou a partir de `fe32a05` com Foundry 1.10.1, Solc 0.8.39 e Anvil local configurado para Amsterdam. O dry-run cobriu 14 operações e manteve o nonce local em zero. Para o probe, prevalece `eth_estimateGas` em Sepolia, bloco `12241974` (`0x38a73be7524a5b7883a7ef42e956119cb0ef58a9ae0884c0b2ddb09b4c6d1088`). A1 confirmou o saldo de 0,2325 SepETH, chain ID 11155111 e leituras de preço sugerido de 10 wei/gás e base de 8 wei/gás.

| Operação | Estimativa em gás | Origem |
|---|---:|---|
| BootstrapProbe | 823.296 | Sepolia, somente leitura |
| EligibilityRegistry | 4.427.808 | Anvil, criação |
| PolicyRegistry | 5.031.723 | Anvil, criação |
| Nove chamadas de registro, configuração e vínculo dos grupos | 2.030.672 | Anvil, três grupos |
| RestrictedCurrency EURf | 11.404.394 | Anvil, três alocações |
| RestrictedCurrency USDf | 11.404.414 | Anvil, três alocações |
| **Total para um cenário e o probe** | **35.122.307** | Nunca enviado |

Aplicando margem de 25% por operação e arredondando para cima, a reserva é de 43.902.889 unidades de gás. Ao envelope observado de 18 wei/gás, ela equivale a 0,000000000790252002 SepETH. Um preço hipotético de 1 gwei levaria a mesma reserva a 0,043902889 SepETH. O probe sozinho tem limite de planejamento de 1.029.120 unidades com margem. As duas moedas tiveram cerca de 14,26 milhões com margem cada. Em produção de teste, verifique os limites da rede e do RPC, parâmetros, quantidade de alocações e preço imediatamente antes de cada envio.

O cenário usa três grupos, três alocações de cada moeda e supply fixa de 200 EURf/200 USDf. `MarketBook` é abstrato e `TransferRules` é embutido nos consumidores.

## Cenário com Market, approvals e liquidação

Na base `21b3abdddb6e767cda3e98b6541163812e024489`, A2 conferiu a igualdade dos bytecodes e dos 14 passos anteriores. O dry-run completo executou 20 operações em Anvil Amsterdam com Foundry 1.10.1, Solc 0.8.39, alvo Cancun e otimizador de 200 runs. A fixture liquidou 30 EURf por 32,34 USDf, com 31,6932 USDf para o vendedor e 0,6468 USDf para a tesouraria.

| Operação adicionada | Estimativa em gás | Limite com margem |
|---|---:|---:|
| Criar Market | 27.225.355 | 34.031.694 |
| Criar oferta | 1.667.486 | 2.084.358 |
| Aprovar EURf | 136.302 | 170.378 |
| Criar proposta | 2.445.943 | 3.057.429 |
| Aprovar USDf | 136.302 | 170.378 |
| Aceitar proposta | 747.093 | 933.867 |
| **Total dos 20 passos, com o probe** | **67.480.788** | **84.350.993** |

No bloco Sepolia `12242111` (`0x457781341028e80e7744883764a76100f72317c05df2d9f7a91dbd9686fef597`), A2 leu saldo de 0,2325 SepETH, preço sugerido de 10 wei/gás e base de 8 wei/gás. A 1 gwei hipotético, o orçamento com margem seria **0,084350993 SepETH**. Para N cenários, a projeção é `1.029.120 + N × 83.321.873` unidades de gás. Cada carteira de vendedor e comprador precisa de gás próprio. A fórmula exclui funding, retentativas, mudanças de seed e usos adicionais.

### Validação da criação do Market

- A2 e A1 reproduziram `out of gas` na 15ª chamada do `eth_simulateV1` do Anvil, com validação ativa. As 14 chamadas anteriores passaram. A1 repetiu a criação em bloco simulado separado, sem explicitar a flag `--enable-tx-gas-limit` e com 45 milhões no campo `gas` em ensaios distintos. A falha do simulador persistiu.
- A1 executou as 14 operações de preparação em uma instância descartável Anvil, chain ID **31337**, em loopback. O `eth_estimateGas` sobre o estado local retornou **27.225.355** para a criação do Market. A transação local produziu recibo de sucesso, consumiu **27.225.355** e deixou bytecode no endereço esperado. A investigação complementar de A2 determinou a causa da divergência na seção abaixo.
- O Market tem 20.105 bytes de initcode com argumentos e 17.376 bytes de runtime. A estimativa de criação da Sepolia continua obrigatória após deploy das dependências, com bytecode, argumentos, nonces, estado, preço e limites reais. Nenhuma transação foi enviada a Sepolia neste ensaio. O protocolo de metering multidimensional detalha os limites de execução e de estado. [EIP-8037](https://eips.ethereum.org/EIPS/eip-8037) · [EIP-7825](https://eips.ethereum.org/EIPS/eip-7825)

## Diagnóstico Glamsterdam e orçamento revisado

Sepolia ativou Glamsterdam em 06/10/2026 às 13:53:36 UTC, época 353024 e slot 11296768. A2 comparou a cadeia após a ativação com Forge/Anvil 1.10.1 (`7c15a1d`), Anvil configurado como Amsterdam, motor evm2 `35aa328` e Solc 0.8.39 compilando para Cancun com 200 runs. O alvo Cancun limita a geração de opcodes. O executor determina a cobrança. A inspeção confirmou os parâmetros de Amsterdam usados nos ensaios, com implementações distintas entre Anvil, Geth e Erigon. [Anúncio da Ethereum Foundation](https://blog.ethereum.org/2026/09/17/glamsterdam-testnet-announcement) · [EIP-7773](https://eips.ethereum.org/EIPS/eip-7773)

| EIP | Efeito na medição |
|---|---|
| 8007 | Índice das propostas de repricing. |
| 8037 e 7825 | A criação de conta, slots e código consome gás de estado. O teto de 16.777.216 aplica-se à dimensão de execução sob Amsterdam. O campo `gas` total tem teto de 4.294.967.295 e ambas as dimensões são limitadas pela capacidade do bloco. |
| 8038 | Aumenta o acesso frio a contas para 3.000, mantém 2.100 para slots frios e 100 para acessos quentes e cobra adicionais de primeira escrita. |
| 7954 | O código Geth consultado define 65.536 bytes de runtime e 131.072 de initcode para Amsterdam. O Market cabe inclusive nos limites anteriores de 24.576 e 49.152. |

[EIP-8007](https://eips.ethereum.org/EIPS/eip-8007) · [EIP-8037](https://eips.ethereum.org/EIPS/eip-8037) · [EIP-7825](https://eips.ethereum.org/EIPS/eip-7825) · [EIP-8038](https://eips.ethereum.org/EIPS/eip-8038) · [EIP-7954](https://eips.ethereum.org/EIPS/eip-7954) · [Parâmetros Geth 9dffe6e9](https://github.com/ethereum/go-ethereum/blob/9dffe6e9/params/protocol_params.go)

### Causa e confirmação

O `eth_simulateV1` do Anvil tem teto cumulativo de 50.000.000 unidades por requisição, compartilhado entre os blocos simulados. As 14 chamadas anteriores consumiram 34.952.178 pelo contador total do RPC. A chamada de criação recebeu apenas 15.047.822, abaixo do teto de execução, sem reservatório inicial de estado. O valor coincide com o gás do erro. Sobre o estado já semeado localmente, a criação isolada passou em `eth_estimateGas`, `eth_call` e `eth_simulateV1` com validação e limite original. O trace registrou seis consultas bem-sucedidas aos tokens. O depósito dos 17.376 bytes de código corresponderia, pelo modelo da EIP-8037 e CPSB 1.530, a 26.585.280 unidades de estado. Esse cálculo é uma parcela teórica. As respostas do RPC não expuseram a divisão por dimensão. [Backend Anvil 7c15a1d](https://github.com/foundry-rs/foundry/blob/7c15a1dd0ca75f2b4d6d7961ac55aacbe5cf6378/crates/anvil/src/eth/backend/mem/mod.rs)

| Bytecode do Market | Bytes | SHA-256 |
|---|---:|---|
| Criação sem argumentos | 19.753 | `418f4ba134d6f5d41fdc7a6d7703fe3a8812d909273d4a278be29cac5189c1db` |
| Argumentos ABI codificados | 352 | `9a6e2d575ad5d5ea868b3a54f97091af587f8f1327faf7f14807d39199eb332f` |
| Initcode completo | 20.105 | `fc2a7b52a6fcacfd198f69132a040b10e0b1e2368715690cbcf63825f53b711e` |
| Runtime inicializado | 17.376 | `9d6a23a53a9d3fc3babb84f3c8b019fbd4c2c8890ec1245f3dc5d663929a3deb` |

### Dois RPCs Sepolia e orçamento

PublicNode (Geth 1.17.9) e 1RPC (Erigon 3.8.2) retornaram **27.442.597** unidades e runtime inicializado idêntico para o mesmo payload, remetente, nonce, bloco e overrides de dependências sintéticas. O bloco foi o `12242111`, com o hash conferido antes e depois. O PublicNode sem overrides retornou `InvalidPair()`, coerente com os endereços vazios observados. O controle sem overrides no 1RPC recebeu HTTP 429. Para o `BootstrapProbe`, ambas as leituras `eth_call` retornaram o mesmo runtime de 393 bytes. A estimativa PublicNode retornou 823.296 e a de 1RPC ficou indisponível. A diferença de 217.242 unidades entre a criação local e a estimativa pública sintética não foi atribuída a um componente específico.

- O total esperado das 20 operações é de 67.310.659 unidades, usando medições quando disponíveis. A 10 wei por gás, equivale a 0,00000000067310659 SepETH. Nenhuma despesa em Sepolia foi observada.
- A1 aceita a projeção conservadora de A2 para orçamento, com margem de 25% por operação, maxFeePerGas de 18 wei (duas vezes a base de 8 mais tip de 2) e reserva adicional de 423.574 unidades para quatro saídas. O total de **85.046.120 unidades** tem teto de **0,00000000153083016 SepETH** a 18 wei ou **0,08504612 SepETH** a 1 gwei hipotético. Para N cenários, `1.029.120 + N × 84.017.000`. Vendedor e comprador precisam de gás nas próprias carteiras. Funding, nova provisão e operações adicionais estão fora desse orçamento.
- A incompatibilidade observada é da chamada em lote. As evidências não indicam alteração no Solidity. O Market continua sem broadcast até passar por estimativa isolada em Sepolia com os registries e tokens reais, bytecode, argumentos, nonce e taxas atualizados. Confirme a identidade dos contratos e os limites de execução e estado antes da assinatura manual. G1 usa probe, registries e tokens, sem Market.

## Preflights independentes de G1 em Sepolia

A1 atualizou o plano do `BootstrapProbe` pela RPC PublicNode. A estimativa continua em **823.296** unidades, nonce 0, teto 1.029.120, tarifa máxima de 18 wei por gás e teto de custo de 18.524.160 wei. O plano usa o artefato de `07f1074`, contrato sem argumentos, valor zero e assinatura manual do proprietário.

A1 também usou os artefatos de C10/C11 e o tuple da fixture `policy-v1.json` para estimar separadamente as criações abaixo. As duas chamadas tiveram bloco canônico fixado `12242205` (`0x617e57c4a8b73fcd973b28a0cc5cba154ad19858144c4b9d77c89bf7ea881f8a`), tarifa máxima de 18 wei por gás e prioridade de 2 wei. O administrador e o proponente do cenário estimado usam o endereço público autorizado. O saldo observado foi de 0,2325 SepETH.

| Contrato | Estimativa RPC | Limite com margem | Custo máximo em wei |
|---|---:|---:|---:|
| EligibilityRegistry | 4.464.117 | 5.580.147 | 100.442.646 |
| PolicyRegistry | 5.072.825 | 6.341.032 | 114.138.576 |

Os registros usam `eth_estimateGas` sobre criações independentes a partir do mesmo bloco e hash rechecado. Antes de assinar, reestime a transação específica com nonce e taxas atualizadas. O token depende dos registries implantados e vinculados aos grupos reais do cenário. O Market não faz parte desta validação de G1. Nenhuma transação em Sepolia foi assinada ou enviada por A1.

## E11 · Aceite G2 do lote 0712

Os cinco recibos de `g2-0712-publico-1` vieram de uma rodada pela interface Railway no SHA `efdceb2`. Cada ação confirmou sucesso em Sepolia. A taxa observada é o gás usado multiplicado pelo preço efetivo do recibo. [Aceite e deltas de saldo](preview-07-12.md#g2--mercado)

| Ação e recibo | Bloco | Gás usado | Limite assinado | Teto aprovado | Taxa em wei |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Oferta](https://sepolia.etherscan.io/tx/0x7acbc30a0e89b87fff1e9c5a658e00dce30672f5e54538c5ca0aa884d2875974) | 12.258.724 | 1.569.411 | 1.899.641 | 2.084.358 | 15.694.122.555.288 |
| [Proposta](https://sepolia.etherscan.io/tx/0x356e9602dae7a24e2fa2cbdeaeb2e97fb1f36f3d91a461db70a958e5f25860f2) | 12.258.726 | 2.302.222 | 2.785.994 | 3.057.429 | 23.022.238.417.776 |
| [Approval EURf](https://sepolia.etherscan.io/tx/0xb1876363a379d820960810a5e547cbc9ac8c04dbff13e70c7187427ac50f936e) | 12.258.729 | 128.273 | 155.238 | 170.378 | 1.282.731.026.184 |
| [Approval USDf](https://sepolia.etherscan.io/tx/0x7c29f4e0f4d260388c90bd14ff67b2e5b7f7554a0b1ba96914a62f71e0cdc00d) | 12.258.731 | 128.273 | 155.238 | 170.378 | 1.282.731.026.184 |
| [Aceite](https://sepolia.etherscan.io/tx/0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd) | 12.258.734 | 664.095 | 845.883 | 952.504 | 6.640.955.312.760 |
| **Total** | | **4.792.274** | | | **47.922.778.338.192** |

A tentativa original G1 de 30 EURf teve estimativa canônica de 119.844 unidades e segue `UNKNOWN`. Na instância pública distinta `g1-0712-publico-3`, o [recibo confirmado](https://sepolia.etherscan.io/tx/0xae36dd0c56fa02af17ae2c0c2ea435b6e334bf2679fed52a7e3b323b56ba0c0d) no bloco 12.259.730 mediu **118.790 gas** a **10.000.008 wei/gas**, com taxa de **1.187.900.950.320 wei**. O único evento de transferência registrou `30000000` atoms. [Saldos e diário G1](d09-closeout.md#g1--confirmação-e-reconciliação)

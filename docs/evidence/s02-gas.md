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
- A1 executou as 14 operações de preparação em uma instância descartável Anvil, chain ID **31337**, em loopback. O `eth_estimateGas` sobre o estado local retornou **27.225.355** para a criação do Market. A transação local produziu recibo de sucesso, consumiu **27.225.355** e deixou bytecode no endereço esperado. A divergência observada está na rota de simulação em lote desse ensaio. A causa interna do simulador permanece em aberto.
- O Market tem 20.105 bytes de initcode com argumentos e 17.376 bytes de runtime. A estimativa de criação da Sepolia continua obrigatória após deploy das dependências, com bytecode, argumentos, nonces, estado, preço e limites reais. Nenhuma transação foi enviada a Sepolia neste ensaio. O protocolo de metering multidimensional detalha os limites de execução e de estado. [EIP-8037](https://eips.ethereum.org/EIPS/eip-8037) · [EIP-7825](https://eips.ethereum.org/EIPS/eip-7825)

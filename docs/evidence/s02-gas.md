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

O cenário usa três grupos, três alocações de cada moeda e supply fixa de 200 EURf/200 USDf. `MarketBook` é abstrato e `TransferRules` é embutido nos consumidores. A estimativa do Market concreto, dos componentes futuros e de um pool completo depende do bytecode e dos argumentos finais. A2 reaplica a medição antes de cada deploy correspondente.

# G3 · MarketLens Sepolia em revisão

O operador tem dois modos de leitura. `preview` autentica o Market, reabre seu recibo, confere os runtimes e vínculos com EURf, USDf e os registries no snapshot e estima somente a criação do Lens. `check` confere um eventual recibo após autorização e envio externos. A implantação e a abertura de G3 dependem de decisões separadas de A1 e do proprietário.

## Candidato medido

| Campo | Resultado |
| --- | --- |
| Rede, snapshot | Sepolia 11155111, bloco 12248067, `0xfadfd0713a9de5a6c24ca503169560242dae69895323e423df7fa224c0307a24` |
| Remetente observado | `0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2`, nonce 27 no snapshot, latest e pending, saldo de 225.628.651.838.668.139 wei |
| Market no construtor | `0x75637e82DC059ffF67A3623fD74CE62fc92182a7`, argumento ABI `0x00000000000000000000000075637e82dc059fff67a3623fd74ce62fc92182a7` |
| Criação e initcode | 15.094 e 15.126 bytes. Keccak-256 do initcode `0xa93f6cb382b8ece287b90afc839f56bc168abca790c90aac2b7d93a6322044aa` |
| Runtime com o imutável | 14.844 bytes. Keccak-256 `0x9518aa3cf47af96480ccc5ae508442bfd9830cf296d68633d0c14cdce433bcae` |
| Estimativas isoladas | PublicNode e thirdweb deram 23.345.769 gas cada, com a mesma transação no mesmo bloco e nonce histórico |
| Execução simulada | 23.160.786 gas no PublicNode, `validation: true`, uma chamada, sem overrides, retorno igual ao runtime esperado |
| Teto referencial | 29.182.212 gas, com 25% de margem sobre o estimate arredondada para cima |
| Taxas e custo | Base atual e pendente 8 wei/gas. Prioridade 100.000.000, taxa máxima de 100.000.016 wei/gas, débito máximo 2.918.221.666.915.392 wei. Valor nativo zero, EIP-1559 e access list vazia |
| Nonce condicional | 31 se o último nonce administrativo de I20 for 30, com CREATE `0x63d6A2FfBEAfb19FA35627C9e53b11A5C270Cc7c` |

O nonce medido foi **27**, cujo CREATE é `0xF31AAB8101953E7640653b32e58B70D1E664c57f`. O operador não o reserva para G3. A projeção no nonce 31 depende de I20 consumir 27–30. Após os recibos administrativos que A1 aceitar, reconcilie intentos `UNKNOWN`, recalcule o nonce usando a sequência real e reexecute `preview` com snapshot e fees atuais. Se concorrer outra operação administrativa, use um novo envelope. A 1RPC não completou o preview integral nesta rodada. [Recibo e manifesto Market](../../docs/evidence/market-sepolia.md)

Na releitura PublicNode em `0xbae5bc` (`0x2084534559686d545e29734df092225eb2915cf71fc0f862ae9b0def6b7238bd`), o nonce administrativo observado foi **28**. O mesmo initcode e a mesma ABI passaram na simulação isolada, com estimate de **23.345.769 gas** e teto referencial de **29.182.212 gas**. A base confirmada de 18 e a pendente de 17 wei/gas resultaram em max fee **100.000.036 wei/gas** e teto **2.918.222.250.559.632 wei**. A prioridade continua 100.000.000. O envelope permanece `CONDITIONAL_AFTER_I20`, com nonce **31** e o CREATE acima condicionados ao fechamento administrativo.

## Reprodução local e por RPC

A compilação usada tem solc `0.8.39+commit.ce47f2c8`, Cancun e otimizador 200. O operador trava as duas partes de bytecode por Keccak, compara as 12 entradas da ABI Foundry com a ABI congelada de P11 e insere o endereço nas 18 posições do único imutável. O pacote sanitizado `market-lens-reviewed.json` preserva apenas a ABI e os blocos de bytecode necessários. Seu SHA-256 no handoff é `1d7446140fa145b8a7fb9ca3d73e5100cfaf2735db7335ade148891a69a18cc6`.

```powershell
forge build --root contracts --offline
$artifact = 'contracts/out/MarketLens.sol/MarketLens.json' # ou o artefato sanitizado revisado
node --experimental-test-module-mocks --test --test-isolation=none infra/s02/lens-preflight.test.mjs
forge test --root contracts --offline --match-contract '^(PolicyComparisonTest|PolicyChangeTest)$'
node infra/s02/lens-preflight.mjs preview $artifact $lastI20AdminNonce | Set-Content -LiteralPath $planFile -Encoding utf8NoBOM
```

Use `SEPOLIA_RPC_URL` e opcionalmente `SEPOLIA_ARCHIVE_RPC_URL` com leitura autorizada. Um bloco hex pode ser passado após `$lastI20AdminNonce` para conferir outro RPC no mesmo snapshot, enquanto os nonces observáveis continuarem iguais aos do bloco. Se um build local divergir, use os bytes congelados enviados a A1. O harness `tests/unit/b12-market-anvil.test.ts` usa `LAPLACE_ANVIL_ARTIFACT_ROOT` apontando para `contracts/out`. Em loopback, o ativo permitiu a liquidação e o candidato com carência maior bloqueou a primeira perna e exigiu novo consentimento. [Contrato P11](../../docs/interfaces-v1.md#projeção-local-de-comparação-p11)

## Criação isolada para o pool 0712

Em 02/12/2026, PublicNode reth v2.11.0-b9abbcc e thirdweb 1.0 retornaram o mesmo resultado no bloco Sepolia **12.259.442** (`0xbb1072`, `0x701d0885bde83504d21520112b686b50129c3369baec538f9054747deec61534`). O teste usou o Market `0x55b3813d874bcdffea0b32ec4aeac085fe1a5b00`, runtime Keccak `0xdebdaa5f1e6ac0dbac547e97664b41645aea1dd31fb40174dc5ed819dd806220`, e `from` `0x007fe4921772b7ed32aa28e8edea84f798bb2ec2`. Monte `data` com o `bytecode.object` do artefato `contracts/out/MarketLens.sol/MarketLens.json` e anexe o Market em 32 bytes de ABI. O initcode tem **15.126 bytes**, Keccak `0x510072cd22ffa672c5a5b7ba4f000f617fee30feca9881a438e6edded5247a7b`. O runtime esperado tem 14.844 bytes.

| Leitura no mesmo snapshot | Limite e resultado |
| --- | --- |
| `eth_estimateGas`, criação com `value=0`, max fee 100.000.000 e prioridade 10.000.000 wei/gas | 23.345.757 gas nos dois RPCs |
| O mesmo `eth_estimateGas` com `gas=0x1000000` | `-32000`, `contract creation code storage out of gas` |
| `eth_simulateV1` com `validation: true`, uma criação em um bloco simulado, sem overrides, `gas=0x1bd2b76` | Status simulado `0x1`, 23.160.774 gas e retorno de 14.844 bytes nos dois RPCs |

Glamsterdam ativou na Sepolia em outubro de 2026. EIP-8037 distingue o teto de execução de 16.777.216 unidades do orçamento total de execução mais estado. O teste anterior fixou o **total** em 16.777.216 e reproduziu falta de gás de depósito do código. A criação isolada passa na simulação com 29.174.646 unidades e o limite de preço acima, que correspondem a **2.917.464.600.000.000 wei** de teto referencial para um Lens. A medida é de simulação em dois clientes RPC, sem recibo minerado e sem envelope executável. [Ativação de Glamsterdam](https://blog.ethereum.org/en/2026/09/17/glamsterdam-testnet-announcement) · [EIP-8037](https://eips.ethereum.org/EIPS/eip-8037)

O deploy mínimo útil é um Lens vinculado ao Market da mesma sessão. A reserva da banca permanece intacta. Para preparar aprovação executável, fixe o Market escolhido, snapshot novo, signer administrativo local, nonce, bytes, preço, validade e teto, e confira o runtime após o recibo. A aplicação continuará no modo local enquanto esse vínculo faltar. A autorização do provisionamento 0712 se encerrou no nonce 328.

## Verificação para A3 após eventual implantação

Guarde o plano final recalculado no nonce real com status `REVIEW_ONLY` e o Keccak-256 de seus bytes UTF-8. A1 confere a autorização humana separada. Após um recibo, execute a checagem somente leitura:

```powershell
node infra/s02/lens-preflight.mjs check $artifact $planFile $planDigest $lensTxHash
```

O verificador exige status de sucesso, duas confirmações canônicas, tipo EIP-1559, remetente, nonce, initcode, valor, limites e preço efetivo compatíveis. Confere o runtime integral e `market()` tanto no bloco do recibo quanto na cabeça canônica, além das dependências. A saída `VERIFIED_DEPLOYMENT` entrega `lens.address`, `lens.codeHash`, `market`, `chainId` e recibo para a revisão de configuração por A1 e A3. Use esses campos no binding autenticado de P11, que confere `getCode` e `market()` no hash canônico da consulta. O endereço previsto só serve à revisão do envelope até existir esse recibo. A verificação do Lens não publica uma oferta, proposta, comparação on-chain ou aprovação de G3.

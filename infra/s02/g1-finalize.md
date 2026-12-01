# S02 · Criações, funding e verificação do seed G1

O A1 é o operador autorizado deste ciclo. Cada etapa exige autorização aplicável e novo preflight no RPC aprovado. Preserve os oito intentos da [fase de vínculos](g1-link-wallets.md), pois o passo 20 reconcilia os oito recibos, transações, eventos e getters antes de estimar. O passo 21 exige o recibo comprovado de EURf e o 22 o de USDf. Toda estimativa é individual e pinada no estado canônico, com os nonces pendente e confirmado iguais ao nonce da etapa. [Evidência e limites](../../docs/evidence/s02-g1.md#proposta-consolidada-de-vínculos-tokens-e-funding)

| Passo | Operação | Nonce | Limite de gás proposto | Value em wei | Teto em wei |
| ---: | --- | ---: | ---: | ---: | ---: |
| 20 | EURf | 22 | 15.547.074 | 0 | 1.554.707.648.753.184 |
| 21 | USDf | 23 | 15.245.058 | 0 | 1.524.506.043.920.928 |
| 22 | Funding de `sender` | 24 | 259.239 | 296.976.000.000.000 | 322.899.904.147.824 |

Taxa máxima de 100.000.016 wei/gas e prioridade de 100.000.000 wei/gas. O teto remanescente aprovado é **3.402.113.596.821.936 wei**. Os novos limites partem das estimativas Sepolia de 12.437.659 e 12.196.046 gas. Preserve os limites Anvil no snapshot histórico e os hashes aprovados de bytecode e calldata. Para cada criação, a estimativa individual acrescida de 25%, arredondada para cima, deve caber no limite autorizado. Se ultrapassar, interrompa para nova revisão. O funding tem referência Sepolia de 207.391 gas e exige o mesmo envelope, saldo inicial zero e destinatário sem código. [Reestimativa após os vínculos](../../docs/evidence/s02-g1.md#reestimativa-da-finalização-após-os-vínculos)

## Artefato e entradas

Use o plano `g1-sepolia-seed-plan.json`, o `g1-after-config-review.json` na pasta `.local/coordination` do A1 e a cópia congelada do `RestrictedCurrency.json` usada para o initcode revisado. O Keccak-256 da criação sem argumentos precisa ser `0xb7b6df09f12d3817795cb24038f92046331745a449b5477e8822d4e9d0b7953c`. A cópia do ensaio `s02-market-21b3abd/contracts/out/RestrictedCurrency.sol/RestrictedCurrency.json` conferiu byte a byte. O build corrente tem metadados diferentes e foi recusado. Entregue a cópia aprovada ao A1 via arquivo local verificado.

O helper reencoda os dois initcodes a partir do artefato e das alocações. Confere bytes, hash, endereço CREATE e oferta de um bilhão de atoms (1.000 unidades) por token. EURf aloca oito carteiras, USDf aloca seis e as duas auxiliares comprovam saldo USDf zero. Cada preflight confere os oito vínculos e seis grupos vigentes. O recibo de criação exige endereço previsto, runtime completo com os quatro imutáveis preenchidos, ambos os registries, símbolo, ativo, seis decimais, oferta fixa, oito saldos e seis agregados. [Distribuição aprovada](../../docs/evidence/s02-g1.md#ordem-e-parâmetros-do-cenário)

## Uso local no A1

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$helper = './infra/s02/g1-finalize.mjs'
$plan = './.local/coordination/g1-sepolia-seed-plan.json'
$reviewPath = './.local/coordination/g1-after-config-review.json'
$artifact = Read-Host 'Caminho do RestrictedCurrency.json congelado'
$links = Join-Path $env:LOCALAPPDATA 'LapLlace/s02-g1-link-intents'
$intents = Join-Path $env:LOCALAPPDATA 'LapLlace/s02-g1-finalize-intents'
New-Item -ItemType Directory -Force -Path $intents | Out-Null
$step = 20
$reviewJson = node $helper preflight $plan $step $intents $links $artifact $reviewPath
if ($LASTEXITCODE -ne 0) { throw 'Preflight falhou.' }
$review = $reviewJson | ConvertFrom-Json
if ($review.status -cne 'READY_FOR_REVIEW' -or $review.order -ne $step) { throw 'Preflight divergente.' }
```

Após autorização e revisão do passo, use os mesmos parâmetros EIP-1559 e a gravação exclusiva de assinatura do [procedimento de registros](g1-register-groups.md#operação-manual-pelo-proprietário). Para token, use `--value 0 --create $tx.data` no lugar do destino e calldata. Para funding, use `--value $tx.value $tx.to`, com calldata vazio. Em todos os passos, conserve `step-N.json` no mesmo diretório da finalização. `UNKNOWN` permite somente reconciliação.

```powershell
node $helper submit $plan $step $intents $signedPath $links $artifact $reviewPath
node $helper check $plan $step $intents $links $artifact $reviewPath
```

O `check` do passo 22 exige um único log nativo EIP-7708 do endereço de sistema, vinculado ao recibo e com remetente, destinatário e valor exatos. Também compara o saldo zero no bloco pai com o crédito exato no bloco do recibo. Se o bloco incluir outra movimentação da carteira que altere essa prova, o helper exige revisão. Após confirmar a inclusão canônica e um bloco posterior, reconcilia também os oito vínculos e os dois tokens. O JSON inclui `seedEvidence` com chain ID, digest, bloco/hash, prova dos registries e política, endereços, recibos e runtime dos tokens, saldos e agregados. Use como entrada de conferência para o manifesto do A1 antes de disponibilizar a carteira de demonstração. A publicação e autenticação do manifesto seguem o gate G1.

## C21 · Checklist para preflight isolado do Market no G2

1. Fixe o artefato aprovado de C21, suas dependências, ABI, criação, calldata e runtime imutável esperado. A evidência anterior mede 19.753 bytes de criação sem argumentos, 352 bytes de argumentos e 17.376 bytes de runtime. Trate os hashes dos argumentos e runtime do ensaio como específicos das dependências sintéticas.
2. Obtenha os recibos e bytecodes canônicos dos dois tokens, confira escala e bindings dos registries, política ativa e endereço de tesouraria com grupo, jurisdição e elegibilidade válidos para a demonstração. O construtor recebe `(base, quote, treasury, (id, rateMicros, observedAt), (version, cycleStartsAt, cycleDurationSeconds, spreadBps, earlyPenaltyBps))`. Separe os papéis de comprador, vendedor e tesouraria e revise as janelas da referência e do ciclo.
3. Obtenha chain ID, bloco e hash canônicos, nonces `latest` e `pending`, saldo e taxas reais do operador. Prepare calldata com os argumentos reais de G2, endereço CREATE derivado do nonce corrente e custo máximo para autorização própria. A sequência projetada de G1 termina em 24 e não reserva o próximo nonce para o Market.
4. Reestime o deploy isolado com dependências reais e sem overrides. Confira os limites de código, initcode, execução e gás de estado sob Amsterdam. O caso Anvil isolado consumiu 27.225.355 gas e os dois RPCs com overrides sintéticos estimaram 27.442.597. O teto cumulativo conhecido de `eth_simulateV1` torna a chamada em lote inadequada para essa prova.
5. A1 registra preflight, limites, taxa, custo e runtime esperado antes de aprovar qualquer operação do Market. Os approvals e a prova de liquidação e rollback pertencem ao gate G2. [Diagnóstico, diferenças e limites](../../docs/evidence/s02-gas.md#validação-da-criação-do-market)

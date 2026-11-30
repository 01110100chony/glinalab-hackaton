# S02 · Seis registros de grupo na Sepolia

Use o plano de A1 em `.local/coordination/g1-sepolia-seed-plan.json` e os artefatos Foundry de EligibilityRegistry e PolicyRegistry já validados. O helper fixa o digest completo `0xe6632e4395aa270e96ac6f4bf5634183c3ac6355a6ff6ab53d741ff0d3bf190a`, as criações verificadas, a cadeia 11155111 e o administrador e destino da evidência. [Evidência dos registries e do plano](../../docs/evidence/s02-g1.md#plano-do-seed-na-sepolia)

| Passo | Grupo | Nonce | Gas máximo |
| ---: | --- | ---: | ---: |
| 1 | `sender` | 3 | 442.110 |
| 2 | `approved` | 4 | 442.110 |
| 3 | `not-approved` | 5 | 442.110 |
| 4 | `blocked-jurisdiction` | 6 | 442.110 |
| 5 | `concentration-target` | 7 | 442.080 |
| 6 | `reserve` | 8 | 442.110 |

Cada chamada é `registerGroup`, tipo EIP-1559, value zero, access list vazia, max fee de 100.000.016 wei/gas e prioridade de 100.000.000 wei/gas. O teto dos seis envelopes é **265.263.042.442.080 wei**. As estimativas isoladas anteriores foram 353.688 para cinco chamadas e 353.664 para `concentration-target`, todas no mesmo snapshot e com nonce 3. Cada preflight reestima somente o passo selecionado com o nonce e estado correntes.

## Preflight para revisão do A1

Execute em PowerShell na raiz da worktree com o plano. Use o RPC HTTPS já aprovado em `SEPOLIA_RPC_URL` e um único diretório local persistente com acesso restrito para todos os intentos. O primeiro passo exige as duas criações canônicas, seus envelopes, código e papéis. Em cada preflight o helper confere chain ID, nonces `latest` e `pending`, runtime, administrador, política v1 na época 1, grupo vazio, saldo, base fee e estimativa no mesmo snapshot. Se a ponta mudar, faça novo preflight. Base fee mais prioridade precisa caber na max fee.

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$helper = './infra/s02/g1-register-groups.mjs'
$plan = './.local/coordination/g1-sepolia-seed-plan.json'
$intents = Join-Path $env:LOCALAPPDATA 'LapLlace/s02-g1-register-intents'
New-Item -ItemType Directory -Force -Path $intents | Out-Null
$step = 1
$reviewJson = node $helper preflight $plan $step $intents
if ($LASTEXITCODE -ne 0) { throw 'Preflight falhou. Encaminhe ao A1.' }
$review = $reviewJson | ConvertFrom-Json
if ($review.status -cne 'READY_FOR_REVIEW' -or $review.order -ne $step) { throw 'Preflight divergente.' }
$review | ConvertTo-Json -Depth 8
```

## Operação manual pelo proprietário

`READY_FOR_REVIEW` registra o preflight técnico. Antes de assinar, obtenha autorização humana explícita para o passo e confira digest, calldata e envelope. O exemplo usa o alias existente do Cast e mantém a assinatura em arquivo separado, sob controle do proprietário.

```powershell
$tx = $review.envelope
$signedPath = Join-Path $intents ("signed-step-{0}.hex" -f $step)
if (Test-Path -LiteralPath $signedPath) { throw 'Assinatura local já existe.' }
$raw = cast mktx --rpc-url $env:SEPOLIA_RPC_URL --chain $tx.chainId --from $tx.from --account laplace-sepolia --nonce $tx.nonce --gas-limit $tx.gas --gas-price $tx.maxFeePerGas --priority-gas-price $tx.maxPriorityFeePerGas --value 0 $tx.to $tx.data
if ($LASTEXITCODE -ne 0 -or $raw -notmatch '^0x02[0-9a-fA-F]+$') { throw 'Cast não retornou um envelope EIP-1559.' }
$file = [IO.File]::Open($signedPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
try {
  $rawBytes = [Text.Encoding]::ASCII.GetBytes($raw)
  $file.Write($rawBytes, 0, $rawBytes.Length)
  $file.Flush($true)
} finally {
  $file.Dispose()
  Remove-Variable raw, rawBytes -ErrorAction SilentlyContinue
}
```

Após autorização e assinatura, o proprietário pode executar `submit`. O helper valida localmente envelope e signer, repete preflight e grava um intento exclusivo com o hash previsto, sem a assinatura. Sincroniza o arquivo e reconfere rede e nonces antes da única chamada de envio.

```powershell
node $helper submit $plan $step $intents $signedPath
node $helper check $plan $step $intents
```

Em timeout, divergência de hash ou falha após a criação do intento, preserve o arquivo e use somente `check`. O intento permanece `UNKNOWN` no disco, inclusive quando o RPC responde `SUBMITTED`. A exclusividade vale para o diretório escolhido. O `check` exige o bloco de inclusão e pelo menos um posterior, canonicidade, evento `GroupConfigured` e getters de epoch 1 e dos dois marcos no bloco do recibo. O passo seguinte reconfere a prova pelo intento anterior. Avance um passo por vez após `CONFIRMED`. Configure, vincule e prepare os tokens em etapas próprias.

A cobertura deste helper usa transporte simulado.

```powershell
node --experimental-test-module-mocks --test --test-isolation=none infra/s02/g1-register-groups.test.mjs
npx --no-install eslint --max-warnings 0 infra/s02/g1-register-groups*.mjs
git diff --check
```

# S02 · Operação das cinco configurações G1

A proposta dos passos 7–11 usa o plano de A1 com digest `0xe6632e4395aa270e96ac6f4bf5634183c3ac6355a6ff6ab53d741ff0d3bf190a`. Os limites abaixo vêm da leitura no bloco 12242724, com as cinco estimativas independentes usando nonce corrente 9. O proprietário autorizou esta fase e A1 conferiu os cinco recibos na Sepolia. [Autorizações e recibos](../../docs/evidence/s02-g1.md#cinco-configurações-confirmadas)

| Passo | Grupo | Nonce previsto | Gas estimado | Limite |
| ---: | --- | ---: | ---: | ---: |
| 7 | `sender` | 9 | 32.554 | 40.693 |
| 8 | `approved` | 10 | 32.554 | 40.693 |
| 9 | `not-approved` | 11 | 32.679 | 40.849 |
| 10 | `blocked-jurisdiction` | 12 | 32.554 | 40.693 |
| 11 | `concentration-target` | 13 | 32.530 | 40.663 |

O envelope fixa Sepolia 11155111, o administrador, o EligibilityRegistry, EIP-1559, value zero e access list vazia. A max fee é 100.000.016 wei/gas, a prioridade é 100.000.000 wei/gas e o teto das cinco chamadas é **20.359.103.257.456 wei**.

## Preflight para revisão do A1

Use o RPC HTTPS aprovado em `SEPOLIA_RPC_URL`, o plano na worktree A1, as ABIs Foundry verificadas e um único diretório local persistente e restrito para toda a fase. Conserve os intentos e evidências dos registros no diretório anterior. O passo 7 reconcilia o recibo canônico de `register:reserve` com o hash, o bloco e o envelope fixados na evidência. Os passos 8–11 exigem o intento e o recibo canônico do passo anterior nesta fase. O helper confere chain ID, nonces, código, papéis, política v1 ativa, grupo em epoch 1 com seus dois marcos, estimativa exata, saldo e taxas da ponta e do bloco pendente. [Argumentos e efeitos](g1-configure-review.md)

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$helper = './infra/s02/g1-configure-groups.mjs'
$plan = './.local/coordination/g1-sepolia-seed-plan.json'
$intents = Join-Path $env:LOCALAPPDATA 'LapLlace/s02-g1-configure-intents'
New-Item -ItemType Directory -Force -Path $intents | Out-Null
$step = 7
$reviewJson = node $helper preflight $plan $step $intents
if ($LASTEXITCODE -ne 0) { throw 'Preflight falhou. Encaminhe ao A1.' }
$review = $reviewJson | ConvertFrom-Json
if ($review.status -cne 'READY_FOR_REVIEW' -or $review.order -ne $step) { throw 'Preflight divergente.' }
$review | ConvertTo-Json -Depth 8
```

## Assinatura, transmissão e reconciliação

Após obter autorização explícita para esta fase e revisar o envelope do passo, o proprietário pode usar o mesmo bloco PowerShell de assinatura manual via Cast da fase anterior com o `$review`, `$step` e `$intents` acima. Verifique a validade contra a janela da demonstração. O passo usa o caminho exclusivo `signed-step-N.hex` no diretório desta fase. [Assinatura manual](g1-register-groups.md#operação-manual-pelo-proprietário)

O operador autorizado usa os comandos abaixo individualmente. `submit` verifica envelope e signer localmente, reexecuta o preflight, grava e sincroniza `step-N.json` em modo exclusivo e reconfere rede e nonces antes da única tentativa de envio. Depois, reconcilie pelo hash previsto.

```powershell
node $helper submit $plan $step $intents $signedPath
node $helper check $plan $step $intents
```

Em timeout ou outra ambiguidade, preserve o intento e use somente `check` no mesmo diretório. Avance apenas após `CONFIRMED`, que exige o bloco de inclusão e pelo menos um posterior, canonicidade, envelope, evento `GroupConfigured` do grupo e os efeitos nos getters no bloco do recibo. O epoch final deve ser 2 com a configuração prevista e `baseAt` preservado nas duas moedas. Vínculos e tokens seguem em fases próprias.

# S02 · Oito vínculos G1

Os passos 12–19 exigem autorização específica. Use o plano de A1 com digest `0xe6632e4395aa270e96ac6f4bf5634183c3ac6355a6ff6ab53d741ff0d3bf190a`. O passo 12 reconcilia a configuração de concentração no nonce 13 e verifica os cinco grupos configurados no epoch 2 e a reserva no epoch 1, com os dois marcos intactos. Cada vínculo verifica grupo e carteira vazia no snapshot. Os passos seguintes exigem recibo canônico do vínculo anterior. [Evidência G1](../../docs/evidence/s02-g1.md#proposta-consolidada-de-vínculos-tokens-e-funding)

| Passos | Nonces | Estimativa de referência | Limite |
| --- | --- | ---: | ---: |
| 12–16 e 19 | 14–18 e 21 | 243.874 gas cada | 304.843 gas cada |
| 17 e 18, concentração | 19 e 20 | 243.850 gas cada | 304.813 gas cada |

Sepolia 11155111, EIP-1559, value zero, access list vazia, taxa máxima 100.000.016 wei/gas, prioridade 100.000.000 e teto da fase **243.868.439.018.944 wei**. O preflight exige a estimativa revisada, além do limite. Qualquer divergência interrompe o passo para revisão do A1.

```powershell
$helper = './infra/s02/g1-link-wallets.mjs'
$plan = './.local/coordination/g1-sepolia-seed-plan.json'
$intents = Join-Path $env:LOCALAPPDATA 'LapLlace/s02-g1-link-intents'
New-Item -ItemType Directory -Force -Path $intents | Out-Null
$step = 12
$reviewJson = node $helper preflight $plan $step $intents
if ($LASTEXITCODE -ne 0) { throw 'Preflight falhou.' }
$review = $reviewJson | ConvertFrom-Json
if ($review.status -cne 'READY_FOR_REVIEW' -or $review.order -ne $step) { throw 'Preflight divergente.' }
```

Após autorização, o operador A1 usa a assinatura manual via Cast documentada nos registros com essas variáveis. `submit` verifica a assinatura, reestima e sincroniza o intento exclusivo antes de uma tentativa de envio. Use o mesmo diretório para todos os passos e preserve-o para as criações. Em `UNKNOWN`, execute apenas `check`. Avance em `CONFIRMED`, com inclusão canônica e um bloco posterior, evento `WalletLinked`, grupo correto, carteira não suspensa e epoch 1 em `walletState`, incluindo o estado e marcos do grupo. [Assinatura e reconciliação](g1-register-groups.md#operação-manual-pelo-proprietário)

```powershell
node $helper submit $plan $step $intents $signedPath
node $helper check $plan $step $intents
```

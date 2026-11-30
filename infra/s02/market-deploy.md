# S02 · Operador manual do candidato Market

Use este procedimento apenas depois de A1 revisar o commit, repetir o preview em RPC e arquivo autorizados e obter autorização explícita do proprietário para a criação. O operador é singular e usa um diretório persistente exclusivo para o nonce 25 em todas as etapas. Proteja esse diretório no host. O processo de revisão deste procedimento usa apenas `preview`; os testes de envio usam RPC simulado e bytes sintéticos.

## Candidato congelado

| Campo | Valor |
| --- | --- |
| Rede, remetente e valor | Sepolia 11155111, `0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2`, zero, criação tipo 2 sem access list |
| Nonce e endereço CREATE | 25, `0x75637e82DC059ffF67A3623fD74CE62fc92182a7` |
| Snapshot da estimativa original | `12246007` · `0x03e80797931090b7868908ddccdc0c1f377ecd6f631005aacee729e55d885fb3` |
| Estimativa e limite | 27.442.826 gas · 34.303.533 gas (`ceil(estimativa × 1,25)`) |
| Base observada, prioridade e max fee | 8 · 100.000.000 · 100.000.016 wei/gas |
| Débito máximo | 3.430.353.848.856.528 wei |
| Initcode completo | 20.105 bytes, Keccak-256 `0x6c98f49817a5d6735df4cb72b3d052a596fa61c74332050db4a003ccae309fa8` |
| Runtime com imutáveis | 17.376 bytes, Keccak-256 `0x4bb2fe068c3d67564d13ebdbcfd2cffbebf40e9d334b993aa6dfe4da3cb77108` |

O helper verifica os bytes dos três JSONs públicos revisados, o artefato C21, os bindings e o calldata recomposto. A âncora G1 é o bloco 12245993. Os argumentos são EURf e USDf do manifesto, tesouraria `0x1E4Ebc09bEEF3138B3EdFc14DD8FA291ab7d8c71`, referência revisada a 1.100.000 micros em `1795996800`, economia v1 a partir do mesmo segundo por 2.592.000 s, spread e penalidade de 100 bps cada. A1 mantém os JSONs originais em seu diretório de coordenação. Use os arquivos originais, incluindo whitespace, e o [Market.json congelado](market-preflight.md).

## Quatro etapas separadas

```powershell
$inputs = @($g1Manifest, $candidateReview, $candidateArgs, $frozenMarketArtifact)
$p = node infra/s02/market-deploy.mjs preview $persistentIntentDir @inputs | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $p.status -ne 'READY_FOR_REVIEW') { throw 'Preview Market falhou' }
```

Configure `SEPOLIA_RPC_URL` e, se necessário, `SEPOLIA_ARCHIVE_RPC_URL` no shell autorizado. O preview reabre as âncoras, os recibos e os runtimes dos tokens, verifica dependências e política ativa, tesouraria no mesmo grupo aprovado, ciclo vigente, saldo, nonces e taxas. Reexecuta `eth_estimateGas` e `eth_call` isolados. A margem do novo estimate precisa caber no limite fixo. Se a leitura pública der erro de arquivo ou rate limit, use o par RPC/arquivo aprovado e repita o preview antes de autorizar.

Depois da aprovação, o proprietário assina localmente o digest EIP-1559 de 32 bytes produzido pelo preview. O digest vem da serialização do envelope congelado. Passar apenas o digest ao Cast evita o limite de tamanho da linha de comando do Windows com 20.105 bytes de initcode. Defina `$approvedAccount` para a conta já aprovada e mantenha a saída em arquivo privado no mesmo diretório:

```powershell
$signatureFile = Join-Path $persistentIntentDir 'market-sepolia-nonce-25.sig'
$signedFile = Join-Path $persistentIntentDir 'market-sepolia-nonce-25.raw'
if ((Test-Path -LiteralPath $signatureFile) -or (Test-Path -LiteralPath $signedFile)) { throw 'Assinatura já existe' }
$signature = cast wallet sign --account $approvedAccount --no-hash $p.signingHash
if ($LASTEXITCODE -ne 0 -or $signature -notmatch '^0x[0-9a-f]{130}$') { throw 'Assinatura local falhou' }
Set-Content -LiteralPath $signatureFile -Value $signature -Encoding ascii
Remove-Variable signature
node infra/s02/market-deploy.mjs assemble $persistentIntentDir @inputs $signatureFile
if ($LASTEXITCODE -ne 0) { throw 'Assinatura fora do envelope congelado' }
```

`assemble` é offline, recupera o remetente do envelope assinado e cria o arquivo `.raw` de forma exclusiva. O operador autoriza uma tentativa usando esse arquivo. `submit` verifica novamente o remetente e todos os campos, repete o preview, grava o hash antecipado com criação exclusiva e sincronização, e verifica chain ID e nonces antes da transmissão única. Preserve o diretório e a evidência em `UNKNOWN`, em timeout ou após perda de resposta. Use `check` para acompanhar o mesmo hash, inclusive se o nonce tiver sido consumido.

```powershell
node infra/s02/market-deploy.mjs submit $persistentIntentDir @inputs $signedFile
node infra/s02/market-deploy.mjs check $persistentIntentDir @inputs
```

`check` confere o envelope devolvido pelo RPC, recibo canônico após duas confirmações, gás e taxa efetiva, endereço CREATE e runtime integral no bloco do recibo. Uma reversão só é reconciliada com código vazio no endereço esperado. Divergência interrompe a operação para revisão de A1. As ações de G2 dependem também da provisão dos atores. [Evidência e provisão dos atores](i10-negative.md)

```powershell
$env:MARKET_PREFLIGHT_TEST_ARTIFACT = $frozenMarketArtifact
node --experimental-test-module-mocks --test --test-isolation=none infra/s02/market-preflight.test.mjs infra/s02/market-deploy.test.mjs
```

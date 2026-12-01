# I10 · Reconciliação da negativa por recibo

Use depois de uma autorização independente e da inclusão do `EURf.transfer(not-approved, 30000000)` fora da UI. Preserve a exclusão da carteira `sender` entre I10 e G2. Antes do envio autorizado, drene o runtime, preserve o lease até reconciliar os intentos abertos e mantenha uma única operação da carteira em curso. Refaça a [simulação I10](i10-negative.md) com o nonce efetivo após os recibos que a precedem. O verificador recebe apenas arquivos públicos e o hash da transação. O resultado mantém `i10BrowserStatus: NOT_ADJUDICATED`. A prova de navegador segue o gate I10.

## Entradas revisadas

1. JSON intacto emitido por `i10-negative.mjs` a partir do manifesto G1, com `REVIEW_ONLY`, o nonce da operação, a decisão de política e o revert ABI da simulação validada. Preserve os bytes do arquivo.
2. JSON do envelope abaixo e seu SHA-256 recebido do responsável pela revisão. O envelope referencia os bytes da prévia via `previewSha256`. Quantidades usam strings decimais. O limite é 87.717 gas, com prioridade de 100.000.000 wei/gas. O teto de taxa deve ser exatamente o que foi autorizado entre as duas referências documentadas de 100.000.016 ou 1.000.000.000 wei/gas. As referências não constituem autorização.
3. Hash público, após envio pelo operador autorizado, e RPC Sepolia `11155111`. As leituras históricas exigem EIP-1898. Use `SEPOLIA_ARCHIVE_RPC_URL` para um RPC de arquivo autorizado se necessário.

Exemplo de preparação do JSON para revisão em PowerShell 7. Reaproveite `$previewPath` do preflight, `$reviewPath` como caminho local e `$reviewMaxFee` com a taxa escolhida para revisão.

```powershell
$preview = Get-Content -LiteralPath $previewPath -Raw | ConvertFrom-Json
$envelope = [ordered]@{
  schemaVersion = 1
  previewSha256 = (Get-FileHash -LiteralPath $previewPath -Algorithm SHA256).Hash.ToLowerInvariant()
  chainId = $preview.chainId
  from = $preview.sender
  to = $preview.token
  data = $preview.negative.calldata
  nonce = $preview.nonce
  type = 'eip1559'
  value = '0'
  accessList = @()
  gas = '87717'
  maxFeePerGas = [string]$reviewMaxFee
  maxPriorityFeePerGas = '100000000'
}
$envelope | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $reviewPath -Encoding utf8
Get-FileHash -LiteralPath $reviewPath -Algorithm SHA256
```

Depois da futura autorização e com duas confirmações, use o digest conhecido de revisão e o hash público do intento reconciliado.

```powershell
node infra/s02/i10-negative-receipt.mjs $reviewPath $reviewedSha256 $previewPath $txHash
```

`CONFIRMED_REVERT` exige transação e recibo compatíveis com o envelope, posição no bloco canônico, `status=0`, logs vazios, débito nativo do sender exatamente igual à taxa paga e um único incremento de nonce da carteira entre os blocos. Os saldos EURf dos participantes e os allowances EURf/USDf do sender para o Market são comparados entre o bloco pai e o bloco de inclusão. Alterações concorrentes que causem divergência exigem reconciliação em vez de aprovar a evidência. A igualdade é uma comparação entre estados de bloco.

O motivo aparece em `causeEvidence`. A simulação revisada retornou `TransferRestricted` para a máscara `2`, e as consultas de prévia no snapshot original, no pai e no bloco do recibo devem reproduzir a decisão com o runtime esperado. O recibo comprova o revert. A atribuição à regra vem da simulação e das prévias históricas, que não são um trace da execução minerada. Recibo ausente, reorg ou divergência interrompem a leitura. Preserve o intento e reconcilie pelo mesmo hash.

## Testes locais

```powershell
node --test --test-isolation=none infra/s02/i10-negative.test.mjs infra/s02/i10-negative-receipt.test.mjs
```

As fixtures modelam prévia, bloco pai, inclusão e confirmação adicional. Exercitam autorização por digest, gas e taxas, nonce, reorg, saldos, débito nativo, ausência de logs e divergência de política. O transporte em memória usa identificadores do piloto e transações sintéticas.

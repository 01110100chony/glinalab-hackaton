[CmdletBinding(SupportsShouldProcess)]
param()
$ErrorActionPreference = 'Stop'
$plan = Get-Content -Raw (Join-Path $PSScriptRoot 'preview-07-12.json') | ConvertFrom-Json
$lanes = $plan.cenarios.recomendado.porTipo
$slots = foreach ($lane in $lanes.PSObject.Properties) {
    foreach ($i in 1..$lane.Value) { "0712-$($lane.Name)-$i" }
}
if ($slots.Count -ne 6) { throw 'Capacidade diferente do lote aprovado.' }
$g1 = @($slots | ForEach-Object { "g1-$_" })
$g2 = @($slots | ForEach-Object { "g2-$_" })
$privateDir = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.foundry/keystores'
$operator = Join-Path $PSScriptRoot '../../infra/s02/prepare-instance-signers.ps1'
$inventory = @(& $operator -PrivateDirectory $privateDir -InstanceId ($g1 + $g2) -WithMarket $g2 -WhatIf:$WhatIfPreference)
if ($WhatIfPreference) { return }
if ($inventory.Count -ne 18 -or @($inventory | ForEach-Object { $_.address } | Sort-Object -Unique).Count -ne 18) {
    throw 'Inventario incompleto ou enderecos repetidos.'
}
$inventoryPath = Join-Path (Split-Path $privateDir) 'lapllace-0712-inventario-publico.json'
$inventory | ConvertTo-Json | Set-Content -LiteralPath $inventoryPath -Encoding utf8
Write-Host "Inventário público salvo em $inventoryPath"
Write-Host 'INVENTARIO_0712_PRONTO'

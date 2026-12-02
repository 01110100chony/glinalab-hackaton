[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)][string[]] $InstanceId,
    [Parameter(Mandatory)][string] $PrivateDirectory,
    [string[]] $WithMarket = @()
)

$ErrorActionPreference = 'Stop'
$parent = (Resolve-Path -LiteralPath $PrivateDirectory).Path
if (-not (Test-Path -PathType Container -LiteralPath $parent)) { throw 'Diretório privado inexistente.' }
if (($InstanceId | Sort-Object -Unique).Count -ne $InstanceId.Count) { throw 'ID de instância repetido.' }
foreach ($id in $InstanceId) {
    if ($id -cnotmatch '^[a-z0-9][a-z0-9-]{0,63}$') { throw 'ID de instância inválido.' }
}
foreach ($id in $WithMarket) {
    if ($id -cnotin $InstanceId) { throw 'Instância de mercado ausente da lista.' }
}
# Never write a keystore in a Git worktree, including other repositories.
& git -C $parent rev-parse --is-inside-work-tree 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { throw 'Escolha um diretório privado fora de Git.' }
$cast = (Get-Command cast -CommandType Application -TotalCount 1 -ErrorAction Stop).Source
if ($env:CAST_PASSWORD) { throw 'Remova CAST_PASSWORD para usar o prompt interativo do keystore.' }
foreach ($id in $InstanceId) {
    $roles = @('sender')
    if ($id -cin $WithMarket) { $roles += 'approved' }
    $rows = foreach ($role in $roles) {
        $name = "lapllace-$id-$role"
        $path = Join-Path $parent $name
        if (-not (Test-Path -LiteralPath $path)) {
            if (-not $PSCmdlet.ShouldProcess($name, 'Gerar EOA em keystore criptografado local')) { continue }
            Write-Host "Nova carteira $name. Em 'Enter secret', escolha a senha desta carteira."
            & $cast wallet new --eoa $parent $name | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "Foundry interrompeu a preparação de $name." }
        }
        $file = Get-Item -LiteralPath $path
        if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Keystore irregular.' }
        $meta = Get-Content -Raw -LiteralPath $path | ConvertFrom-Json
        if ($meta.version -ne 3 -or !$meta.crypto.ciphertext -or
            $meta.id -notmatch '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$') {
            throw "Keystore incompatível: $name."
        }
        $address = [string]$meta.address
        if (!$meta.PSObject.Properties['address']) {
            if ($WhatIfPreference) { continue }
            for ($attempt = 1; $attempt -le 3; $attempt++) {
                Write-Host "Carteira $name. Em 'Enter keystore password', digite a senha escolhida para esta carteira ($attempt/3)."
                $derived = & $cast wallet address --keystore $path
                if ($LASTEXITCODE -eq 0 -and "$derived".Trim() -match '^0x[a-f0-9]{40}$') { break }
                if ($attempt -eq 3) { throw "Foundry não confirmou o endereço de $name. O arquivo foi preservado." }
            }
            $address = "$derived".Trim().Substring(2)
        }
        if ($address -notmatch '^[a-f0-9]{40}$') { throw "Endereço inválido em $name." }
        [pscustomobject]@{ instanceId=$id; role=$role; address="0x$($address.ToLowerInvariant())"; keyRef="key:$($meta.id.ToLowerInvariant())" }
    }
    $rows
}

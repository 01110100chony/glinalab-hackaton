# Sepolia · Próximas autorizações de G1 e G2

Chain ID 11155111. A criação do Market já está confirmada. Cada fase abaixo tem seu próprio escopo de autorização. As referências de planejamento serão substituídas por envelopes revisados com calldata, nonce e limites individuais após o preflight. Assine manualmente as operações sensíveis pelo keystore autorizado. Confira o recibo canônico, bytecode ou estado resultante antes da etapa dependente. Se houver tentativa indeterminada, reconcilie a existente. Divergências de parâmetros, custos, atores ou snapshots interrompem a operação.

| Decisão | Escopo e dependências | Gas e teto financeiro | Operação manual e risco |
| --- | --- | --- | --- |
| 1 · Railway e signers | Um deploy do standalone Linux elegível em Railway production, uma réplica, SQLite existente em `/data`, verificações por manifesto e RPC canônico. Para G1, somente signer dedicado `0x9C0b…4864`. Para G2, comprador `0x9C0b…4864` e vendedor `0xDD56…30fc` somente após prova de custódia. | Sem gas de configuração. Aprovar o uso dos créditos já previstos. Cada instância fica limitada pelo funding, quota, valores e gas aprovados em seu envelope. Proposta I10 com um lease de 300.000 ms e uma ação de até 30.000.000 atoms. | Provisione segredos no runtime, com arquivos privados, identidade de volume, origem HTTPS e RPC apto. Deixe IA desabilitada. Valide health, SQLite após reinício, scheduler e bootstrap fail-closed. O piloto usa a mesma carteira de comprador G2 e remetente G1. Use fases mutuamente exclusivas, drene leases e reconcilie pendências antes de trocar. |
| 2 · Funding e approvals G2 | Funding de 596.445.395.431.248 wei ao seller e 505.845.204.693.296 wei ao buyer no snapshot de referência, após prova de custódia e saldo. Approvals exatos por rodada de 30.000.000 EURf atoms do seller e 32.340.000 USDf atoms do buyer ao Market. Tesouraria passiva sem signer próprio. | Funding com 259.239 gas por operação. Aprovações com até 170.378 gas cada. Max fee de 100.000.016 wei/gas e prioridade de 100.000.000. As reservas de uso incluem approvals uma vez e preservam a reserva I10. Atualize valores e nonces caso I10 já tenha ocorrido. | Confirme endereços, parâmetros, nonce e recibos individuais antes de avançar. Se o seller for destino passivo, resolva a custódia ou replaneje o ator antes de autorizar funding. [Tabela por passo](../../infra/s02/market-i20.md#envelope-candidato) |
| 3 · I10 permitido e revert | Duas operações de 30.000.000 EURf atoms a partir de `0x9C0b98B39c731717041f87EDdFC43bd1ebCE4864`. Permitida para `0xDD569136a924783E48558DE87D64e6E68a4730fc`; negativa fora da UI para `0x15DBeed8cc4197da6EbfEE834C7dFf0897FD1D62`. Nonces esperados 0 e 1, com reconfirmação após o primeiro recibo. | Permitida 148.488 gas a até 1 gwei, prioridade 0,1 gwei, teto 148.488.000.000.000 wei. Revert 87.717 gas a 100.000.016 wei/gas, prioridade 100.000.000, teto 8.771.701.403.472 wei. Total proposto **0,000157259701403472 SepETH**, abaixo do saldo 0,000296976. | Operador aprova um envio pelo percurso I10 com signer dedicado. Depois drene a capacidade e obtenha exclusão para a assinatura manual da negativa. Verifique a política e a simulação no nonce seguinte, `status=0`, zero logs e saldos preservados. UI sempre bloqueia a tentativa negada. |
| 4 · I20 | Rodada de 14 passos incluindo funding, oferta integral de 30 EURf, proposta de 1.078.000 micros USDf/EURf, aceite, segundo cenário, suspensão, revert e restauração da tesouraria. IDs e termsHash dependem dos recibos reais. A simulação Sepolia mediu 664.095 gas no aceite e 161.886 no revert. | Teto total de 13.138.545 gas a 100.000.016 wei/gas, ou 0,001313854710216720 SepETH só de gas. Teto de débito administrativo **0,001174138411620192 SepETH**, incluindo crédito aos atores e gastos administrativos. Parte do gas sai dos créditos já incluídos nesse débito. Limpeza posterior fica fora. | O proprietário aprova o digest atualizado e assina cada passo pelo ator correspondente. A5 comprova as três pernas e reversão. A autorização da suspensão exige reserva para restauração, uma janela exclusiva e validação prévia do modo de recuperação. [Procedimento manual](../../infra/s02/market-i20.md#operação-manual-por-etapa) |
| 5 · Capacidade adicional | Selecione perfis e atores disjuntos. Prepare offline os artefatos auditados, endereços, seed, nonces e catálogos indisponíveis. Promova perfis após confirmar os recibos e o manifesto. | Referências para comparação abaixo. Antes da aprovação, reestime as operações e reserve custos de uso e uma folga explícita. | O proprietário confirma signers e assina o lote por fase. Em cada passo, siga o preflight e confira o recibo. Use Lazy Lease Allocation e quotas. Um lease concedido consome a vaga mesmo quando abandonado. |

## Evidências e limites de I10

No bloco Sepolia 12.247.519, hash `0xcaeb0d5bcefe5bd9fa5cb70025b7c31723a6f0ff68f7ec69bc7898633f8f4b1d`, uma simulação validada por operação mediu 118.790 gas para a transferência permitida e 70.173 para a negativa. A política e o saldo de funding conferiram. Os tetos acima arredondam 25% de margem para cima. O teto anterior de 148.488 gas continua aplicável ao resultado reproduzido. O orçamento intermediário de 149.805 gas correspondia a outra estimativa de 119.844 gas. Se o preflight exceder o limite autorizado, revise o envelope. A negativa simulada tem `TransferRestricted(3, 2, 1795929600, 210000000)`. [Operador somente leitura](../../infra/s02/i10-negative.md) · [Matriz de aceite](../../infra/q10-matriz-i10-i20.md)

## Próxima intervenção · custódia I20

**Checkpoint de 01/12.** A verificação recusou a conta administrativa para o endereço do seller. S02 confirma que `approved` e `approved-aux` foram derivados como destinatários passivos. Os desafios para o par anterior e o envelope de 14 passos ficam arquivados como referência. O próximo passo é criar um EOA dedicado em keystore criptografado e fornecer somente seu endereço público. A1 emitirá os novos desafios depois de receber o endereço. [Origem do seed](../evidence/s02-g1.md#plano-do-seed-na-sepolia)

Simulação Sepolia com seller sintético e `validation: true`, bloco 12.247.658, hash `0x9e74ff5536b706fccbf7e830d1ffe651ecf1637438a5ed11843dcba4e1a20d14`. `linkWallet` no grupo aprovado de jurisdição B passou com 240.796 gas. O envio permissionado de 60 EURf do buyer passou com 216.698 gas, e o I10 positivo de 30 EURf pelo mesmo buyer, após o seed, passou com 118.790 gas. As duas primeiras operações têm referência com margem de 25% de 300.995 e 270.873 gas. São novos passos, sujeitos a preflight com endereço real, recibos e autorização. O Market implantado permanece como alvo. A2 prepara o plano revisado e resolve a contingência de restauração da tesouraria antes do I20.

### Procedimento para um par de desafios vigente

Quando A1 emitir o novo par, use `.local/coordination/i20-custody-challenges.json` no workspace do proprietário. Os desafios vinculam a finalidade I20, repositório, Sepolia 11155111, Market, papel, endereço, nonce de uso único e expiração. Assine somente o texto em claro pela CLI com o prefixo Ethereum padrão. Isso prova controle sem transação, gas ou allowance. Use o keystore de cada endereço do manifesto. Confirme o resultado localmente e deixe as duas assinaturas no workspace ignorado. Em caso de expiração ou falta de custódia, informe qual papel falhou para revisar a operação.

```powershell
$source = '.local/coordination/i20-custody-challenges.json'
$proofFile = '.local/coordination/i20-custody-proofs.json'
if (Test-Path -LiteralPath $proofFile) { throw 'Já existe prova local. Preserve-a para revisão.' }
$challenges = Get-Content -LiteralPath $source -Raw | ConvertFrom-Json -DateKind String
$proofs = @(foreach ($challenge in $challenges) {
    if ([DateTimeOffset]::UtcNow -ge [DateTimeOffset]::Parse($challenge.expiresUtc)) {
        throw 'Desafio expirado. Solicite outro a A1.'
    }
    $account = Read-Host "Keystore Foundry do papel $($challenge.role) para $($challenge.address)"
    if ([string]::IsNullOrWhiteSpace($account)) { throw 'Conta ausente.' }
    $signed = cast wallet sign --account $account $challenge.message
    if ($LASTEXITCODE -ne 0 -or $signed -notmatch '^0x[0-9a-f]{130}$') { throw 'Assinatura falhou.' }
    cast wallet verify --address $challenge.address $challenge.message $signed | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'O keystore não corresponde ao papel.' }
    [pscustomobject]@{role=$challenge.role; address=$challenge.address; signature=$signed}
})
ConvertTo-Json -InputObject $proofs | Set-Content -LiteralPath $proofFile -Encoding utf8NoBOM
Remove-Variable signed,proofs
```

Após a prova, A1 verifica os dois endereços e nonces atuais e prepara uma revisão de um único digest. O plano simulado de referência em 12.247.546 foi revalidado offline com digest `0x4ca6ecf2c7c7c6045a2ecd5567325e770c4d54bcb4752d13b11f1ac66a8baa32`. A prova de custódia e esse digest de referência deixam todas as operações financeiras aguardando aprovação.

## Incremento de capacidade

O piloto implantado tem uma instância compartilhada entre os cenários G1/G2. A disponibilidade pública confirmada é zero. Explore sem lease. Use o piloto para I20 controlado depois dos checkpoints G1 e de custódia. Reserve uma instância de transferência própria para cada perfil antes de liberar o público. Use o Anvil no desenvolvimento e QA enquanto o seed adicional é preparado. Mantenha as instâncias públicas e a janela da banca disjuntas no catálogo e no SQLite.

| Novas instâncias | Distribuição | Operações manuais de preparo | Gas de preparo (inclui taxas de funding) | Teto referencial com créditos de uso |
| --- | --- | ---: | ---: | ---: |
| 3 transferências, 0 Market | 1 QA, 1 ensaio e 1 banca | 72 | 144.802.365 | 0,015379068816837840 SepETH |
| 4 transferências, 0 Market | Os três perfis acima e 1 pública | 96 | 193.069.820 | 0,020505425089117120 SepETH |
| 5 transferências, 0 Market | Os três perfis e 2 públicas | 120 | 241.337.275 | 0,025631781361396400 SepETH |
| 4 transferências, das quais 1 com Market | Os mesmos quatro perfis, com uma instância de mercado independente | 98 | 227.632.592 | 0,030378112842497472 SepETH |

Cada transferência tem dois registries, 19 passos de seed, dois tokens e um funding. Equipar uma instância com Market adiciona uma criação, um funding de vendedor e **0,009872687753380352 SepETH** de reserva referencial com créditos de uso. A projeção usa 100.000.016 wei/gas de preparo e 1 gwei para os créditos de uso dos novos cenários. Os dois approvals e ações do marketplace ocorrem depois do preparo. Nenhuma ampliação está autorizada por esta projeção. [Receita de provisionamento](../../infra/s02/pool-planner.md#referência-para-3-5-e-10-instâncias-novas)

# I20 · Seller dedicado e restauração de contingência

O plano v2 usa o Market Sepolia `0x75637e82DC059ffF67A3623fD74CE62fc92182a7`, cuja criação no bloco `12247420` e runtime foram conferidos. USDf, EURf, registries, política v1 e tesouraria continuam os mesmos. `approved` e `approved-aux` são destinatários passivos. O novo seller público informado é `0xB26Bb1511526631C5f36591495B567274661034b`. A1 deve confirmar a custódia via desafio distinto com domínio, chain ID, Market, endereço, papel, nonce e expiração. A prova é verificada fora da cadeia e a chave fica com seu custodiante. Drene leases e reconcilie I10 antes de reservar o buyer e mantenha a exclusão até reconciliar I20 e limpar seus approvals.

## Migração mínima e reserva I10

A leitura PublicNode em `12247713` (`0x3627e27dce1ddf4849c84560b48e707afb96363cf6a4687ae60c8322ab562bec`) encontrou o novo seller sem vínculo, código, saldo, allowance ou nonce. O grupo B `0x38d157de73397790bdcd687b419b94428bf77ee71b2f2b716abfb67caa3df97f` está aprovado, epoch 2, válido até `1798608000`, com base maturada e 150 EURf agregados. O buyer tinha 150 EURf e 296.976.000.000.000 wei. O seed de 60 deixa 90 EURf no buyer e 210 no grupo B. O envio permitido de 30 EURf do I10 ainda cabe e eleva o grupo a 240 de 250. A reserva nativa de **158.576.701.403.472 wei** inclui o permitido com 149.805 gas a 1 gwei e o teto da negativa do I10.

| Passo | Ator e nonce no snapshot | Destino e efeito | Gas observado | Limite e custo máximo |
| --- | --- | --- | ---: | ---: |
| `link-seller` | admin 26 | Registry · `linkWallet(seller, grupoB)` | 240.796 na simulação A1; 243.874 no estimate isolado | 304.843 · 30.484.304.877.488 wei |
| `seed-seller` | buyer 0 | EURf · `transfer(seller, 60000000)` | 216.698 na simulação A1 | 275.000 · 27.500.004.400.000 wei |
| Controle I10 | buyer atual após seed | EURf · aprovado passivo, 30 EURf | 118.790 na simulação A1 | Reserva I10 acima, em autorização própria |

A simulação de A1 em `12247683` usou validação ativa. O seed ainda precisa de estimativa própria depois do recibo canônico do link. A margem mínima da simulação é 270.873 gas; o envelope propõe 275.000 e o preview exige 25% sobre o estimate real. A taxa dos dois passos é 100.000.016 wei/gas com prioridade de 100.000.000. O plano não requer top-up do buyer antes do seed no snapshot. Se o saldo baixar abaixo da reserva I10 mais o teto do seed, recalcule o déficit. Um eventual `top-up-buyer-seed` tem teto referencial de 259.239 gas, nonce administrativo seguinte e só pode ser executado com link confirmado, custódia e autorização. Se a igualdade de nonces, taxas ou margem divergir, replaneje e revise o digest.

```powershell
node infra/s02/market-i20.mjs plan $seller | Set-Content -LiteralPath $migrationFile -Encoding utf8NoBOM
# Depois dos dois recibos canônicos, gere outro envelope v2.
node infra/s02/market-i20.mjs plan $seller $linkHash $seedHash | Set-Content -LiteralPath $roundFile -Encoding utf8NoBOM
```

O envelope da rodada fixa o seller e os dois recibos, incluindo hash, bloco, nonce e limite. Exige confirmações, evento `WalletLinked`, `Transfer`, saldo do seller de 60 EURf e deltas de saldo e grupo. O operador reabre a prova antes da primeira etapa da rodada. A1 pode produzir as evidências atualizadas após os recibos. O manifesto anterior continua registrando o seed original.

## Rodada, tetos e operação por recibo

O funding do seller vem depois da custódia, vínculo e seed e reserva **596.445.395.431.248 wei**. O buyer fica com no mínimo **269.475.995.600.000 wei** após o seed no teto; para completar a reserva de uso e I10, o top-up projetado é de até **534.662.209.093.296 wei**. Recalcule com o recibo real. O débito administrativo máximo projetado da rodada é **1.202.955.416.020.192 wei**, incluindo os valores transferidos, gastos de funding, suspensão e restauração. A migração de dois passos tem teto de **57.984.309.277.488 wei** somando ambos os atores. Os nonces projetados para a rodada sem top-up da migração são admin 27–30, seller 0–5 e buyer 1–4. Use o arquivo v2 pós-seed para os nonces, limites e argumentos finais.

Tetos de referência por operação herdados da rodada simulada: funding 259.239; oferta 2.084.358; proposta 3.057.429; approval 170.378; aceite positivo 933.867; suspensão e restauração 100.000 cada; aceite negativo 521.114. Os approvals são exatos, 30.000.000 átomos EURf e 32.340.000 átomos USDf. IDs e `termsHash` vêm dos eventos e getters canônicos. Reestime com o novo seller e o estado de cada passo. O resultado legado de simulação da rodada antecede a troca de seller.

Use o mesmo diretório persistente privado por toda a operação. A1 confere o digest dos bytes e a autorização explícita da fase antes de preview, assinatura e envio. O operador usa Sepolia, EIP-1559, valor e destinatário congelados e exclusão pelo remetente/nonce.

```powershell
$reviewedDigest = node --input-type=module -e "import {readFileSync} from 'node:fs'; import {keccak256} from 'viem'; console.log(keccak256(readFileSync(process.argv[1])))" $planFile
$p = node infra/s02/market-i20.mjs preview $intentDir $planFile $reviewedDigest $stepId | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $p.status -ne 'READY_FOR_REVIEW') { throw 'Preview recusado' }
```

Somente o proprietário autorizado assina `$p.signingHash` com a conta de `step.from`, usando `cast wallet sign --account $approvedAccount --no-hash $p.signingHash` e guardando a saída em arquivo privado. Use `assemble` com o arquivo de assinatura, `submit` com o arquivo `$stepId.raw` e `check` com o mesmo diretório. Preserve o intento e consulte pelo hash em `UNKNOWN`. Avance apenas com `CONFIRMED`. Para o aceite negativo, causa, recibo, zero logs e invariância dos saldos, allowances e estados são provas distintas. Limpeza de oferta e approvals residuais exige revisão separada antes de liberar os atores.

## Contingência administrativa da tesouraria

Antes de suspender, reserve **100.000 gas / 10.000.001.600.000 wei** para restaurar e obtenha concordância prévia sobre a contingência. A autorização específica só é materializada depois do recibo canônico da suspensão. Registre os quatro fatos de exclusão operacional. O operador verifica o nonce e o estado visível, enquanto A1 confirma que os signers e o runtime foram realmente parados e que qualquer assinatura guardada pertence apenas ao aceite exato da rodada.

Campos do documento de restauração, separado do plano da rodada:

| Campo | Valor |
| --- | --- |
| `schemaVersion`, `purpose` | `"1"`, `"I20_TREASURY_RESTORE"` |
| `roundDigest` | Digest da rodada v2 |
| `suspensionHash`, `suspensionBlockHash`, `suspendedEpoch` | Hash do intento/recibo e seu bloco, epoch decimal da tesouraria suspensa |
| `negativeHash` | Hash do aceite se existir assinatura ou intento; `null` apenas sem ambos |
| `fence` | `adminExclusive`, `buyerExclusive`, `sellerQuiesced`, `onlyReviewedAcceptMayBeOutstanding` iguais a `true`, atestados pela operação |

```powershell
node infra/s02/market-i20.mjs preview $intentDir $roundFile $roundDigest restore-treasury --recover $restoreFile $restoreDigest
# Repita o argumento --recover com os mesmos arquivos e digest em assemble, submit e check.
```

A contingência reabre o intento e o recibo canônico da suspensão e exige o mesmo grupo e epoch suspenso. O administrador usa o único envelope Registry `setWalletSuspended(treasury,false)`, com o nonce reservado. Ao montar ou enviar, o operador grava um fence durável no diretório e bloqueia novas tentativas de aceite negativo pela ferramenta. A checagem do aceite continua disponível. A autorização da contingência e o intento do aceite são preservados separadamente.

- `UNKNOWN` com intento conhecido e nonces iguais pode prosseguir se a proposta canônica vincular a tesouraria ao epoch anterior. O aumento de epoch na suspensão e de novo na restauração mantém a assinatura antiga sem poder liquidar. Se for incluída mais tarde, ainda pode consumir nonce e gas.
- Pendente visível precisa coincidir com o envelope negativo e o nonce conhecido. Um recibo divergente só é registrado como observado depois de duas confirmações e verificação canônica. A restauração não julga esse recibo nem corrige uma liquidação que eventualmente ocorreu.
- Transação assinada sem intento e invisível no RPC, pendência sem hash conhecido, reorg da suspensão, epoch inesperado, nonce administrativo em conflito, taxa além do teto ou exclusão operacional incerta exigem pausa. A1 reconcilia os signers, os recibos e a cadeia e revisa nova autorização quando aplicável. Preserve os arquivos existentes.

O recibo de restauração tem saída `TREASURY_RESTORED` e `rehearsalStatus: NOT_ADJUDICATED`. Ele exige evento e transição do epoch suspenso ao próximo epoch ativo. Só a verificação independente do aceite decide o I20.

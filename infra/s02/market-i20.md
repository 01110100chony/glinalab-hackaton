# I20 · Seller dedicado e restauração de contingência

O plano v2 usa o Market Sepolia `0x75637e82DC059ffF67A3623fD74CE62fc92182a7`, cuja criação no bloco `12247420` e runtime foram conferidos. USDf, EURf, registries, política v1 e tesouraria continuam os mesmos. `approved` e `approved-aux` são destinatários passivos. O novo seller público informado é `0xB26Bb1511526631C5f36591495B567274661034b`. A1 deve confirmar a custódia via desafio distinto com domínio, chain ID, Market, endereço, papel, nonce e expiração. A prova é verificada fora da cadeia e a chave fica com seu custodiante. Drene leases e reconcilie I10 antes de reservar o buyer e mantenha a exclusão até reconciliar I20 e limpar seus approvals.

## Migração mínima e reserva I10

A leitura PublicNode em `12247713` (`0x3627e27dce1ddf4849c84560b48e707afb96363cf6a4687ae60c8322ab562bec`) encontrou o novo seller sem vínculo, código, saldo, allowance ou nonce. O grupo B `0x38d157de73397790bdcd687b419b94428bf77ee71b2f2b716abfb67caa3df97f` está aprovado, epoch 2, válido até `1798608000`, com base maturada e 150 EURf agregados. O buyer tinha 150 EURf e 296.976.000.000.000 wei. O seed de 60 deixa 90 EURf no buyer e 210 no grupo B. O envio permitido de 30 EURf do I10 ainda cabe e eleva o grupo a 240 de 250. A reserva nativa de **158.576.701.403.472 wei** inclui o permitido com 149.805 gas a 1 gwei e o teto da negativa do I10.

| Passo | Ator e nonce no snapshot | Destino e efeito | Gas observado | Limite e custo máximo |
| --- | --- | --- | ---: | ---: |
| `link-seller` | admin 26 | Registry · `linkWallet(seller, grupoB)` | 240.796 na simulação A1; 243.874 no estimate isolado | 304.843 · 30.484.304.877.488 wei |
| `seed-seller` | buyer 0 | EURf · `transfer(seller, 60000000)` | 216.698 na simulação A1 | 270.873 · 27.087.304.333.968 wei |
| Controle I10 | buyer atual após seed | EURf · aprovado passivo, 30 EURf | 118.790 na simulação A1 | Reserva I10 acima, em autorização própria |

A simulação de A1 em `12247683` usou validação ativa. O seed exige estimativa própria após o recibo canônico do link. O limite autorizado é 270.873 gas e o preview exige que a estimativa real com 25% de margem caiba nesse teto. A taxa dos dois passos é 100.000.016 wei/gas com prioridade de 100.000.000. O lote aprovado tem apenas vínculo e seed. Se o saldo baixar abaixo da reserva I10 mais o teto do seed, um top-up exige outro envelope e autorização. Se a igualdade de nonces, taxas ou margem divergir, replaneje e revise o digest.

```powershell
node infra/s02/market-i20.mjs plan $seller | Set-Content -LiteralPath $migrationFile -Encoding utf8NoBOM
# Depois dos dois recibos canônicos, gere outro envelope v2.
node infra/s02/market-i20.mjs plan $seller $linkHash $seedHash | Set-Content -LiteralPath $roundFile -Encoding utf8NoBOM
```

O envelope da rodada fixa o seller e os dois recibos, incluindo hash, bloco, nonce e limite. Exige confirmações, evento `WalletLinked`, `Transfer`, saldo do seller de 60 EURf e deltas de saldo e grupo. O operador reabre a prova antes da primeira etapa da rodada. A1 pode produzir as evidências atualizadas após os recibos. O manifesto anterior continua registrando o seed original.

## Rodada, tetos e operação por recibo

O funding do seller vem depois da custódia, vínculo e seed. Com os dois recibos verificados, o envelope revisado reserva **598.309.095.729.440 wei** para o seller e **528.832.006.426.880 wei** para complementar a reserva de uso e I10 do buyer. O débito administrativo máximo da rodada é **1.198.988.913.651.968 wei**, incluindo os créditos, taxas dos fundings e a reserva para suspensão e restauração. Os nonces projetados são admin 27–30, seller 0–5 e buyer 1–4. Use somente o digest e o arquivo v2 vigentes para os nonces, limites e argumentos finais. [Envelope e escopo aprovado](../../docs/operations/SEPOLIA-G1-G2-AUTHORIZATION.md#envelope-pós-seed-revisado)

Tetos por operação no envelope revisado: funding 259.239; oferta 2.084.358; proposta 3.057.429; approval 170.378; aceite positivo 952.504; suspensão e restauração 100.000 cada; aceite negativo 521.114. Os approvals são exatos, 30.000.000 átomos EURf e 32.340.000 átomos USDf. IDs e `termsHash` vêm dos eventos e getters canônicos. Repita o preflight no estado de cada passo.

### Conferência após funding

Use os hashes da ordem original e o mesmo plano v2 aprovado. A marca `-` representa ausência de hash e mantém o lote bloqueado. O comando verifica os dois recibos contra os envelopes e a ordem canônica, prova o crédito no bloco do recibo e confere saldos de reserva e nonces dos dois atores. Configure um RPC de arquivo autorizado se a leitura histórica por hash exigir.

```powershell
node infra/s02/market-i20-readiness.mjs $roundFile $roundDigest $fundSellerHash $fundBuyerHash
```

Uma saída `FUNDING_RECONCILED_REVIEW_ONLY` abre a revisão do operador existente. Use o diário original dos fundings. Mantenha o lease I10 drenado com os intentos reconciliados. Após autorização positiva específica, siga `positive-offer` → `positive-proposal` → `positive-seller-approve` → `positive-buyer-approve` → `positive-accept`, cada qual após o hash e os efeitos canônicos anteriores. A proposta codifica o ID de `OfferCreated`. O aceite codifica os dois IDs e `termsHash` do recibo e da leitura da proposta. O teto positivo é **320.724.051.315.840 wei** para o seller e **322.780.751.644.912 wei** para o buyer. Preserve a reserva I10.

O planejamento negativo prepara uma segunda oferta, proposta e approvals exatos antes da suspensão. O aceite negativo reserva **52.111.408.337.824 wei** do seller. Suspensão e restauração reservam **10.000.001.600.000 wei** cada do administrador, em fases separadas do aceite. A contingência usa o hash da suspensão e o hash do aceite se existir. Acione somente com o fence e a autorização descritos abaixo. A conferência de funding produz evidência de leitura e não habilita envio, runtime, suspensão ou restauração.

### Renovar uma janela expirada em que a negociação não começou

Mantenha o runtime drenado e os signers em exclusão, confirme com os custodientes que não existem envelopes comerciais assinados fora do diário e use o mesmo diário privado dos fundings. Após o vencimento on-chain da janela original, use o modo de leitura:

```powershell
node infra/s02/market-i20.mjs renew $intentDir $originalFile $originalDigest |
  Set-Content -LiteralPath $renewedFile -Encoding utf8NoBOM
if ($LASTEXITCODE -ne 0) { throw 'Renovação recusada' }
```

O comando exige os dois intentos do digest original, os recibos confirmados em ordem e a prova histórica dos créditos, além dos recibos de vínculo e seed. Recusa arquivo de intenção, envelope montado ou fence de negociação, nonce divergente em snapshot/latest/pending, allowance para o Market, mudança de posição, política, epochs ou economia. Se o funding do buyer ainda estiver sem recibo, a renovação fica indisponível. O modo `renew` não modifica o diário.

O JSON separa `plan.renewal` (digest e referências canônicas do original), `settledFunding` (créditos e taxas já observados) e `state.players` (posições pós-funding). O orçamento e os passos novos excluem funding. A janela é de até 24 h a partir do novo snapshot, limitada pela economia e pela validade dos grupos. Os nonces do seller e buyer permanecem os não utilizados do original. O primeiro nonce administrativo vem depois dos dois fundings confirmados.

A1 revisa os bytes e obtém autorização própria para o novo digest. Use o mesmo operador e diretório em cada `preview`, `assemble`, `submit` e `check`, sempre com `--original $originalFile` ao final. O operador reabre os dois recibos pelo diário do digest original. A restauração em contingência combina `--recover` com `--original` nesta ordem. A validade antiga continua governando o envelope antigo. A restauração de tesouraria já suspensa continua disponível no fluxo de contingência.

```powershell
node infra/s02/market-i20.mjs preview $intentDir $renewedFile $renewedDigest positive-offer --original $originalFile
```

### Sequência por recibo da renovação

Use o nonce efetivamente registrado no plano renovado. A tabela mostra a projeção se os fundings originais consumirem os nonces administrativos 27 e 28 e os nonces iniciais de seller e buyer continuarem em 0 e 1. Todos os passos têm valor nativo zero, max fee de 100.000.016 wei/gas e prioridade de 100.000.000 wei/gas.

| Etapa | Ator e nonce projetado | Teto gas | Teto wei | Recibo ou efeito exigido para avançar |
| --- | --- | ---: | ---: | --- |
| `positive-offer` | seller 0 | 2.084.358 | 208.435.833.349.728 | Os dois fundings originais confirmados. Oferta de 30 EURf, com ID de `OfferCreated`. |
| `positive-proposal` | buyer 1 | 3.057.429 | 305.742.948.918.864 | ID da oferta anterior. Proposta a 1.078.000 micros, com ID e `termsHash` confirmados. |
| `positive-seller-approve` | seller 1 | 170.378 | 17.037.802.726.048 | Proposta confirmada. `Approval` e allowance EURf de 30.000.000 átomos ao Market. |
| `positive-buyer-approve` | buyer 2 | 170.378 | 17.037.802.726.048 | Approval do seller confirmado. `Approval` e allowance USDf de 32.340.000 átomos ao Market. |
| `positive-accept` | seller 2 | 952.504 | 95.250.415.240.064 | Ambos os approvals e `termsHash` canônicos. `TradeSettled`, três `Transfer`, oferta/proposta liquidadas e allowances zero. |
| `negative-offer` | seller 3 | 2.084.358 | 208.435.833.349.728 | Liquidação positiva confirmada. Novo ID de oferta de 30 EURf. |
| `negative-proposal` | buyer 3 | 3.057.429 | 305.742.948.918.864 | ID da oferta negativa. Novo ID de proposta e `termsHash`. |
| `negative-seller-approve` | seller 4 | 170.378 | 17.037.802.726.048 | Proposta negativa confirmada. Approval EURf exato. |
| `negative-buyer-approve` | buyer 4 | 170.378 | 17.037.802.726.048 | Approval do seller confirmado. Approval USDf exato. |
| `suspend-treasury` | admin 29 | 100.000 | 10.000.001.600.000 | Ambos os approvals, autorização administrativa e reserva de restauração. Evento e epoch suspenso confirmados. |
| `negative-accept` | seller 5 | 521.114 | 52.111.408.337.824 | Suspensão confirmada e simulação isolada de `EligibilityChanged`. Recibo revertido, zero logs e posições preservadas. |
| `restore-treasury` | admin 30 | 100.000 | 10.000.001.600.000 | Recibo negativo confirmado no fluxo normal. Na contingência, hash da suspensão, hash do aceite se existir, exclusão e autorização separada. Evento e epoch ativo confirmados. |

Cada linha depende do recibo canônico anterior, com duas confirmações. Os IDs e `termsHash` vêm dos eventos e getters, sem copiar valores da simulação. Após autorização de cada fase, use `preview` e `check` no mesmo diário. Um `UNKNOWN` interrompe a sequência normal e preserva o intento. Use apenas a rota de contingência descrita abaixo se for necessário restaurar antes da reconciliação conclusiva do aceite negativo.

```powershell
$renewalArgs = @($intentDir, $renewedFile, $renewedDigest)
$originalArgs = @('--original', $originalFile)
node infra/s02/market-i20.mjs preview @renewalArgs $stepId @originalArgs
# Somente o operador autorizado, após a assinatura privada da etapa:
node infra/s02/market-i20.mjs assemble @renewalArgs $stepId $signatureFile @originalArgs
$rawFile = Join-Path $intentDir "$stepId.raw"
node infra/s02/market-i20.mjs submit @renewalArgs $stepId $rawFile @originalArgs
node infra/s02/market-i20.mjs check @renewalArgs $stepId @originalArgs
$recoveryArgs = @('--recover', $restoreFile, $restoreDigest)
node infra/s02/market-i20.mjs preview @renewalArgs restore-treasury @recoveryArgs @originalArgs
node infra/s02/market-i20.mjs check @renewalArgs restore-treasury @recoveryArgs @originalArgs
```

Reestime cada passo no estado real após o predecessor, incluindo ambos os approvals e a restauração. O aceite negativo usa o gás da simulação validada no estado suspenso. Exija a margem de 25% dentro do teto, taxas compatíveis, nonce estável, janela vigente e saldos suficientes com a reserva I10. Limites e saldos do Anvil servem à prova funcional. Se a leitura real exceder um teto, pause para nova revisão. [Limpeza após restauração](i20-cleanup-preflight.md)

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

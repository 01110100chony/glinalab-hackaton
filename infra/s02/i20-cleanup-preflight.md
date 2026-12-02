# I20 · Preflight de fechamento

Use depois de A1 reconciliar a rodada e confirmar a restauração da tesouraria. O comando é somente leitura e usa o Market e os ativos já implantados na Sepolia 11155111. Vínculo e seed do seller continuam com a evidência existente. Mantenha o uso dos signers dedicado e exclusivo durante a leitura e a eventual operação. Reconcilie qualquer intento `UNKNOWN` do aceite negativo separadamente. O resultado de fechamento sempre mantém `rehearsalStatus: NOT_ADJUDICATED`.

Forneça os bytes do plano v2 da rodada, o Keccak-256 de revisão conhecido, a transação da oferta negativa e a transação de restauração. O operador exige recibos compatíveis com os passos aprovados, efeito do evento e duas confirmações, snapshot canônico e tesouraria ativa no epoch imediatamente posterior à suspensão. Usa o ID emitido no recibo da oferta do seller. Reabre Market, tokens e registries e verifica os nonces em snapshot, `latest` e `pending`, antes e depois das estimativas.

```powershell
node infra/s02/i20-cleanup-preflight.mjs $roundPlan $reviewedDigest $negativeOfferTx $restoreTx
```

Configure `SEPOLIA_RPC_URL` e, se necessário, `SEPOLIA_ARCHIVE_RPC_URL` com leitura autorizada. Cada posição retornada registra saldos EURf e USDf, allowances e saldo nativo do mesmo snapshot. Com oferta cancelada ou expirada e os dois allowances zero, a saída é `ALREADY_CLEAN`, sem ações. Oferta liquidada, allowance em moeda trocada, valor positivo diferente do exato da rodada, nonce pendente e restauração divergente interrompem a revisão.

| Condição | Ator | Destino e método |
| --- | --- | --- |
| Oferta negativa ainda aberta | Seller dedicado | Market, `cancelOffer(offerId)` |
| Allowance EURf do seller para o Market exatamente 30.000.000 átomos | Seller dedicado | EURf, `approve(Market, 0)` |
| Allowance USDf do buyer para o Market exatamente 32.340.000 átomos | Buyer dedicado | USDf, `approve(Market, 0)` |

O plano mostra calldata, estimativa e limite com margem de 25% por passo, a 100.000.016 wei/gas e prioridade de 100.000.000, com valor zero. Estima cada ação de forma independente no nonce corrente do ator e marca o nonce previsto e o predecessor. Reconfirme a sequência e estime de novo após cada recibo real. O teto soma os custos por ator e mantém a reserva I10 do buyer. Se o saldo não cobrir a limpeza, A1 revisa o orçamento. Depois das ações eventualmente autorizadas, execute a mesma leitura até obter `ALREADY_CLEAN` e no caminho de reconciliação compare com os saldos anteriores.

## Evidência local reproduzível

```powershell
forge test --root contracts --offline --match-contract '^I20CleanupTest$'
$fixtureOut = Join-Path $env:TEMP 'i20-cleanup-anvil-out'
$fixtureCache = Join-Path $env:TEMP 'i20-cleanup-anvil-cache'
forge test --root contracts --offline --no-dynamic-test-linking --out $fixtureOut --cache-path $fixtureCache --match-contract '^I20CleanupTest$'
$env:I20_CLEANUP_ANVIL_ARTIFACT = Join-Path $fixtureOut 'I20Cleanup.t.sol/I20CleanupTest.json'
node --test --test-isolation=none infra/s02/i20-cleanup-preflight.test.mjs
```

Passe ao Anvil o artefato compilado com `--no-dynamic-test-linking`. O artefato padrão de Forge pode consultar o endereço de cheatcodes para obter bytecode, função que só existe no runner de testes do Forge.

A prova Anvil usa duas chamadas `eth_call` independentes em loopback com override local do runtime da fixture. A positiva confirma a liquidação contra Market, Registry e os dois tokens Solidity em estado sintético, com as três pernas e consumo integral dos approvals. A negativa confirma a reversão antes e depois da restauração, a recusa do buyer no cancelamento e a limpeza pelo seller e pelo buyer. Na reversão, preserva os seis saldos de carteira, seis agregados e a oferta total dos dois tokens. Nenhuma chamada persiste estado. A fixture mediu 236.922 gas na liquidação, 23.742 no cancelamento, 4.190 na revogação EURf e 4.189 na revogação USDf, em chamadas internas aquecidas. Os limites de Sepolia dependem dos recibos canônicos e da estimativa isolada de cada envelope.

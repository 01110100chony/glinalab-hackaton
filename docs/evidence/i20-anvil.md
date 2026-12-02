# I20 · Liquidação e reversão em Anvil

A1 reproduziu o bloco B12/B13 de `553f23b` e `5ece8a4` na base `220227a`, com Anvil 1.10.1 em loopback, rede 31337 e hard fork Cancun. Os handlers HTTP e SQLite foram exercitados com contratos implantados localmente e contas descartáveis. O teste injeta perda de resposta após o envio aceito pelo nó. A reconsulta recupera `UNKNOWN` e um recibo com duas confirmações sem nova transmissão. Outra capacidade recebe 404 ao consultar o hash privado. Os casos de paginação densa e reorg usam RPC simulado.

| Aceite | Bloco | Hash local | Gás usado |
|---|---:|---|---:|
| Liquidação confirmada | 26 | `0xd5e80cc96b6778e3a9feec6a50dbbd0ef904d5bcc06b3e481afc4a4bb5bae2f9` | 419.687 |
| Revert após revogar a tesouraria | 37 | `0x5c7c0bca5d89122b93b353a893f2fdf969b63029cea5d1b5ab164f60100a1a37` | 159.724 |

O primeiro recibo confirmou 30 EURf do vendedor para o comprador, 31,6932 USDf do comprador para o vendedor e 0,6468 USDf para a tesouraria. Os custos foram 0,3234 USDf de spread e 0,3234 USDf de penalidade. O segundo recibo teve zero logs e preservou oito saldos, dois allowances e os estados de oferta e proposta. O preflight posterior retornou `ELIGIBILITY_CHANGED`. Os dois aceites usaram o limite observado de 521.114 gas no ensaio. Os limites e os recibos pertencem à cadeia local descartável.

```powershell
forge build --root contracts --offline
node scripts/generate-transfer-abis.mjs --check
$env:LAPLACE_ANVIL_ARTIFACT_ROOT = (Resolve-Path -LiteralPath 'contracts/out').Path
node --test --test-isolation=none tests/unit/b11-g1-runtime.test.ts tests/unit/b12-b13-market-local.test.ts tests/unit/b12-market-anvil.test.ts
```

Os oito casos focados passaram. O teste imprime hashes, blocos, pernas e preços efetivos da execução. Cada rodada gera endereços e hashes próprios. O job de CI inclui a execução em Anvil depois de instalar Foundry e compilar os artefatos. Ainda faltam o frontend U11, dois contextos de navegador e a implantação aprovada para o aceite de I20. [Matriz de aceite](../../infra/q10-matriz-i10-i20.md)

## E10 · Sensibilidade da cotação

A quantidade é 30 EURf e a referência fictícia é 1,10 USDf por EURf. Os cenários abaixo variam o deságio no preço proposto ou a cobrança da penalidade na maturidade. O deságio já está no preço proposto.

| Cenário | Preço proposto | Bruto e total do comprador | Spread | Penalidade | Líquido do vendedor |
|---|---:|---:|---:|---:|---:|
| Deságio de 2%, antes da maturidade | 1,078 | 32,34 | 0,3234 | 0,3234 | 31,6932 |
| Deságio de 6%, antes da maturidade | 1,034 | 31,02 | 0,3102 | 0,3102 | 30,3996 |
| Deságio de 2%, nova proposta na maturidade | 1,078 | 32,34 | 0,3234 | 0 | 32,0166 |

Os totais estão em USDf. O contrato arredonda cada parcela para baixo em atoms. No teste de 199 atoms brutos, spread e penalidade ficam em 1 atom cada e o líquido em 197. Na maturidade, a proposta anterior expira e a nova proposta tem penalidade zero. A carência é verificada pela política de transferência.

`npm run fixtures:check` conferiu os três vetores. `forge test --root contracts --offline --match-contract '^PricingTest$'` passou 6/6, com deságio, arredondamento, fronteira da maturidade e limites numéricos. [Vetores de preço](../../fixtures/economic_scenarios.json) · [Testes Solidity](../../contracts/test/unit/Pricing.t.sol)

O Economics Lab reutiliza esses vetores e calcula em inteiros de seis casas. Em 2% de deságio antes da maturidade, o comprador economiza 0,99 USDf frente à entrada primária e o vendedor recebe 1,0032 USDf a mais frente ao resgate. A 6%, o vendedor recebe 0,2904 USDf a menos que no resgate. A disponibilidade de ofertas depende de haver posições à venda e um preço aceitável para as duas partes. A entrada primária oferece novas posições quando o livro está vazio ou a proposta fica fora do intervalo aceitável. Os números são hipóteses fictícias para explorar incentivos, sem afirmação sobre demanda ou tarifas reais. [Escopo econômico](../../LapLlace_Execucao_v2/04_ARQUITETURA_E_ESPECIFICACAO.md#72-comparação-econômica-e-limitação)

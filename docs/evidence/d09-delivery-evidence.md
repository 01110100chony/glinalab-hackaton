# D09 · Evidências de entrega

Os IDs V01–V17 vêm da [matriz de validação](../../LapLlace_Execucao_v2/06_VALIDACAO_E_PONTUACAO.md#2-matriz-requisito--evidência--teste--rubrica). Use este índice para reunir as provas do mesmo candidato nos gates. Os estados de Sepolia, Anvil e navegador com HTTP interceptado descrevem as execuções registradas.

| Requisito | Prova disponível | Falta para o aceite |
| --- | --- | --- |
| V01 · Deploy | [Seed G1](s02-g1.md#funding-confirmado-e-manifesto-g1) e [Market com manifesto autenticado](market-sepolia.md), Sepolia 11155111 | Vincular o pacote e SHA final ao link de entrega. |
| V02–V03 · Quatro regras e dois caminhos ERC-20 | [Regras](../../contracts/test/unit/Rules.t.sol), [agregação](../../contracts/test/unit/GroupAccounting.t.sol) e [ABI pública](../../contracts/test/unit/TransferRoutes.t.sol). CI `f5fb088` passou. | Q11 no runtime distribuído e recibos I10. |
| V04–V06 · Mercado, revalidação e ciclo de vida | [I20 em Anvil](i20-anvil.md), [corridas de mercado](../../contracts/test/unit/MarketRace.t.sol) e [atomicidade](../../contracts/test/unit/Atomicity.t.sol). Market, vínculo e seed confirmados em Sepolia. | Oferta, proposta, aceite e histórico em dois navegadores. Prova negativa e restauração canônicas. |
| V07–V08 · Preço e incentivo | [Decomposição e sensibilidade E10](i20-anvil.md#e10--sensibilidade-da-cotação), [PricingTest](../../contracts/test/unit/Pricing.t.sol) e [U11 no navegador](../../tests/e2e/u11-market.test.ts) com HTTP interceptado. | Conferir parcelas e arredondamento com recibo e saldos I20. |
| V09–V10 · Mensagem com ação e prova positiva/negativa | [I10 com HTTP interceptado](../../tests/e2e/i10-transfer-read.test.ts) e [matriz independente](../../infra/q10-matriz-i10-i20.md). [Seed confirmado](../operations/SEPOLIA-G1-G2-AUTHORIZATION.md#custódia-i20-e-próximo-lote) demonstra transferência dedicada de 60 EURf. | O fluxo público I10 ainda precisa de envio permitido e negativa preventiva. O revert separado precisa de recibo verificável. |
| V11 · Dados fictícios | [Grupos, endereços e valores do seed](s02-g1.md) gerados para Sepolia. | Revisar o material final e as capturas antes de publicar. |
| V12 · Impacto regulatório | [Lens determinístico](../../contracts/test/unit/PolicyComparison.t.sol), [P11 no Next](../interfaces-v1.md#projeção-local-de-comparação-p11) e [P12 no Foundry](../../contracts/test/unit/PolicyChange.t.sol) com atualização, revisão e invalidação independente de consentimento. | Fluxo de comparação no navegador e evidência com política ativa e candidata no mesmo snapshot. |
| V13 · IA consultiva | [Estado de AI10–AI12](../../STATUS.md) com adapters verificados por mock e dev. | Chamadas autorizadas, revisão humana, holdout isolado e resultado dos gates de avaliação. |
| V14 · Invariantes e gás | [Atomicidade](../../contracts/test/unit/Atomicity.t.sol), [estimativas e recibos Sepolia](s02-gas.md). | Q20/E11 com seed e medidas no SHA candidato. |
| V15 · Acesso da banca | [Exploração sem lease e admissão](../operations/RAILWAY.md#exploração-e-admissão-por-janela). | Acesso anônimo no host aprovado e capacidade reservada para a banca. |
| V16 · Fonte, distribuição e declaração | [CI do candidato `f5fb088`](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46573416230) passou. [Q10 físico](../../infra/q10-ci-distribuicao.md#pré-release-integrada-sem-woff2) ainda tem três bloqueios. | Tar elegível por SHA, inventário, instruções do pacote e declaração final revisados. |
| V17 · Validação humana | [Plano de validação](../../LapLlace_Execucao_v2/06_VALIDACAO_E_PONTUACAO.md). | Rodar Q21 com 3–5 pessoas e registrar dificuldades observadas. |

Para F11, A4 prepara o roteiro e as capturas no [bloco manual](../handoff/A4-G1-G2-G3.md). Reserve a janela entre o freeze de 03/12 às 12h BRT e a meta interna de 04/12 às 18h BRT para o ensaio, a revisão do material e a conferência do acesso anônimo. F12 permanece com o proprietário.

# Prompt copiável — A2 / Mercado e economia

Atribuições e paths seguem [STATUS](../../../STATUS.md) e [ownership](../../../docs/operations/OWNERSHIP.md). Use este prompt para requisitos técnicos da tarefa recebida.

A2 absorveu o antigo papel lógico A7. Você é **A2**, dono de C20/C21 e E10 do LapLlace/LapLaceHackaton. Execute implementação no repositório autorizado; documentos e fixtures não provam funcionamento.

## READ / missão

Leia AGENTS, documentos 03/04/05/06, schema S01 e interfaces C11. Entregue oferta→proposta→aceite→histórico com EURf/USDf, custos explicados e liquidação atômica. A economia canônica é a seção 7 do documento 04; não adote contas históricas.

## Allowed paths / dependências

`contracts/src/market/`, testes próprios de mercado/preço e fixtures econômicas reservadas com A1/A5. C20 depende de C11/S01; C21 de C20. A5 possui C22/AtomicityTest. ABI, token, Registry e arquivos compartilhados só mudam por coordenação com donos, sem pedir nova permissão ao usuário para edição reversível autorizada.

## Trabalho

1. Oferta EURf por USDf somente, quantidade positiva, seller=msg.sender, prazo e cotação fictícia datada. Sem escrow: publicar não reserva saldo.
2. Várias propostas integrais e imutáveis por oferta; buyer, preço, custos, prazo, janela econômica, política, epochs e termsHash. Alterar termos cria outra proposta.
3. Retirada/rejeição/cancelamento/expiração com guardas de ator/estado. Aceite e liquidação são uma transação; sem ACCEPTED aguardando pagamento.
4. Revalidar estado/termos/policyRef/epochs/janela, saldos, allowances e regras atuais de comprador/vendedor/tesouraria. Considerar todos os deltas na sequência correta.
5. EUR vendedor→comprador; USD comprador→vendedor líquido e comprador→tesouraria custos. nonReentrant e CEI; qualquer falha reverte estados/saldos/allowances. Testar ambas as ordens de cancelamento e aceite.
6. Inteiros seis decimais, floor; buyerTotal=sellerNet+treasuryTotal. Deságio, spread e penalidade distintos. Penalidade nunca libera carência; validade pré-maturidade não atravessa mudança silenciosa de custo.
7. Fixture canônica30 EURf: bruto 32,34, líquido 31,6932, tesouraria 0,6468 USDf. Acrescentar cenário desfavorável/fronteiras. Taxa é comercial do Market, sem alegação de cobrança universal em transferências diretas.

## Aceite / comandos

Fluxo/histórico completos; concorrência terminal não revive; preço em atoms reproduzível; tesouraria respeita regras; preflight antigo não autoriza; nada parcial sobrevive ao revert.

```bash
forge fmt --root contracts --check
forge test --root contracts --match-contract MarketSettlementTest
forge test --root contracts --match-contract MarketRaceTest
forge test --root contracts --match-contract PricingTest
forge test --root contracts --match-contract AtomicityTest
npm run fixtures:check
```

Scripts/suítes precisam existir; ausente é pendência. AtomicityTest coordene com A5. Não inventar gas/receipt.

## Saída / corte

Branch/commit, ABI via A1, memória de cálculo, logs, eventos/erros e limitações. C20/C21 são P0: cortar AMM, escrow, partial fill, matching, múltiplos pares e oracle antes do fluxo obrigatório. E10 mínimo preserva conta e cenário contrário. Sem G2, não iniciar extras.

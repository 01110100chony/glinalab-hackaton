# Matriz independente para I10 e I20

Use dois contextos de navegador com armazenamentos, cookies e carteiras distintos. No caso de mercado, vendedor e comprador representam papéis do mesmo cenário. Compare a mesma evidência pública do estado ou recibo nos dois contextos e use 404 como evidência de que a consulta **privada** de ação do outro lease foi recusada. Em cada linha use um commit, manifesto, hash/altura de bloco e cenário identificados.

| Linha | Execute e registre | Caminho local nesta base | Aceite real pendente |
|---|---|---|---|
| `I10-allowed` | Contexto A executa transferência permitida. Consulte o mesmo recibo canônico e o estado final a partir de A e B. Compare saldo, allowance quando delegada, grupos, epochs, nonce e preço de gás. Em uma tentativa ambígua, reabra a página, confira identidade da requisição e hash, e verifique uma única transmissão pelo diário do signer. | Q11 com SQLite e RPC injetado. C12 confirma regras de ERC-20. | Frontend I10 e autorização de execução Sepolia. |
| `I10-denied` | Capture a negação de política, snapshot e máscara do preflight. Para um revert real exigido pelo gate, preserve o recibo e confirme ausência de eventos de transferência e de mudanças nos saldos e allowances medidos. | C12 e os limites do teste Q11. | Frontend I10, cenário permitido e negado na Sepolia. A negação somente via preflight fica incompleta para este verificador. |
| `I20-settled` | Vendedor abre oferta e comprador cria proposta. Capture termos, epochs de consentimento, saldo/allowances antes, recibo do aceite e as três pernas do ERC-20 quando a tesouraria receber valor positivo. As duas visões de mercado devem conferir para o mesmo bloco. Tente segundo aceite autorizado para a evidência de unicidade e mantenha recibos e estados separados. | B12/B13 com transporte injetado e C22 em Foundry. | Anvil G2 para ensaio local, frontend I20 e aceite real autorizado em testnet. |
| `I20-revoked` | Depois da proposta, registre a alteração de elegibilidade e o novo epoch. Capture o estado de referência após a alteração, antes do aceite. O revert deve preservar estado da oferta, proposta, saldos e allowances, sem eventos de liquidação. | Caso de revogação e rollback de C22 e reconciliação de revert na fixture B12/B13. | Anvil G2 para ensaio local, UI e teste on-chain autorizado. |

## Verificador da coleta

Grave um JSON local com `candidateSha` e `cases`. Use o tipo `EvidenceCase` no [verificador](../tests/unit/q12-acceptance-matrix.ts) e as [fixtures](../tests/unit/q12-acceptance-matrix.test.ts) como molde. Valores inteiros são strings decimais. Use aliases de lease e requisição. Para cada linha, guarde as evidências canônicas originais da cadeia e as capturas dos dois navegadores ao lado da coleta. Evite cookies, credenciais, endpoints privados e dados de usuários. As duas capturas devem ter sido feitas e comparadas de forma independente.

- Em `before` e `after`, fixe política, bloco, epochs e as posições afetadas. Indexe `positions` por `<token>/<wallet>` e use `null` para allowance fora do trecho exercitado. Registre os saldos de grupo, encerramento de validade, ledger dos não participantes e eventos adicionais junto à evidência completa da matriz quando aplicável.
- Em `receipt`, use hash, bloco, status, confirmações, gás usado, preço efetivo e as pernas observadas no log. Em I20 inclua a contagem de `Settled` da oferta no recibo. Atribua o consumo de allowance pela rota real e registre se o allowance era infinito. Faça a comparação com o preço inteiro do snapshot, preservando a proposta e o `termsHash`.
- Recolha `contextA` e `contextB` com `publicAfter`, `publicReceipt` e a prova de separação das sessões. Na tentativa ambígua de cada fluxo permitido, inclua `refresh` com a mesma requisição/hash/nonce e uma transmissão confirmada pelo diário. Separe a amostra de custos das estimativas e calcule `gasUsed × effectiveGasPriceWei` a partir do recibo.
- `origin` distingue `fixture`, `anvil` e `sepolia`. O modo real exige os quatro casos, chain ID 11155111, recibos confirmados e os dois navegadores. Marque `browserObserved` só com a captura própria. O verificador compara os valores fornecidos de forma offline. A autenticidade do recibo e a autorização permanecem parte da revisão de A1.

```sh
node --test --test-isolation=none tests/unit/q11-concurrent-refresh.test.ts tests/unit/q12-acceptance-matrix.test.ts tests/unit/b12-b13-market-local.test.ts
forge test --root contracts --offline --match-contract '^(AtomicityTest|TransferRoutesTest)$'
node tests/unit/q12-acceptance-matrix.ts /caminho/coleta-sanitizada.json
```

A matriz local passou quatro fixtures de consistência, incluindo recusa de mudança de allowance após revert, recibos divergentes e reemissão. Os quatro casos Q11/B12/B13 e os 16 de C12/C22 passaram no archive da base. Nenhum contexto real de navegador, Anvil G2 integrado ou recibo novo de Sepolia foi observado nesta rodada. Os testes locais e as execuções reais continuam registrados separadamente. [Critérios do backlog](../LapLlace_Execucao_v2/05_PLANO_EXECUCAO_MULTIAGENTE.md#6-backlog-executável) · [Validação](../LapLlace_Execucao_v2/06_VALIDACAO_E_PONTUACAO.md)

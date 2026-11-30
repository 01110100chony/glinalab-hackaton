# S02 · Criação isolada do Market em Sepolia

O preflight é somente leitura e produz `REVIEW_ONLY`. Use os recibos reais das duas criações de token e a evidência G1 revisada pelo A1. O helper reabre os recibos no RPC, exige sucesso, endereço de criação, bloco canônico e pelo menos duas confirmações. Compara o runtime integral de cada token no bloco do recibo e no snapshot, confere ERC-20, os dois registries, a política ativa e a elegibilidade corrente da tesouraria.

Forneça três arquivos locais, mantidos fora do Git quando contiverem parâmetros operacionais:

- JSON de evidência G1. O helper aceita o campo `seedEvidence` da saída do `check` de G1 ou o objeto diretamente. Os campos usados são `chainId` numérico, `eligibilityRegistry`, `policyRegistry`, `registryRuntimeHashes.eligibility`, `registryRuntimeHashes.policy`, `policyRef` e os dois itens de `assets`. Cada token usa `asset`, `address`, `transactionHash`, `blockNumber` decimal, `blockHash` e `runtimeHash`.
- JSON de revisão G2. Use `operator`, `treasury`, `reference` com `id`, `rateMicros`, `observedAt` e `economics` com `version`, `cycleStartsAt`, `cycleDurationSeconds`, `spreadBps`, `earlyPenaltyBps`. Inclua `gasCap` como teto da consulta, `maxFeePerGas`, `maxPriorityFeePerGas` e `budgetWei` como teto da proposta. Envie os números desse JSON como strings decimais. Confira a vigência econômica, os grupos distintos dos participantes de G2 e a taxa com A1 antes da revisão.
- `Market.json` congelado de C21. A criação sem argumentos tem SHA-256 `418f4ba134d6f5d41fdc7a6d7703fe3a8812d909273d4a278be29cac5189c1db` e o template sem imutáveis tem `26200de4ffd29b3abc5849b86e8229d59d35fd78b04aca93391e7be6d76538b2`. A cópia da evidência está no scratch anterior `s02-market-21b3abd/contracts/out/Market.sol/Market.json`. Se o build corrente divergir nos metadados, use a cópia aprovada. [Evidência C21](../../docs/evidence/s02-gas.md#validação-da-criação-do-market)

```powershell
# SEPOLIA_RPC_URL já configurado com RPC HTTPS aprovado
node infra/s02/market-preflight.mjs $g1EvidenceFile $reviewedArgsFile $frozenMarketArtifact
```

O helper usa nonces confirmado, pendente e do snapshot iguais, endereço CREATE livre e valor zero. As consultas de estado usam o hash canônico. O `eth_estimateGas` da criação usa a altura do snapshot, cercada por verificações do hash para compatibilidade RPC. A criação isolada em `eth_call` comprova o runtime integral preenchido com os argumentos. A saída informa o calldata, nonce, endereço previsto, base fees, hashes, limite sugerido com 25% de margem e custo máximo desse limite. Confirme novamente nonce, estado, taxas e autorização antes de qualquer operação futura.

O transporte aceita somente métodos de leitura e consultas com até dois parâmetros. A CLI não recebe chaves, assinaturas, overrides ou operações em lote. Se um recibo, dependência, estado pinado ou estimativa estiver indisponível, a execução termina com erro.

## Verificação local

```powershell
$env:MARKET_PREFLIGHT_TEST_ARTIFACT = $frozenMarketArtifact
node --test infra/s02/market-preflight.test.mjs
forge test --root contracts --match-contract PolicyComparisonTest
```

O teste do preflight usa RPC simulado e confere o initcode e runtime pelos hashes independentes registrados no ensaio. As estimativas e endereços da fixture não servem para operação em Sepolia.

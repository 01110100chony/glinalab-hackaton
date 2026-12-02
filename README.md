# LapLlace

Mercado fictício de EURf e USDf para o Desafio 09 do Hacklab Glina 2026. Quatro regras de transferência são aplicadas no contrato. A demonstração acompanha a consulta permitida e bloqueada, oferta, proposta, composição do preço e liquidação. Consulte o estado de cada percurso e a origem de suas provas. [Estado da entrega](STATUS.md) · [Evidências D09](docs/evidence/d09-delivery-evidence.md) · [Pacote original](LapLlace_Execucao_v2/README_EXECUCAO.md)

A operação usa A1/A2/A3/A5 no Orca e A4 no Antigravity oficial sob operação manual do proprietário. Consulte [ownership e worktrees](docs/operations/OWNERSHIP.md), [orquestração e handoff](docs/operations/ORCHESTRATION.md) e [custódia do holdout](evals/README.md).

## Bootstrap local

Use Node 24.14.1, npm 11.11.0, Python 3.12 ou posterior e Foundry 1.10.1 no PATH. O materializador verifica a origem do Next e gera o pacote em `vendor/` antes de `npm ci`. Foundry instala solc 0.8.39 no primeiro build.

```sh
python -B scripts/materialize-next.py
npm ci
npm run lint
npm run typecheck
npm run build
npm run start
```

A página inicial e `/api/health` ficam em `http://localhost:3000`. Os testes Playwright iniciam o próprio servidor na porta 3187 usando o build local. Para rodar navegador, instale `npx --no-install playwright install chromium`.

```sh
npm run test:unit
npm run test:providers
npm run test:api
npm run test:e2e
npm run test:a11y
npm run fixtures:check
npm run licenses:check
npm run evals -- --split dev
forge fmt --root contracts --check
forge test --root contracts
forge snapshot --root contracts --check
```

`npm run chain:smoke` exige `SEPOLIA_RPC_URL` e verifica rede/bloco. Com `SEPOLIA_SMOKE_CONTRACT_ADDRESS` também verifica o retorno do probe no mesmo bloco. Use `.env.example` como referência para configuração privada.

[Interfaces de referência](LapLlace_Execucao_v2/execucao/INTERFACES.md), [schemas v1](packages/contracts-api/schemas), [decisões do bootstrap](docs/adr/0001-bootstrap.md) e [inventário inicial](docs/dependencies.md).

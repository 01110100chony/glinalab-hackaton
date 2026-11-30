# Evidência local de S00/S01

Ambiente Windows, Node 24.14.1, npm 11.11.0, Python 3.14.3, Git 2.49.0 e Foundry 1.10.1 (7c15a1dd). Execução iniciada em 30/11/2026 no fuso de Brasília. Sepolia é a rede-alvo. GitHub Actions foi configurado; o resultado desta página vem da máquina local.

| Comando | Resultado | Alcance observado |
|---|---|---|
| `npm ci --no-audit --no-fund --prefer-offline --fetch-retries=0 --fetch-timeout=45000` | passed | 374 pacotes instalados em Windows com `NODE_OPTIONS=--use-system-ca`. O Orca reiniciou durante a primeira tentativa. |
| `npm run lint` | passed | ESLint sem warnings do código. O npm registra depreciação da versão ESLint 9.39.4. |
| `npm run typecheck` | passed | Geração dos tipos de rota Next e TypeScript na raiz |
| `npm run build` | passed | Next 16.4.6 com rota `/` estática e `/api/health` dinâmica |
| `npm run test:unit` | passed, 4 testes | Schemas, limites ABI, hash viem comparado ao Foundry `cast`, persistência local SQLite |
| `npm run test:providers` | passed, 2 testes | Entrada sintética, saída consultiva, revisão humana e rejeição de campos extras. Zero chamadas de IA |
| `npm run test:api` | passed, 1 teste | HTTP 200 e versão de schema em `/api/health` via build de produção local |
| `npm run test:e2e` | passed, 1 teste | Entrada pública em Chromium, sem cookie e com cabeçalho principal |
| `npm run test:a11y` | passed, 1 teste | Idioma `pt-BR`, landmark `main` único e título de nível 1 |
| `npm run fixtures:check` | passed | Políticas v1/v2, requisições sintéticas, três cenários econômicos, maturidade e concentração |
| `npm run evals -- --split dev` | passed | Estrutura de 36 entradas dev. Zero inferências e zero leituras do holdout |
| `forge fmt --root contracts --check` | passed | Formatação Solidity |
| `forge build --root contracts` | passed | Artefatos locais com solc 0.8.39 e alvo Cancun |
| `forge test --root contracts` | passed, 1 teste | Compilação com 6 arquivos e execução local de `BootstrapProbe.atomScale()`, com retorno 1000000 |
| `forge snapshot --root contracts` e `--check` | passed | `BootstrapProbeTest:testAtomScale()` registrou 174186 gas no ensaio local |
| `npm run chain:smoke` | passed, leitura | RPC público PublicNode, Sepolia, chain ID 11155111, bloco 12241130, hash `0xdbc9e4ccb0054d4246ee220848f060e2043ffeb2cad2c379811b39d766fb34dc` |
| `npm run chain:smoke` com endereço | skipped | Falta o deploy mínimo de S02 |
| `npm run licenses:check` | failed | Entradas opcionais de Next.js para `sharp`/`libvips` com LGPL, revisão de distribuição em Q10 |

O build Solidity reportou paths absolutos em metadados. Preserve os artefatos de compilação fora de distribuição até revisar esse conteúdo. Node 24.14.1 emitiu aviso de que `node:sqlite` ainda é experimental.

O vetor de hash usa o domínio `LapLlace.PolicyConfig.v1`, chain ID 11155111, endereço sintético `0x0000000000000000000000000000000000000001` e parâmetros v1. O `cast keccak` sobre `cast abi-encode` retornou `0xc06eb4226daf5e89b7169fadca35658407fe3d4652fbae4e685f159d83157dce`.

O pacote original de holdout já consta no histórico Git. Conteúdo e rótulos ficaram fora dos checks, logs e artefatos deste ciclo. A5 deve verificar o isolamento antes de qualquer alegação de avaliação cega.

S02 retém faucet, deploy mínimo, manifesto e escolha do host persistente. C10–I10 retêm as regras e a jornada de transferência real. O acesso a Jev/Azure permanece sem teste autenticado.

# Dependências do bootstrap

Pinos e integridades npm estão no `package-lock.json`. `npm run licenses:check` inventaria cada entrada resolvida, inclui opcionais multiplataforma e falha se faltar licença ou se detectar copyleft no runtime. A revisão de NOTICE, assets e obrigações da distribuição segue em Q10.

| Dependência direta | Versão | Uso | Licença declarada |
|---|---|---|---|
| Next.js e eslint-config-next | 16.4.6 | Runtime web e lint | MIT |
| React e React DOM | 19.3.1 | Runtime web | MIT |
| viem | 2.58.8 | Codificação ABI e leitura RPC | MIT |
| OpenZeppelin Contracts | 5.7.0 | Fonte Solidity incorporada conforme imports | MIT |
| Ajv | 8.20.0 | Validação JSON Schema | MIT |
| TypeScript | 5.9.3 | Ferramenta de build | Apache-2.0 |
| @types/node, @types/react, @types/react-dom | 24.12.0, 19.3.3, 19.3.0 | Declarações para build | MIT |
| ESLint | 9.39.4 | Ferramenta de lint | MIT |
| @playwright/test | 1.65.1 | Ferramenta de teste offline | Apache-2.0 |
| Foundry | 1.10.1 | Ferramenta de build/QA | MIT ou Apache-2.0 |
| solc | 0.8.39 | Ferramenta de build | GPL-3.0 |
| Node/npm | 24.14.1 / 11.11.0 | Runtime/build | MIT / Artistic-2.0 |

O probe do bootstrap usa Math.mulDiv do OpenZeppelin. Foundry usa a instalação npm do OpenZeppelin, compartilhando o lockfile; o teste mínimo usa assert nativo da linguagem.

O lockfile do Next.js lista opcionais `sharp`/`libvips` com LGPL. A otimização de imagens do Next está desativada no app e o job de licenças continua sinalizando esses artefatos. Q10 deve verificar o empacotamento real e a licença de cada componente distribuído antes da publicação (itens 9.5 e 13.5 do edital recebido).

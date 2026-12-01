# Q10 · CI hospedada e distribuição Node

## Critério vigente para o artefato Linux

Os itens 9.5 e 13.5 exigem licenças admissíveis, declaração das dependências e possibilidade de auditoria. A atribuição de cada coluna gerada pelo compilador ou minificador era um controle interno. A unidade de aceite passa a ser o componente efetivamente distribuído, inclusive quando seu código estiver incorporado em um bundle. [Edital recebido](../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026.pdf)

| Evidência | O que comprova | Limite |
|---|---|---|
| Pacote oficial, digest e proveniência do publicador | Identidade e integridade do pacote. Uma atestação verificada também vincula o build ao publicador e à revisão. | A licença da raiz do pacote não cobre por si só dependências incorporadas. |
| Inventário dos módulos emitidos, externos e avisos upstream | Identidade e licença de cada componente, incluindo código vendorizado, runtime gerado de terceiros e imports resolvidos na extração. | A lista precisa corresponder aos bytes distribuídos. Manifests e source maps isolados podem omitir código gerado ou vendorizado. |
| Reprodução fixada do build e hashes dos arquivos no tar | Vínculo entre os insumos inventariados, os bundles emitidos e o artefato promovido. | Igualdade de bytes demonstra reprodução. A compatibilidade depende do inventário e dos textos upstream. |
| Atribuição dirigida de intervalos | Identidade de uma contribuição que continua ambígua após conferir o grafo, os insumos e as saídas. | Aplicar quando possa revelar um componente adicional ou alterar a licença ou o aviso necessário. |

Para os quatro bundles de `next-server`, use as três primeiras evidências em conjunto. Exija no relatório:

1. Identidade do tarball upstream e da revisão, receita e toolchain fixadas, com registro verificável das alterações do projeto. Compare os quatro JS e os quatro mapas com os hashes das emissões reproduzidas. Vincule cada arquivo distribuído ao inventário do tar.
2. Inventário fechado por bundle com módulos efetivamente emitidos e seus insumos, código vendorizado, runtime ou templates emitidos por ferramentas e destinos externos. Use os registros da compilação, mapas e configuração upstream em conjunto. Para imports dinâmicos, documente os alvos alcançáveis na configuração entregue. Se uma contribuição não puder ser vinculada a um componente inventariado, mantenha o achado aberto e use a inspeção dirigida.
3. Para cada componente, origem e versão ou revisão, licença upstream admissível e avisos aplicáveis com conteúdo e hash conferidos na extração final. Inclua a declaração de dependências. Componentes de origem ou licença desconhecida, licenças incompatíveis, avisos ausentes e divergências de hash continuam bloqueantes.
4. CI e pré-release integral Linux do mesmo SHA publicado. Confirme lockfile, inventário físico, avisos, smoke e limites do runtime. A promoção usa o digest do mesmo tar e exige `eligible: true` no relatório.

O timebox de 01/12 é de **12h42 a 13h27 BRT** para comparar os métodos e decidir a próxima prova. A1 adota o critério por componente. A5 usa a reprodução já obtida e verifica se o inventário fecha antes de emitir um parecer. Se ainda faltar evidência, preserve o `unknown-component`, indique qual contribuição não foi identificada e faça somente a investigação dirigida que possa resolvê-la. O candidato de `5c7ca33` continua `eligible: false`. [Pré-release Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46678216904) · [Replay dos quatro bundles](q10/next-server-replay.md#replay-dos-quatro-bundles)

Na rodada de 01/12, A1 verificou pelo `pacote` do npm 11.11.0 duas assinaturas do registro e a atestação SLSA de `next@16.4.6`. A atestação vincula o SHA-512 do pacote upstream ao workflow de publicação de `vercel/next.js`, à tag `v16.4.6` e ao commit `54b876b6b161b0ecda19562eb264bec637e60d6d`. Os mapas fixados classificam todos os caminhos declarados, com 335 fontes em cada App Page, 161 em App Route e 129 em Pages. A vedação para fechar o gate continua sendo qualquer contribuição sem componente identificável ou sem aviso aplicável. [Atestação do registro npm](https://registry.npmjs.org/-/npm/v1/attestations/next@16.4.6) · [Inventário dos mapas](q10/next-server-map-inventory.json)

Dentro do timebox, A1 reexecutou em leitura a auditoria ainda local de A5 sobre o replay `46675798138`. Os dois testes passaram. Na captura pré-minificação, a auditoria confirmou 321 fontes Next e 35 vendorizadas em cada App Page, 159 e 7 em App Route, e 129 e 4 em Pages. Cada bundle teve cinco templates Rspack identificados e zero rótulos externos sem identificação. A1 também conferiu o SHA-256 do aviso MIT de `react-loadable@5.5.0` identificado na adaptação distribuída em Pages. A inclusão desse aviso no tar final e a identificação de contribuições geradas fora das listas ainda precisam de prova. O `unknown-component` permanece bloqueante. [Replay Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46675798138) · [Fonte Next verificada](https://github.com/vercel/next.js/blob/54b876b6b161b0ecda19562eb264bec637e60d6d/packages/next/src/shared/lib/loadable.shared-runtime.tsx) · [Aviso upstream](https://github.com/jamiebuilds/react-loadable/blob/v5.5.0/LICENSE)

## Histórico inicial

Base de trabalho `e710651b431164c23dbc46d37285588949aef794`, branch `test/reliability-core`. S01 tem [evidência no bootstrap](../docs/evidence/bootstrap-local.md). O diff entre o SHA hospedado e a base de Q10 contém apenas [o registro de S02](s02-sepolia.md). S02 permanece bloqueado por recursos e é independente do aceite de CI em Q10.

## GitHub Actions

O workflow [Bootstrap checks](../.github/workflows/bootstrap.yml) roda em push e PR no Ubuntu 24.04, com permissão `contents: read` e checkout sem persistência de credenciais. O job `offline` executa validação do código, testes e build. O job `licenses` lê o lockfile sem instalar pacotes. O workflow observado não define publicação de runtime.

O [run 46353915439, tentativa 1](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46353915439) concluiu com falha em 30/11/2026 às 04:34:07 UTC. Foi disparado por push em `main` no SHA `75e40f0eb0f1d627dc1732954b38491f7fa7d0df`. A consulta `gh run view 46353915439 --repo 01110100chony/glinalab-laplace --json conclusion,event,headBranch,headSha,attempt,createdAt,updatedAt,url` retornou a URL canônica acima em `glinalab-hackaton`. A divergência de nome foi observada também na listagem do workflow. A consulta de artefatos do run retornou zero entradas.

| Job | Resultado observado |
|---|---|
| [offline · 141633455450](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46353915439/job/141633455450) | Passaram `npm ci`, lint, typecheck, testes unitários e de providers, fixtures, validação estrutural dev, build, os três testes Playwright e Foundry (formatação, um teste e snapshot). |
| [licenses · 141633455202](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46353915439/job/141633455202) | `npm run licenses:check` falhou com código 1 e 14 entradas LGPL. A execução local reproduziu os 14 diagnósticos. |

Os checks do job `offline` se aplicam ao SHA base de Q10 porque a única diferença é documental. O workflow continua com `licenses` bloqueante. As consultas foram somente de leitura.

## Inventário e risco

Next.js `16.4.6` declara `sharp` como opcional. O lockfile resolve `sharp@0.35.6` (Apache-2.0) e os binários opcionais. Em Linux x64 glibc, `@img/sharp-linux-x64@0.35.6` (Apache-2.0) referencia `@img/sharp-libvips-linux-x64@1.3.5` (LGPL-3.0-or-later). O gate aponta dez variantes de `@img/sharp-libvips-*@1.3.5`, três de `@img/sharp-win32-*@0.35.6` com licença composta e `@img/sharp-wasm32@0.35.6` com Apache-2.0, LGPL-3.0-or-later e MIT. A lista decorre das entradas resolvidas para várias plataformas. O inventário original permanece em [docs/dependencies.md](../docs/dependencies.md).

`images.unoptimized: true` controla a otimização. O npm resolve os opcionais pelo lockfile. A instalação existente em Windows x64, com o mesmo SHA-256 de lockfile (`e862c39342241d528aa4b3702f128dbaee8ad37e49d554e1bd283e39243d6c76`), contém `@img/sharp-win32-x64/lib/libvips-42.dll` (19.243.008 bytes) e `@img/sharp-wasm32/lib/sharp-wasm32-0.35.6.node.wasm` (8.638.117 bytes). Os dois pacotes são `0.35.6` e fornecem arquivo `LICENSE`. Uma entrega que copiar esse `node_modules` incluirá os dois binários. O checkout usa `next build` e `next start`, sem configuração standalone. A verificação do runtime efetivamente distribuído está bloqueada pela ausência de artefato publicado ou imagem identificada. O host e seu mecanismo de empacotamento seguem pendentes em S02.

## Estratégia para A1 verificar no alvo de entrega

1. Fixar plataforma, Node 24.14.1 e npm 11.11.0. Extrair `git archive <SHA>` em dois diretórios descartáveis. No primeiro, executar `npm ci` e `npm run build` com `NEXT_TELEMETRY_DISABLED=1`. Usar uma lista de inclusão para montar o pacote final. Manter ferramentas de build, fixtures, logs, bancos locais e arquivos de configuração com segredos fora da entrega.
2. No segundo diretório, executar `npm ci --omit=dev --omit=optional` e comparar o hash SHA-256 do lockfile antes e depois. Copiar `apps/web/.next` do primeiro diretório. No pacote final, incluir os arquivos de aplicação e os destinos de links de workspace exigidos pelo runtime. O npm retém os opcionais no lockfile. A remoção dos opcionais também afeta SWC e precisa de validação no alvo. [Documentação de npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci/#omit)
3. Inventariar o pacote final extraído, incluindo dependências vendorizadas, arquivos nativos, WASM, licenças compostas e, se fizerem parte da entrega, o runtime Node e todas as camadas da imagem. Verificar nomes em `package.json` e caminhos em toda a árvore, inclusive dependências aninhadas. Exigir ausência de `sharp`, `@img/sharp*`, `*libvips*`, `*sharp*.node` e `*sharp*.wasm`. Relacionar cada componente a versão, licença e evidência. Copiar `LICENSE`, `NOTICE` e atribuições aplicáveis dos componentes efetivamente distribuídos. Registrar o digest do artefato e do inventário.
4. A partir da extração isolada na plataforma de entrega, iniciar com `npm run start --workspace @lapllace/web -- --hostname 127.0.0.1 --port 3187`. Exigir HTTP 200 em `/` e `/api/health`, com `status: "ok"` e `schemaVersion: "1"` no health do bootstrap. Na versão de entrega, repetir o smoke dos fluxos incluídos e a persistência SQLite com o volume do host.
5. Manter `npm run licenses:check` bloqueante. O gate atual verifica o lockfile e continuará vermelho com a simples omissão física. Se A1 aprovar a estratégia e o ensaio no alvo passar, integrar o inventário dos pacotes resolvidos com uma verificação bloqueante do artefato e de seus notices. Se o pacote de fontes ou as instruções entregues também precisarem excluir a resolução ou a instalação desses componentes, A1 precisa propor uma mudança de dependência ou build sob seu ownership e atualizar o lockfile. A prova do runtime dá cobertura apenas ao artefato testado. [Edital recebido, itens 9.5 e 13.5](../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026.pdf)

## Primeiro ensaio local

Em Windows x64 com Node 24.14.1 e npm 11.11.0, `git archive` permitiu preparar cópias isoladas do SHA base. O ensaio fez dois ciclos de `npm ci --offline --no-audit --no-fund`, com `npm ci --omit=dev --omit=optional --offline --no-audit --no-fund` em paralelo no primeiro ciclo. As instalações foram interrompidas sem concluir. Na segunda tentativa, a instalação completa ainda estava em extração após cerca de cinco minutos, com acertos confirmados no cache local. O build novo, a inspeção de uma instalação reduzida completa e o smoke da extração ficam registrados como `skipped`. O build hospedado comprova a instalação padrão do bootstrap, e a distribuição continua sem prova de aceite.

Para fechar Q10, A1 precisa identificar o artefato ou definir o empacotamento do alvo, executar a inspeção e o smoke acima e aprovar o tratamento das 14 entradas do lockfile antes de publicar. A revisão dos notices depende do inventário desse pacote final.

## Candidato Windows x64 com o build integrado

O segundo dispatch partiu de `45edda7fb82b6cacf3fe526427d0df333ba3f12b` em `test/reliability-core`. A1 forneceu o build web de `c1784b80cd691a563125c35e26573f3dfb20a61a`, com `BUILD_ID` `n-bfDYENoxEvk7oM-9uPr`. O lockfile do build e o da branch têm o mesmo SHA-256 registrado acima. Ambiente do ensaio `win32/x64`, Windows `10.0.19045`, Node `24.14.1` e npm `11.11.0`.

Em uma extração própria, `git archive` do SHA integrado forneceu os manifests dos workspaces, lockfile, configuração e os arquivos de `apps/web`, `packages/contracts-api` e `packages/server` usados no ensaio. A cópia da `.next` forneceu 156 arquivos (5.822.213 bytes) e excluiu cache, diagnósticos, tipos gerados e traces de execução e build. O `.next` original foi usado para leitura. Fixtures, holdout, logs de instalação e os scripts do ensaio ficaram fora do candidato. As dependências do candidato foram extraídas do cache npm com `npm ci --omit=dev --omit=optional --offline --no-audit --no-fund`.

A instalação terminou com código `0` em 13m46s. A contagem de arquivos em `node_modules` subiu de 4.826 para 7.811, 13.443 e 19.444 durante as amostras, apesar dos intervalos sem novas linhas no log. `npm ls --omit=dev --omit=optional --all --json` terminou com código `0`. O lockfile instalado registra 34 pacotes npm de terceiros e seis links de workspaces. Entre os pacotes físicos estão `next@16.4.6`, `react@19.3.1`, `react-dom@19.3.1`, `viem@2.58.8`, `@openzeppelin/contracts@5.7.0` e `ajv@8.20.0`. A instalação contempla os workspaces declarados na raiz.

### Inventário da extração

O manifesto abrange 24.370 arquivos (259.125.806 bytes) e seis links internos. Seu SHA-256 é `9da2ae4dc1e1686e8f238baa4effe2cfd39a55cfa3a05bf008228816a4e67934`. O JSON contém listas ordenadas de `[caminho relativo, bytes, SHA-256]` para arquivos e `[caminho relativo, destino relativo]` para links. O SHA-256 do lockfile permaneceu `e862c39342241d528aa4b3702f128dbaee8ad37e49d554e1bd283e39243d6c76`. Os 156 arquivos da `.next` conferiram byte a byte com o build fornecido.

O exame de nomes, manifests e assinaturas de arquivo encontrou zero pacotes `sharp` ou `@img/sharp*`, zero binários `libvips` e zero DLL, `.so`, `.node`, ELF, PE ou Mach-O. A resolução local também retornou `MODULE_NOT_FOUND` para `sharp`, `@img/sharp-win32-x64`, `@img/sharp-wasm32`, `@next/swc-win32-x64-msvc` e `typescript`. `apps/web/.next/next-server.js.nft.json` reteve 86 referências do build padrão a caminhos de `sharp` e seus opcionais. Os caminhos referenciados ficaram ausentes do candidato. Uma montagem baseada nesse trace precisa verificar a árvore que realmente será incluída.

Os quatro WASMs encontrados ficam em `node_modules/next/dist/compiled/`.

| Caminho relativo a `dist/compiled` | Bytes | Declaração no manifest vendorizado |
|---|---:|---|
| `@mswjs/interceptors/ClientRequest/llhttp/llhttp.wasm` | 61.045 | `@mswjs/interceptors`, MIT |
| `@vercel/og/resvg.wasm` | 1.378.357 | `@vercel/og@1.0.1`, MPL-2.0 |
| `@vercel/og/yoga.wasm` | 71.736 | `@vercel/og@1.0.1`, MPL-2.0 |
| `source-map08/mappings.wasm` | 48.693 | `source-map08`, BSD-3-Clause |

**O candidato contém `@vercel/og@1.0.1` sob MPL-2.0.** Além do manifest e dos WASMs, a árvore contém `index.node.js`, `index.edge.js` e o texto da Mozilla Public License 2.0 em `dist/compiled/@vercel/og/LICENSE`. Esse pacote vendorizado acompanha o tarball de `next@16.4.6` e não tem entrada própria no lockfile. A omissão de opcionais elimina os artefatos identificados de `sharp` e `libvips`, porém a estratégia continua insuficiente para o critério de licenças de Q10.

A busca encontrou 165 arquivos com nomes de licença, copyright, atribuição ou documentação de terceiros, incluindo duas páginas de documentação do Next com `third-party` no nome. Nenhum arquivo com basename `NOTICE*` apareceu. `@next/env`, `@openzeppelin/contracts` e `client-only` declaram MIT sem arquivo de licença na raiz de cada pacote instalado. Em OpenZeppelin, `utils/math/Math.sol` traz `SPDX-License-Identifier: MIT`. Os notices finais dependem dos componentes selecionados por A1 e da confirmação de suas atribuições. O inventário discrimina os manifests de pacotes resolvidos e as cópias vendorizadas, com caminho, versão quando declarada e licença.

### Smoke e aceite

Foi reservada a porta local `59941`. A tentativa de A5 de executar `node <candidato>/node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 59941` a partir de `apps/web`, com ambiente reduzido e sem dados reais, terminou com `spawn EPERM` (`errno -4048`). O processo Next não iniciou. A5 preservou o erro e encerrou o ensaio com os probes HTTP de `/` e `/api/health` marcados como `skipped`.

Evidências locais preservadas na pasta `q10-runtime-evidence` do scratch Orca: `q10-files.json`, `q10-inventory.json`, `q10-npm-tree.json`, `q10-smoke.log` e scripts de inventário, verificação e smoke. A extração está na pasta temporária `lapllace-q10-runtime-f35877a8/runtime`.

### Verificação de A1

A1 confirmou os hashes do manifesto e do lockfile, e encontrou fisicamente o manifest, o `LICENSE` e os dois WASMs de `@vercel/og` na extração. Os diretórios `node_modules/sharp` e `node_modules/@img` estavam ausentes no nível raiz.

No ambiente de A1, o mesmo build iniciou com Node 24.14.1 e `next start --hostname 127.0.0.1 --port 60344`. O Next registrou `Ready in 9.9s` e iniciou tentativa de baixar `@next/swc-win32-x64-msvc`. O probe de `/api/health` terminou sem resposta no prazo. O probe de `/` ficou `skipped`. A1 encerrou o processo e confirmou que o hash do lockfile permaneceu igual. O candidato segue sem smoke HTTP verificado.

O [run 46363336382](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46363336382) para `12d1e34` concluiu com `offline` aprovado e `licenses` reprovado na etapa `npm run licenses:check`.

A1 precisa escolher a forma final de empacotamento, tratar a dependência vendorizada MPL-2.0, verificar o funcionamento sem baixar componentes no start, revisar os notices e repetir o inventário e o smoke no alvo autorizado. O candidato foi montado somente em Windows local e a entrega segue sem host identificado. O gate de licenças segue bloqueante, com as 14 entradas do lockfile já registradas. S02 e C11 são independentes desta entrega.

## Candidato standalone após provisionamento

A1 verificou no Railway a instância existente em `production`, deploy anterior de `12d1e34` e volume de 500 MB em `/data`. A persistência dentro do contêiner requer acesso ao shell do serviço. A leitura de status não fez redeploy.

`LAPLACE_BUILD_STANDALONE=1 npm run build` gerou a árvore rastreada pelo Next. A extração com `node scripts/stage-web-runtime.mjs <diretório-novo>` copia os assets, exclui os pacotes/arquivos identificados de sharp e OG, reúne textos de licença disponíveis no ambiente de build e emite inventário. Em Windows x64, o inventário registrou 65 manifests e zero binários nativos/WASM. Sete manifests exigem revisão de licença ou atribuição. O SHA-256 do inventário é `ef478122faf7b94c670762dabed90d17a93de9ff1dcc56272730b449240f6449`.

O smoke da extração, com Node 24.14.1 e SQLite descartável, retornou 200 em `/`, `/api/health` e um chunk estático. `POST /api/demo-sessions` retornou 201 com fonte `synthetic` e criou o banco isolado. Os logs da inicialização não registraram download de SWC. O teste cobre os arquivos da extração Windows e não comprova persistência no Railway, conformidade dos sete manifests, runtime Linux ou transferência real.

### Ensaio Linux

A1 extraiu o SHA `afd160c301da50db51f3c3612a3e4e4c3585f137`, instalou com `npm ci` e montou o standalone em Linux amd64, Node 24.14.1 e npm 11.11.0. O build usou a imagem oficial Node fixada em `sha256:e484ae3f1e3c378021c967fd42254f343c302a9263e412280eac32bf5bca7008` como ferramenta de ensaio.

- SHA-256 de `runtime.tar`: `ffae2dc85b1912860973dee919f3d0086b266b3122a6390e89d9caafd00c23bc`.
- SHA-256 de `runtime-inventory.json`: `aa08c8dd4ca358220804ef4bde629cb16cecef5e7d5f45c90100fbd401c360ea`.
- Inventário com 65 manifests, zero binários nativos ou WASM avulsos e sete pendências de licença ou aviso. A análise posterior encontrou WASM incorporado no JavaScript, com atribuição registrada no [relatório de avisos](q10-notice-sources.md#conteúdo-vendorizado-carregado-por-edge-runtime-primitives).
- Em outro contêiner, sem rede e com limite de 536.870.912 bytes (512 MiB), `node scripts/smoke-web-runtime.mjs <runtime>` passou. Health, página e asset retornaram 200. Lease sintético retornou 201. Após reiniciar o processo sobre o mesmo SQLite descartável, a segunda tentativa retornou 503 de pool ocupado, confirmando persistência local.

O gate de licenças segue bloqueante. A entrega exige revisar os sete avisos, validar o pacote Linux do commit de entrega com os assets de U10 e repetir o smoke no Railway. A imagem Node do ensaio identifica a ferramenta usada, e o digest de runtime identifica o payload da aplicação testado.

Na revisão dos avisos, `npm pack --ignore-scripts` localizou `LICENSE.md` nos três tarballs publicados das versões observadas de `@edge-runtime/cookies`, `@edge-runtime/ponyfill` e `@edge-runtime/primitives`. A cópia vendorizada de `busboy` fornece o texto MIT em `LICENSE` apesar do manifest incompleto. Os tarballs de `@next/env@16.4.6` e `client-only@0.0.1` declaram MIT e não trazem texto próprio. A cópia vendorizada de `string-hash` declara CC0-1.0 e não traz aviso ou versão. Complete as atribuições, confira as versões e vincule as fontes ao pacote refeito antes de aprovar.

O empacotador inclui os avisos originais coletados em `THIRD-PARTY-NOTICES/` e os identifica por SHA-256 no inventário. O complemento de A5 vinculou os 18 WOFF2 de U10 aos seus tarballs e confirmou dois WASMs MIT de llhttp embutidos em `primitives/load.js`. Preserve o marcador `client-only` enquanto `styled-jsx` carregar seu entrypoint. Ainda faltam a atribuição verificável do marcador e a decisão sobre distribuir as fontes OFL conforme os itens 9.5 e 13.5 do edital. O aceite requer revisar todos os componentes do pacote Linux final com U10 e B11, além de smoke e persistência no Railway. [Proveniência dos avisos](q10-notice-sources.md)

No candidato Windows que inclui U10, A1 conferiu os hashes dos 17 textos e do relatório de procedência empacotados, além da presença dos 18 WOFF2. O inventário tem SHA-256 `bc36848c1569aabda60661daa7f33a29d81b8d1714d4ee76d35c7616280e566d`. O smoke retornou 200 para health, página e asset, e 201 para um lease sintético. Após reiniciar o processo sobre o mesmo SQLite, a segunda tentativa retornou 503 de pool ocupado. `npm run licenses:check` manteve código 1 com 14 entradas opcionais sob revisão. Este ensaio não é a validação do artefato Linux final.

## Check bloqueante da extração

`node infra/q10/check-runtime.mjs <runtime-extraído> [checkout-do-build]` usa o formato do empacotador em `6850ba0`. O checkout de referência deve estar fora da extração e conter a instalação do build e os avisos versionados. O padrão é a raiz do próprio repositório. O check lê a árvore física, reconcilia manifests, avisos adjacentes, binários avulsos, pendências e os hashes de `THIRD-PARTY-NOTICES/` com `runtime-inventory.json`. Compara os bytes dos avisos aos arquivos do checkout de referência e lista os SHA-256 observados no JSON de saída. Um arquivo ausente, uma identidade de pacote não confirmada, divergência ou licença pendente gera código 1. As declarações reconhecidas são as seis observadas na árvore desta auditoria, com conferência de identidade e aviso por caminho. A presença de um aviso centralizado preserva a evidência e a atribuição disponíveis. As pendências do manifesto ou do texto adjacente seguem bloqueando até A1 vincular a proveniência ao componente físico.

O SHA-256 de conteúdo resume as linhas JSON ordenadas por caminho relativo, com tipo e SHA-256 dos arquivos regulares ou destino resolvido dos links internos válidos. O check reconhece packages por manifests na árvore de dependências, incluindo os compilados do Next, e sinaliza caminhos dessa árvore sem inventário próprio. Também verifica nomes de arquivos WASM/nativos e assinaturas comuns. Bundles arbitrários exigem evidência adicional sobre o conteúdo incorporado, como a verificação já feita para llhttp. O check de `client-only` resolve o marcador padrão a partir de `styled-jsx`, exige o destino vazio dentro da extração e mantém a pendência aberta. A presença física de fontes mantém a revisão OFL aberta conforme os itens 9.5 e 13.5 do edital. [Proveniência dos avisos e fontes](q10-notice-sources.md) · [Edital recebido](../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026_texto_extraido.txt#L218)

| Verificação | Resultado |
|---|---|
| Fixtures no formato do empacotador | `node --test --test-isolation=none infra/q10/check-runtime.test.mjs` passou 7/7. Exercitou aviso central e adjacente ausentes, adulteração com e sem atualização do inventário, pacote excluído fisicamente incluído, componente sem manifest, manifesto sem licença, fonte e preservação/resolução do marcador. |
| Extração Windows x64 anterior com U10 | Node 24.14.1, Next 16.4.6, build ID `IMvgb9-2rmlyxrUKjXjv8`. O check retornou 1. Os 65 manifests corresponderam ao inventário. Os 77 arquivos de aviso, 18 centralizados e 59 junto às dependências, conferiram com a cópia de referência em `C:/projetos2026/glinalab-laplace/glinalab-laplace` no HEAD observado `9efa7f21841cb302b3364a2c465471eaa750b815`. SHA-256 do inventário `bc36848c1569aabda60661daa7f33a29d81b8d1714d4ee76d35c7616280e566d`. SHA-256 de conteúdo `2aeb257d09b9fe1d970b0199292dd0d851d6da5741f346b3d609bf8683c4c2f5`. |
| Bloqueios físicos observados na mesma extração | `client-only` presente, 18 fontes WOFF2, seis packages sem texto adjacente, licença ausente no manifest de `busboy` e dois caminhos compilados sem manifest próprio, `node_modules/next/dist/compiled/image-detector` e `node_modules/next/dist/compiled/next-server`. A identificação e atribuição desses dois caminhos ficam com A1. O check não sinalizou `sharp`, `libvips`, OG ou binário/WASM avulso. |
| Gate do lockfile | `npm run licenses:check` retornou 1 com as 14 entradas opcionais já registradas. O `package-lock.json` da base de integração e do checkout de referência tinha SHA-256 `e862c39342241d528aa4b3702f128dbaee8ad37e49d554e1bd283e39243d6c76`. As entradas opcionais do lockfile e os achados físicos permanecem gates independentes. |
| Smoke e candidato de entrega | Reutilizado o smoke de A1 da extração Windows acima. Nesta rodada, o Docker Desktop estava sem engine Linux e a enumeração do WSL retornou `E_ACCESSDENIED`. O build e o smoke Linux de `6850ba0` com U10 e B11 ficam pendentes. |

Para reproduzir a auditoria Windows, use a extração existente e as referências que foram comparadas:

```powershell
$runtime = Join-Path $env:TEMP 'lapllace-q10-u10w-409129ee13ee452e8c7ac019cdd125bc'
node infra/q10/check-runtime.mjs $runtime C:/projetos2026/glinalab-laplace/glinalab-laplace
```

Para verificar no Linux x64 do CI, use um checkout limpo do SHA de entrega com Node 24.14.1 e npm 11.11.0. Os três resultados ficam disponíveis mesmo quando um gate bloqueia. Compare o digest do conteúdo com o da extração que será distribuída.

```sh
set -eu
npm ci
NEXT_TELEMETRY_DISABLED=1 LAPLACE_BUILD_STANDALONE=1 npm run build
mkdir -p .local
run_dir="$(mktemp -d .local/q10.XXXXXX)"
runtime="$run_dir/runtime"
node scripts/stage-web-runtime.mjs "$runtime"

physical=0
node infra/q10/check-runtime.mjs "$runtime" "$PWD" > "$run_dir/runtime-check.json" || physical=$?
smoke=0
node scripts/smoke-web-runtime.mjs "$runtime" || smoke=$?
lockfile=0
npm run licenses:check || lockfile=$?

test "$physical" -eq 0 && test "$smoke" -eq 0 && test "$lockfile" -eq 0
```

A1 reproduziu as sete fixtures e o retorno 1 da extração Windows histórica. O próximo candidato de entrega usará pilhas de fontes do sistema sem distribuir os WOFF2 de U10. A decisão segue o requisito do edital sobre reciprocidade obrigatória e a condição 5 da OFL, que exige manter a licença ao distribuir os próprios arquivos de fonte. A4 recebe o corte de tipografia depois da consulta I10. Preserve a procedência dos assets já auditados. O gate exige verificar a ausência física dos WOFF2 no novo candidato antes do aceite. [Texto oficial da SIL OFL 1.1](https://openfontlicense.org/open-font-license-official-text/)

## Resultado do vínculo no snapshot Windows

O check atual emite `reviewedAttributions` somente quando identidade, caminho, conjunto físico de arquivos, hashes fixados do conteúdo e avisos, arquivos de referência do build e respectivos registros de inventário conferem. O inventário bruto do empacotador continua sendo reconciliado, inclusive a lista de pendências como foi emitida. O snapshot Windows x64 com Node 24.14.1, Next 16.4.6 e build `IMvgb9-2rmlyxrUKjXjv8` teve seis vínculos reconhecidos, 65 manifests e 77 avisos. O SHA-256 de conteúdo permaneceu `2aeb257d09b9fe1d970b0199292dd0d851d6da5741f346b3d609bf8683c4c2f5` e o do inventário, `bc36848c1569aabda60661daa7f33a29d81b8d1714d4ee76d35c7616280e566d`. Usei o checkout de referência observado em `555d34e7959b28335e8ed4eed1171fd77fda07f6`, que preserva os bytes do relatório `SOURCES.md` daquele pacote. [Proveniência e caminhos auditados](q10-notice-sources.md#vínculo-com-os-componentes-físicos)

| Resultado emitido pelo check | Quantidade | Observação |
|---|---:|---|
| `reviewedAttributions` | 6 | `@next/env@16.4.6`, cookies 6.0.0, ponyfill 4.0.0, primitives 6.0.0, busboy 1.6.0 com streamsearch 1.1.0 e string-hash 1.1.3. |
| `client-only-awaiting-review` e `package-license-text-missing` | 1 cada | Ambos em `client-only`. A resolução de `styled-jsx` conferiu com o marcador vazio. |
| `font-awaiting-ofl-review` | 18 | WOFF2 históricos de U10. A próxima extração precisa demonstrar sua ausência física após o corte de A4. |
| `unknown-component` | 2 | `image-detector` e `next-server` têm origem de build identificada e atribuição completa pendente. |
| `excluded-component` | 0 | Opcionais sharp/libvips da árvore do lockfile seguem sob revisão. O gate do lockfile permanece bloqueante. |

O check físico retornou 1. O teste focal, `node --test --test-isolation=none infra/q10/check-runtime.test.mjs`, passou 10/10 e cobre recusas por caminho, identidade, bytes, versão do Next e avisos divergentes. O lint focal e o lint do repositório passaram com ESLint 9.39.4 e a configuração do checkout A1. O plugin React usou a versão padrão de lint porque este worktree não tem a dependência instalada. Nenhuma extração Linux nova ou smoke foi executado nesta rodada. O candidato Linux final continua pendente.

Em uma cópia descartável desse snapshot, alterei separadamente o bundle de busboy, o manifest de busboy e o aviso de streamsearch. Também movi o diretório inteiro para um caminho vizinho. Cada alteração bloqueou o vínculo de busboy e deixou cinco vínculos reconhecidos. A restauração dos quatro casos voltou a reconhecer os seis e reproduziu o SHA-256 de conteúdo. O gate `npm run licenses:check` retornou 1 com 14 entradas opcionais.

## Tentativa de candidato Linux da base `b7c45a1`

A base `b7c45a1aebb9c520e5118b7b78e902129318e347` inclui os seis vínculos. Nesta sessão, a primeira sondagem `wsl.exe -d kali -- sh -c 'uname -m; command -v node; command -v npm; exit 0'` retornou `Wsl/Service/E_ACCESSDENIED`. A segunda sondagem, fora do sandbox do comando e incluindo a verificação de ferramentas e escrita em `/var/tmp`, retornou `Wsl/Service/E_UNEXPECTED` antes de iniciar o shell. A sondagem anterior de A1 havia obtido `x86_64`. A barreira desta execução ocorreu antes de obter ou executar Node Linux.

O `git archive --format=tar` da base foi preservado localmente em `q10-linux-b7c45a1/source.tar`, na área de scratch da sessão. O cabeçalho PAX registra o SHA acima. O tar tem 9.820.160 bytes e SHA-256 `cd824d9c3dcc11b5ded8836084be8eb18b3970941963a8b3a6e48047a674020d`. A listagem de 373 entradas exclui `debug.log`, diretórios de dependências e de build e arquivos locais de ambiente. O `.npmrc` versionado contém apenas `engine-strict` e `save-exact`. O SHA-256 do lockfile extraído é `e862c39342241d528aa4b3702f128dbaee8ad37e49d554e1bd283e39243d6c76`.

| Etapa | Resultado na base exata |
|---|---|
| Extração das fontes para verificação local | `tar -xf` passou no Windows. |
| Fixtures do check físico | `node --test --test-isolation=none infra/q10/check-runtime.test.mjs` passou 10/10 no Windows, Node 24.14.1. Log `fixtures-windows.log`. |
| Gate do lockfile | `npm run licenses:check` retornou 1 no Windows, npm 11.11.0, com 14 entradas opcionais. Log `lockfile-windows.log`. |
| Toolchain Linux, `npm ci`, build, staging e digest do candidato | Não executados. |
| Check físico, smoke Linux com SQLite descartável e uso sob limite de 512 MiB | Não executados. |

Os resultados Linux anteriores identificam outro SHA. Para esta base, os bloqueios conhecidos de `client-only`, da atribuição dos bundles e das fontes WOFF2 ainda precisam ser verificados no pacote extraído. O gate do lockfile permaneceu bloqueante também nesta rodada.

Na integração, A1 confirmou o digest do archive de A5 e criou um archive separado de `17d3f71`, limitado aos arquivos de build, runtime e auditoria. O ambiente Kali chegou a reportar x86_64, glibc 2.42 e as ferramentas de extração. As tentativas de converter o caminho e iniciar o shell de build retornaram `Wsl/Service/CreateInstance/E_UNEXPECTED` e `Wsl/Service/E_UNEXPECTED`. O build e o smoke Linux deste candidato seguem pendentes. Evidência local em `.local/coordination/q10-linux-17d3f71/`.

### Reprodução em Linux x64 de CI

A publicação oficial do Node.js 24.14.1 lista npm 11.11.0 e o SHA-256 `84d38715d449447117d05c3e71acd78daa49d5b1bfa8aacf610303920c3322be` para `node-v24.14.1-linux-x64.tar.xz`. O procedimento abaixo verifica o tarball e a plataforma reportada pelo binário antes da instalação do projeto. A ferramenta, as fontes, o cache npm, os logs e o runtime ficam em um diretório temporário isolado. Se houver uma cópia autorizada do tarball, aponte `Q10_NODE_TARBALL` para ela antes de executar. [Publicação oficial e SHASUMS](https://nodejs.org/en/blog/release/v24.14.1#shasums)

```sh
set -eu
sha=b7c45a1aebb9c520e5118b7b78e902129318e347
run="$(mktemp -d /var/tmp/lapllace-q10-b7c45a1.XXXXXX)"
printf 'Evidências em %s\n' "$run"
mkdir "$run/src" "$run/home" "$run/tmp"
git archive --format=tar --output="$run/source.tar" "$sha"
test "$(git get-tar-commit-id < "$run/source.tar")" = "$sha"
tar -xf "$run/source.tar" -C "$run/src"
if [ -n "${Q10_NODE_TARBALL:-}" ]; then
  cp "$Q10_NODE_TARBALL" "$run/node-v24.14.1-linux-x64.tar.xz"
fi

env -i HOME="$run/home" TMPDIR="$run/tmp" PATH=/usr/bin:/bin \
  /bin/sh -eu -s -- "$run" <<'SH'
run=$1
test "$(uname -m)" = x86_64
toolchain=node-v24.14.1-linux-x64
tarball="$toolchain.tar.xz"
cd "$run"
if [ ! -f "$tarball" ]; then
  curl -q --fail --silent --show-error --location --output "$tarball" \
    "https://nodejs.org/dist/v24.14.1/$tarball"
fi
printf '%s  %s\n' 84d38715d449447117d05c3e71acd78daa49d5b1bfa8aacf610303920c3322be "$tarball" | sha256sum -c -
tar -xf "$tarball"
export PATH="$run/$toolchain/bin:$PATH"
export npm_config_cache="$run/npm-cache"
export npm_config_userconfig=/dev/null npm_config_globalconfig=/dev/null
test "$(node -p 'process.platform + "/" + process.arch + " " + process.version')" = 'linux/x64 v24.14.1'
test "$(npm --version)" = '11.11.0'
{
  node -p 'process.platform + "/" + process.arch + " " + process.version'
  npm --version
  sha256sum "$run/source.tar" "$run/src/package-lock.json"
} > "$run/versions-and-sources.log"

cd "$run/src"
npm ci --no-audit --no-fund > "$run/npm-ci.log" 2>&1
NEXT_TELEMETRY_DISABLED=1 LAPLACE_BUILD_STANDALONE=1 npm run build > "$run/build.log" 2>&1
node scripts/stage-web-runtime.mjs "$run/runtime" > "$run/stage.log" 2>&1
tar -cf "$run/runtime.tar" -C "$run" runtime
sha256sum "$run/runtime.tar" "$run/runtime/runtime-inventory.json" > "$run/runtime.sha256"

physical=0 smoke=0 lockfile=0
node infra/q10/check-runtime.mjs "$run/runtime" "$PWD" \
  > "$run/runtime-check.json" 2> "$run/runtime-check.stderr" || physical=$?
node scripts/smoke-web-runtime.mjs "$run/runtime" > "$run/smoke.log" 2>&1 || smoke=$?
npm run licenses:check > "$run/licenses.log" 2>&1 || lockfile=$?
printf 'physical=%s\nsmoke=%s\nlockfile=%s\n' "$physical" "$smoke" "$lockfile" > "$run/status.log"
test "$physical" -eq 0 && test "$smoke" -eq 0 && test "$lockfile" -eq 0
SH
```

Para medir a memória, rode o smoke em um cgroup dedicado já disponível no executor, com limite confirmado de 536.870.912 bytes. Registre `memory.max` e `memory.peak` desse cgroup. Se o executor não oferecer esse isolamento, registre apenas o smoke funcional e mantenha a medição pendente.

## Atribuição de `image-detector` no snapshot histórico

Na base `cea2dffa33a5cf670a53f3590180eae1d606cce6`, a revisão atribuiu o `detector.js` publicado no Next 16.4.6 a `image-size@1.2.1` e ao bootstrap emitido pelo ncc/webpack. A extração Linux histórica, o snapshot Windows anterior e a tag oficial têm o mesmo SHA-256 para esse arquivo. A reprodução com a ferramenta fixada e o mapa de fontes gerado em scratch conciliou todo o arquivo após a normalização exclusiva dos IDs numéricos internos. O check exige os bytes originais e os três avisos MIT. [Fontes, hashes e inventário de módulos](q10-notice-sources.md#atribuição-de-image-detector)

O ensaio de integração usou uma cópia descartável do snapshot Windows x64 com U10, build ID `IMvgb9-2rmlyxrUKjXjv8`, Node 24.14.1. Atualizei somente a árvore de avisos e o índice de avisos na cópia, com a mesma estrutura do empacotador. O inventário teve SHA-256 `586de7e55fb6bb2bbf1c440b1e224a6856dd878e0c0ae3d94c7a7c660c513597` e o conteúdo, `ea25a46588e4bdf321cd90d2dc1feece52f066483e30922ac764cbcdbbea605a`. O check reconheceu sete atribuições, 65 manifests e 80 arquivos de aviso. Acrescentar um newline a `detector.js` invalidou seu SHA-256. Remover o aviso do Webpack e recalcular o índice também invalidou o vínculo. Cada mutação reduziu o total de atribuições reconhecidas a seis. Os originais foram preservados.

O check físico continuou bloqueado por 21 achados, dos quais 18 são WOFF2 históricos, dois se referem a `client-only` e um a `next-server`. O gate `npm run licenses:check` retornou 1 com 14 opcionais. As 11 fixtures do check e o lint focal passaram. Esta rodada verificou os bytes da extração Linux histórica e executou a auditoria de integração na cópia Windows. Build e smoke Linux do candidato de entrega continuam pendentes.

## Proveniência dos quatro bundles `next-server`

Na base `9e68a401298267a01e12c25ca7173e5eda8b7d1b`, a inspeção fixou os quatro JS do Next 16.4.6 e seus mapas de instalação por SHA-256. As extrações históricas Linux e Windows produziram o mesmo inventário, com 70 fontes distintas além dos caminhos agrupados como código Next. Três fontes incorporadas coincidem com vínculos Q10 anteriores. Os avisos de outras dependências embutidas, quatro adaptações em `src/` e cinco trechos de bootstrap permanecem em revisão. A varredura também encontrou `critters` como chamada condicional externa sem arquivo no snapshot, e um import configurável nos quatro bundles. [Inventário, hashes e pendências por origem](q10-notice-sources.md#inventário-dos-quatro-bundles-next-server)

`node infra/q10/inspect-next-server.mjs <node_modules/next-instalado> <runtime-histórico>` retornou o inventário anexado nas duas extrações. A tentativa com bytes alterados em um JS do snapshot foi rejeitada. O check físico ainda retornou 1 com `unknown-component` para `next-server` na cópia Windows já auditada para `image-detector`. As 11 fixtures e o lint focal passaram. `npm run licenses:check` retornou 1 por 14 opcionais. O candidato Linux pós-corte de fontes e o smoke de entrega seguem pendentes.

## Q10 na base `c22ec92`

A revisão dos quatro bundles `next-server` confirmou as seis reproduções ncc, os quatro módulos transitivos de p-queue e strip-ansi, os 52 arquivos dos canais React e os cinco templates Rspack. Os 16 avisos recuperados foram preservados em bytes de origem. O [manifesto de evidência](q10/next-server-attribution-evidence.json) tem SHA-256 `866902c7aad71dc711b3203486765d83482705917fc00b1dfc792ff2f80a47e9`. [Método e pendências](q10-notice-sources.md#revisão-dos-avisos-de-next-server)

Em cópia do snapshot Windows x64 `IMvgb9-2rmlyxrUKjXjv8`, atualizei a árvore e o índice de avisos com o formato do empacotador. O check reconferiu os 16 hashes, totalizou 96 avisos e manteve as sete atribuições já reconhecidas. SHA-256 do inventário `800b7906b25575237a793e04d02be569de890e2d4db8cb844abba4b5f3515afc` e do conteúdo `e37b1c691cbb8a6b2e6d7f9b9a3c7e3494b4eeb66e9c739eafdbf8c07e63dd50`. Os 21 achados continuam separados em 18 WOFF2 históricos, dois de `client-only` e um de `next-server`. O gate `npm run licenses:check` retornou 1 com 14 opcionais. Não houve nova tentativa de WSL, build Linux ou teste do candidato de entrega.

No próximo candidato Linux x64, rode o [procedimento de reprodução](#reprodução-em-linux-x64-de-ci) no executor autorizado, ajustando o SHA para o commit integrado com as fontes do sistema e estes avisos. Guarde o SHA-256 do tar e do inventário, o JSON do check físico, o smoke com SQLite temporário e o log separado do lockfile. Confirme a ausência física de WOFF2 e preserve a resolução padrão do marcador pelo Styled JSX. Reaplique `inspect-next-server.mjs` com os mapas da instalação se os quatro hashes pinados conferirem. Se o candidato mudar os bytes ou o conjunto dos bundles, gere um inventário novo antes de atribuir avisos. Revalide o destino do import configurável e a condição de `critters` no ambiente escolhido. Registre o limite e o pico do cgroup de 512 MiB quando esse limite estiver disponível. O smoke funcional e os dois gates produzem resultados independentes.

## Validação local independente de Q11 e Q12

| ID | Resultado focal nesta base | Evidência ainda exigida |
|---|---|---|
| Q11 | `node --test --test-isolation=none tests/unit/q11-concurrent-refresh.test.ts` passou. O teste usa dois leases com carteiras e contratos distintos em SQLite temporário. Exercita a mesma chave de idempotência em ambos, isola a leitura por hash, trava apenas o envio de Alice, verifica refresh durante envio e reconciliação lentos, reabre o handler e confirma `UNKNOWN` sem novo envio após timeout e nonce avançado sem recibo. Os 17 testes B11 de execução, HTTP e recibo reaproveitados passaram. As fixtures aplicam limites de envelope e fazem somente chamadas injetadas. | Repetir em dois contextos independentes do navegador no fluxo real de I10/I20. Registrar janela de leases, RPC lento, refresh e reabertura com o estado persistido. Conferir que os limites de gás e de exposição em wei do deployment correspondem ao envelope antes de assinar e registrar gas usado e preço efetivo do recibo onde houver envio. Nenhuma estimativa de Sepolia é inferida dos limites da fixture. |
| Q12 | `forge test --root contracts --offline --match-contract '^(AtomicityTest\|TransferRoutesTest)$'` passou 16/16 em Solc 0.8.39. C12 verifica identidade e allowance separadamente, fronteiras de validade e carência, concentração agregada de duas carteiras e saldo/allowance em reverts. C22 verifica revogação e restauração, disputa de allowance, saldo e tesouraria agregados, prazos e rollback após as três transferências. Os números de gás do runner incluem a montagem do teste. | I20 precisa ligar estado pré e pós, recibo ou revert, epochs e snapshots canônicos do mesmo cenário aos três fluxos on-chain e à interface. Registrar oferta/proposta, saldos e allowances sem mudança no caso revogado, uma liquidação no caso permitido e ausência de dupla liquidação. Rodar a suíte integral de contratos na integração. Sequências fuzz e autorização de ativação exigem a evidência própria dos gates seguintes. |

A reabertura local demonstra persistência do diário SQLite entre handlers. Persistência do volume após reinício do host permanece no checklist de S02. I10 e I20 exigem a execução real do backlog. Os cenários locais permanecem evidência de fixture e de Foundry. [Matriz de validação](../LapLlace_Execucao_v2/06_VALIDACAO_E_PONTUACAO.md) · [Critérios I10/I20](../LapLlace_Execucao_v2/05_PLANO_EXECUCAO_MULTIAGENTE.md)

## Pré-release Linux em uma execução

O [workflow Q10](../.github/workflows/q10-prerelease.yml) é manual e recebe um SHA completo aprovado por A1. O executor Linux x64 usa Node 24.14.1, npm 11.11.0, Python 3.12 ou superior e Docker com cgroup v2. O checkout do workflow fornece o verificador. Um checkout separado do candidato fornece apenas o SHA solicitado via `git archive`. O script confere HEAD, cabeçalho PAX e versões antes de usar as fontes. Nenhum pacote, log bruto ou banco é publicado pelo workflow. [Sintaxe de workflow](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) · [Limites de contêiner](https://docs.docker.com/engine/containers/resource_constraints/)

No executor já autorizado, com a revisão que contém este verificador e um checkout distinto da revisão aprovada:

```sh
candidate_sha=<SHA-completo-aprovado>
python3 -B infra/q10/prerelease.py "$candidate_sha" /var/tmp/q10-release-run /caminho/do/checkout-candidato
```

Use um diretório de saída novo e fora do checkout candidato. `release-report.json` registra estados, digests, contagem de achados, códigos HTTP e métricas de memória. Os logs detalhados ficam em `private-logs/` no executor. Preserve esses logs localmente conforme o runbook e compartilhe apenas a síntese sanitizada. O lockfile é verificado antes da instalação. O script ainda executa o check físico e o smoke se o lockfile falhar e a construção puder continuar. O check físico roda na extração do tar, verifica o inventário e mantém achados independentes. O tar rejeita caminhos sensíveis, escapes, membros duplicados, hardlinks e links para fora da árvore.

O smoke usa a imagem Node já fixada no histórico Q10, com rede desabilitada, runtime montado somente para leitura e SQLite descartável em `/tmp`. Exige os cinco resultados do smoke canônico, incluindo 503 de pool ocupado após reiniciar o servidor sobre o mesmo banco. Exige `memory.max=536870912`, swap zero, pico não superior ao limite e zero OOM kills no cgroup do contêiner. Essa persistência é do smoke local. O volume do host ainda precisa da verificação S02. `eligible` só é verdadeiro se todas as etapas passarem. [Métricas cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html#memory)

### Evidência e decisões abertas

Os seis registros novos no check são cópias físicas completas de bytes, cookie, nanoid, p-queue, path-to-regexp e strip-ansi. Cada registro fixa os três arquivos do componente, a identidade do manifest Next e os hashes dos avisos principais, transitivos e do bootstrap ncc/Webpack já comprovados. O conjunto `next-server` não entrou nos registros aprovados. A resolução do import configurável, a condição Critters e a cobertura integral de atribuição exigem evidência no alvo. [Registro exato](q10/reviewed-components.json) · [Proveniência](q10-notice-sources.md#revisão-dos-avisos-de-next-server)

| Pendência | Condição objetiva para A1 |
|---|---|
| `next-server` | Conferir os quatro hashes do candidato, os avisos por trecho, a configuração que determina os imports e a presença ou exclusão justificada de Critters. Só então avaliar regra por conjunto exato de arquivos e avisos. |
| `client-only` | Preservar o SHA do marcador exigido pelo Styled JSX. Só rever o bloqueio com upstream identificável e atribuição suficiente para a versão distribuída, ou com alternativa autorizada e novo smoke do consumidor. |
| WOFF2 | Aguardar integração das fontes do sistema e checar a ausência física no tar Linux. |
| Lockfile | Manter bloqueado enquanto as 14 opcionais estiverem sem decisão de A1 para o gate de dependências. A ausência física ou versão do snapshot não resolve este gate. |
| Memória, persistência e smoke | Aceitar somente medições e respostas do tar construído para o SHA aprovado. Conservar a verificação separada do volume do host. |

O tar de ensaio offline foi gerado com o snapshot histórico **Windows**, SHA-256 `5b8cd547afaa1dde1e5a1de46a5282c82223bac60b830333df758a3ac4a9b867`. A extração preservou o digest de conteúdo `e37b1c691cbb8a6b2e6d7f9b9a3c7e3494b4eeb66e9c739eafdbf8c07e63dd50`, o do inventário `800b7906b25575237a793e04d02be569de890e2d4db8cb844abba4b5f3515afc` e 65 manifests. O checker retornou 1 com 13 vínculos e os mesmos 21 achados. As 12 fixtures do checker, sete testes da pré-release e a validação YAML local passaram. O workflow e o smoke de 512 MiB seguem sem execução Linux nesta rodada. O lockfile retornou 1 com 14 opcionais.

### GitHub Actions · execução 46491275474

O job `verify` (`142104233749`) de 30/11/2026 terminou com `failure`, saída 1. Os dois checkouts conferiram `8055b4e2e673a2dca663d5eae99631f4943d08c6` no runner Ubuntu 24.04.5, imagem `20261122.23.1`. O setup de Node 24.14.1 x64 e npm 11.11.0 passou. A etapa do verificador registrou `source: failed` e `eligible: false`. `lockfile`, `install`, `build`, `stage`, `archive`, `physical`, `smoke` e `memory` ficaram `skipped`. A etapa de resumo passou. A consulta de artefatos retornou lista vazia. Esse run não gerou inventário de runtime, resposta HTTP, validação de persistência ou medição sob 512 MiB. [Run GitHub Actions](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46491275474/job/142104233749)

O resumo antigo não indicava qual subetapa de `source` falhou. O código passava `/dev/null` para `npm_config_userconfig` e `npm_config_globalconfig`. Em reprodução local com npm 11.11.0, dois papéis no mesmo arquivo vazio retornaram `double-loading config` e saída 1. Com dois arquivos vazios distintos, `npm --version` retornou `11.11.0` e saída 0. O verificador agora cria dois arquivos privados no diretório descartável e registra `sourceStep` com um valor fixo em falhas de plataforma, checkout, Node, npm ou archive. O stderr permanece em `private-logs/`. A fixação do npm no workflow é a mesma integrada por A1.

| Verificação local | Resultado |
|---|---|
| `git archive --format=tar` da base, leitura PAX com `tarfile` | SHA de commit confirmado. SHA-256 do tar de fontes `e6121a8ed224db1bfb1bc2dd8eab362e50a34517e537d7244916a8074246d234`. SHA-256 do lockfile extraído `e862c39342241d528aa4b3702f128dbaee8ad37e49d554e1bd283e39243d6c76`. |
| `python -B -m unittest discover -s infra/q10 -p prerelease_test.py -v` | 8/8. Exercita arquivos de configuração distintos, `sourceStep` sanitizado e independência do lockfile, check físico e smoke em fixture. |
| `node --test --test-isolation=none infra/q10/check-runtime.test.mjs` | 12/12. |
| `npm run licenses:check` | Saída 1, 14 entradas opcionais com licença sob revisão. O gate continua bloqueante. |
| `node infra/q10/check-runtime.mjs <extração-Windows-histórica> <referência-correspondente>` | Saída 1. O snapshot original repetiu 65 manifests, 96 avisos verificados, zero nativos, 13 vínculos e 21 achados. Os hashes do inventário e do conteúdo são os do ensaio offline acima. |
| Replay do aviso do DataLoader em cópia do mesmo snapshot Windows | O checker encontrou 97 avisos, incluindo todos os 17 do conjunto `next-server` com seus hashes. A cópia conservou 65 manifests, 13 vínculos e 21 achados. SHA-256 do inventário `236479802642dbd77b5c072711b0d1c3c727ed5efc8eaa150920a907d463502a` e do conteúdo `f6a45cbd69d1a9ee191436c66084a430eaccdeb130a36f473f909bac9d411b9b`. [Atribuição e aviso](q10-notice-sources.md#atribuição-adicional-do-agendador) |

Os 21 achados do snapshot Windows correspondem a 18 WOFF2, dois achados de `client-only` e um de `next-server`. O aviso acrescentado atribui somente a adaptação comprovada do agendador. A cobertura integral e os imports do conjunto `next-server`, a origem de `client-only` e a verificação do tar Linux continuam pendentes. Para a próxima execução autorizada, use o [comando do verificador](#pré-release-linux-em-uma-execução) com o SHA candidato e registre os três resultados separadamente, incluindo os cinco códigos HTTP, o limite, o pico e os OOM kills quando medidos. O run `46491275474` permanece vermelho.

### Linux x64 confirmado no run 46494132317

Para o SHA `c7f183a6d1500f8cd407db75740b022db11c0517`, o job `142114329498` concluiu fonte, instalação, build, stage e extração. O check físico e o lockfile falharam separadamente, com `eligible: false` e saída 1. O inventário registrou 65 pacotes, 97 avisos, 18 fontes, zero nativos e 13 atribuições reconhecidas. A síntese contou 21 achados, distribuídos em 18 fontes sob revisão OFL, um marcador `client-only`, um texto de licença adjacente ausente e um componente desconhecido. O tar e as listagens por caminho ficaram no executor. [Job GitHub Actions](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46494132317/job/142114329498)

| Evidência hospedada | SHA-256 |
|---|---|
| Archive de fontes | `6f699a9fad3107396963e3e7d3ba4d9a3fd2c94ecafe3b2cf53af522e137a9d9` |
| Lockfile | `b937aaf87610a502c3e01865b5af110bbc988918f37d67bc3c215da285a590f5` |
| Tar do runtime | `459ed422421947c9a891685777661ec55ff62f7fca1914c73eac683d178b59eb` |
| Inventário | `0dabe4a243131241a0b647ccdcfd34ef2014add245edba2f3c678ffb429c8b04` |
| Conteúdo da extração | `e1f3933f3b71dbf0ed7f98776c886dd5bce9b81ff4cebcfe7f876ef0e5c67219` |

O smoke sem rede registrou 200 em health, 200 na raiz, 200 no chunk, 201 na primeira concessão e 503 após reiniciar sobre o mesmo SQLite descartável. O limite foi 536.870.912 bytes, com pico de 89.071.616 bytes (84,95 MiB) e zero OOM kills. Persistência de volume Railway exige sua própria evidência. [Job GitHub Actions](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46494132317/job/142114329498)

A consulta de artefatos retornou lista vazia. A prova posterior de atribuição usa a extração histórica e os mapas fixados. A verificação do lockfile reproduziu as 14 ocorrências e a única entrada externa na família de sharp. [Marcador e bundles](q10-notice-sources.md#decisão-pendente-sobre-os-bytes-do-marcador) · [Proposta para os opcionais](q10-optional-decision.md)

O replay local em cópia Windows confirmou 99 avisos no inventário, incluindo os 19 de `next-server`, com 13 vínculos e 21 achados preservados. SHA-256 do inventário `899daca09efd72cd6c375a3664039e22c7ea0153fc82a22dc04ffeb89ef2a308` e do conteúdo `db671d3941abfe11f2d9899fbc170a43ba81828ffba87941af1d0c8b2054c899`. Os 19 hashes foram verificados, e acrescentar um byte a qualquer aviso divergiu do digest fixado. As 12 fixtures do checker passaram. O replay é evidência somente dos avisos e do comportamento do check sobre a cópia histórica.

### Correspondências físicas no run 46496850481

O job `142123943227` processou `d8ff3a75935e5d0f4b4e3a54c3bb93c9209dd053` em Linux x64. Comparei o conjunto exato de 26 caminhos do resumo com os pinos. Conferiram os quatro bundles, os 19 avisos e os dois arquivos regulares de `client-only`. `error.js` veio como `null` no relatório de arquivo regular. A configuração serializada indicou `customCacheHandlers=false` e `optimizeCss=false`. As correspondências dos bytes observados ficam confirmadas. A atribuição integral de `next-server` e o aviso autêntico de `client-only` seguem sob revisão. [Pinos dos bundles](q10/next-server-map-inventory.json) · [Pinos dos avisos](q10/next-server-attribution-evidence.json) · [Resumo hospedado](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46496850481/job/142123943227)

O tar `dc48175f8ad5db265acecd2ec79b1cf7d166ad9532db3a07eced972face4962e` gerou inventário `8933baa8d760305b43db6e67faf2064f36f6e561078c3f0a4711615957cda363` e digest de conteúdo `b06ba622b5e40f6e8eeae13b11f7a5327b8bb7f1c894c4433925a75c9797377d`. Foram 65 pacotes, 99 avisos, 18 fontes, zero nativos e 21 achados. O smoke, incluindo SQLite após reinício, passou sob 512 MiB com pico de 89.923.584 bytes e zero OOM kills. Os gates físico e do lockfile falharam. Esse run comprova o tar da instalação padrão. O [experimento de build sem sharp/libvips](q10-build-without-sharp.md) cobre separadamente a árvore usada para compilar.

## Receita de pré-release e decisão por componente · 961d26f

O [run de integração 46510729472](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46510729472) verificou `961d26f67e8edc615720f7840c0cc4cc23f4950b`. O job `offline` passou build, 16 testes Playwright, 77 testes Foundry e os dois passos dedicados de Anvil. O job `licenses` falhou independentemente. Esse workflow de integração não produziu o tar da pré-release. O candidato Linux mais recente com inventário, smoke e medição **é d8ff3a7**, descrito acima. [Job offline](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46510729472/job/142173008013) · [Job licenses](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46510729472/job/142173008115)

Use a mesma revisão para o controle de pré-release e para as fontes do candidato, em dois checkouts Linux x64, com Node 24.14.1, npm 11.11.0, Python 3.12+ e Docker cgroup v2 autorizado. Rode o comando abaixo uma vez por SHA depois de A1 fixar o candidato e confirmar o executor. O primeiro SHA abaixo é a base desta revisão. Troque-o pelo SHA congelado de entrega. A imagem do smoke está fixada em `prerelease.py`. O comando pode baixar a imagem fixada e resolver dependências do npm no executor. O smoke usa rede desabilitada e SQLite descartável.

```sh
set -eu
sha=961d26f67e8edc615720f7840c0cc4cc23f4950b
control=/caminho/do/checkout-controle
candidate=/caminho/do/checkout-candidato
test "$(git -C "$control" rev-parse HEAD)" = "$sha"
test "$(git -C "$candidate" rev-parse HEAD)" = "$sha"
test -z "$(git -C "$control" status --porcelain --untracked-files=no)"
out=$(mktemp -d)
printf 'Evidência Q10 em %s/result\n' "$out"
python3 -B "$control/infra/q10/prerelease.py" "$sha" "$out/result" "$candidate"
```

Conserve `release-report.json` como síntese compartilhável e as evidências completas no executor. Se a etapa falhar, retenha o relatório e o código de saída original. A publicação exige `eligible: true` com todos os gates em `passed`. Checks `skipped` indicam ausência de prova.

| Gate | Evidência do mesmo SHA |
|---|---|
| `source` | SHA em HEAD e no PAX do archive, digest de fonte, digest do lockfile, plataforma e versões. |
| `lockfile` | `private-logs/lockfile.log` e `private-logs/lockfile.stderr` registram o inventário npm e os achados. `src/package-lock.json`, no archive fixado, registra as arestas Next → sharp → variantes, versões, SRI e licenças. O resultado é independente da extração. |
| `install`, `build`, `stage` | Logs privados de cada etapa. Build standalone e empacotador fixados pelo checkout, incluindo notices originais. |
| `archive`, `physical` | `runtime.tar`, `extracted/runtime/runtime-inventory.json`, `private-logs/physical.log` com o conjunto por caminho e pinos publicados em `attributionEvidence`. Confirme digests do tar, conteúdo e inventário. O tar rejeita caminhos sensíveis e escapes. |
| `smoke`, `memory` | Health, raiz, chunk estático, lease e segunda concessão após reinício com o mesmo SQLite. Requer `200/200/200/201/503`, 536.870.912 bytes, swap zero, pico abaixo ou igual ao limite e zero OOM kills. O volume real tem evidência própria. |

### Decisões para integração

| Componente | Decisão verificável e responsável |
|---|---|
| WOFF2 | A base ainda tem 18 arquivos e `next/font/local` referencia os 18 em `apps/web/src/app/layout.tsx`. A4 deve substituir as três famílias por pilhas do sistema e retirar os imports/referências e os 18 assets do candidato com A1. Preserve os créditos auditados e as licenças aplicáveis a qualquer byte que ainda acompanhe a entrega. A5 verifica zero WOFF2, inclusive por assinatura, na extração do tar, e que o smoke alcança a página e o chunk. A publicação de fontes OFL exigiria decisão expressa sobre o edital. [Origem e termos OFL](q10-notice-sources.md) |
| `client-only@0.0.1` | Mantenha os dois achados até obter aviso de origem aplicável ou revisão expressa da distribuição dos dois arquivos idênticos ao tarball. A proposta alternativa de A1 é avaliar uma publicação upstream com o aviso completo ou um ajuste revisável no consumidor Styled JSX e nos aliases de ambiente. Qualquer troca exige preservar resolução padrão e recusa sob a condição de servidor, os testes de carga com e sem o marcador e novo tar. [Bytes e autoria publicada](q10-notice-sources.md#decisão-pendente-sobre-os-bytes-do-marcador) |
| `next-server` | O Linux `d8ff3a7` confirmou quatro hashes de bundles e 19 avisos, com handlers customizados e otimização Critters desativados. A1 deve exigir a revisão dos trechos remanescentes classificados como `src/` ou um inventário upstream de atribuições que cubra os mesmos quatro digests. Só depois registrar caminho e conjunto exato de avisos no verificador e testar recusa de bundle, aviso ou configuração divergente. [Evidência por arquivo](#correspondências-físicas-no-run-46496850481) |
| Opcionais e lockfile | A1 manteve as 14 ocorrências bloqueantes. Para um gate verde sob a política atual, avaliar uma distribuição Next com o edge opcional removido no manifesto upstream, com pacote fixado, regeneração pelo npm e diff de grafo revisável por A1. A1 deve monitorar manutenção e avisos desse pacote. Exigir instalação limpa, verificação do lockfile, zero componentes físicos vedados e smoke do novo SHA. A variante com omissão conserva a resolução e é só evidência de filesystem. [Arestas e decisão A1](q10-optional-decision.md) |

### Experimento Linux sem instalação de sharp

O [run 46498984756](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46498984756/job/142131471101) já executou o experimento para `e83e357435198b1f2fa22e20474dab5b1e1ceb63`. Terminou em `build-and-audit-passed` com 837, 838 e 899 manifests nas três inspeções. O resultado preserva a resolução de sharp no lockfile. O SHA-256 do entrypoint standalone foi `62f624b91dd84069cde439a1716febb37b341b9358a54811ad12fb18de3ce872`. Essa variante carece de tar, check físico completo e smoke/memória. A base e o artefato do run de integração permanecem evidências separadas. [Experimento e insumos fixados](q10-build-without-sharp.md)

A reprodução local no Windows parou em `sourceStep: platform`, saída 1, com as demais fases `skipped`. O archive local da base tem SHA-256 `725d416b05da9402e74373621455768ef82b12d40c9869fbdccf530bd6a6896b`. Passaram 13 fixtures Python da pré-release e do experimento e 12 fixtures do checker físico. `npm run licenses:check` repetiu a saída 1 com 14 ocorrências. A pré-release integral da base depende do executor Linux. Nenhum workflow adicional foi disparado nesta rodada.

## Correspondência por bytes e contrato de smoke · f083758

A pré-release agora registra três campos `attributionEvidence.byteMatches`. `clientOnly` exige os dois arquivos regulares exatos e seus digests. Um `error.js`, mesmo vazio, ou outra entrada no diretório invalida a correspondência. `nextServerBundles` exige o conjunto exato de quatro entradas regulares e seus hashes. `nextServerNotices` compara os 19 avisos fixados no manifesto de origem. Os indicadores comparam bytes e deixam o resultado físico e o gate do lockfile independentes.

A reprodução da extração Windows histórica, com o conjunto de avisos recomposto, confirmou os três indicadores, inventário `899daca09efd72cd6c375a3664039e22c7ea0153fc82a22dc04ffeb89ef2a308` e conteúdo `db671d3941abfe11f2d9899fbc170a43ba81828ffba87941af1d0c8b2054c899`. O run Linux `46496850481` já tinha reportado os 26 caminhos esperados como hashes ou null e configuração com handlers customizados e Critters desativados. O resumo antigo não trazia a enumeração integral dos diretórios. A próxima execução Linux mostrará também esse teste do conjunto exato. [Run Linux histórico](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46496850481/job/142123943227) · [Pinos e fontes](q10-notice-sources.md)

| Achado residual no replay | Condição para desbloquear |
|---|---|
| `client-only-awaiting-review` e `package-license-text-missing`, em `node_modules/client-only/package.json` | A origem e o conteúdo estão identificados. Exigir aviso MIT aplicável à edição 0.0.1 ou mudança revisada da dependência e do consumidor. A publicação no npm, o RFC e o MIT genérico de React ou Next não identificam o titular aplicável a esse pacote. |
| `unknown-component`, em `node_modules/next/dist/compiled/next-server` | Os avisos já têm vínculo com os trechos identificados. Exigir prova suficiente para os demais trechos incorporados e os destinos ativos de imports configuráveis, além da configuração e hashes do novo tar. Com essa prova, o checker pode reconhecer somente o conjunto revisado. |
| `font-awaiting-ofl-review`, 18 vezes | A base ainda referencia WOFF2. A4/A1 precisam entregar a substituição por fontes do sistema e a retirada dos bytes do candidato. Retenha os avisos e a proveniência auditada. |
| 14 ocorrências do lockfile | Exigir a nova origem de Next sem a aresta opcional para sharp e conferir o grafo regenerado por A1. Ausência no build experimental e no tar histórico não remove entradas do grafo. A base f083758 mantém o SHA-256 de lockfile `b937aaf87610a502c3e01865b5af110bbc988918f37d67bc3c215da285a590f5`. |

## Pré-release do Next materializado em `b6ac0b5`

O candidato `b6ac0b5b3a58eb70d64fa999ca5c87440efc6884` passou `licenses` e `offline` no run `46529847424`. O run de pré-release `46529920808` executou Linux x64 com Node 24.14.1 e npm 11.11.0. Passaram fonte, lockfile, materialização, instalação, build, stage, archive, smoke e memória. O gate físico retornou `failed` com `eligible: false`. [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46529847424) · [Consultar o job da pré-release](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46529920808/job/142240830640)

| Evidência do job | Observação |
|---|---|
| SHA-256 lockfile | `6da9f2d96cc56f9a114334d1861eaff9fb56ffbb80f20d80b2c239296cd84da6` |
| SHA-256 Next materializado | `279e1b659c46447b4fdbddc71c1c796232f785c4f954b0ac254e6750d47fa8f5` |
| SHA-256 tar extraído | `aa47329fe9303af9cbec0b609cd7e01ebaea4e78076a1592f212ab571c041ed4` |
| SHA-256 inventário e conteúdo | `411b1f8b64877b19454b62c5265798a721cb4d6739c0de95225a25535930ca99` e `625823b1953379b9eb72a78d3f6b271e880091025c5520374ed39670286eabf5` |
| Inventário físico | 61 pacotes, 95 avisos, 13 atribuições reconhecidas, 36 WOFF2 e zero nativos. Os bytes dos quatro bundles, dos seus 19 avisos e do marcador conferiram. |
| Smoke com SQLite descartável | `200` em health, `/` e chunk, `201` na primeira lease e `503` após reinício. Cgroup de 536.870.912 bytes, pico de 90.046.464 bytes e zero OOM kills. |
| Achados bloqueantes | 36 `font-awaiting-ofl-review`, `client-only-awaiting-review` e `package-license-text-missing` para o mesmo marcador, e `unknown-component` para `next-server`. |

Validei a correspondência das fontes com a tag e os externos resolvíveis no snapshot Linux histórico. O job de `b6ac0b5` fornece os hashes e flags de configuração da extração real. A consulta de artefatos do run retornou zero, então a inspeção local dos destinos externos usa o snapshot histórico. As fixtures verificam separadamente um JS alterado no mesmo caminho, um aviso alterado e um arquivo extra, sem liberar a atribuição. No próximo SHA integrado, verificar ausência de WOFF2, preservar os avisos aplicáveis e executar o inspetor sobre a extração real para obter os destinos por bundle. [Origens por bundle e condições de aceite](q10-notice-sources.md#correspondência-das-fontes-por-bundle-em-b6ac0b5)

A próxima pré-release roda o inspetor com `--runtime-evidence` sobre a extração que será testada. O campo `nextServerExternals` registra a resolução por bundle e o SHA-256 de cada arquivo encontrado. Imports não literais, ausentes ou externos à extração recebem estados explícitos. Use o resultado para verificar os avisos e as condições de carregamento. A elegibilidade segue sujeita ao check físico.

## Pré-release integrada sem WOFF2

O SHA `9cca33e4cc93e87feeacc9b505e6b6fef7c5651e` passou fonte, lockfile, materialização, instalação, build, stage, extração e smoke sem rede. O cgroup registrou pico de 92.278.784 bytes sob 512 MiB, sem OOM. O tar tem SHA-256 `938d6e7f02c0dcb60ce9ae1544a0b3d71fe8690e5b84f7cdb1d9388b8baccfbc`. Há 61 pacotes, 95 avisos, 13 atribuições reconhecidas, zero WOFF2 e zero binários nativos. [Pré-release do SHA](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46564901609)

O coletor de externos confirmou 23 destinos físicos com hash na extração, quatro chamadas não literais e um alvo ausente. O relatório não encontrou resolução fora da extração. O resultado físico marca `eligible: false` pelos três achados restantes, `client-only-awaiting-review`, `package-license-text-missing` e `unknown-component` em `next-server`.

A revisão independente confirmou os hashes e destinos por bundle contra o snapshot histórico. A configuração real tem `customCacheHandlers=false` e `optimizeCss=false`. Os quatro imports configuráveis ficaram inativos e `critters` ausente. No snapshot histórico, A5 conferiu avisos MIT de Next, React, React DOM e Styled JSX e Apache-2.0 de `fast-jwt` e `@opentelemetry/api`. Os avisos individuais desses externos foram conferidos no snapshot histórico, pois o run não publicou o tar. [Job Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46564901609/job/142361289696) · [Intervalos gerados](q10-notice-sources.md#intervalos-gerados-faltantes-na-base-5c7a203)

A revisão do smoke confirmou que a admissão lazy com desafio e origem é da composição provisionada. A pré-release usa o host offline, sem signer, manifesto ou RPC. No teste direto desse contrato, GET de desafio retornou 204, sem cookie e sem criar SQLite. O POST explícito criou a lease sintética com 201. Reabrir o host no mesmo SQLite preservou a ocupação e o novo POST devolveu 503/`SNAPSHOT_UNAVAILABLE`. Assim o smoke original continua compatível com a base. Esse teste local não mede o processo Next, cgroup ou duração em Linux.

Use a [receita integral por SHA](#receita-de-pré-release-e-decisão-por-componente--961d26f) no único run que A1 programar para o candidato. Confira primeiro o lockfile regenerado, a proveniência da versão Next e seus novos digests e notices. No mesmo SHA, confronte `runtime-inventory.json`, `physical.log`, código de saída e `runtimeTarSha256`. Exija zero componentes vedados, os cinco resultados HTTP e medição real sob 512 MiB com zero OOM kills. Este corte não recebeu o candidato de dependências de A1 e não executou uma nova pré-release hospedada. O experimento de sharp continua com a evidência própria já registrada.

Validação local do corte: 14 testes Python, 12 fixtures do checker físico, e sete testes Node de admissão, concorrência e persistência em um archive de f083758 com o teste independente atualizado. Lint e tipagem focal passaram. O archive local tem SHA-256 `6d0aa7afb5ff62d34d0d289b9f3e065bea5c1aaa02caa834a1b2015fee1abf9c`.

## Conferência independente do candidato sem WOFF2

O job `142361289696` de `9cca33e4cc93e87feeacc9b505e6b6fef7c5651e` confirmou zero fontes físicas, 95 avisos e os 19 pinos do conjunto `next-server`. O inventário tem SHA-256 `4d8e515abfbc0a5f6c3a30fce9bab44cc688bab8cce1d1f2aaf4fa6f61d61d63` e o conteúdo `8b3f2ae879fa9d99386af92650824fcd0ece2ddacbb8b5e7a2f0126d26fb5f39`. O smoke sem rede observou `200` em health, `/` e chunk, `201` na aquisição e `503` após reiniciar sobre o mesmo SQLite. O limite foi de 536.870.912 bytes, com pico de 92.278.784 bytes e zero OOM kills. `licenses` e `offline` passaram no mesmo SHA. O gate físico manteve `eligible: false` com três achados, dois do `client-only` e um do `next-server`. [Pré-release Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46564901609/job/142361289696) · [CI do mesmo SHA](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46564878025)

Comparei as chamadas e os hashes dos 23 destinos resolvidos do tar com a execução local do inspetor sobre o snapshot histórico. As listas conferiram integralmente por bundle. A configuração real tem `customCacheHandlers=false` e `optimizeCss=false`. Os quatro imports configuráveis ficaram inativos. `critters` apareceu apenas em Pages, ausente e protegido pela condição desativada. O coletor encontrou zero resoluções fora do tar. No snapshot histórico conferi os avisos adjacentes MIT de Next, React, React DOM e Styled JSX, e Apache-2.0 de `fast-jwt` e `@opentelemetry/api`. O job mostra os hashes dos JS e os 19 avisos do conjunto. A API reportou zero artefatos, portanto os hashes individuais desses avisos externos foram conferidos somente no snapshot histórico. [Inventário de externos por bundle](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46564901609/job/142361289696) · [Intervalos gerados e decisão de atribuição](q10-notice-sources.md#intervalos-gerados-faltantes-na-base-5c7a203)

### Par de promoção por SHA

O workflow Linux valida novamente `candidateSha`, `eligible: true`, o resultado de todas as fases e o SHA-256 de `runtime.tar` antes de reter `q10-runtime-<sha-integral>`. Esse artefato tem dois arquivos na raiz, `runtime.tar` e `release-report.json`, do mesmo run. A etapa falha se faltar qualquer um dos dois ou se o relatório ou o digest forem divergentes. O resumo sanitizado em `GITHUB_STEP_SUMMARY` continua disponível em falha. Os logs de execução permanecem na área privada temporária do runner.

O run `46564901609` permanece a prova física de `9cca33e`: zero WOFF2, três bloqueios, instalação, smoke com restart SQLite e memória aprovados. A pré-release nova depende de A1 combinar o SHA publicado do candidato e a revisão da definição do workflow. O resultado desses dois arquivos ainda foi validado só em fixture local, com recusa de SHA errado, gate físico vermelho, tar adulterado e tar ausente. [Workflow Linux](../.github/workflows/q10-prerelease.yml)

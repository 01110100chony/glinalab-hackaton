# Q10 · Proveniência de sete avisos no runtime Linux

Revisão sobre `aa050dc88adbe9858d7ce1ee98db1eeb3af5dbe7`. O candidato auditado foi montado por A1 a partir de `afd160c301da50db51f3c3612a3e4e4c3585f137`, Linux x64, build `9Rw_zRrxDEzy1g7pqHwlW`. A1 já verificou o smoke offline a 512 MiB. Esta revisão reutilizou o mesmo tar e os cinco tarballs npm existentes. [Evidência do candidato](q10-ci-distribuicao.md#ensaio-linux)

## Conteúdo efetivamente auditado

- `runtime.tar` SHA-256 `ffae2dc85b1912860973dee919f3d0086b266b3122a6390e89d9caafd00c23bc`.
- `runtime-inventory.json` SHA-256 `aa08c8dd4ca358220804ef4bde629cb16cecef5e7d5f45c90100fbd401c360ea`.
- A extração contém 1.216 arquivos regulares e nenhum link. Os 65 manifests de dependências correspondem exatamente ao inventário. No total há 67 `package.json`, contando também `apps/web/package.json` e `apps/web/.next/package.json`.
- A varredura do tar e da árvore extraída deu zero ocorrências físicas de `node_modules/sharp`, `node_modules/@img/sharp*`, `libvips` ou `@vercel/og` em qualquer profundidade. A varredura por extensão e assinatura encontrou zero arquivos nativos e zero arquivos WASM avulsos. A análise abaixo identifica WASM codificado em JavaScript. `@img/colour` consta do inventário fora das sete pendências.

## Resultado por componente

| Componente no candidato | Evidência de origem e atribuição | Tratamento para o próximo pacote |
|---|---|---|
| `next/dist/compiled/@edge-runtime/cookies`, 6.0.0, MIT no manifest | O `index.js` distribuído coincide byte a byte com `package/dist/index.js` do tarball 6.0.0. Seu `LICENSE.md` traz Vercel, Inc., 2024. [Registro npm 6.0.0](https://registry.npmjs.org/@edge-runtime%2fcookies/6.0.0) | Incluir o [LICENSE.md](q10/notices/@edge-runtime/cookies@6.0.0/LICENSE.md) da versão. |
| `next/dist/compiled/@edge-runtime/ponyfill`, 4.0.0, MIT no manifest | O `index.js` coincide com `package/src/index.js` após a única troca de `require('@edge-runtime/primitives')` pelo caminho compilado, conforme o build do Next. O aviso traz Vercel, Inc., 2024. [Registro npm 4.0.0](https://registry.npmjs.org/@edge-runtime%2fponyfill/4.0.0) · [Taskfile Next.js v16.4.6](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/taskfile.js) | Incluir o [LICENSE.md](q10/notices/@edge-runtime/ponyfill@4.0.0/LICENSE.md) da versão. |
| `next/dist/compiled/@edge-runtime/primitives`, 6.0.0, MIT no manifest | Os oito arquivos JS físicos coincidem byte a byte com o `dist` publicado. Além do MIT de Vercel, Inc., 2024, o tarball traz um `load.js.LEGAL.txt` não vazio com atribuições de terceiros associadas ao `load.js` distribuído. Outro arquivo não vazio, `fetch.js.LEGAL.txt`, corresponde a `fetch.js` ausente do candidato. [Registro npm 6.0.0](https://registry.npmjs.org/@edge-runtime%2fprimitives/6.0.0) | Incluir o [LICENSE.md](q10/notices/@edge-runtime/primitives@6.0.0/LICENSE.md) e o [load.js.LEGAL.txt](q10/notices/@edge-runtime/primitives@6.0.0/load.js.LEGAL.txt) intactos. O aviso integrado identifica trechos de formdata-polyfill e ws com atribuições MIT, sem fixar suas versões. A1 avalia se a publicação exige evidência adicional para os trechos incorporados. |
| `@next/env`, 16.4.6, MIT no manifest | Os dois arquivos físicos, `package.json` e `dist/index.js`, coincidem com o npm. O tarball não traz licença própria. Seu manifest identifica `packages/next-env` no Next.js. O MIT da raiz da tag 16.4.6 traz Vercel, Inc., 2025, e coincide com `node_modules/next/license.md` já presente. O fonte importa `dotenv@16.3.1` e `dotenv-expand@10.0.0`, fixados no manifest e incorporados pelo ncc. [Registro npm](https://registry.npmjs.org/@next%2fenv/16.4.6) · [Manifest na tag](https://github.com/vercel/next.js/blob/v16.4.6/packages/next-env/package.json) · [Imports na tag](https://github.com/vercel/next.js/blob/v16.4.6/packages/next-env/index.ts) · [MIT do Next.js v16.4.6](https://github.com/vercel/next.js/blob/v16.4.6/license.md) | Vincular o [MIT da tag](q10/notices/@next/env@16.4.6/license.md) ao pacote. Preservar também os textos BSD de [dotenv](q10/notices/@next/env@16.4.6/dotenv@16.3.1/LICENSE) e [dotenv-expand](q10/notices/@next/env@16.4.6/dotenv-expand@10.0.0/LICENSE) com suas atribuições originais. [dotenv v16.3.1](https://github.com/motdotla/dotenv/blob/v16.3.1/LICENSE) · [dotenv-expand v10.0.0](https://github.com/motdotla/dotenv-expand/blob/v10.0.0/LICENSE) |
| `next/dist/compiled/busboy`, manifest físico sem versão ou campo de licença | O `index.js` e o `LICENSE` físicos coincidem com a cópia do Next.js v16.4.6. O manifest e lockfile de origem fixam 1.6.0, compilado por ncc. O MIT com atribuição a Brian White já está no tar Linux e coincide com a publicação 1.6.0. O lockfile de origem fixa `streamsearch@1.1.0` como dependência compilada de busboy. Seu tarball traz um texto de licença distinto. [Cópia do Next.js v16.4.6](https://github.com/vercel/next.js/tree/v16.4.6/packages/next/src/compiled/busboy) · [Registro busboy 1.6.0](https://registry.npmjs.org/busboy/1.6.0) · [Registro streamsearch 1.1.0](https://registry.npmjs.org/streamsearch/1.1.0) | Preservar o [LICENSE](q10/notices/busboy@1.6.0/LICENSE) original e anexar o [LICENSE de streamsearch](q10/notices/busboy@1.6.0/streamsearch-1.1.0-LICENSE). |
| `next/dist/compiled/string-hash`, CC0-1.0 no manifest físico, sem versão | O `package.json` e o `index.js` compilado são idênticos à tag do Next. A receita ncc, o manifest e o lockfile do Next.js v16.4.6 ligam essa cópia a 1.1.3. O tarball 1.1.3 contém indicação CC0-1.0 e link para o texto original no README. Seu manifest e a cópia física registram The Dark Sky Company no campo `author`. [Cópia do Next.js v16.4.6](https://github.com/vercel/next.js/tree/v16.4.6/packages/next/src/compiled/string-hash) · [Registro string-hash 1.1.3](https://registry.npmjs.org/string-hash/1.1.3) | Vincular o [texto CC0-1.0 oficial](q10/notices/string-hash@1.1.3/CC0-1.0.txt) à indicação do pacote. O texto vem da [Creative Commons](https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt). |
| `client-only`, 0.0.1, MIT no manifest | `package.json` e o `index.js` vazio coincidem com o tarball npm e a tag do Next. O `error.js` da publicação está ausente do candidato. O tarball e a cópia da tag carecem de texto de licença próprio. O registro npm da versão não identifica autor, repositório ou revisão de origem. [Registro client-only 0.0.1](https://registry.npmjs.org/client-only/0.0.1) · [Cópia do Next.js v16.4.6](https://github.com/vercel/next.js/tree/v16.4.6/packages/next/src/compiled/client-only) | **Pendente de A1.** Obter aviso atribuível à versão ou decidir o tratamento da inclusão do marcador no artefato final, com validação de build e smoke. |

## Hashes das fontes e dos textos preservados

Os pacotes npm examinados tiveram SHA-512 comparado com `dist.integrity` da versão no Registry. Para busboy, streamsearch e string-hash, a integridade também coincidiu com o lockfile do Next.js v16.4.6. A identificação de versão dos vendorizados usa os bytes compilados da tag em conjunto com os pinos e a receita de geração. [Manifest Next.js v16.4.6](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/package.json) · [Lockfile upstream](https://github.com/vercel/next.js/blob/v16.4.6/pnpm-lock.yaml) · [Receita upstream](https://raw.githubusercontent.com/vercel/next.js/v16.4.6/packages/next/taskfile.js)

| Fonte | SHA-256 do tarball | SHA-256 do aviso preservado |
|---|---|---|
| `@edge-runtime/cookies@6.0.0` | `6ed10bffb7f722669cad0ef21ae28c7ced140785a587ddf2aa4cb8b98eadda4a` | `e4f76a7a19ef2989dd79339bd3abf8afcf1d6f065e5a10c76c19415ffd727eb3` |
| `@edge-runtime/ponyfill@4.0.0` | `8c5af3358af8889d2fa65b9bf9432b0f36a88486cce5702b14f18f8986fb55c1` | `e4f76a7a19ef2989dd79339bd3abf8afcf1d6f065e5a10c76c19415ffd727eb3` |
| `@edge-runtime/primitives@6.0.0` | `92878e3cfa4d42010c760449210ab4ca6d71435d71db8ee97b7ecbf4fd75c6e2` | MIT `e4f76a7a19ef2989dd79339bd3abf8afcf1d6f065e5a10c76c19415ffd727eb3`; `load.js.LEGAL.txt` `da2a4ed932064e8eace052f31df1c34d8222a9241a38f8cbb97536a04a9936d9` |
| `@next/env@16.4.6` | `5f4bef2762c82df93bcebb536a261db6b93011de61077c10553110b955f6bab0` | MIT da tag `ee765244e2d59f5234d474f62e0766fa0c8b99af967fdd4c0cb8dcb0c76ea224` |
| `dotenv@16.3.1` e `dotenv-expand@10.0.0` | Avisos das tags dos projetos | Respectivamente `74b629b24865e1e83c5277ee84590b7937644d6fd959d0c7bdce758676cd2ced` e `3726b9470c3a6b54e1ebcc1d802d37089b5a5fc97273b52b2cee578a4421ec45` |
| `busboy@1.6.0` | `819382c071f2c537cc46c805e3cbb4d335aee8c430f81723a76f128cc8560828` | `d06b5d27bbbbe22c36b1fd88406b1208876e2d37d795f5b8eaed951a459a3111` |
| `streamsearch@1.1.0` | `d914d0a943464622a932ee9602bf523bd4fe649dd443689057c0ade0be4aa9a8` | `7c28463b739e2e73a49bf127d0bda427f8c55f0b37365a044c3c3f254716118b` |
| `string-hash@1.1.3` | `264f97224f48229c23c8cac1f045868a4bdc8dd95996e595e448d0be622ba1f4` | CC0 oficial `a2010f343487d3f7618affe54f789f5487602331c0a8d03f49e9a7c547cf0499` |
| `client-only@0.0.1` | `dcd7bc3868e2d3518d08944559952e4a68f581d89a84b6892de9fd8f40860b19` | Atribuição e texto pendentes |

## Verificação e decisão de entrega

Usei `Get-FileHash -Algorithm SHA256`, `tar -tf` e `tar -xf <runtime.tar> -C <diretório-descartável>`, seguidos de `rg --files --hidden --no-ignore` na extração. O auditor Python em scratch leu o conteúdo dos arquivos com `tarfile` para testar assinaturas binárias, comparar SHA-512, validar versões e comparar bytes de origem com o runtime e os textos preservados. `curl.exe --fail --silent --show-error` leu somente URLs públicas versionadas e o texto CC0 oficial. Os arquivos em [notices](q10/notices/) preservam os bytes das fontes citadas.

O check padrão de espaços no diff sinalizou o CRLF original do aviso de streamsearch e a linha vazia final original do aviso de dotenv-expand. O relatório passa com a configuração padrão. Para os textos de origem, `git -c core.whitespace=cr-at-eol,-blank-at-eof diff --cached --check -- infra/q10/notices` preserva essas formatações. Os blobs preparados foram comparados com os arquivos lidos, sem filtros de fim de linha.

Seis das sete entradas ganharam fonte atribuível para o componente principal. `client-only` e o alcance das atribuições de trechos vendorizados ficam com A1. Os avisos versionados são insumos para o próximo pacote. O tar auditado permaneceu intacto. A1 precisa conferir a presença dos avisos no artefato final, resolver as ressalvas, reaplicar a varredura e repetir o smoke do candidato de entrega. O gate do lockfile continua bloqueante.

## Complemento sobre o marcador e as fontes de U10

Base desta rodada `ec40a350f447c78f093b6b66b38f207df11f94be`, com o mesmo `runtime.tar` auditado acima. As fontes são do commit U10 `fb2d01661be491f66ec7ea34cbfbfe328a5a1eed`, lido por Git. O runtime auditado é anterior à incorporação dos assets de U10.

### `client-only@0.0.1`

O `node_modules/client-only/index.js` tem **zero bytes**, inclusive sem newline, tanto no tar Linux quanto no tarball npm. O manifest físico oferece o índice para a condição padrão de resolução e aponta para `error.js` sob `react-server`. O tar Linux contém apenas o índice vazio e o manifest desse pacote. O tarball publicado também contém `error.js`.

No Next v16.4.6, `createServerOnlyClientOnlyAliases` seleciona o índice vendorizado ou o módulo de erro conforme a camada Webpack. O mapa do Turbopack também tem aliases por contexto e diagnóstico de importação fora da camada client. `ncc_rsc_poison_packages` copia o pacote para `next/dist/compiled/client-only` no build do Next. Na extração standalone, a referência executável a ser resolvida em runtime é o `require('client-only')` literal em `node_modules/styled-jsx/dist/index/index.js`. Isso explica sua presença na árvore e torna a remoção insegura para qualquer entrypoint que carregue esse arquivo, mesmo que a carga bem-sucedida do marcador não tenha efeito. [Aliases Webpack](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/src/build/create-compiler-aliases.ts#L254) · [Configuração Webpack](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/src/build/webpack-config.ts#L1432) · [Mapa Turbopack](https://github.com/vercel/next.js/blob/v16.4.6/crates/next-core/src/next_import_map.rs) · [Taskfile Next](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/taskfile.js#L1803)

Extraí duas cópias descartáveis com `tar -xf` e movi apenas `node_modules/client-only` para fora da segunda. Um harness local carregou `apps/web/server.js` com Node 24.14.1, ambiente reduzido, conexões TCP limitadas a loopback no processo e um SQLite sintético separado por execução. O Docker Desktop local não conseguiu iniciar e o ensaio da variante foi feito com os bytes Linux sobre o **host Windows**.

| Verificação | Cópia intacta | Cópia sem o marcador |
|---|---|---|
| `/api/health`, página inicial HTML, requisição RSC e chunk JS | 200 em cada | 200 em cada |
| `POST /api/demo-sessions` | 201, `synthetic` | 201, `synthetic` |
| Resoluções de `client-only` durante esses probes | 0 | 0 |
| `require('client-only')` a partir de Styled JSX | Resolveu | `MODULE_NOT_FOUND` |
| `require('styled-jsx')` a partir do servidor | Carregou | `MODULE_NOT_FOUND` em `client-only` |

O smoke cobre os caminhos HTTP listados e a carga explícita em processos locais separados. O teste Linux sem marcador, outros entrypoints e o pacote integrado de U10 seguem sem verificação. A cópia exata e a licença declarada MIT já estão comprovadas acima, mas a publicação 0.0.1 segue sem texto próprio ou atribuição verificável. A1 precisa decidir entre confirmar o aviso e preservar a resolução, ou comprovar que o artefato final pode omitir o marcador sem manter um caminho de produção que o exija.

### Conteúdo vendorizado carregado por Edge Runtime Primitives

Na release `@edge-runtime/primitives@6.0.0`, o commit `440c123a37284d6a852ce453af810ad484ecfc01` liga `load.js` a `require('./fetch.js')`, cujo fonte importa Undici. A receita gera bundles e avisos externos. O manifest e o lockfile fixam `undici@6.21.0`, confirmado também nos caminhos de módulos dentro do `load.js` distribuído. O mesmo encadeamento liga o `url.js.text.js` carregado pelo bundle aos fontes de `url.js` e à importação de `urlpattern-polyfill@10.0.0`. Os dois tarballs tiveram `dist.integrity` verificado contra Registry e lockfile upstream. `event-target-shim@6.0.2` consta do lockfile do build, mas sua incorporação nos arquivos físicos auditados não foi confirmada. [Release](https://github.com/vercel/edge-runtime/releases/tag/@edge-runtime%2Fprimitives@6.0.0) · [Receita](https://github.com/vercel/edge-runtime/blob/440c123a37284d6a852ce453af810ad484ecfc01/packages/primitives/scripts/build.ts) · [Fonte de load.js](https://github.com/vercel/edge-runtime/blob/440c123a37284d6a852ce453af810ad484ecfc01/packages/primitives/src/primitives/load.js) · [Fonte de fetch.js](https://github.com/vercel/edge-runtime/blob/440c123a37284d6a852ce453af810ad484ecfc01/packages/primitives/src/primitives/fetch.js) · [Fonte de url.js](https://github.com/vercel/edge-runtime/blob/440c123a37284d6a852ce453af810ad484ecfc01/packages/primitives/src/primitives/url.js) · [Lockfile](https://github.com/vercel/edge-runtime/blob/440c123a37284d6a852ce453af810ad484ecfc01/pnpm-lock.yaml)

O JavaScript de Undici inclui duas variantes de llhttp. Extraí as cadeias Base64 de `llhttp-wasm.js` e `llhttp_simd-wasm.js` do tarball e confirmei sua presença literal em `load.js`, o magic WASM após decodificar e os hashes abaixo. O cabeçalho usado no build de Undici indica llhttp 8.1.0. O inventário anterior de arquivos avulsos não mede esse payload incorporado. [Build WASM de Undici v6.21.0](https://github.com/nodejs/undici/blob/v6.21.0/build/wasm.js) · [Cabeçalho llhttp na tag de Undici](https://github.com/nodejs/undici/blob/v6.21.0/deps/llhttp/include/llhttp.h)

| Payload incorporado em `load.js` | Bytes decodificados | SHA-256 |
|---|---:|---|
| llhttp WASM | 48.615 | `b96063c7ce14045f91f17489d8b30a2bf5129308bd801d7dde715579d16d0e21` |
| llhttp SIMD WASM | 48.643 | `989f2025b23e92ae5093ceb357093df7bdf2e1e7f1f1bf383b0a4dc69a78151d` |

| Texto preservado | SHA-256 | Fonte verificável |
|---|---|---|
| [Undici MIT](q10/notices/@edge-runtime/primitives@6.0.0/undici@6.21.0/LICENSE) | `a6db8096b2707bc0102d256917d4d33f298ba36d8c3f25de067a2b5bb379db27` | Matteo Collina e contribuidores. Tarball SHA-256 `3aa7df5476eeb26e7322dec54cc00f261e155ee9430018777d059d0962b6f665`. [Registro npm](https://registry.npmjs.org/undici/6.21.0) · [LICENSE na tag](https://github.com/nodejs/undici/blob/v6.21.0/LICENSE) |
| [Undici fetch MIT](q10/notices/@edge-runtime/primitives@6.0.0/undici@6.21.0/fetch-LICENSE) | `a21d6c8d3fc631198b97e57584697f7f9c37805c71c6cf9a12e4442b40394b88` | Ethan Arrowood, 2020. `package/lib/web/fetch/LICENSE` do mesmo tarball. [Fonte na tag](https://github.com/nodejs/undici/blob/v6.21.0/lib/web/fetch/LICENSE) |
| [llhttp MIT](q10/notices/@edge-runtime/primitives@6.0.0/undici@6.21.0/llhttp@8.1.0-LICENSE-MIT) | `ebca854e0134cd256d673627c20499f42577eb74bacf08b9f25b626a73c91277` | Fedor Indutny, 2018. [LICENSE-MIT v8.1.0](https://github.com/nodejs/llhttp/blob/v8.1.0/LICENSE-MIT) |
| [urlpattern-polyfill MIT](q10/notices/@edge-runtime/primitives@6.0.0/urlpattern-polyfill@10.0.0/LICENSE) | `c7b9df332d06b323d491f98324dba24ed5b325161b081fab46e538dcb89bde81` | Intel Corporation, 2020. Tarball SHA-256 `e6205cbcc861fd0f70a9ed4f346ea0dfc59f8adbdb68f1a05e8b3f70289c14d5`. [Registro npm](https://registry.npmjs.org/urlpattern-polyfill/10.0.0) |

O `load.js.LEGAL.txt` preservado continua sendo a fonte publicada das atribuições por trecho para formdata-polyfill e ws. A presença das duas referências no aviso de Undici não estabelece a versão dos projetos originais nem que seus pacotes completos foram incorporados. Preserve todos os avisos verificáveis e registre essa incerteza para A1.

### Fontes locais de U10

O `OFL-NOTICES.txt` de U10 lista três pacotes Fontsource 5.2.5. Confirmei o SHA-512 dos tarballs contra `dist.integrity` no registro npm, inclusive a declaração `OFL-1.1` de cada manifest. Os 18 arquivos Git são byte a byte iguais aos membros `package/files/<basename>-normal.woff2` das publicações. O layout seleciona os 18 arquivos locais via `next/font/local`.

| Pacote 5.2.5 | SHA-256 do tarball | Copyright no campo `nameID 0` dos seis WOFF2 |
|---|---|---|
| `@fontsource/space-grotesk` | `37b405d2e590dc0305ab2424372255a2cb70f19f1a0eb90fe6bd7c2e8d8e336c` | The Space Grotesk Project Authors, 2020. [Registro npm](https://registry.npmjs.org/@fontsource%2fspace-grotesk/5.2.5) |
| `@fontsource/ibm-plex-sans` | `ebf722a9802572d3bff53a3972efd9952ea6853037de39945574165be7f37a7e` | IBM Corp., 2019. [Registro npm](https://registry.npmjs.org/@fontsource%2fibm-plex-sans/5.2.5) |
| `@fontsource/ibm-plex-mono` | `e69afb91f6b8c769b542b53684a17c08580d1b2118d8040e4d00210dc8d3cf3b` | IBM Corp., 2017. [Registro npm](https://registry.npmjs.org/@fontsource%2fibm-plex-mono/5.2.5) |

Preservei os três `package/LICENSE` intactos. Os textos têm o mesmo SHA-256 `18aabf190848725e2576eefb5c29ba06aac1029d02132252a7f312eac2e50cf3` e o cabeçalho `Google Inc.` da publicação Fontsource. Os copyrights embutidos, identificados na tabela, viajam nos próprios WOFF2. O pacote final deve manter esses metadados, distribuir os textos integrais da licença e disponibilizar a atribuição de cada família. [Space Grotesk](q10/notices/@fontsource/space-grotesk@5.2.5/LICENSE) · [IBM Plex Sans](q10/notices/@fontsource/ibm-plex-sans@5.2.5/LICENSE) · [IBM Plex Mono](q10/notices/@fontsource/ibm-plex-mono@5.2.5/LICENSE)

| WOFF2 em U10 | SHA-256 do Git e do membro npm |
|---|---|
| `space-grotesk-latin-500.woff2` | `f674168ce1553b0657a1a6d3719f99448a6160d163628ae780708ec0c0c0e905` |
| `space-grotesk-latin-600.woff2` | `e7c4b716fad7c6312a0f233b011c8c26eccad64c15d51b4f15590643cf53a8f7` |
| `space-grotesk-latin-700.woff2` | `2731c236f3a1eda15fe8e5f9216e6d01a569cfe25bc32e0a83040cff62d0bdd5` |
| `space-grotesk-latin-ext-500.woff2` | `ee4949b767abc01ebc2e1b19c3281df19abc07ced34c4e872dff30ae945611ee` |
| `space-grotesk-latin-ext-600.woff2` | `1a9d4744033f4dc70947aa93359052684f0c57c8fa73619e8fd78b4f07e7c185` |
| `space-grotesk-latin-ext-700.woff2` | `016d39bd0ba9b78d0a16de8085c5688dee9b695e393a8fbbfcd2c8ab12adfe3e` |
| `ibm-plex-sans-latin-400.woff2` | `3b646991d30055a93a4ecc499713d4347953a74a947ecab435ab72070cbdab0e` |
| `ibm-plex-sans-latin-500.woff2` | `0717336fb31fcdcde4b8deb3675bb4a0f7f6d484864afcd6751ac29975962203` |
| `ibm-plex-sans-latin-600.woff2` | `8960851d691c054ed38e259bdcf1a6190d157b4203ed5bb32c632a863fb8ec2f` |
| `ibm-plex-sans-latin-ext-400.woff2` | `c93d2a12aaa280f68b9ab7b726ff8dfedda67c99ef9abed047c1847a1cc6d583` |
| `ibm-plex-sans-latin-ext-500.woff2` | `2846035d85100f84c79393f80f1442d4ee720129ab8b3ffa8969aae281db8c6c` |
| `ibm-plex-sans-latin-ext-600.woff2` | `b25dfd4f979e442ae1e25cd0894463434cf01ba21ac1a35d39f4a82bd4cc060e` |
| `ibm-plex-mono-latin-400.woff2` | `3c5a451f9ec27a354b0c2bcca636c6ec17a651281aabf29f8427e210a1d31e85` |
| `ibm-plex-mono-latin-500.woff2` | `756026ff72eb76fd971ac4b7504cec55eef62109d2684c2cad8da32170b80b37` |
| `ibm-plex-mono-latin-600.woff2` | `c4d3deb734a27e6d0dc7a6b464779f70ba1c272e26287860a14e35e85acb5b76` |
| `ibm-plex-mono-latin-ext-400.woff2` | `91e8ae155e1cd949e9b03f82cfa0bfb04ce6bbcf149e807de9385d58c5dfc6ce` |
| `ibm-plex-mono-latin-ext-500.woff2` | `c8bfbf1336ac25c5bc4fdc21baeae8c3e7be14b27cc53c796ccd3009bd9b2c20` |
| `ibm-plex-mono-latin-ext-600.woff2` | `af115aa5613b8b041aa660126b6cc1979497544baa0295105965f449f25d7acc` |

O FAQ da SIL trata webfonts servidas com `@font-face` como distribuição permitida. A cláusula 2 da OFL exige copyright e o texto da licença em formato acessível. A cláusula 5 exige que os arquivos de fonte, inclusive modificações, continuem sob OFL. O licenciamento do restante da aplicação permanece independente segundo a própria SIL. As condições de nomes reservados se aplicam a modificações pertinentes. Aqui houve verificação de igualdade ao WOFF2 já publicado, sem converter ou editar fontes. [OFL 1.1, cláusulas 2, 3 e 5](https://openfontlicense.org/open-font-license-official-text/) · [FAQ SIL §§1.3, 2.1 e 2.2](https://openfontlicense.org/ofl-faq/)

Os itens 9.5 e 13.5 do edital exigem declarar os componentes e vedam licenças de reciprocidade obrigatória. A dúvida editorial a decidir com A1 é se essa vedação abrange a obrigação da OFL de manter **a própria fonte** sob OFL quando os WOFF2 são distribuídos com a solução. A regra da licença permite o uso web com as condições acima. O aceite do edital é decisão separada. [Edital recebido](../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026_texto_extraido.txt#L218)

### Comandos e pendências desta rodada

`git archive fb2d016 -- apps/web/src/app/fonts` e scripts Python em scratch verificaram SHA-512, bytes, hashes e `nameID 0`, com `fontTools` e Brotli do Node. `rg` e consultas aos arquivos públicos fixados localizaram aliases e dependências. `tar -xf` e o harness em scratch verificaram o servidor em duas extrações da evidência Linux, com e sem marcador, usando Node Windows e tráfego HTTP local. A1 precisa verificar o conjunto do pacote de entrega no Linux, aplicar a política de notices ao conteúdo servido e decidir sobre OFL e `client-only`. O gate do lockfile permanece bloqueante.

O check de whitespace no diff staged sinalizou apenas o CRLF original do `LICENSE` de urlpattern-polyfill. O check focal dos avisos com `core.whitespace=cr-at-eol` preserva esses bytes. Para os sete textos novos, o blob staged foi comparado a `git hash-object --no-filters`.

## Vínculo com os componentes físicos

O [registro de componentes revisados](q10/reviewed-components.json) fixa os seis diretórios e as identidades observadas. Inclui o SHA-256 do manifest do Next 16.4.6, o conjunto exato de arquivos regulares distribuídos em cada diretório e os SHA-256 dos textos centralizados que precisam acompanhar cada componente. Os 20 arquivos dessas seis cópias coincidiram byte a byte na extração Linux histórica já disponível e no snapshot Windows criado por A1. Os 14 textos foram conferidos contra os hashes de origem publicados neste relatório. Os textos continuam no caminho que o empacotador já copia, em `THIRD-PARTY-NOTICES/q10/notices/`. Em `busboy`, o check exige também o `LICENSE` adjacente e o texto centralizado de `streamsearch@1.1.0`. Para `busboy` e `string-hash`, a versão de origem aparece na atribuição do check e o manifest físico conserva os campos ausentes. A revisão de Primitives preserva o `load.js.LEGAL.txt`, incluindo as atribuições por trecho, e os textos de Undici, fetch, llhttp e urlpattern-polyfill. O escopo da identificação de versões vendorizadas permanece o que foi demonstrado acima.

### `next/dist/compiled/image-detector` e `next/dist/compiled/next-server`

- `image-detector/detector.js` tem SHA-256 `09523f849d97f24a7956274f789d55ad78b34d2b987561bbf760c84fc84e0348` no snapshot Windows. Confere com a cópia instalada do Next 16.4.6 e a extração Linux histórica. A tarefa `ncc_image_detector` da tag compila `image-size/dist/detector.js` separadamente. O manifest e o lockfile do Next fixam `image-size@1.2.1`. O diretório de saída contém somente `detector.js`, sem manifest ou aviso próprio. A origem foi identificada pela receita, mas falta vincular ao bundle os avisos de todos os trechos efetivamente incorporados. O bloqueio inicial está revisado na seção de atribuição abaixo. [Receita do Next](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/taskfile.js#L710) · [Manifest](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/package.json#L278) · [Lockfile](https://github.com/vercel/next.js/blob/v16.4.6/pnpm-lock.yaml#L11855)
- `next-server` é a saída da receita de runtime da tag Next 16.4.6. A configuração mapeia os entrypoints de App e Pages e gera as variantes `-turbo` e `-experimental` sob `dist/compiled/next-server`. Os quatro bundles distribuídos no snapshot Windows conferem byte a byte com a instalação e com a extração Linux histórica. Os source maps da instalação apontam também para dependências embutidas, por exemplo as cópias de cookies e busboy nos bundles App Page. O MIT do pacote Next cobre a origem do código próprio. Os avisos das dependências embutidas ainda precisam ser reconciliados com o conteúdo dos quatro bundles. O check mantém o bloqueio. [Tarefas de build](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/taskfile.js#L2907) · [Configuração e nomes de saída](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/next-runtime.webpack-config.js#L83) · [MIT do Next](https://github.com/vercel/next.js/blob/v16.4.6/license.md)

| Bundle em `next-server` | SHA-256 físico | Entradas no source map da instalação |
|---|---|---:|
| `app-page-turbo-experimental.runtime.prod.js` | `40b5be17576272d876fbaec6507dc9b9324e6358907fa5b3132434a0c4e04ed8` | 335 |
| `app-page-turbo.runtime.prod.js` | `211571517b965cdce52d54c546dd33c95d14737e8f855e17a4a2bb8f4061a795` | 335 |
| `app-route-turbo.runtime.prod.js` | `4257dfbf9cc1ac8d7365fee2cb48af345173680d27cd3fff0df0986714bff836` | 161 |
| `pages-turbo.runtime.prod.js` | `c942ce0e1225d5173eb2c42dd9958727ae30c6a0e522b0ca939a2f9576c30f39` | 129 |

### Atribuição de `image-detector`

O `detector.js` de 16.918 bytes tem SHA-256 `09523f849d97f24a7956274f789d55ad78b34d2b987561bbf760c84fc84e0348` na tag Next v16.4.6 e nas extrações históricas Linux e Windows. Nenhuma das cópias contém mapa ou referência para um mapa. A tarefa do Next usa o entrypoint `image-size/dist/detector.js`. Usei o tarball npm `image-size@1.2.1`, SHA-256 `8d49e2e64cb3a52fec74d0ef9434069facae41a03833a6caec51c2d0da1c873d`, e `@vercel/ncc@0.38.4`, SHA-256 `288fd3538e04a96df50fea256e849ada51c9dfcf4541a6f637c4b6eb5facb845`. Os SHA-512 dos dois tarballs conferiram com as entradas do lockfile upstream. O manifest do ncc fixa Webpack 5.94.0. [Arquivo oficial do Next](https://raw.githubusercontent.com/vercel/next.js/v16.4.6/packages/next/src/compiled/image-detector/detector.js) · [Lockfile do Next](https://github.com/vercel/next.js/blob/v16.4.6/pnpm-lock.yaml) · [Dependências do ncc](https://github.com/vercel/ncc/blob/0.38.4/package.json#L108)

Em scratch, `node reproduce-detector.cjs` compilou apenas o entrypoint com `ncc(source, { filename: "detector.js", minify: true, assetBuilds: true, cache: false, externals: { "image-detector": "next/dist/compiled/image-detector" } })`. O resultado sem mapa teve SHA-256 `578588dfd91f9411567778f886c0772f13153a70ccf79b483e00be8a2732db06` e zero assets adicionais. `node compare-detector.cjs` usou Acorn 8.19.0 para ler os 24 IDs de fábrica do empacotador e as 45 referências a esses IDs. Atribuiu IDs canônicos pela ordem das fábricas, substituiu apenas os respectivos tokens e comparou o arquivo inteiro. Os textos normalizados coincidiram, com SHA-256 `4c1fa5c84f61ba02fad2e37d9723822ffd1815782ff94e45643add3aa5889af2`. O check físico usa o SHA-256 dos bytes originais da tag. [Configuração do Next para ncc](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/taskfile-ncc.js#L24)

Uma segunda compilação com `sourceMap: true` e `sourceMapRegister: false` preservou o resultado local salvo a referência ao mapa. Os 24 conteúdos de fonte do pacote no mapa coincidiram com os arquivos do tarball. O mapa gerado em scratch tem SHA-256 `6f8387ac46a9b34145d74bba98fe4d0a45aa4eb693f38e4719c7baa2d46811de`. Seus 27 itens identificam:

- `dist/detector.js`, `dist/types/index.js`, `dist/types/utils.js` e `dist/utils/bit-reader.js`.
- Os 20 handlers em `dist/types/` com nomes `bmp`, `cur`, `dds`, `gif`, `heif`, `icns`, `ico`, `j2c`, `jp2`, `jpg`, `jxl-stream`, `jxl`, `ktx`, `png`, `pnm`, `psd`, `svg`, `tga`, `tiff` e `webp`.
- `webpack/bootstrap` e `webpack/runtime/compat`, emitidos pelo ncc, e o adaptador externo de `fs` que delega ao Node. O `queue@6.0.2` do manifest de image-size é importado pelo entrypoint principal `dist/index.js`, fora do grafo do detector. As referências de comentários de HEIF, TIFF e PNG descrevem formatos e constantes e aparecem apenas na fonte do pacote examinada. [Fonte image-size v1.2.1](https://github.com/image-size/image-size/tree/v1.2.1/lib) · [Runtime de geração do ncc](https://github.com/vercel/ncc/blob/0.38.4/src/index.js)

| Aviso MIT preservado | SHA-256 |
|---|---|
| [image-size 1.2.1](q10/notices/image-size@1.2.1/LICENSE), do tarball, igual ao `LICENSE` de `next/dist/compiled/image-size` | `3109783dad7527b490aabc49c3cb148573c19b41b843e70cf9388a93f3d7fccd` |
| [ncc 0.38.4](q10/notices/image-size@1.2.1/ncc@0.38.4/LICENSE), do tarball | `887b2c1c59d5662c11670d2b744e3c6140b5bd945e7f716e0e669b006239c104` |
| [Webpack 5.94.0](q10/notices/image-size@1.2.1/webpack@5.94.0/LICENSE), da tag oficial | `9068a8782d2fb4c6e432cfa25334efa56f722822180570802bf86e71b6003b1e` |

O empacotador inclui esses textos pelo caminho centralizado existente. O check exige os três avisos no índice e no filesystem, o SHA-256 do manifest anfitrião Next e o conjunto exato de arquivos do detector. [Registro de componentes revisados](q10/reviewed-components.json) · [MIT do Webpack na tag](https://github.com/webpack/webpack/blob/v5.94.0/LICENSE)

### Inventário dos quatro bundles `next-server`

A investigação usou a instalação fixada de Next 16.4.6 e as extrações históricas Linux e Windows. Os quatro JS físicos, identificados na tabela anterior, têm os mesmos SHA-256 em ambas as extrações e na instalação. Já os quatro mapas vieram da instalação. Cada mapa foi fixado por SHA-256, tem o `file` esperado e corresponde à referência `sourceMappingURL` do JS. O fato de os mapas conterem nomes e `sourcesContent` não basta para atribuir a saída. A inspeção decodificou `mappings`, confirmou que todos os índices de fonte têm pelo menos um segmento no JS e comparou os bytes de cada fonte em `dist/compiled/` com o arquivo da instalação. A receita da tag usa Rspack 1.6.7 para os entrypoints App e Pages. [Configuração Next v16.4.6](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/next-runtime.webpack-config.js) · [Manifest do Next](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/package.json)

| Bundle | Fontes com segmentos | Caminhos de código Next | Adaptações identificadas | Arquivos compilados de terceiros | Runtime do empacotador | Chamadas externas |
|---|---:|---:|---:|---:|---:|---:|
| App Page experimental | 335 | 291 | 4 | 35 | 5 | 32 |
| App Page estável | 335 | 291 | 4 | 35 | 5 | 32 |
| App Route | 161 | 147 | 2 | 7 | 5 | 24 |
| Pages | 129 | 118 | 2 | 4 | 5 | 24 |

O [inventário verificável](q10/next-server-map-inventory.json) enumera 70 fontes distintas fora do conjunto agrupado como código Next, por caminho, SHA-256 e bundle. São 61 arquivos compilados, quatro adaptações e cinco módulos de bootstrap. O digest `nextPathsDigest` cobre os pares de caminho e hash dos demais arquivos apontados para `src/`. Esse grupo identifica os caminhos da árvore do Next. O MIT do Next cobre seu código próprio. A triagem por cabeçalhos e referências explícitas encontrou as quatro adaptações abaixo e deixa aberta a revisão de outras origens sem marcadores. [MIT da tag Next](https://github.com/vercel/next.js/blob/v16.4.6/license.md)

| Conjunto incorporado | Evidência a reaproveitar | Ação de atribuição pendente |
|---|---|---|
| `@edge-runtime/cookies`, `busboy` e `string-hash` | Os SHA-256 de `sourcesContent` são exatamente os três hashes do registro Q10. A linha de busboy reaproveita também a evidência de streamsearch. | Reusar os vínculos e avisos existentes no futuro registro por bundle. |
| `bytes@3.1.1`, `cookie@0.4.1`, `nanoid@3.1.32` e `path-to-regexp@6.3.0` | A tarefa de compilação e o lockfile da tag identificam os pinos. Os quatro conteúdos correspondem às respectivas cópias físicas do snapshot. Os avisos MIT adjacentes também conferem com a instalação e seus hashes estão no inventário. | Revisar a cadeia dos arquivos compilados até a origem fixada e associar os textos ao bundle. A presença física dos avisos dos pacotes separados já foi verificada. [Receitas e pinos do Next](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/taskfile.js) · [Lockfile](https://github.com/vercel/next.js/blob/v16.4.6/pnpm-lock.yaml) |
| `p-queue@6.6.2` e `strip-ansi@6.0.0` | Mesma prova de igualdade de fonte compilada e aviso adjacente. O lockfile fecha o conjunto candidato de transitivos em `eventemitter3@4.0.7`, `p-timeout@3.2.0`, `p-finally@1.0.0` e `ansi-regex@5.0.1`. | Confirmar quais transitivos foram incorporados nas duas cópias compiladas e conferir seus avisos. [Lockfile do Next](https://github.com/vercel/next.js/blob/v16.4.6/pnpm-lock.yaml) |
| Famílias React embutidas em App Page, 52 fontes distintas | Os 52 hashes de fonte coincidem com a instalação. A receita copia `react` e `react-dom` nos canais de `278794d7-20261002` e inclui `react-is` canary. O lockfile descreve os dois pacotes Turbopack como dependências `file:` e a receita do Next reescreve carregadores dos builds server. O `LICENSE` MIT na instalação é idêntico nas sete famílias e aos avisos físicos de `react` e `react-dom` de topo, SHA-256 `da6d3703ed11cbe42bd212c725957c98da23cbff1998c05fa4b3d976d1a58e93`. `react-is` também tem cópia e aviso próprios no snapshot. | Vincular aos bytes incorporados por canal, incluindo as cópias Turbopack com reescrita do Next. Os pacotes React de topo carregados como externos em Pages têm identidade distinta. [Receita de cópia e reescrita](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/taskfile.js#L1670) · [Lockfile com aliases](https://github.com/vercel/next.js/blob/v16.4.6/pnpm-lock.yaml#L523) |
| `webpack/runtime/*`, cinco módulos em cada bundle | São trechos gerados pela receita Rspack. Consultei o aviso MIT da tag Rspack 1.6.7, SHA-256 `028c1a9c1fba0083da4728762412b7a41e100a0fad6ff94c895aa3ede94f2c63`. O namespace no mapa identifica o formato do bundler e não fixa Webpack 5.94.0 do detector. | Conciliar as cinco implementações e os avisos aplicáveis do Rspack ou de código reaproveitado de Webpack. [Licença da tag Rspack](https://github.com/web-infra-dev/rspack/blob/v1.6.7/LICENSE) |

As quatro adaptações apresentaram igualdade byte a byte entre `sourcesContent` e os arquivos da tag Next 16.4.6. Os hashes e a ocorrência em cada bundle estão no inventário.

| Adaptação | Origem identificada | Pendência de aviso |
|---|---|---|
| `src/lib/picocolors.ts`, nos quatro bundles | O fonte do Next indica o commit `b6261487e7b81aaab2440e397a356732cad9e342` de picocolors e traz o texto ISC atribuído aos autores. | Vincular o aviso ISC ao JS empacotado. [Tag Next](https://raw.githubusercontent.com/vercel/next.js/v16.4.6/packages/next/src/lib/picocolors.ts) · [Origem picocolors](https://github.com/alexeyraspopov/picocolors/blob/b6261487e7b81aaab2440e397a356732cad9e342/picocolors.js) |
| `src/shared/lib/router/utils/format-url.ts`, nos quatro bundles | O fonte da tag declara uma adaptação de Node.js e preserva a atribuição a Joyent e contribuidores Node com texto MIT. A revisão do fonte identificou a atribuição, sem fixar a revisão ancestral do Node. | Vincular a atribuição preservada ao JS empacotado. [Tag Next](https://raw.githubusercontent.com/vercel/next.js/v16.4.6/packages/next/src/shared/lib/router/utils/format-url.ts) |
| `src/shared/lib/htmlescape.ts`, nos dois App Page | O fonte indica a licença MIT de htmlescape no commit `0527ca7156a524d256101bb310a9f970f63078ad`. O texto original consultado tem SHA-256 `cdc92407a341221453152235dcdc0a9e102db9d535ef0cec9e3ca23a8143f90f`. | Vincular esse aviso ao JS empacotado. [Tag Next](https://raw.githubusercontent.com/vercel/next.js/v16.4.6/packages/next/src/shared/lib/htmlescape.ts) · [MIT de htmlescape](https://github.com/zertosh/htmlescape/blob/0527ca7156a524d256101bb310a9f970f63078ad/LICENSE) |
| `src/client/lib/javascript-url.ts`, nos dois App Page | O fonte cita `sanitizeURL.js` do React no commit `b565373afd0cc1988497e1107106e851e8cfb261`. | Vincular a atribuição do commit citado à adaptação. [Tag Next](https://raw.githubusercontent.com/vercel/next.js/v16.4.6/packages/next/src/client/lib/javascript-url.ts) · [Fonte React](https://github.com/facebook/react/blob/b565373afd0cc1988497e1107106e851e8cfb261/packages/react-dom-bindings/src/shared/sanitizeURL.js) |

O inventário também lista os locais de chamada encontrados por AST nos JS, à parte das fontes incorporadas. O caminho externo foi resolvido estaticamente a partir de cada arquivo histórico, sem executar o bundle. As chamadas literais se dividem em módulos nativos do Node e arquivos locais. Entre os locais, `fast-jwt` aparece nos quatro, `@opentelemetry/api` nos App Page e React, React DOM e styled-jsx de topo em Pages. Há uma chamada literal sem destino físico, `critters` em Pages, usada em `post-process.ts` quando `renderOpts.optimizeCss` está ativo. Cada bundle também contém um `import(e)` de `route-module.ts`, usado pelo carregador ESM de handlers configuráveis. O destino desse import depende da configuração efetiva e não foi resolvido no inventário estático. [Pós-processamento HTML](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/src/server/post-process.ts#L11) · [Carregador ESM](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/src/server/route-modules/route-module.ts#L132)

Reprodução com Node 24.14.1, Acorn 8.19.0 e sourcemap-codec 1.6.0, usando as ferramentas já disponíveis ao lado da instalação de Next:

```sh
node infra/q10/inspect-next-server.mjs <node_modules/next-instalado> <runtime-histórico>
```

O JSON gerado foi idêntico para os dois snapshots históricos e tem SHA-256 `00bf73fb1dda19e40e6dbca51b96d4ba7981e4554c0ad6922a738b52090f1f2c`. Todos os quatro bundles ainda têm avisos pendentes. A lista acima permite continuar a partir dos trechos e hashes já conciliados. O check físico conserva o bloqueio de `next-server`.

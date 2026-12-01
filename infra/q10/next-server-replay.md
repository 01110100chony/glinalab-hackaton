# Q10 · Replay Linux dos bundles de next-server

O [workflow de diagnóstico](../../.github/workflows/q10-next-server-replay.yml) usa Ubuntu 24.04 x64, Node 24.14.1 e pnpm 10.33.0. O checkout público tem de estar no commit `54b876b6b161b0ecda19562eb264bec637e60d6d` da tag Next `v16.4.6`, com arquivos rastreados limpos. O [construtor](replay-next-server.mjs) verifica os SHA-256 do lockfile, patch do Rspack 1.6.7, configuração e plugins. Usa instalação com lock congelado e scripts desabilitados e verifica a versão do Rspack, do binding Linux e do carregador de mapas antes do build. [Receita upstream](https://github.com/vercel/next.js/blob/54b876b6b161b0ecda19562eb264bec637e60d6d/packages/next/taskfile.js#L2906-L2916) · [Lock upstream](https://github.com/vercel/next.js/blob/54b876b6b161b0ecda19562eb264bec637e60d6d/pnpm-lock.yaml)

O job semeia `packages/next/dist` com os bytes do pacote público Next 16.4.6, fixado em `954cc114e2e4f57464f6d2f6640ec9b7a8e493ad4373c692b2d37d135da2806a`. A listagem desse tar confirmou os `dist/esm/server/route-modules/{app-page,app-route,pages,pages-api}/module.js` com seus mapas, além do alias `dist/build/webpack/alias/react-dom-server.js`. Cada compilação aplica a configuração upstream descrita abaixo em diretório novo. A árvore semeada fornece os insumos do ensaio. A equivalência com a árvore intermediária original do publicador depende da comparação de saída. [Pacote público](https://registry.npmjs.org/next/-/next-16.4.6.tgz)

O artefato diagnóstico contém `stats.json`, `modules.json` e `emit-manifest.json` por compilação, mais `comparison.json` e os quatro pares JS/mapa quando as três compilações produzem saída. O comparador vincula o pacote publicado à [referência reduzida](next-server-replay-reference.json) do run Linux de `3ff346e`. O manifesto vincula os hashes dos novos outputs e dos registros. A correlação de módulos segue cada chunk de entrada e conserva somente conteúdo de mapa comprovado pela fonte da tag ou pelo arquivo vendorizado do tar pinado. Módulos de runtime sintéticos que o stats identifica sem evidência de origem continuam pendentes. A presença de `diverged` ou `module-record-incomplete` no relatório é evidência diagnóstica. Q10 permanece bloqueado até que os resíduos distribuídos tenham atribuição. [Run de referência](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46582021696/job/142418681767)

## Uma execução após revisão de A1

Com a ref revisada publicada, dispare uma vez pelo workflow de experimentos já registrado. Use o run retornado para inspecionar o resumo e baixar o artefato `q10-next-server-emit-<run_id>`.

```sh
gh workflow run q10-build-experiment.yml --ref <ref-revisada> -f experiment=next-server-replay
```

O workflow estendido usa um job Linux com três compilações sequenciais e uma instalação. O teto é 25 minutos, com 10 para instalação e 12 para captura e comparação. Retenção do artefato de três dias. O fluxo tem permissões de leitura, checkout sem persistir credenciais e depende apenas de fontes públicas.

Se a resolução da `dist` semeada falhar ou houver divergência de insumo, preserve o primeiro erro ou o relatório de bytes. O insumo a pedir ao upstream é a saída `packages/next/dist/esm` com mapas, junto de `packages/next/dist/compiled` e dos aliases `packages/next/dist/build/webpack/alias` após a preparação da tag e antes dos jobs de runtime. A alternativa é preparar esses insumos em Linux com as tarefas relevantes de `next_compile` e os vendorizados já pinados.

## Verificação local

```sh
node --test --test-isolation=none infra/q10/replay-next-server.test.mjs infra/q10/correlate-next-server-emit.test.mjs infra/q10/check-runtime.test.mjs
```

As fixtures verificam a seleção dos entrypoints por job, o isolamento do diretório de saída, a associação de módulos aninhados aos chunks, a rejeição de mapa adulterado e os pinos do comparador.

## Run `46587416926` e recolha sem recompilar

App Page estável e App Route emitiram JS e mapas idênticos aos publicados. O manifesto do artefato teve SHA-256 `495bff0490c1b1570523eeacefab3618189854a02f718e464ee659531f3b0891`. `chunks[].modules` mostrou um entrypoint por chunk e grupos com `filteredChildren` sem detalhamento. A tabela global trouxe registros com os IDs explícitos `553` e `353`. O coletor percorre tanto `modules` quanto `children`, usa a tabela global somente quando há vínculo com o chunk e reconhece `nameForCondition` e o recurso final em identificadores com loader e camada. Cada fonte Next exige hash igual no mapa de entrada e no arquivo da tag. Para vendorizados, exige bytes do tar publicado e igualdade com a fonte no mapa de saída. A saída stats dos próximos replays pede limites finitos para expandir as listas. Esse efeito em Rspack ainda depende do novo run. [Run e artefato](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46587416926)

```sh
node infra/q10/replay-next-server.mjs --recollect "$artifact" "$tag/packages/next" "$installed_next" "$new_output" 495bff0490c1b1570523eeacefab3618189854a02f718e464ee659531f3b0891
node infra/q10/correlate-next-server-emit.mjs "$installed_next" infra/q10/next-server-replay-reference.json 3ff346e86e8d66860afde3e6261eb079227e9c3a "$new_output"
```

| Bundle | Correlações antes → depois | Fontes mapeadas sem vínculo de módulo | Colunas geradas sem origem verificada |
|---|---:|---:|---:|
| App Page estável | 1 → 148 de 335 | 187 | 41.622 |
| App Route | 1 → 38 de 161 | 123 | 9.525 |
| App Page experimental | replay pendente | 335 | 42.349 |
| Pages | replay pendente | 129 | 5.842 |

Verifiquei todos os 191 registros de origem da recolha contra os dois archives com SHA fixado. O `modules.json` recolhido tem SHA-256 `7b50860624335b8cd6fbf1eb0864359e142c7e2aed80cc4010fa92efbd234b86`. As contagens da tabela são por caminho correlacionado no mapa final, enquanto `modules.json` registra pares módulo/fonte. A identidade de bytes e o aumento de correlação deixam os quatro resíduos gerados sob o gate físico.

Na extensão para revisão por A1, o job `next_bundle_app_prod_turbo_experimental` usa `{turbo: true, bundleType: "app", experimental: true}` e retém App Page experimental. `next_bundle_pages_prod_turbo` usa `{turbo: true, bundleType: "pages"}` e retém Pages. Ambos preservam os entrypoints upstream completos durante a compilação. `app-route-turbo-experimental` e `pages-api-turbo` ficam fora do conjunto coletado, pois o tar de referência contém quatro arquivos. Os entrypoints extras e seus mapas de entrada existem no tar fonte pinado. [Job experimental](https://github.com/vercel/next.js/blob/54b876b6b161b0ecda19562eb264bec637e60d6d/packages/next/taskfile.js#L2951-L2962) · [Job Pages](https://github.com/vercel/next.js/blob/54b876b6b161b0ecda19562eb264bec637e60d6d/packages/next/taskfile.js#L3022-L3031)

## Replay dos quatro bundles

No candidato `566900b`, o job Linux reproduziu os quatro JS e seus mapas com hashes idênticos aos publicados. A1 verificou os hashes de `stats.json`, `modules.json`, JS e mapas contra os três manifestos do artefato, refez a comparação e obteve os mesmos resultados do runner. O SHA-256 do `comparison.json` é `2d57a22a7eef6d01e6ec4ff7ff46fd46d735d5f14153fd6b8dc312c6597140f1`. [Run Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46588918015)

| Bundle | Fontes correlacionadas no mapa final |
|---|---:|
| App Page estável | 148 de 335 |
| App Route | 38 de 161 |
| App Page experimental | 148 de 335 |
| Pages | 20 de 129 |

O status dos quatro registros é `module-record-incomplete`. Os limites finitos de apresentação dos stats não aumentaram a contagem da recolha para os dois bundles já avaliados. Os intervalos gerados continuam sob o gate físico até que a origem seja demonstrada.
## Run `46588918015` e testemunho pré-minificação

Os quatro JS e os quatro mapas reproduzidos em `566900b` conferem com os pinos publicados. O digest do comparador é `2d57a22a7eef6d01e6ec4ff7ff46fd46d735d5f14153fd6b8dc312c6597140f1`. O primeiro recorte novo trata chamadas de `require` interno com ID literal de um factory presente. `import_statement` e `module_raw` usam essa forma no template `runtime_template.rs` de Rspack v1.6.7, blob Git `4f07ca6a14db5484c43d2a0bc89ff5ef02543d77`, SHA-256 `841fc2f24894dc9be2631fc680879941562c4264a9ca9507e83c6fadf9ccb925`. [Run Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46588918015) · [Template Rust pinado](https://github.com/web-infra-dev/rspack/blob/v1.6.7/crates/rspack_core/src/runtime_template.rs#L740-L796) · [Emissão de `module_raw`](https://github.com/web-infra-dev/rspack/blob/v1.6.7/crates/rspack_core/src/runtime_template.rs#L1095-L1120)

O [plugin diagnóstico](next-server-preminify.mjs) lê `sourceAndMap()` no estágio 399, imediatamente anterior ao estágio 400 de SWC, do `lib.rs` pinado no blob Git `9312dcadec912849273f2a445feb7fbf87d6779c`, SHA-256 `471182bd2610f41fde2c988e7f50ee39ce46a6620433342956bfb52f68a04a34`. O plugin grava cópias fora dos assets do compilador e registra seus hashes. Ao fim de cada perfil ele exige os SHA-256 publicados dos JS e dos mapas finais. Divergência falha o job e retém separadamente as capturas disponíveis para diagnóstico. A confirmação de bytes e mapas após instrumentação depende desse teste no Linux. [Estágio do minimizador](https://github.com/web-infra-dev/rspack/blob/v1.6.7/crates/rspack_plugin_swc_js_minimizer/src/lib.rs#L159-L201)

O [correlator](inspect-next-factory-requires.mjs) vincula a chamada antes e depois pelo ID do factory proprietário, ID literal do alvo e vínculo com o terceiro parâmetro do factory. Exige unicidade dos dois lados e restringe o crédito às colunas da chamada integral dentro de um intervalo pendente. Registra linha, início, fim e SHA-256 do trecho nos dois estágios. Rejeita vínculos com função alheia, reatribuição, chamadas ambíguas e intervalos adulterados. O vínculo identifica a forma de emissão da chamada. O corpo do módulo chamado, os getter tables, prefixos e pontuação adjacente ficam sujeitos à sua própria prova.

| Bundle | Chamadas candidatas | Intervalos tocados | Colunas candidatas | Colunas pendentes |
|---|---:|---:|---:|---:|
| App Page estável | 232 | 67 | 12.292 | 41.622 |
| App Route | 27 | 13 | 1.429 | 9.525 |
| App Page experimental | 232 | 67 | 12.565 | 42.349 |
| Pages | 8 | 5 | 378 | 5.842 |

A primeira execução leu os quatro pares exatos do run existente. O JSON de candidatos tem SHA-256 `ac89c447fa1c58fb912667fc54d74ce3449d5727e2d1b2c872dccd8f5b9128f6`. As 26.664 colunas acima são candidatas e as 99.338 pendências permanecem. As fixtures aprovam a associação do par esperado e rejeitam troca de binding, duplicação, shadowing, intervalo parcial e hash divergente.

```sh
# Diagnóstico dos candidatos com o artefato já existente.
node infra/q10/inspect-next-factory-requires.mjs "$installed_next" "$artifact/compare" "$tag/packages/next"
# Depois que A1 verificar o novo run instrumentado e seu artefato.
node infra/q10/inspect-next-factory-requires.mjs "$installed_next" "$new_artifact/compare" "$tag/packages/next" "$new_artifact/output"
```

O segundo comando exige manifesto do perfil, hashes das capturas e pinos dos arquivos finais. Guarde o relatório por intervalo no handoff antes de pedir qualquer mudança no gate. A emissão no runner novo e a classificação dos resíduos fora deste grupo continuam pendentes.

## Replay instrumentado de `19bbd1e`

A prova Linux preservou byte a byte os quatro JS e quatro mapas. A1 conferiu o artefato extraído com o correlator, que vinculou 499 chamadas e 26.664 colunas a capturas anteriores ao SWC. O relatório resultante tem SHA-256 `7b8585f6b6dfe16cac53b289bb5f07e119a0bf0d2fca1e9cf6a0d2533fd1345b`. [Replay instrumentado](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46675798138)

| Bundle | Colunas vinculadas | Colunas ainda sem atribuição |
|---|---:|---:|
| App Page estável | 12.292 | 29.330 |
| App Route | 1.429 | 8.096 |
| App Page experimental | 12.565 | 29.784 |
| Pages | 378 | 5.464 |

A atribuição parcial é evidência de proveniência. O checker físico ainda exige prova integral e os avisos correspondentes para promover o tar.

## Partição do resíduo no run `46675798138`

Os quatro JS e mapas finais permaneceram idênticos após instrumentar a compilação. O relatório original de factories tem SHA-256 `7b8585f6b6dfe16cac53b289bb5f07e119a0bf0d2fca1e9cf6a0d2533fd1345b` e vinculou as 499 chamadas previstas. A extensão compara a tabela de factories com o wrapper de cache/dispatch no mesmo bloco lexical e usa o factory ID, número de parâmetros e modo estrito para vincular o cabeçalho e o fecho. Para exports, vincula somente os tokens das chaves quando a tabela e o proprietário são únicos nos dois estágios. Os corpos dos getters continuam em aberto. A forma do factory e a geração da tabela de exports constam dos emissores Rspack 1.6.7 já usados no replay. [Run instrumentado](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46675798138) · [Emissão da tabela de factories, blob `73740f3`](https://github.com/web-infra-dev/rspack/blob/v1.6.7/crates/rspack_plugin_javascript/src/runtime.rs#L179-L272) · [Emissão de exports, blob `659bd38`](https://github.com/web-infra-dev/rspack/blob/v1.6.7/crates/rspack_core/src/init_fragment.rs#L350-L398)

| Bundle | Chamadas já ligadas | Factories | Wrapper de cache | Chaves de export | Próximo de fonte | Minificador ou desconhecido | Saldo sem prova integral |
|---|---:|---:|---:|---:|---:|---:|---:|
| App Page estável | 12.292 | 11.320 | 117 | 995 | 4.913 | 11.985 | 16.898 |
| App Route | 1.429 | 2.534 | 117 | 214 | 1.598 | 3.633 | 5.231 |
| App Page experimental | 12.565 | 11.684 | 117 | 995 | 4.913 | 12.075 | 16.988 |
| Pages | 378 | 1.220 | 117 | 545 | 1.082 | 2.500 | 3.582 |

O relatório reparte todas as 99.338 colunas sem sobreposição. As três classes estruturais novas vinculam 29.975 colunas à captura. Restam 42.699, incluindo 12.506 entre pontos do mapa cujo `sourcesContent` coincide com o mapa pré-minificação. Essa coincidência orienta a auditoria e mantém essas colunas pendentes. Exemplos incluem enums transformados sem ponto próprio no mapa e inicializadores de imports que atravessam o escopo de um factory. Os 30.193 restantes incluem imports concatenados, compatibilidade de default export e fragmentos sem testemunho único de emissão. A maior peça ainda aberta de App Page estável tem 905 colunas em `227:6246–7151`.

```sh
node infra/q10/inspect-next-factory-requires.mjs --residual "$installed_next" "$artifact/compare" "$tag/packages/next" "$artifact/output" > residual.json
```

Esta execução offline usou as capturas e os pinos do run existente. O SHA-256 de `residual.json` é `06cfc5161171da73fe94989bca34613533a6f463680ec71744441e8ee8e1ab84`. Cada peça registra coordenadas e hash final. Peças vinculadas carregam também as coordenadas e hash da captura. Fixtures rejeitam alteração de wrapper e chaves, hash divergente e sobreposição na entrada ou no vínculo. O gate ainda exige atribuição integral e os avisos físicos no tar do candidato. Este relatório não é consumido pelo verificador físico e nenhuma regra de aceite foi alterada.

## Imports concatenados, compatibilidade e enums da mesma captura

O modo `--transforms` trabalha apenas nas peças ainda pendentes da partição anterior. Os imports exigem a marca de emissão `/* import */` no testemunho pré-minificação, o binding de `require` da tabela de factories, ID literal e par único por proprietário. A prova conserva o digest do módulo ou do seu mapa de entrada quando o conteúdo coincide nos mapas pré e pós-minificação. Requests externos precisam estar no inventário auditado. O wrapper de compatibilidade exige o binding de import imediatamente anterior e o mesmo blob de runtime no `sourcesContent` dos dois mapas. O digest desse blob é `f9ef4641e158384bec68a77c63d2d15ae99e033147046839124cb8b582d221c8`. O template EJS Rspack tem Git blob `899e2c7ae3f69d080cd639815fa13cd12a0f578e` e SHA-256 `baa9574b482135fb0e1d0bdd70eaa4a55adba40cfad060da2a1adfbedd049cf1`. [Emissor de imports e compatibilidade](https://github.com/web-infra-dev/rspack/blob/v1.6.7/crates/rspack_core/src/runtime_template.rs#L740-L796) · [Template de compatibilidade](https://github.com/web-infra-dev/rspack/blob/v1.6.7/crates/rspack_plugin_runtime/src/runtime_module/runtime/compat_get_default_export.ejs)

Para enums, o verificador exige o caminho e os bytes idênticos da declaração TypeScript na tag e nos dois `sourcesContent`. Depois compara nome, valor e ordem dos membros literais com o inicializador no JavaScript pré-minificação e com as atribuições da saída. A prova numérica exige o receiver correto nos dois lados da atribuição reversa. Os hashes da fonte e das duas fatias identificam cada vínculo. A posição de pontos vizinhos do mapa não concede cobertura.

| Bundle | Imports | Compatibilidade | Enums | Sem prova integral |
|---|---:|---:|---:|---:|
| App Page estável | 633 | 16 | 1.624 | 14.625 |
| App Route | 55 | 8 | 642 | 4.526 |
| App Page experimental | 633 | 16 | 1.624 | 14.715 |
| Pages | 25 | 8 | 249 | 3.300 |

O delta vincula 5.533 colunas da captura `46675798138`. Restam 37.166, das quais 7.750 são próximas de fontes mapeadas e 29.416 ficam na classe minificador ou desconhecido. Um ensaio de desambiguação de imports repetidos pelos vizinhos imediatos não acrescentou vínculos. Para cobrir o restante, é preciso um vínculo de chunk e escopo do módulo concatenado por chamada, ou um mapa intermediário de SWC que preserve posições no JS pré-minificação antes da composição com o mapa de origem. Ele deve ser acompanhado de saída final idêntica aos oito pinos. Continuam pendentes o fechamento integral e o vínculo de avisos físicos por SHA no tar. O lote de pré-release `5c7ca33` manteve `eligible=false` por um `unknown-component`. [Pré-release 46678216904](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46678216904)

```sh
node infra/q10/inspect-next-factory-requires.mjs --transforms "$installed_next" "$artifact/compare" "$tag/packages/next" "$artifact/output" > transforms.json
```

O modo também usa TypeScript 5.9.3 do lockfile para ler declarações. O SHA-256 de `transforms.json` é `0288a042da190281decb34cee7ada8fa44aa6dc161f344358aa12f084ce2debb`. Os negativos cobrem incompatibilidade de binding, reatribuição antes do wrapper, falta de marca de emissão, valor de enum adulterado, troca de receiver, divergência das fontes e sobreposição de intervalos. O replay é leitura dos artefatos, sem nova compilação.

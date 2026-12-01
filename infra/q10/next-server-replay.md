# Q10 · Replay Linux de App Page e App Route

O [workflow de diagnóstico](../../.github/workflows/q10-next-server-replay.yml) usa Ubuntu 24.04 x64, Node 24.14.1 e pnpm 10.33.0. O checkout público tem de estar no commit `54b876b6b161b0ecda19562eb264bec637e60d6d` da tag Next `v16.4.6`, com arquivos rastreados limpos. O [construtor](replay-next-server.mjs) verifica os SHA-256 do lockfile, patch do Rspack 1.6.7, configuração e plugins. Usa instalação com lock congelado e scripts desabilitados e verifica a versão do Rspack, do binding Linux e do carregador de mapas antes do build. [Receita upstream](https://github.com/vercel/next.js/blob/54b876b6b161b0ecda19562eb264bec637e60d6d/packages/next/taskfile.js#L2906-L2916) · [Lock upstream](https://github.com/vercel/next.js/blob/54b876b6b161b0ecda19562eb264bec637e60d6d/pnpm-lock.yaml)

O job semeia `packages/next/dist` com os bytes do pacote público Next 16.4.6, fixado em `954cc114e2e4f57464f6d2f6640ec9b7a8e493ad4373c692b2d37d135da2806a`. A listagem desse tar confirmou os dois `dist/esm/server/route-modules/{app-page,app-route}/module.js` com seus mapas, além do alias `dist/build/webpack/alias/react-dom-server.js`. O job aplica a configuração upstream estável `{turbo: true, bundleType: "app"}` e emite apenas os dois entrypoints em diretório novo. A árvore semeada fornece os insumos do ensaio. A equivalência com a árvore intermediária original do publicador depende da comparação de saída. [Pacote público](https://registry.npmjs.org/next/-/next-16.4.6.tgz)

O artefato diagnóstico contém `stats.json`, `modules.json`, `emit-manifest.json`, `comparison.json`, os dois JS e os mapas. O comparador vincula o pacote publicado à [referência reduzida](next-server-replay-reference.json) do run Linux de `3ff346e`. O manifesto vincula os hashes dos novos outputs e dos registros. A correlação de módulos segue cada chunk de entrada e conserva somente conteúdo de mapa comprovado pela fonte da tag ou pelo arquivo vendorizado do tar pinado. Módulos de runtime sintéticos que o stats identifica sem evidência de origem continuam pendentes. A presença de `diverged` ou `module-record-incomplete` no relatório é evidência diagnóstica. Q10 permanece bloqueado até que os resíduos distribuídos tenham atribuição. [Run de referência](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46582021696/job/142418681767)

## Uma execução após revisão de A1

Com a ref revisada publicada, dispare uma vez pelo workflow de experimentos já registrado. Use o run retornado para inspecionar o resumo e baixar o artefato `q10-next-server-emit-<run_id>`.

```sh
gh workflow run q10-build-experiment.yml --ref <ref-revisada> -f experiment=next-server-replay
```

Estimativa inicial de 5–15 minutos de runner Linux, sujeita ao download e ao cache de dependências upstream. O teto do job é 20 minutos, com 10 para instalação e seis para captura/comparação. Retenção do artefato de três dias. O fluxo tem permissões de leitura, checkout sem persistir credenciais e depende apenas de fontes públicas.

Se o primeiro run falhar na resolução da `dist` semeada ou produzir divergência de insumo, preserve o primeiro erro ou o relatório de bytes. O insumo a pedir ao upstream é a saída `packages/next/dist/esm` com mapas, junto de `packages/next/dist/compiled` e dos aliases `packages/next/dist/build/webpack/alias` após a preparação da tag e antes de `next_bundle_app_prod_turbo`. A menor alternativa é preparar esses insumos em Linux com as tarefas relevantes de `next_compile` e os vendorizados já pinados, e repetir apenas os dois entrypoints após revisão de A1. Os bundles experimentais e Pages ficam fora deste job.

## Verificação local

```sh
node --test --test-isolation=none infra/q10/replay-next-server.test.mjs infra/q10/correlate-next-server-emit.test.mjs infra/q10/check-runtime.test.mjs
```

As fixtures verificam a seleção dos dois entrypoints, o isolamento do diretório de saída, a associação de módulos aninhados aos chunks, a rejeição de mapa adulterado e os pinos do comparador. O tar público e a referência física foram conferidos localmente. A emissão em Linux e a identidade de seus novos bytes aguardam o run revisado.

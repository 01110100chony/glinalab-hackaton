# Q10 · CI hospedada e distribuição Node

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

## Estado do ensaio local

Em Windows x64 com Node 24.14.1 e npm 11.11.0, `git archive` permitiu preparar cópias isoladas do SHA base. O ensaio fez dois ciclos de `npm ci --offline --no-audit --no-fund`, com `npm ci --omit=dev --omit=optional --offline --no-audit --no-fund` em paralelo no primeiro ciclo. As instalações foram interrompidas sem concluir. Na segunda tentativa, a instalação completa ainda estava em extração após cerca de cinco minutos, com acertos confirmados no cache local. O build novo, a inspeção de uma instalação reduzida completa e o smoke da extração ficam registrados como `skipped`. O build hospedado comprova a instalação padrão do bootstrap, e a distribuição continua sem prova de aceite.

Para fechar Q10, A1 precisa identificar o artefato ou definir o empacotamento do alvo, executar a inspeção e o smoke acima e aprovar o tratamento das 14 entradas do lockfile antes de publicar. A revisão dos notices depende do inventário desse pacote final.

# Q10 · Experimento de build sem sharp/libvips

O candidato é um SHA Git explícito e o lockfile precisa conferir com o SHA-256 `b937aaf87610a502c3e01865b5af110bbc988918f37d67bc3c215da285a590f5`. O experimento usa dois contêineres da imagem Node já fixada na pré-release. A instalação permite acesso ao registro npm, usa resolução e integridade do lockfile, omite opcionais e desativa scripts de instalação. O build lê a mesma árvore, usa o SWC nativo verificado e roda em `--network none` com `--pull=never`. Os dois contêineres exigem Linux x64 glibc, Node 24.14.1 e npm 11.11.0. [npm ci e omissão de opcionais](https://docs.npmjs.com/cli/v11/commands/npm-ci/#omit) · [Rede none do Docker](https://docs.docker.com/engine/network/drivers/none/)

O [experimento](q10/build_without_sharp.py) inspeciona a árvore após `npm ci`, após incluir SWC e após o build, incluindo a saída standalone. Rejeita paths de sharp/libvips, manifests da família sob nomes diferentes, links para fora da árvore e os diretórios de fallback de SWC. Antes de construir, exige que o resolver Node aponte para a cópia fixada e que o carregador do Next retorne o binding nativo. Compara o lockfile antes e depois e confere novamente os bytes da biblioteca nativa. Cada inspeção registra contagem e digest dos manifests. O inventário de paths e manifests não atribui código camuflado ou incorporado em outros componentes. [Carregador SWC](https://github.com/vercel/next.js/blob/v16.4.6/packages/next/src/build/swc/index.ts)

| Insumo verificado em scratch | Observação |
|---|---|
| `@next/swc-linux-x64-gnu@16.4.6` | Tarball oficial de 35.233.522 bytes. SRI do lockfile `sha512-oOpbNa8XOW1qCGd9VvzC4fbkkRxEls7/WI6tz+YHC0xRA7KpV1U7DrAnCPjzVyOk/karzWEepCOcTIDmwK8FwQ==`. SHA-256 `9695f19eb812ce0f0de0eb6a1065a4ae040270d5eaef3962e7082cfd8c709e0d`. |
| `next-swc.linux-x64-gnu.node` | ELF x86-64 little-endian, 100.917.352 bytes, SHA-256 `7af1dc4c46f19dccf485964112ad89f20fc5573c9992d8444bf489783b2abe76`. O manifest declara MIT. O tarball contém só manifest, README e biblioteca. A prova de integridade do insumo não cobre a atribuição completa dos componentes compilados no SWC. |

## Execução única no executor autorizado

Pré-requisitos são Linux x86-64, Python 3.12+, Git, curl e Docker Linux acessível a um usuário não root. Use um checkout de controle com o experimento e outro checkout que contenha o SHA candidato. Os comandos abaixo fixam a imagem, permitem reutilizar os mesmos bytes de SWC já validados e gravam os resultados em um diretório privado novo. A imagem e a árvore npm são adquiridas no executor. A compilação ocorre sem rede.

```sh
set -eu
candidate=d8ff3a75935e5d0f4b4e3a54c3bb93c9209dd053
candidate_checkout=/caminho/do/checkout-candidato
scratch=$(mktemp -d)
image=node@sha256:e484ae3f1e3c378021c967fd42254f343c302a9263e412280eac32bf5bca7008
docker pull --platform linux/amd64 "$image"
curl --fail --silent --show-error   'https://registry.npmjs.org/@next/swc-linux-x64-gnu/-/swc-linux-x64-gnu-16.4.6.tgz'   --output "$scratch/swc.tgz"
python3 -B infra/q10/build_without_sharp.py   "$candidate" "$candidate_checkout" "$scratch/result" "$scratch/swc.tgz"
```

Use `result/report.json`, `install.log` e `build.log` para o handoff. O experimento termina com sucesso somente após `build-and-audit-passed`. Uma falha interrompe a fase e conserva a evidência. O output standalone experimental fica em `result/src/apps/web/.next/standalone`. A distribuição continua com os gates atuais e com o empacotador oficial.

## Resultado local e limite

Validei o tarball real contra o blob Git do lockfile e extraí os três arquivos em scratch. Uma SRI divergente foi recusada antes da extração. A inspeção nova sobre a extração Linux histórica, executada em Windows, aceitou 65 manifests e registrou digest `4d17e487581a7cad1e0a18645f309b63d8fd51a123c97ff0d8e7158d05ca4b5e`. Passaram quatro testes focados, incluindo presença física da família, alias, fallback de SWC, integridade, layout, identidade e mutação do lockfile. O daemon Docker Linux local retornou pipe indisponível. A instalação e o build desta variante ficaram `skipped` aqui. O run hospedado anterior usa a instalação padrão. A reprodução no executor autorizado é a evidência pendente da variante.

O grafo resolvido conserva os 27 caminhos da família e as 14 entradas bloqueantes. `npm run licenses:check` retornou 1 com as 14 ocorrências. Mesmo um build bem-sucedido prova a exclusão física sob o procedimento adotado. O grafo e o gate do lockfile continuam os mesmos. [Decisão de A1](q10-optional-decision.md#decisão-de-integração-a1)

# Railway · preparação do deploy

O serviço `glinalab-hackaton` em `production` já tem um volume de 500 MB montado em `/data`. A CLI confirmou deploy bem-sucedido de `12d1e34` a partir de `main`. As verificações iniciais foram somente de leitura. O [gate Q10](../../infra/q10-ci-distribuicao.md) continua bloqueante para a entrega.

## Build e runtime

Monte o candidato em Linux x64 com Node 24.14.1 e npm 11.11.0, a partir da raiz do monorepo, no SHA escolhido para a entrega.

```sh
npm ci
NEXT_TELEMETRY_DISABLED=1 LAPLACE_BUILD_STANDALONE=1 npm run build
mkdir -p .local
node scripts/stage-web-runtime.mjs .local/railway-runtime
node scripts/smoke-web-runtime.mjs .local/railway-runtime
```

O runtime é o conteúdo auditado de `.local/railway-runtime`. Preserve os avisos de licença, os links internos e o inventário. O commit final deve incluir os avisos revisados com a evidência Q10. Uma instalação completa de `node_modules` no serviço inclui componentes que o pacote standalone deixa de fora. Use o processo Node com o diretório de runtime como raiz e o comando `node apps/web/server.js`.

| Ajuste do serviço | Valor |
|---|---|
| Bind | `HOSTNAME=0.0.0.0` e `PORT` fornecido pelo Railway |
| Health check | `/api/health` |
| Réplicas | 1 durante o ensaio com SQLite |
| Banco | `LAPLACE_SQLITE_PATH=/data/lapllace.sqlite` |
| IA | `AI_ENABLED=false` até os gates próprios |
| Telemetria | `NEXT_TELEMETRY_DISABLED=1` |

Verifique o inventário, as atribuições e o smoke da extração Linux antes de promover o candidato. Com deploy por GitHub, confirme que a configuração do serviço aguarda os checks de CI. [Standalone do Next.js](https://nextjs.org/docs/app/api-reference/config/next-config-js/output) · [Wait for CI do Railway](https://docs.railway.com/deployments/github-autodeploys)

## Validação do host

1. Pelo shell autorizado, confira a versão do Node, o volume `/data` e a conectividade para o RPC Sepolia. A chave do deploy em Sepolia permanece no keystore local do proprietário.
2. Com o script de S02, grave em um SQLite descartável sob `/data`. Após reinício ou recriação com o mesmo volume, confirme a leitura do valor e limpe somente o arquivo de teste. Separe esse resultado do smoke HTTP.
3. Verifique `/api/health`, página e assets, fluxo de sessão e consumo de memória no limite de 512 MB. O teste de transferência real em I10 ainda depende do manifesto on-chain e da API integrada. Use um único deploy por candidato verificado para preservar os créditos.

O volume está disponível no runtime do serviço. Execute a verificação de disco no contêiner em execução. [Volumes do Railway](https://docs.railway.com/volumes)

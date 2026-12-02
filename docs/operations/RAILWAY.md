# Railway · preparação do deploy

O serviço `glinalab-hackaton` em `production` já tem um volume de 500 MB montado em `/data`. A CLI confirmou deploy bem-sucedido de `12d1e34` a partir de `main`. As verificações iniciais foram somente de leitura. O [gate Q10](../../infra/q10-ci-distribuicao.md) continua bloqueante para a entrega.

## Build e runtime

Monte o candidato em Linux x64 com Node 24.14.1 e npm 11.11.0, a partir da raiz do monorepo, no SHA escolhido para a entrega.

```sh
python3 -B scripts/materialize-next.py
npm ci
NEXT_TELEMETRY_DISABLED=1 LAPLACE_BUILD_STANDALONE=1 npm run build
mkdir -p .local
node scripts/stage-web-runtime.mjs .local/railway-runtime
node scripts/smoke-web-runtime.mjs .local/railway-runtime
```

O runtime é o conteúdo auditado de `.local/railway-runtime`. Preserve os avisos de licença, os links internos e o inventário. O commit final deve incluir os avisos revisados com a evidência Q10. Uma instalação completa de `node_modules` no serviço inclui componentes que o pacote standalone deixa de fora. Use o processo Node com o diretório de runtime como raiz e o comando `node apps/web/server.js`.

O mesmo pacote inclui `apps/web/run-market-admission.mjs` para a admissão privada de I20. O smoke chama `--check` sem perfil e exige `unavailable`, código 1 e ausência de arquivos. Com o perfil aprovado e um destino novo em diretório privado, `--check` verifica a prontidão sem reservar sessões. `--issue` usa o emissor e o SQLite do host para gerar os arquivos privados de cada ator. O launcher é um comando local separado do servidor HTTP.

| Ajuste do serviço | Valor |
|---|---|
| Bind | `HOSTNAME=0.0.0.0` e `PORT` fornecido pelo Railway |
| Health check | `/api/health` |
| Réplicas | 1 durante o ensaio com SQLite |
| Banco | `LAPLACE_SQLITE_PATH=/data/lapllace.sqlite` |
| G1 | `LAPLACE_G1_MODE=offline` até a ativação aprovada |
| IA | `AI_ENABLED=false` até os gates próprios |
| Telemetria | `NEXT_TELEMETRY_DISABLED=1` |

Verifique o inventário, as atribuições e o smoke da extração Linux antes de promover o candidato. Com deploy por GitHub, confirme que a configuração do serviço aguarda os checks de CI. [Standalone do Next.js](https://nextjs.org/docs/app/api-reference/config/next-config-js/output) · [Wait for CI do Railway](https://docs.railway.com/deployments/github-autodeploys)

Para promover um candidato, recupere `runtime.tar` e `release-report.json` do mesmo run Q10 aprovado e confira os bytes antes de montar o runtime. O verificador é somente leitura e exige o SHA completo do candidato, os resultados do artefato Linux e o digest do tar. Ele pressupõe a origem do relatório no run de CI correspondente.

```sh
python3 -B infra/q10/prerelease.py --verify-promotion "$CANDIDATE_SHA" "$Q10_ARTIFACT_DIR"
```

Use esses bytes na promoção aprovada. O branch de validação pode receber checkpoints enquanto o branch associado ao serviço permanece no último deploy aprovado.

Para preparar o contexto fora do repositório, use `python3 -B infra/q10/prepare_railway.py "$CANDIDATE_SHA" "$Q10_ARTIFACT_DIR" "$UPLOAD_DIR"`. O script revalida o par, copia o tar e gera um Dockerfile com a mesma imagem Node usada no smoke. Nenhum fonte, `.env` ou log do runner entra na imagem. Antes da promoção, verifique que o processo como UID/GID `65534:65534` pode abrir o volume e os arquivos privados do serviço e que health usa `/api/health`. O contexto aprovado pode ser enviado com `railway up "$UPLOAD_DIR" --path-as-root --project "$PROJECT_ID" --environment production --service glinalab-hackaton`. Use o serviço existente e o `CMD` da imagem. [Dockerfile no Railway](https://docs.railway.com/builds/dockerfiles) · [Envio por diretório](https://docs.railway.com/cli/up)

### Preparar a promoção no Windows

Use o SHA completo e o ID do run `Q10 Linux candidate verification` da mesma ref. Deixe os diretórios de download e upload fora da worktree. A preparação abaixo é local. O envio usa o projeto `49a82319-688d-487b-82ca-acfe0bd0ceb5`, o serviço `glinalab-hackaton` e o ambiente `production`, que a CLI confirmou na checagem de 01/12.

```powershell
$run = gh run view $q10RunId --json headSha,conclusion,workflowName | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $run.workflowName -ne 'Q10 Linux candidate verification' `
    -or $run.conclusion -ne 'success' -or $run.headSha -cne $candidateSha) {
    throw 'O run Q10 não confirma o SHA candidato.'
}
gh run download $q10RunId --name "q10-runtime-$candidateSha" --dir $artifactDir
if ($LASTEXITCODE -ne 0) { throw 'Artefato Q10 indisponível.' }
python -B infra/q10/prepare_railway.py $candidateSha $artifactDir $uploadDir
if ($LASTEXITCODE -ne 0) { throw 'Contexto preservado sem promoção.' }
```

A verificação SSH de 01/12 encontrou `/data` com proprietário `0:0` e modo `755`. No serviço atual, o operador SSH tem UID 0. Nos caminhos previstos, `lapllace.sqlite`, os arquivos auxiliares e `.lapllace-g1-volume` ainda estavam ausentes. O UID `65534` do novo runtime precisa gravar no diretório pai para que SQLite crie WAL e SHM. Na virada aprovada, confirme de novo o mountpoint e eventuais arquivos existentes. Ajuste somente o proprietário de `/data` e dos arquivos do LapLlace que precisarem de acesso, para `65534:65534`, sem operação recursiva. Inicialize o banco e o marcador com modo `0600` apenas se ausentes. Preserve outros arquivos, volume e plano. Valide health e a reabertura do banco no contêiner novo antes de habilitar admissões.

## Validação do host

Valide promoção, persistência e acesso público como resultados distintos. Confirme primeiro os hashes do tar e do relatório Q10. No runtime, compare os hashes de `apps/web/server.js` e `apps/web/.next/BUILD_ID` aos mesmos membros do tar. Confira o UID do processo e a montagem do volume. Só habilite perfis após a prova correspondente de prontidão e com o envelope aplicável.

1. Pelo shell autorizado, confira a versão do Node, o volume `/data` e a conectividade para o RPC Sepolia. A chave do deploy em Sepolia permanece no keystore local do proprietário.
2. Com o [script de S02](../../infra/s02/sqlite-probe.mjs), grave em um SQLite descartável sob `/data` usando o UID/GID 65534 do runtime. Reinicie o mesmo deploy e verifique o marcador com o mesmo UID. Use o início do PID 1 ou uma identidade de instância diferente para comprovar o reinício. Remova somente a pasta e o arquivo descartáveis do UUID usado.
3. Verifique `/api/health`, página e assets no runtime. Registre domínio HTTPS e navegação anônima em etapa própria. Q11/Q12 fecham a admissão e os fluxos com duas sessões. Use um deploy por candidato verificado.

O volume está disponível no runtime do serviço. Execute a verificação de disco no contêiner em execução. [Volumes do Railway](https://docs.railway.com/volumes)

Os [templates de runtime](../../packages/server/examples/README.md) documentam configuração offline inicial e perfis autenticados de ensaio. O harness aceita o diretório de stage pelo `LAPLACE_TEST_STANDALONE_ROOT` e usa o launcher da própria extração. No Windows Turbopack com Anvil, os sete casos de G1/G2/G3 passaram. O ensaio com atores e signers aprovados fica para o host promovido.

### Promoção observada de b4ddd48

Em 02/12, Railway registrou o deploy `96be202b-4c51-4495-b9db-36421861a841` em `production` como `SUCCESS`. O tar autorizado de `b4ddd488466ca80b603b34e6585d8e4796809d89` teve SHA-256 `e3ee28e735d984f42e4f3709afaf01a0a5eba7c6f3b0cb29695a8ce847014a53`. Os SHA-256 dos membros `server.js` e `BUILD_ID` conferiram por SSH antes e após o reinício do mesmo deploy. [Q10 Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46807736983) · [Deploy Railway](https://railway.com/project/49a82319-688d-487b-82ca-acfe0bd0ceb5/service/5a2f5880-d91f-42da-8410-3cd6d7c26b7b?id=96be202b-4c51-4495-b9db-36421861a841)

O volume `glinalab-hackaton-volume` manteve a identidade observada no runtime, `4d0c84e5-5828-458c-8380-09d0b542c30f`, em `/data`. O UID/GID `65534:65534` gravou o SQLite descartável às 04:30:07Z e reabriu o mesmo marcador às 04:31:07Z. O início do PID 1 mudou de `903522445` para `903531029` ticks. O SHA-256 do marcador conferiu nas duas leituras, `52644b0b18b4d57c2b7325960960127290a0dc11edef7786fb167dd747995e81`. A limpeza removeu somente o arquivo e sua pasta descartável.

Health, home, Mercado e um asset do tar responderam HTTP 200 após o reinício. O navegador abriu a home e o Mercado, que renderizou em 390 px sem overflow horizontal. As duas páginas responderam sem `Set-Cookie`, os signers G1/G2 permaneceram desativados e `/api/offers` retornou 503 com o runtime transacional fechado. [Demo pública](https://glinalab-hackaton-production.up.railway.app/) · [Q21](Q21.md)

### Promoção observada de 1a94ade

Em 02/12, o Railway publicou `1a94ade892b8e5fc6069818056dfc6988ff581de` no deploy `7689eb25-47da-47ff-8e27-a04931ad8a22`. O tar autorizado teve SHA-256 `19426e75f2077675691a2ac6c418af5d0fb0fd4e4687176a7e9c935599c666bb`. Os hashes de `server.js` e `BUILD_ID` conferiram, com o mesmo volume em `/data`. Health, home e Mercado retornaram 200. No navegador, a interface mostrou “Admissão indisponível” com os dois papéis desabilitados. [Q10 Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46812705606) · [Deploy Railway](https://railway.com/project/49a82319-688d-487b-82ca-acfe0bd0ceb5/service/5a2f5880-d91f-42da-8410-3cd6d7c26b7b?id=7689eb25-47da-47ff-8e27-a04931ad8a22)

O piloto I20 recebeu manifesto, catálogo e controle fechado, além do arquivo SQLite e do marcador inicial no volume já montado. O desbloqueio dos dois signers dedicados e a verificação do perfil antecedem a emissão privada dos dois papéis. [Procedimento I20](../../packages/server/examples/i20-positive-runtime.md)

### Promoção observada de 10816ab

Em 01/12, Railway registrou o deploy `14c42e93-b3c1-4778-ba72-bf1a3f8c824f` em `production` como SUCCESS, com imagem `sha256:52627c288e1ddaf32f242abbaed1249dcb31b23601979a5ce48b4cb636e20f9a`. Os SHA-256 do `server.js` e do `BUILD_ID` em execução conferiram com o tar Q10. O processo executou Node 24.14.1 com UID/GID 65534. Health, página e um asset retornaram HTTP 200 no loopback do serviço. [Parecer Q10](../../infra/q10/release-review-10816ab.md)

O volume de 500 MB montado em `/data` manteve o mesmo ID `3f4bd2d1-1def-4776-94c8-2a643094fc4b`. Após ajuste não recursivo do dono do mountpoint, o UID 65534 escreveu o SQLite descartável às 23:45:51Z. O novo PID 1 iniciou às 23:46:31Z. O mesmo UID reabriu o banco às 23:47:38Z, com o mesmo marcador SHA-256 `19257278746b000671d8395504f6078e82e50d13e6939c4056d178da2d3e7185`. Health voltou a 200, com os mesmos hashes do runtime. Removemos apenas o arquivo e a pasta descartáveis depois da leitura.

O Orca abriu a página inicial e `/mercado` em navegador pelo túnel SSH restrito ao loopback. A transferência indicou que aguardava ativação e o Mercado exibiu a indisponibilidade de `/api/offers`. A consulta confirmou G1/G2 inativos e sem arquivos de signer configurados.

Em 01/12 às 22h09 BRT, a CLI registrou o domínio HTTPS padrão como `ACTIVE`, porta 8080, sobre o mesmo deploy SUCCESS. GET anônimo de `/api/health`, `/`, `/mercado` e um asset estático respondeu HTTP 200. Home e Mercado responderam sem `Set-Cookie`. A5 verificou dois contextos Chromium novos, a 1440 e 390 px, sem cookies, aquisição de sessão ou overflow horizontal. Um asset público conferiu byte a byte com o tar. As consultas de transferência e de ofertas retornaram 503 nos dois contextos. Use o link público para navegação e evidências, com os casos de apoio do Q21 enquanto as operações dependerem de perfis autorizados. [Demo pública](https://glinalab-hackaton-production.up.railway.app/) · [Q21](Q21.md)

## Ativação de G1

Após o aceite de S02, publique a configuração somente no runtime aprovado. Fixe o SHA-256 dos bytes do manifesto G1 verificado e o catálogo privado com as instâncias, endereços e referências opacas de chaves. Provisione o SQLite como arquivo regular diretamente em `/data` e grave o identificador de volume em `/data/.lapllace-g1-volume`. Preserve o identificador e o banco nos reinícios. Inicialize um arquivo vazio somente ao provisionar um volume novo aprovado. A composição real verifica a identidade do volume e mantém o serviço bloqueado quando o arquivo desaparece ou é substituído.

| Variável | Valor no runtime provisionado |
|---|---|
| `LAPLACE_G1_MODE` | `real` após aprovação da configuração e do signer |
| `LAPLACE_G1_CONFIG_PATH` | Caminho absoluto do JSON privado do operador |
| `LAPLACE_G1_SIGNERS_PATH` | Caminho absoluto do arquivo privado montado somente no runtime. Em Linux use 0400 ou 0600. |
| `LAPLACE_G1_RPC_URL` | Endpoint HTTPS de Sepolia no cofre da plataforma, sem credenciais na autoridade da URL nem redirecionamentos |
| `LAPLACE_SQLITE_PATH` | Caminho absoluto do arquivo existente, filho direto de `/data` |

O JSON privado tem `schemaVersion: "1"`, `catalogPath`, `manifestPath`, `manifestSha256`, `volumeId` e `limits`. Os paths são absolutos, o digest SHA-256 tem 64 dígitos hexadecimais e `volumeId` tem 16 a 80 caracteres base64url. Em `limits`, use strings decimais para `maxGas`, `maxFeePerGas`, `maxPriorityFeePerGas`, `maxCostWei` e `maxAmountAtoms`. `maxActions` e `windowMs` são inteiros positivos seguros. Use somente os tetos aprovados para a instância. [Manifesto G1](../interfaces-v1.md#manifesto-de-implantação-g1)

O host verifica o arquivo privado com schemaVersion `"1"` e mapa `signers` indexado pela referência opaca do catálogo. Cada valor é uma chave de demonstração Sepolia no formato hexadecimal de 32 bytes. Provisione apenas o remetente dedicado. Restrinja o arquivo regular ao usuário do processo, preservando o segredo fora do Git, imagem e logs. O bootstrap valida endereço e saldo disponível antes de liberar o lease. O transporte de envio tem timeout e uma tentativa. [Provider G1](../../packages/server/src/session/g1-signer-provider.ts)

A instrumentação do Next em Node inicia o reconciliador em modo real. Uma réplica e um único processo Node mantêm uma página de até cinco pendências por ciclo com 15 segundos entre ciclos. O bloqueio de bootstrap suspende o agendamento até reiniciar. O SQLite preserva as pendências; `CREATED` exige investigação e `SIGNED` ou `UNKNOWN` aguardam prova canônica. Confira a identidade do volume e o progresso após reinício antes de I10. O ensaio em Anvil fez um envio e um segundo processo reconciliou o recibo a partir do mesmo banco. [Scheduler](../../packages/server/src/session/g1-scheduler.ts)

## Solicitação única ao proprietário para o ensaio G1

1. O lote S02 já está confirmado. Preserve os intentos e recibos e use um RPC Sepolia com leituras EIP-1898 por hash no host, incluindo o snapshot 12.245.993. O manifesto e o catálogo de revisão foram verificados localmente. [Funding e manifesto](../evidence/s02-g1.md#funding-confirmado-e-manifesto-g1)
2. Concluído o acesso SSH e o teste write/restart/verify do marcador em production, com o mesmo volume de 500 MB e health aprovado. [Evidência S02](../../infra/s02-sepolia.md#persistência-confirmada-no-railway)
3. Provisione no cofre do runtime somente o signer de demonstração `0x9C0b98B39c731717041f87EDdFC43bd1ebCE4864` com a referência privada acordada com A3. Disponibilize o RPC Sepolia e o volume identificável. O administrador dos registries permanece no keystore local. A1 monta catálogo e digest após os recibos; A3 fornece a ligação do provider e o agendamento. Uma réplica e um reconciliador por vez. A1 verificará a reabertura do mesmo SQLite e a retomada sem reenvio antes de iniciar I10.
4. **Proposta separada de operação I10, ainda sem autorização de gasto.** Para um ensaio acompanhado, proponho um lease e até um envio de 30 EURf ao destinatário aprovado. A UI mostra a negativa pela consulta e bloqueia o envio. O recibo de reversão exigido pela revisão independente terá um ensaio operacional separado, com envelope e teto próprios. Limites propostos para o envio permitido de 30.000.000 atoms, uma ação por janela de 300.000 ms, até 149.805 gas, max fee de 1 gwei, prioridade máxima de 0,1 gwei e custo de até **0,000149805 SepETH**. O limite inclui 25% de margem sobre os 119.844 gas estimados na Sepolia e cabe no funding confirmado. A1 confirmará nonce, alvo do manifesto, prioridade e estimativa reais antes de habilitar o envio. [Matriz de aceite](../../infra/q10-matriz-i10-i20.md)
5. Encaminhe o [handoff atualizado de A4](../handoff/A4-I10.md) pelo Antigravity oficial. A4 publica o checkpoint do redesign e entrega consulta, envio e recibo no corte funcional; U11 usa o harness local imediatamente depois.

A capacidade pública confirmada é zero. O lote confirmou o seed de uma única instância, com lease previsto de cinco minutos. A aquisição consome definitivamente a instância e seus recursos no SQLite, mesmo sem transferência. O funding de 0,000296976 SepETH comporta um envio no teto proposto e deixa 0,000147171 SepETH no pior caso. O custo da prova de reversão precisa de estimativa própria. Um ensaio I10 consome a única instância, mesmo que sobre gas. Para um ensaio e dois acessos independentes da banca são necessárias pelo menos três instâncias isoladas com carteiras, contratos, seeds e orçamento próprios. Consultar a aplicação preserva todas as vagas. Cada visitante que confirmar a reserva pode consumir uma vaga da partição publicada, inclusive se abandonar a sessão. Preserve capacidade exclusiva para o horário da banca.

### Exploração e admissão por janela

A navegação pública exibe as evidências de implantação sem cookie de lease. Para habilitar a consulta on-chain, indique em `LAPLACE_G1_PUBLIC_REFERENCE` um ID do catálogo e manifesto verificados, com `LAPLACE_G1_CONFIG_PATH` e RPC HTTPS compatível com EIP-1898. A exploração funciona sem provider de assinatura. Em falha, a página identifica a consulta indisponível.

No modo real, configure `LAPLACE_G1_PUBLIC_ORIGIN` (origem HTTPS exata), `LAPLACE_G1_ADMISSION_KEY` (32 bytes aleatórios em base64url no cofre do host), `LAPLACE_G1_PUBLIC_INSTANCE_IDS` (IDs separados por vírgulas), `LAPLACE_G1_MAX_ACQUISITIONS` e `LAPLACE_G1_ACQUISITION_WINDOW_MS` (inteiros positivos). Gere o segredo uma vez pelo operador e mantenha-o estável nos reinícios. A quota é global ao SQLite e se aplica também a navegadores que apagam cookies. Ela limita a velocidade de consumo; um visitante persistente ainda pode esgotar as vagas públicas ao longo de várias janelas.

Reserve QA, ensaio e banca no inventário global antes de planejar o deploy. Escolha os IDs da janela ao verificar o perfil. Monte somente catálogo, manifesto, digest e signers participantes correspondentes no runtime. Um visitante não escolhe o perfil. Antes de trocar um perfil com tráfego, suspenda novas admissões e preserve o runtime anterior até expirarem os leases ativos e o reconciliador resolver todas as tentativas CREATED, SIGNED, BROADCAST ou UNKNOWN. Se o estado estiver indeterminado, adie a troca. Mantenha o mesmo SQLite e volume. O acesso da banca usa o mesmo botão anônimo. [Planejador S02 e custos](../../infra/s02/pool-planner.md)

## Ativação do leitor P11

Após I20 e liberação de G3, use a evidência `VERIFIED_DEPLOYMENT` do [operador do Lens](../../infra/s02/lens-preflight.md). O arquivo UTF-8 de até 2.048 bytes contém `schemaVersion: "1"`, `chainId: "11155111"`, `marketManifestHash` com prefixo `0x`, `market` e `lens: { address, codeHash }`. Fixe seu caminho absoluto em `LAPLACE_G3_LENS_CONFIG_PATH` e o SHA-256 dos bytes em `LAPLACE_G3_LENS_CONFIG_SHA256`, sem prefixo. Reinicie o host após montar a configuração. O [manifesto do piloto G2](../evidence/market-sepolia-pilot.manifest.json) identifica os atores já vinculados.

P11 usa o lease G2 existente em modo de leitura. O adapter confere o runtime do Lens e seu `market()` no snapshot canônico da comparação. Sem binding verificado, a comparação retorna `503 SNAPSHOT_UNAVAILABLE` e G2 conserva seu estado próprio. O leitor não aciona o provider de assinatura ou o reconciliador.

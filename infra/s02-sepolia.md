# S02 · Sepolia e host Node

Base desta rodada `fe32a056ea21fa0751bf5ebc30b8dafb3a4be3ee`, incorporada à branch `test/reliability-core` pelo merge `089f91e`. A leitura RPC de S00 e o ensaio Anvil de A1 foram reaproveitados.

| Critério | Evidência e resultado |
|---|---|
| RPC Sepolia | O smoke de S00 leu chain ID 11155111 e bloco 12241130, hash `0xdbc9e4ccb0054d4246ee220848f060e2043ffeb2cad2c379811b39d766fb34dc`, via PublicNode. [Evidência local](../docs/evidence/bootstrap-local.md) |
| Conta autorizada e faucet | A1 confirmou saldo de 0,2325 SepETH no endereço público `0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2` e chain ID 11155111. O keystore cifrado segue com o proprietário. A origem do faucet ainda deve constar no registro de A1. |
| Deploy e manifesto | BootstrapProbe confirmado na Sepolia em `0x76315D187f8b98041Ad7A192387c0e669C44af2b`. O manifesto G1 aguarda registries, seed e tokens. |
| Smoke com endereço | Passou no bloco Sepolia 12242435. `atomScale()` retornou `1000000`. |
| Host Node com SQLite | A1 confirmou pela CLI o serviço `glinalab-hackaton` em `production` e o volume de 500 MB em `/data`. O probe passou em dois processos locais. O ensaio com reinício controlado em production passou. [Evidência de persistência](#persistência-confirmada-no-railway). |

## Ensaio local de deploy e persistência

No SHA `7d800248d5bfc5b2a82ad9567642d805d0bbbb30`, A1 implantou o `BootstrapProbe` em Anvil loopback, chain ID 31337, com a conta de teste local. O recibo no bloco 1 confirmou o contrato e `cast call` no bloco do recibo retornou `1000000` para `atomScale()`.

- Endereço local `0x5FbDB2315678afecb367f032d93F642f64180aa3`.
- Transação local `0x75fa9f0a20d0752fa05e4714100b3469dc82c4b677b39b9a9e1bd7af9b3274f0`.
- Hash do bloco local `0xd4e68a8db06ecb69d389991c78cbe80b70f34e709b5e139d863b6ad6a973da1f`.

Com o helper `openDatabase`, um processo Node gravou um valor sintético e encerrou. Outro processo abriu o mesmo arquivo descartável e confirmou o valor. O ensaio cobre Anvil e filesystem local. O deploy e a persistência no volume externo continuam pendentes.

## Preparar e aceitar o deploy mínimo

O preflight de 30/11 observou o bloco Sepolia `12242365` (`0xaad443be91a6aa2569f671aba78a58fc6436376c6b82d2066c9cbef4c5ca3d5e`) via PublicNode. O RPC devolveu saldo de `232500000000000000` wei, nonces `latest` e `pending` iguais a zero e base fee de 8 wei. A criação isolada estimou 823.296 unidades de gás. O plano para assinatura usa nonce 0, limite de 1.029.120 gás, taxa máxima de 18 wei/gás e prioridade máxima de 2 wei/gás, com custo máximo de 18.524.160 wei. O endereço previsto `0x76315D187f8b98041Ad7A192387c0e669C44af2b` estava vazio nessa leitura. [Preflights G1](../docs/evidence/s02-gas.md)

1. A1 e o proprietário revisam a estimativa de A2, confirmam a reserva para os demais contratos e definem quatro inteiros decimais. `$s02Gas` é o limite de unidades de gás, `$s02MaxFee` e `$s02Priority` estão em wei por gás, e `$s02Cap` é o custo máximo desta transação em wei. Reserve um único diretório de operação local, com acesso restrito ao proprietário e fora do Git, para este deploy. Preserve esse diretório durante toda a reconciliação e mantenha a conta sem envios concorrentes durante a operação.
2. No checkout limpo do SHA que A1 aprovou, com as versões e dependências fixadas, gere o artefato. Configure `SEPOLIA_RPC_URL` com o HTTPS autorizado no ambiente local, por meio da custódia de configuração já usada pela equipe. Use o SHA integral de `git rev-parse HEAD`. Neste exemplo PowerShell, `$s02Dir` e os limites já estão preenchidos localmente. Pare se o build ou o comando `prepare` falhar.

   ```powershell
   forge build --root contracts --offline contracts/src/bootstrap/BootstrapProbe.sol
   $s02Artifact = 'contracts/out/BootstrapProbe.sol/BootstrapProbe.json'
   $s02Commit = git rev-parse HEAD
   node infra/s02/deploy-probe.mjs prepare $s02Dir $s02Artifact $s02Commit $s02Gas $s02MaxFee $s02Priority $s02Cap
   ```

   `prepare` exige chain ID 11155111, compara os nonces `latest` e `pending`, estima o gás de criação, verifica o saldo atual e grava `plan.json` com os limites, nonce, endereço previsto e hashes Keccak dos bytecodes. A1 e o proprietário só avançam após conferir o plano e a estimativa conjunta.
3. Em PowerShell interativo e sem transcrição, o proprietário usa a conta cifrada local `laplace-sepolia` no Cast 1.10.1 e responde ao prompt. Confira o plano aprovado, o hash do bytecode de criação e os nonces `latest` e `pending` antes de assinar. Verifique que a base fee pendente mais a taxa de prioridade continua dentro da taxa máxima. Deixe senha, arquivos de senha e chaves fora das variáveis e dos argumentos. Grave a assinatura fora dos materiais de evidência.

   ```powershell
   $s02Plan = Get-Content -LiteralPath (Join-Path $s02Dir 'plan.json') -Raw | ConvertFrom-Json
   $s02Bytecode = (Get-Content -LiteralPath $s02Artifact -Raw | ConvertFrom-Json).bytecode.object
   $s02Signed = Join-Path $s02Dir 'signed.hex'
   if ((Test-Path -LiteralPath $s02Signed) -or (Test-Path -LiteralPath (Join-Path $s02Dir 'intent.json'))) { throw 'Operação já iniciada. Reconcilie antes de assinar.' }
   $s02Hash = cast keccak $s02Bytecode
   if ($LASTEXITCODE -ne 0 -or $s02Hash -ine $s02Plan.creationHash) { throw 'Bytecode divergente.' }
   $s02Raw = cast mktx --chain 11155111 --from $s02Plan.signer --account laplace-sepolia --nonce $s02Plan.nonce --gas-limit $s02Plan.gas --gas-price $s02Plan.maxFeePerGas --priority-gas-price $s02Plan.maxPriorityFeePerGas --value 0 --create $s02Bytecode
   if ($LASTEXITCODE -ne 0 -or $s02Raw -isnot [string] -or $s02Raw -notmatch '^0x02(?:[0-9a-fA-F]{2})+$') { throw 'Assinatura EIP-1559 inválida.' }
   [IO.File]::WriteAllText($s02Signed, $s02Raw, [Text.UTF8Encoding]::new($false))
   Remove-Variable s02Raw
   ```

4. O proprietário executa `submit` uma vez, conforme a autorização. O script confere chain ID, assinatura do endereço autorizado, criação sem valor, hash do bytecode de inicialização, nonce, teto e saldo. Em seguida grava `intent.json` de forma exclusiva com o hash calculado localmente e estado inicial `UNKNOWN`. Reconsulta a rede imediatamente antes de `eth_sendRawTransaction` e faz uma chamada sem retentativas da aplicação. Preserve a saída sanitizada ao lado do intento.

   ```powershell
   node infra/s02/deploy-probe.mjs submit $s02Dir $s02Signed | Tee-Object -FilePath (Join-Path $s02Dir 'submit.json')
   ```

5. Em timeout, resposta divergente, processo interrompido ou `UNKNOWN`, use apenas `check` com o mesmo diretório. Preserve `plan.json`, `intent.json` e cada observação com data. Um hash ausente ou nonce consumido sem recibo confirmado exige investigação com A1. Consulte transação pelo hash, recibo, nonces e estado do endereço previsto; se o nonce avançou com outro hash, identifique a transação que o ocupou antes de decidir qualquer ação. Mantenha o envio bloqueado enquanto houver dúvida, inclusive se o RPC ficar indisponível.

   ```powershell
   $s02Observation = 'check-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ') + '.json'
   node infra/s02/deploy-probe.mjs check $s02Dir | Tee-Object -FilePath (Join-Path $s02Dir $s02Observation)
   ```

   `CONFIRMED` exige a transação de criação esperada, recibo de sucesso, endereço previsto, pelo menos duas confirmações observadas e bloco canônico. O script compara o hash do bytecode implantado com o artefato e valida `eth_call` de `atomScale()` no bloco do recibo. `REVERTED`, `REORG_UNKNOWN`, `PENDING` e os demais estados intermediários saem com código 2. Erro de validação ou de leitura sai com código 1. Use os logs sanitizados e o JSON confirmado como evidência e exclua `signed.hex` do pacote de evidência. Após a confirmação, configure `SEPOLIA_SMOKE_CONTRACT_ADDRESS` e execute `npm run chain:smoke` como leitura separada. O bloco desse segundo smoke pode ser posterior ao do recibo.

## Confirmação do BootstrapProbe na Sepolia

O proprietário assinou e transmitiu `0x2e61829677946ae14dab9ffeaf9d69c47ba173f6310a467f599c0acf063c6e35`. A1 executou `node infra/s02/deploy-probe.mjs check <diretório da operação>` e verificou recibo com status 1, nonce 0, endereço previsto `0x76315D187f8b98041Ad7A192387c0e669C44af2b` e três confirmações no bloco canônico `12242432`, hash `0x05f712e468317154a0eb3ad0d33a627f7142ffc757d1013635287d5a4fed4762`. Foram 815.655 gas a 10 wei/gas, com custo efetivo de 8.156.550 wei. O Keccak-256 do runtime correspondeu a `0x269e8f684ee02a583b8fb47552d429b1062be6e54aa5ded269c7b3b302130f4b`.

`npm run chain:smoke`, com `SEPOLIA_SMOKE_CONTRACT_ADDRESS` no endereço confirmado, passou com `atomScale() = 1000000` por `eth_call` no bloco `12242435`, hash `0x3ea7c5afc3d06860c65bb46126c0e0bff4bd60d342008334e9393942bcc3dab1`. Leitura e recibo são evidências distintas. [Plano das próximas etapas do G1](../docs/evidence/s02-g1.md#autorização-das-criações-na-sepolia)

## Verificar persistência no Railway

A1 providencia o serviço publicado, acesso autenticado ao ambiente certo para abrir shell na instância em execução, leitura dos metadados de instância/deploy e permissão de leitura e escrita apenas no diretório descartável do teste em `/data`. A1 coordena com o responsável do serviço a troca de instância mantendo o volume. O teste pode ser operado por A1 com sua sessão autorizada e chave SSH local registrada. A validação ocorre via SSH na instância, pois `railway shell` abre um shell local com variáveis do serviço. [Railway SSH](https://docs.railway.com/cli/ssh) · [Variáveis](https://docs.railway.com/variables)

1. Use o comando SSH copiado do painel do serviço, ou execute `railway ssh --project <ID do projeto bountiful-exploration> --environment production --service glinalab-hackaton --deployment-instance <instância A>` na CLI autenticada. Obtenha `infra/s02/sqlite-probe.mjs` do commit revisado e disponibilize a mesma versão por cópia autorizada para `/tmp/s02-sqlite-probe.mjs` nas duas instâncias. Confira o SHA-256 do script e registre a versão do Node, ID da instância e ID do volume pelo painel. Nunca divulgue o ambiente completo.
2. Na instância A, rode `test "$RAILWAY_VOLUME_MOUNT_PATH" = /data` e `awk '$5 == "/data" { found = 1 } END { exit !found }' /proc/self/mountinfo`. Pare se algum check falhar. Gere um UUID v4 com `node -e 'console.log(require("node:crypto").randomUUID())'` e guarde o UUID para a segunda sessão. Execute `node /tmp/s02-sqlite-probe.mjs write /data <UUID>` e guarde o JSON. O probe cria exclusivamente `/data/lapllace-s02-probe-<UUID>/probe.sqlite`, grava um marcador sintético e fecha o arquivo. [Volume em runtime](https://docs.railway.com/volumes)
3. Encerre a sessão. A1 reinicia ou recria a instância mantendo o mesmo volume. Confirme no painel que o processo anterior terminou, registre o evento e abra outra sessão na instância B. Repita a verificação da montagem do passo 2. Execute `node /tmp/s02-sqlite-probe.mjs verify /data <mesmo UUID>`. O comando abre o arquivo em modo somente leitura e exige o mesmo marcador. Compare `runId` e `markerSha256` dos dois resultados. Dois comandos no mesmo contêiner servem apenas como ensaio local de processos separados.
4. Na instância B, confira Node e `/api/health` no processo local do serviço, sem expor endpoint adicional. Por exemplo, execute `node -e 'const u="http://127.0.0.1:"+process.env.PORT+"/api/health"; fetch(u,{signal:AbortSignal.timeout(8000)}).then(async r=>{const {status,schemaVersion}=await r.json(); console.log(JSON.stringify({http:r.status,status,schemaVersion})); if(!r.ok||status!=="ok"||schemaVersion!=="1")process.exitCode=1;}).catch(()=>{console.error("health indisponível");process.exitCode=1;})'`. Registre apenas HTTP, status e versão retornada. Depois de preservar as evidências, remova o arquivo específico `/data/lapllace-s02-probe-<UUID>/probe.sqlite` e use `rmdir` nesse diretório. O probe não utiliza `LAPLACE_SQLITE_PATH` nem expõe escrita por HTTP.

## Verificações desta rodada

| Comando ou etapa | Resultado |
|---|---|
| `forge build --root contracts --offline contracts/src/bootstrap/BootstrapProbe.sol` | Passou em extração do SHA `fe32a05`, solc 0.8.39, Foundry 1.10.1. O artefato trouxe bytecodes de criação e runtime. O compilador avisou sobre paths absolutos nos metadados; preserve o artefato local. |
| `node --experimental-test-module-mocks --test --test-isolation=none infra/s02/deploy-probe.test.mjs` | 3/3 com Node 24.14.1 e viem 2.58.8 em cópia idêntica dos scripts. Cobertura de rede incorreta, limites, nonce, signer divergente, timeout, duplicidade, reversão, reorganização e prova de bytecode e escala. O runner padrão com subprocesso retornou `spawn EPERM`; a opção `--test-isolation=none` executou os mocks no próprio processo. |
| `node infra/s02/sqlite-probe.mjs write <raiz isolada> <UUID>`, depois `verify` em outro processo | Passou. UUID `b75456b4-1520-406f-b4fc-a3bee2f57150`, SHA-256 do marcador `cdd900bbd0a27192610c29a02d588f528dbe471f4d7bd29363728cfb449fd332` nos dois processos. Leitura antes da gravação e gravação repetida recusadas. Hash SQLite e arquivo sentinela apontado por `LAPLACE_SQLITE_PATH` idênticos antes e depois da leitura. |
| Novo deploy Anvil | Skipped. Reutilizado o ensaio de A1 acima. |
| Assinatura do proprietário, transmissão Sepolia, recibo real, manifesto confirmado e `npm run chain:smoke` com endereço | Skipped nesta rodada. Dependem da estimativa de A2, assinatura e execução do proprietário. |
| SSH, recriação de instância, leitura em `/data` e health do Railway | Skipped nesta rodada. A1 controla publicação, acesso e janela de recriação. |

G0 permanece aberto. O acompanhamento de Q10 segue em atribuição própria.


## Persistência confirmada no Railway

Em 30/11/2026, por SSH autorizado, A1 verificou a montagem de `/data` no kernel e a identidade do serviço e do volume no runtime. O probe SQLite do repositório criou um banco descartável e gravou um marcador às 19:42:54 UTC. A CLI 5.77.1 executou um único `railway restart` no serviço `glinalab-hackaton` em `production`. Às 19:43:25 UTC o probe reabriu o banco em modo somente leitura e confirmou o marcador. Em ambas as sessões Node era 24.14.1 e `/api/health` respondeu HTTP 200, status `ok`, schema `1`. Uma segunda verificação precedeu a remoção exclusiva do arquivo descartável e de sua pasta.

| Observação | Evidência |
|---|---|
| Deploy e réplica | Deploy `0e8b556b-8b20-458d-91d9-6938711804b3` e réplica `9630c648-519d-446b-87e9-1f57c7036117` preservados. O início do PID 1 em ticks do kernel mudou de `887031393` para `891727160`. |
| Volume | `4d0c84e5-5828-458c-8380-09d0b542c30f`, 500 MB em `/data`, mesmo identificador antes e depois |
| Execução e marcador | UUID `7a5cc85d-d744-4fef-b566-355aca307e30`; SHA-256 idêntico na gravação e na leitura: `f9df487c9a6313466a621ada7a406dfbef834d2e75ab3cbdf97ba6eb008b3793` |

Esta evidência cobre o reinício do processo no deploy existente. A recuperação em outra réplica e o ensaio I10 com o banco real de leases são verificações distintas.

### Binários na sessão SSH

A consulta SSH não interativa ao serviço encontrou `node` e `npm` em `/mise/shims`. Ambos apontam para `/usr/local/bin/mise`. O executável `/mise/installs/node/24.14.1/bin/node` informou `v24.14.1` e carregou `node:sqlite`. Em shells com PATH diferente, use esse caminho absoluto ou adicione o diretório da versão ao PATH da sessão. O teste de restart consultou `/proc/1/stat` e dispensa `ps`. O volume reportou 443.652 blocos de 1 KiB e 433.672 disponíveis, com 1% de ocupação. Não foi necessário instalar pacotes nem reiniciar o serviço novamente.

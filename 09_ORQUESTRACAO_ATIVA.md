# 09 · Histórico da orquestração D09

O acompanhamento vigente está em [STATUS.md](STATUS.md), as regras em [Orquestração](docs/operations/ORCHESTRATION.md) e a atribuição atual de A4 em [Delivery First](docs/handoff/A4-G1-G2-G3.md). Os gates e encaminhamentos abaixo registram decisões anteriores à transição.

O A1 integra e aprova os gates. A supervisão estratégica é uma responsabilidade desta mesma sessão. O Run `run_36c015ebe447` conserva as três sessões especialistas Codex. A4 recebe um bloco manual pelo Antigravity oficial.

## Checkpoint de 30/11 · 19h BRT

| Sessão | Disponibilidade e checkpoint | Bloco e destino | Próximo ponto de controle |
| --- | --- | --- | --- |
| A1 | Ativo em `main`. Candidato publicado `5e8891f0be7d76520ac4f555fb38eb955de2ffec`. | Revisão e integração, preflight do Market, orçamento I10, capacidade e candidato do grafo Q10. Paths de A1 e evidências compartilhadas. | Registrar recibo do Market após operação manual. Validar o grafo limpo antes de alterar dependências compartilhadas. |
| A2 | Concluiu o bloco anterior mesmo após o aviso de limite. `0054e4f` em `feat/blockchain-core`, integrado como `5e8891f`. | Dispatch `ctx_35938c8a1d4c` encerrado com handoff. Operador do Market e simulação I10 disponíveis. | Proposta preparada para janela de renovação. Primeiro verificar o recibo Market e planejar signers/funding G2. Se faltar recibo, testar invariantes locais P10/P12 elegíveis no ownership existente. |
| A3 | Aviso de limite com retomada das 22h51 BRT. `560d6bd` em `feat/backend-core`, com alterações em aberto na composição G2. | Dispatch `ctx_4fac06e5e3cf` preservado. Recuperação B11 e composição B12/B13. | Na retomada do mesmo bloco, entregar checkpoint da recuperação e fechar o build Next com runtime de teste. A aceitação pública aguarda manifesto do Market, participantes e host. |
| A4 | Antigravity manual. Remoto `fb2d016`; checkpoint local `039c77e` e redesign em andamento identificados pelo Git. | [Handoff consolidado I10/U11](docs/handoff/A4-I10.md) pronto para encaminhamento pelo proprietário. Recebimento e push ainda pendentes. | Publicar checkpoint, retirar as fontes de entrega, concluir o gateway real I10 e seguir com U11 em Anvil sem esperar Market público. |
| A5 | Disponível no último checkpoint `3bce531` em `test/reliability-core`. | Q10 encaminhado e aceito pelo Orca em `ctx_2766c52deac2`. Atribuição de `client-only`, `next-server`, checker e preparação da verificação independente de recuperação. | Revisar proveniência por hash e confrontar o candidato Linux de A1. Escalar aviso ausente ou conflito com o edital. |

A3 mantém exclusivamente o backend em edição. A1 mantém o grafo de dependências e A5 mantém evidências e checker. A4 mantém o frontend. O Market de A2 entrou por cherry-pick após revisão; nenhum arquivo em edição de A3 ou A4 foi incorporado. A2 e A3 não receberam novo dispatch durante a restrição de uso. O estado da sessão após o reset será conferido antes de reaproveitar qualquer dispatch.

## Paralelismo por gate

| Bloco | Pode construir e testar agora | Integração | Aceite Sepolia ou publicação |
| --- | --- | --- | --- |
| Market C21 | A1 valida o operador com o artefato congelado e A2 retoma a operação a partir do recibo ou da revisão local. | `0054e4f` integrado como `5e8891f`, 8 testes focados. | Owner assina e envia apenas a criação autorizada. O próximo checkpoint exige recibo canônico e runtime integral. Approvals, funding e liquidação têm autorizações separadas. |
| B11 recuperação / B12–B13 | A3 retoma seu checkpoint, com SQLite e harness Anvil. O corte de recuperação pode ser revisado separadamente quando entregue. | A1 confere idempotência, exclusão entre processos, proteção de estados assinados e contrato de A4. | G1 requer signer dedicado, runtime e evidência de navegador. G2 requer contratos e atores reais, limites, reconciliação e uso das rotas distribuídas. |
| I10/U11 e fontes | A4 publica o trabalho existente, troca para fontes do sistema e valida o cliente HTTP em teste. U11 segue contra a interface estável e o harness Anvil. | A1 integra após o SHA do checkpoint. A5 confirma a ausência física de WOFF2 no tar correspondente. | I10 exige percurso real no navegador. U11 exige o runtime G2 aprovado. |
| Q10 | A1 valida a retirada da aresta opcional na origem do grafo. A5 fecha avisos e inventário em paralelo. | A1 só incorpora dependência modificada com origem fixada, diff verificável, lockfile regenerado e check independente. | Um SHA congelado passa CI, inventário do tar, smoke e memória com `eligible: true` antes da entrega. |
| I10 negativo / Q11 / Q12 | A1 consolidou envelopes simulados. A5 já separou negativa da UI e revert operacional, e prepara cenários independentes. | Integrado em `318d723` com 18 testes Node e 13 Python verificados. Revalidar após o checkpoint A3. | Owner aprova o ensaio e signer. Depois do envio positivo, simular o nonce seguinte e comprovar revert, saldos e isolamento. |
| Pool | A1 atualiza tetos com dados Sepolia. Lazy lease já integrado em `961d26f`, com consulta sem reserva. | Preservar perfis disjuntos, manifesto autenticado, quota SQLite, idempotência e instância de uso único. | Instâncias novas dependem de autorização por orçamento, signers, implantação, evidência e partição aprovadas. |

## Caminho crítico e decisões humanas

- **Meta G1 revisada.** O marco interno de 30/11 às 20h BRT fica para a prova de prontidão, que já tem seed e manifesto confirmados e simulações positiva e negativa. O aceite público passa ao primeiro checkpoint após 22h51 BRT com disponibilidade efetiva, checkpoint de A4, candidato Linux apto e permissões de ativação. A reabertura da franquia não confirma o gate. Mantenha G2 local, G3 e IA sujeitos aos gates definidos.
- **Market.** A criação isolada passou com nonce 25 e limite 34.303.533 gas. O proprietário pode operar `Preview`, `Sign`, `Submit` e `Check` pelo helper validado. Aguardar recibo e confirmar controle do seller antes de planejar ações G2. O seller tem zero SepETH e o buyer precisa reserva separada.
- **I10.** Solicitar autorização para um lease e um envio permitido, mais a operação negativa separada, teto conjunto proposto **0,000158576701403472 SepETH**. Solicitar também ativação do signer dedicado no host e janela QA/ensaio. O funding do piloto é 0,000296976 SepETH. A UI bloqueia a negativa.
- **Capacidade.** Há uma instância com seed verificado, zero vagas públicas ativas. O piloto cabe em uma janela reservada. Para lançamento, avaliar cinco instâncias totais com uma vaga para QA, uma para ensaio, uma para banca e duas públicas. Se a banca precisar de dois acessos independentes, cinco instâncias deixam uma vaga pública. O tamanho do pool conta leases concedidos, inclusive abandonados. [Custos 3/5/10](infra/s02/pool-planner.md#referência-para-3-5-e-10-instâncias-novas)

## Evidência de CI e critérios de parada

No candidato `5e8891f`, o [run de integração](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46524287190) passou no job `offline` e falhou em `licenses`. A [pré-release Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46524414071) passou fonte, instalação, build, stage, extração, smoke e memória. O pico foi 92.442.624 bytes sob 512 MiB, sem OOM. O tar SHA-256 é `42be7bfd26cc31ffdb0dd7d75a346e9c8b9519330c9dae8323f60191044346f3`. Lockfile e check físico falharam. O pacote tinha 65 pacotes, 99 avisos, 18 WOFF2 e 21 achados físicos. Este SHA permanece inelegível para entrega.

Revise o próximo corte quando houver SHA novo, recibo, mudança no caminho crítico ou retomada real da sessão. Um checkpoint concentra testes e evidências por funcionalidade. Registre autorização humana apenas quando exigida e preserve o trabalho pendente por branch e worktree.

## Checkpoint após os handoffs de A3 e A5

- A3 concluiu seu dispatch sem precisar de nova atribuição. A1 integrou a recuperação B11 `560d6bd` como `015d33f` e a composição G2 `6c34ee8` como `d16af78`. A3 registrou 83 unitários, um teste Next separado da execução padrão, quatro testes no Next em produção local e seis API. A camada G2 real continua desativada no host. O próximo trabalho após confirmação de disponibilidade é conectar a configuração autenticada ao candidato Market confirmado e validar o pacote distribuído com os atores e reservas aprovados. Enquanto isso, cabe preparar P11 local apenas contra o contrato congelado e dentro dos gates.
- A5 entregou hashes e testes de admissão concorrente em `6472c78`, integrado por A1 em `d7fdf65`. O Orca confirmou o encaminhamento do bloco independente de revisão dos cortes A3 em `ctx_ecf376e9a29a`. A5 cobre isolamento G1/G2, corrida de recuperação e ausência de reenvio. A1 mantém a integração e a configuração compartilhada.
- A2 fica com a sequência pronta para a janela de disponibilidade. Confirmar L1 pelo hash persistido do Market, validar bytecode, catalogar as dependências G2, resolver comprovação de custódia do seller e preparar orçamento de funding e approvals separados. Na ausência de recibo, usar os testes de divergência de política e invariantes locais P10/P12. Nenhuma nova atribuição foi encaminhada a A2 ou A3 neste checkpoint.
- No experimento Q10 de A1, o tarball oficial Next 16.4.6 conferiu com o SHA-512 do lockfile. A variante resultou em SHA-256 `04ab52c491c98ab3657fa8c59930bc6f4b65c08f4080f5ecc51b5a1c87060967` em duas gerações. Só `package/package.json` mudou, com a remoção de `optionalDependencies.sharp`. O leitor de manifests do npm reconheceu a variante com os oito SWC opcionais. A regeneração offline do grafo parou em `ERESOLVE` por metadado de React indisponível no cache isolado. A variante ainda precisa de lockfile regenerado, instalação limpa e auditagem integral Linux. O lockfile distribuído conserva as 14 ocorrências.
- No checkout integrado passaram typecheck, lint, 33 testes Node focados e 14 testes Python. A suíte Node padrão marcou o teste Next de produção como skipped, com execução separada preparada no build Webpack local.

## Checkpoint de revisão do grafo e da recuperação

- O teste Next separado passou 4 de 4, incluindo as rotas padrão do servidor de produção local. O [run de integração do checkpoint 25b2fb6](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46526615281) foi associado ao SHA publicado. O job de licenças do lockfile publicado continuou vermelho.
- A5 entregou Q11/Q12 no dispatch `ctx_ecf376e9a29a`. Reexecutei o teste independente com três casos de exclusão de recursos G1/G2 no mesmo SQLite. Os três passaram. A revisão de A5 confirmou uma transmissão mesmo após expiração da reivindicação de preparação. O contrato do piloto limita a garantia a uma submissão após `SIGNED` durável. Preparação local não pode produzir efeito externo. Provedor remoto futuro precisa idempotência própria se cobrar ou produzir efeito na preparação.
- Separe os contextos de navegador de G1 e dos dois atores G2 até publicar o discriminador das leituras. Com ambos os cookies, GET pode escolher a capacidade de mercado para uma ação G1 e retornar 404. O próximo corte de A3 deve selecionar escopo explicitamente no lookup e recibo, recusar ambiguidade e provar o caso de cookie expirado. Preserve a consulta sem efeito e a retomada só com confirmação explícita, sessão, chave e payload originais.
- A regeneração online isolada do grafo encerrou a falha de metadados do cache. O lockfile experimental removeu 31 entradas e manteve as versões e integridades dos demais pacotes, exceto o tarball derivado de Next. O gate de licenças do experimento passou com 388 entradas e nenhuma da família sharp/libvips. O Orca confirmou a revisão independente desse resultado por A5 em `ctx_7dd7cd88fb67`. A instalação limpa foi iniciada em Windows. Integração da receita e evidência Linux continuam pendentes.

## Checkpoint Q10 após verificação independente

A5 concluiu `ctx_7dd7cd88fb67` e reproduziu o pacote oficial com um único manifesto alterado. A instalação limpa da variante comprimida concluiu no Windows com Next e SWC em 16.4.6 e sem sharp/libvips. O candidato `b6ac0b5` foi publicado em `verify/q10-next-materialized`. A CI passou e a pré-release reproduziu o digest e concluiu o smoke sob 512 MiB. O gate físico manteve 39 achados. O remoto `main` segue em `5281321`. [Evidência e digests](infra/q10-optional-decision.md#pré-release-linux-do-candidato)

- A4 tem `f4c3cfb` local e alterações de frontend preservadas, com trabalho de I10 e mercado visível no Git. O remoto continua em `fb2d016`. O proprietário encaminha o [handoff manual](docs/handoff/A4-I10.md) e devolve o SHA que retira as fontes da entrega. A5 verifica o tar. Preserve o checkpoint e os arquivos em edição.
- A5 recebeu o bloco de atribuição do pacote Linux na sua sessão existente. O Orca registrou `task_c31b522d7867`, despacho `ctx_c6de8da5f996`, no estado `ready` ao encaminhar. A5 usa `infra/q10/**` e as evidências Q10, fecha a origem de `next-server` e entrega aviso verificável ou proposta técnica para `client-only`. Os testes devem recusar bytes ou avisos adulterados. O SHA integrado será validado após a entrega de A4.
- A2 e A3 concluíram os blocos anteriores. A sequência pós-limite continua preparada. O próximo bloco externo de A2 parte do recibo do Market. O próximo bloco de A3 cobre o discriminador nos lookups e as rotas distribuídas com configuração verificada. Nenhum novo despacho a essas duas sessões neste checkpoint.

### Revisão das atribuições

A5 entregou `ctx_c6de8da5f996` no commit `a5b1121`. A1 revisou e integrou o delta em `c4ddbab`. A comparação dos quatro source maps confirmou os 325 caminhos distintos da tag. Restam os intervalos sem origem explícita no mapa e o aviso aplicável a `client-only`. O próximo run coleta os hashes dos externos por bundle a partir do tar recém-extraído. No snapshot histórico, o novo coletor registrou 23 destinos físicos, `critters` ausente, quatro chamadas não literais e nenhuma resolução fora da extração. Passaram 10 fixtures Python, 12 Node e lint focado. A5 retoma a verificação física quando o corte de A4 estiver integrado ou houver novos bytes ou avisos para conferir. [Evidência de Q10](infra/q10-notice-sources.md#correspondência-das-fontes-por-bundle-em-b6ac0b5)

## Checkpoint após a implantação do Market

A1 verificou o [recibo e o manifesto G2](docs/evidence/market-sepolia.md). A1 integrou o checkpoint Git de A4 `fe0b940` no merge local `7889d9d` e removeu do candidato os 18 WOFF2 que o frontend deixou sem referências. A worktree A4 preserva as alterações concorrentes. O remoto de A4 ainda apontava para `fb2d016` na sondagem. O proprietário encaminha o [handoff manual consolidado](docs/handoff/A4-G1-G2-G3.md) e recolhe a publicação da branch e os testes de produto.

| Sessão | Bloco e despacho aceito pelo Orca | Checkpoint |
| --- | --- | --- |
| A2 | S02/C21/I20 e P12 local · `ctx_eefddd8cc07e` | Atores, custódia, funding/allowances e envelopes com estimativa por ação. P12 local em paralelo. |
| A3 | B11/B12/B13, P11 e IA local · `ctx_65b0463c363f` | Composição G1/G2, cookies, recuperação e rotas Next. P11 contra P10 e adapters condicionados aos gates. |
| A5 | Q10/Q11/Q12 · `ctx_f797a3ae9a25` | Avisos restantes, tar sem WOFF2, smoke Linux e validação independente dos percursos. |
| A4 | I10/U11/P11 preparado para encaminhamento manual | Checkpoint remoto, percurso local e evidência visual. |

O caminho crítico passa pelo pacote Q10, pelo aceite I10 e pela prova de custódia e configuração dos atores G2 que antecede I20. O Market deixa de ser dependência de deploy. P11, P12 e os adapters avançam localmente. As [autorizações consolidadas](docs/operations/SEPOLIA-G1-G2-AUTHORIZATION.md) separam os tetos observados das projeções que ainda exigem medição.

Os três chats Codex apareceram como `working` no Orca. O candidato `9cca33e` foi publicado em `verify/q10-next-materialized`. Passaram typecheck, lint, build standalone, 22 casos Playwright (incluindo I10 e U11 com HTTP interceptado), quatro casos do host Market com Next em produção local e 11 casos dos operadores e do pool. A [pré-release Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46564901609) confirmou zero WOFF2 e manteve três achados de atribuição. O passo seguinte é incorporar o delta de A5 e validar o SHA resultante.

## Checkpoint de I20, P11 e revisão independente

- A3 encerrou `ctx_65b0463c363f`. A1 integrou `b6b1bb2` como `e77c5f6` e `af50603` como `6c78ec9`. Passaram typecheck, lint, build, cinco testes Next e host, 17 casos Anvil e recovery, cinco providers com mock e validação estrutural de 36 dev. O Orca aceitou `ctx_228949ecade1` para rota P11 local e prontidão do host. [Contrato para A4](docs/handoff/A4-G1-G2-G3.md#contratos-disponíveis-para-o-próximo-corte)
- A2 encerrou `ctx_eefddd8cc07e`. A1 integrou o operador I20 de `e74ab60` em `f93e58f`, passou nove casos focados e verificou offline o digest e tetos da simulação de 14 operações. P12 `c77e42b` fica em revisão independente. A2 aguarda custódia e segue com checkpoint preservado. [Intervenção do proprietário](docs/operations/SEPOLIA-G1-G2-AUTHORIZATION.md#próxima-intervenção--custódia-i20)
- A5 encerrou `ctx_f797a3ae9a25`. A1 integrou `c66b529` como `1d929ed` e repetiu 23 testes Node, 10 Python e o inspetor de bundles no snapshot histórico. O Orca aceitou `ctx_82be76e91c50` para revisão de P12 e prontidão I20. Os três bloqueios de atribuição Q10 continuam no checker. As provas verificadas do candidato `9cca33e` mantêm seus SHAs e limites.

## Checkpoint do novo seller e da autonomia

A1 confirmou as duas provas de custódia e mediu o envelope inicial na Sepolia. O vínculo e seed aguardam aprovação por bloco. O Orca aceitou `ctx_b50c026e33fd` para A2 preparar essa etapa e a contingência de restauração. A3 concluiu P11 no Next em `297d408`, em revisão de A1, e recebeu `ctx_8ef4c5894d02` para proteger a janela autônoma no provider e no SQLite existentes. O [perfil de ensaio](docs/operations/SEPOLIA-G1-G2-AUTHORIZATION.md#autonomia-de-ensaio--corte-incremental) mantém a carteira administrativa sob custódia humana. Construção continua em Anvil enquanto Q10 bloqueia ativação no Railway.

O proprietário aprovou vínculo e seed e assinou localmente o vínculo. A1 integrou o operador de A2 em `1d2c228` e fixou os limites autorizados em `5bef27b`. O recibo do vínculo precede a estimativa isolada do seed. O [estado operacional](STATUS.md) registra a leitura na Sepolia.

O Orca registrou limite em `ctx_8ef4c5894d02` e depois recebeu a entrega final `afc9a3d` de A3. A worktree do especialista contém somente `debug.log` fora do Git. A5 recebeu a revisão independente dos perfis em `ctx_7c1c59db1afa`. A1 integrou separadamente a rota P11 em `0f7f7c3` e repetiu typecheck, lint focado, build Webpack, seis testes com Next/Anvil e sete API. O candidato anterior publicado `0f8de02` completou `offline` e `licenses`. [CI](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46566967156)

A5 concluiu `ctx_7c1c59db1afa`. A1 integrou `afc9a3d` em `3708ade` e repetiu typecheck, lint nos arquivos alterados e cinco testes em Anvil e SQLite sem skips. Os perfis ficam desabilitados até Q10, aprovação do perfil e contingência das allowances. O teste de teclado falhou após fechar a confirmação. A1 reproduziu a disputa de foco e integrou `bc50fde`. O build e os 24 testes Playwright locais passaram. [CI anterior de `f401323`](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46571783422)

O script local de envio do vínculo agora usa o diretório onde o proprietário gravou a assinatura do nonce 26. A estimativa de 243.874 gas coube no teto de 304.843. A tentativa subsequente parou no RPC principal com HTTP 403 na leitura por hash. Os dois arquivos públicos testados responderam com HTTP 429 no preflight. A reconciliação retornou `NO_INTENT`. O envio aguarda a sessão com o RPC de arquivo aprovado e o seed aguarda o recibo canônico do vínculo.

## Operação Convergência · base `b47c02c`

O vínculo e o seed de 60 EURf estão confirmados. A1 reabriu o intento e validou o [manifesto operacional G2](docs/evidence/market-sepolia.md#manifesto-operacional-após-o-seed-do-seller) no parser e no adapter de produção contra a Sepolia. O [envelope pós-seed](docs/operations/SEPOLIA-G1-G2-AUTHORIZATION.md#envelope-pós-seed-em-revisão) contém funding, limites e sequência verificáveis. A CI do candidato anterior `f5fb088` passou `offline` e `licenses`. O gate físico Q10 segue independente. [CI](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46573416230)

| Frente | Atribuição ativa | Próximo artefato |
| --- | --- | --- |
| A2 | `ctx_b20c4a8ab3ec` | P12 com teste diferencial e proposta de snapshot, mais revisão independente da sequência Sepolia I20. |
| A3 | `ctx_0548491f0068` | G1/G2 e P11 demonstrados em build Next com Anvil, isolamento de capacidade e adapters consultivos. |
| A4 | [Bloco para encaminhamento manual](docs/handoff/A4-G1-G2-G3.md) | Publicação do checkpoint, ações I10/U11, comparação P11 e roteiro. |
| A5 | `ctx_19ececf5b39f` | Q10 resolvido por atribuição ou substituição verificável, pré-release Linux e evidência independente. |

As três sessões existentes foram vistas em execução. A2 entregou `aac8ca5` e a simulação I20 pós-seed. A1 integrou P12, reproduziu a suíte de 83 casos e o snapshot, e atualizou o envelope do funding após medir o aceite real em simulação. O proprietário autorizou os dois fundings administrativos. A assinatura e a reconciliação seguem o operador aprovado.

A3 entregou a prova conjunta G1/G2/P11 em Next com SQLite e Anvil. A1 integrou `3648b8c` e `4e932af`. A5 entregou o par de promoção Q10, a origem de 252 getters e a matriz independente de conservação, integrados em `d7d77d1` e `295ad05`. Passaram 29 testes Node focados e 11 Python na integração.

Os blocos seguintes reutilizam as mesmas sessões. A2 entregou o preflight do Lens em `ctx_0dc196db95bd`, integrado em `3d8f2a7`. Dois RPCs estimaram 23.345.769 gas no mesmo bloco para o Market implantado. O teto com margem é 29.182.212 gas e precisa de preflight com nonce final e autorização própria. A2 prepara a limpeza I20 em `ctx_f2bff3f68a85`. A3 integra a configuração autenticada do Lens em `ctx_94d71efcf875`. A5 segue com a atribuição e verificação física em `ctx_61ffbb7163fb`. A1 mantém o marcador e o lockfile.

### Checkpoint de retomada

- A5 entregou a verificação física do marcador e Q20, integrados em `fff2dcc` e `8b065ca`. A [pré-release Linux de `3ff346e`](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46582021696) confirmou o marcador, zero WOFF2, 97 avisos, smoke com reinício e 92.823.552 bytes de pico. Restou um achado `unknown-component` em `next-server`. A5 recebeu o recorte de atribuição `ctx_81feeb4ee378`. O contexto Railway de `3e1b80e` exige o tar e relatório do mesmo run elegível.
- A2 entregou o operador de leitura da limpeza, integrado em `944ba29`. O próximo bloco `ctx_eac136058320` prepara a prova canônica I10 negativa. A3 entregou o emissor local privado em `b77c88e`, testado com dois contextos de navegador. O bloco `ctx_cb0876e8e5db` prepara a entrada no standalone.
- O bloco Sepolia 12.248.231 manteve nonce administrativo 27 em `latest` e `pending`, com saldo nativo do seller em zero. O diário do primeiro funding retornou `NO_INTENT`. O titular assina os dois fundings já autorizados, com reconciliação entre eles. A4 permanece no mesmo handoff manual.

### Verificação de I10 e atribuição Q10

- A2 encerrou `ctx_eac136058320`. A1 integrou `3473030` em `5997952`. O verificador vincula envelope e revert simulado a recibo canônico e saldos preservados. A prova de navegador permanece separada. O Orca aceitou `ctx_9b901c2816a1` para reproduzir em Anvil propostas com impactos diferentes e consentimento obsoleto, no escopo P10/P12.
- A5 encerrou `ctx_81feeb4ee378`. A1 integrou `554a2a1` em `e304223`, com quatro variantes de replay e roteiro Q21. O Orca aceitou `ctx_bc7bf04efa17` para reproduzir a origem dos bundles distribuídos e medir as divergências. Q10 continua bloqueante enquanto a atribuição de `next-server` estiver incompleta.
- O hook de A5 foi interrompido pelo erro de paginação 1455 do Windows. A worktree preservou `554a2a1`. O Orca aceitou a retomada no mesmo despacho em `msg_6c25172d88f1`, com verificações leves no host e preparação de replay Linux se necessário.
- A3 foi observado em execução em `ctx_cb0876e8e5db` na retomada do standalone. A4 mantém alterações de apresentação na própria worktree para o handoff manual. Passaram 19 verificações Node focadas e lint dos deltas I10 e Q10. [CI do candidato anterior `056defb`](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46583480967)

### Funding do seller e preparação do replay Linux

- O [recibo do seller](docs/operations/SEPOLIA-G1-G2-AUTHORIZATION.md#envelope-pós-seed-revisado) passou no operador canônico. O buyer está em `NO_INTENT`; o preflight esbarrou nas leituras por hash dos RPCs públicos.
- A2 entregou `5356253`, integrado em `858ea54`. O [handoff manual de A4](docs/handoff/A4-G1-G2-G3.md#cenário-g3-para-validar-no-navegador-local) inclui o cenário local de concentração e reconsentimento. O snapshot foi regenerado com os 86 testes Forge aprovados.
- A5 entregou `871865e`, integrado em `e2288e3`. Passaram 21 testes Node focados de Q10 e I20 e lint do comparador. O Orca aceitou `ctx_6863f6d91c18` para preparar o runner Linux isolado. Q10 continua vermelho até a prova dos resíduos. A3 preserva a entrada do standalone em `ctx_cb0876e8e5db`, com aviso de limite e retomada prevista pelo Orca.
- A5 concluiu `ctx_6863f6d91c18` em `cd675ec`, integrado em `902b029`. A1 ligou a execução manual ao workflow de experimentos registrado, com as permissões somente de leitura e a saída diagnóstica separada de promoção.
- A3 concluiu `ctx_cb0876e8e5db` em `8844c72`, integrado em `49edb28`. Com perfil sintético e Anvil, o standalone Windows de A3 emitiu uma única sessão por ator, comprovou isolamento em dois navegadores e expirou as capacidades. A1 incluiu o launcher no stage e verificou a recusa sem perfil no smoke. A emissão no tar Linux e o aceite em Sepolia seguem pendentes.

- A5 concluiu `ctx_ae3b689cba44` em `6b55f4b`, integrado em `566900b`. Passaram 19 testes, lint, sintaxe do workflow e recolha do artefato anterior com o mesmo SHA-256 do handoff. O replay Linux do candidato passou e os quatro JS e mapas são idênticos aos pinos publicados. O Orca aceitou `ctx_55bf5e82593a` para A5 provar a origem dos intervalos residuais. [Evidência do replay](infra/q10/next-server-replay.md#replay-dos-quatro-bundles)

### Convergência após `7a1cc07`

| Frente | Bloco ativo ou encaminhamento | Evidência e dependência |
| --- | --- | --- |
| A2 | `ctx_bbf4cf463e03` · I20 operacional, Lens condicional e governança | Orca aceitou. Usa Anvil para dependências de recibo e política enquanto Sepolia aguarda. |
| A3 | `ctx_071b23e6f5ab` · standalone G1/G2/G3 e perfis de ensaio | Orca aceitou. Valida o pacote integrado, preserva os signers no cofre e usa mocks para IA até os gates próprios. |
| A4 | [Handoff manual atualizado](docs/handoff/A4-G1-G2-G3.md) | `495dea9` integrado em `268ae67`. Build, nove E2E e sete de acessibilidade passaram. Próximo corte inclui recuperação I10, U11 e a comparação P11 no navegador. |
| A5 | `ctx_55bf5e82593a` · atribuição residual Q10 | Sessão confirmada em trabalho. Pré-release integral segue após a comprovação física. |

A1 confirmou nonce 28 em `latest` e `pending`. O diário do buyer segue sem intento. O RPC público recusou a leitura histórica necessária ao preflight. O [comando exato](docs/operations/SEPOLIA-G1-G2-AUTHORIZATION.md#concluir-funding-do-buyer) preserva o escopo e o teto já autorizados. O [bloco de autorizações](docs/operations/SEPOLIA-G1-G2-AUTHORIZATION.md#próximas-autorizações-agrupadas) incorpora a verificação do volume Railway e a separação de I10 e I20.

### Checkpoint pós-retomada dos especialistas

- A2 entregou `9b03c9a` e `54558b2`, integrados respectivamente em `4d18fbd` e `b9f140a`. A1 verificou a reconciliação I20 em Sepolia e manteve o envio bloqueado por falta da reserva do buyer. Passaram 25 testes Node com a fixture Anvil de limpeza e 87 Forge, com snapshot atualizado. O dimensionamento de novas instâncias passou a usar o mesmo teto de aceite que o plano I20.
- A3 retomou `ctx_071b23e6f5ab` na sessão existente. A5 entregou `16e8294`, integrado em `19bbd1e`, e recebeu `ctx_4ab9c31093a9` após a [prova de origem de 26.664 colunas](infra/q10/next-server-replay.md#replay-instrumentado-de-19bbd1e). Restam 72.674 colunas no relatório. O gate físico Q10 continua bloqueando a promoção.
- A3 entregou `73501b0`, integrado em `5c7ca33`. A1 repetiu 7/7 casos G1/G2/G3 no standalone Windows Turbopack preparado por A3. O pacote Webpack anterior parou na inicialização desse harness. O Orca aceitou `ctx_66bcd1e986ee` para o spike consultivo local, com execução real condicionada ao orçamento.
- A5 entregou `df5ac60`, integrado em `169b1f2`. A1 repetiu 25 testes e conferiu o SHA-256 do relatório que vincula mais 29.975 colunas. Restam 42.699. O Orca aceitou `ctx_debabd9697e7` para a prova dos imports e trechos transformados. A [pré-release Linux de `5c7ca33`](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46678216904) manteve um `unknown-component`, com smoke aprovado, zero fontes e pico de 90.419.200 bytes. A [CI do mesmo SHA](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46678206492) passou.
- O Orca aceitou `ctx_9d90006ecbd1` para A2 preparar a renovação da janela I20 sem reemitir os fundings. A janela de negociação do plano atual termina em 02/12 às 01h43 BRT. A1 confirmou `fund-buyer:HASH_REQUIRED` e `buyer:INSUFFICIENT_NATIVE_RESERVE` no verificador de prontidão. O preflight de envio no RPC público de arquivo deu 429.
- A2 concluiu `ctx_9d90006ecbd1`. O delta `b6a2f6b` entrou em `eb9033b`. A renovação depende dos recibos originais, estado intacto e revisão do novo digest. A3 concluiu `ctx_66bcd1e986ee` em `60573b8`, integrado em `993c24a`. O CLI confirmou `validated` offline e nove testes de provider passaram. Operação I20 na Sepolia e inferência autenticada seguem condicionadas aos seus envelopes. [Operador I20](infra/s02/market-i20.md) · [Spike sintético](packages/decision/README.md)
- A5 concluiu `ctx_debabd9697e7` em `67d951d`, integrado em `602aa35`. A1 confirmou o SHA-256 do relatório de transformações e repetiu 28 testes Q10. A prova vincula mais 5.533 colunas, com 37.166 pendentes. O Orca aceitou `ctx_cb551add2178` para obter testemunho intermediário do SWC com os mesmos pinos. [Evidência Q10](infra/q10/next-server-replay.md)

## Checkpoint de continuidade e critério Q10

| Sessão | Encaminhamento confirmado | Trabalho e dependências |
| --- | --- | --- |
| A2 | `ctx_426a622e3a8e`, em execução | Fechar a prontidão I20 e a renovação, testar em Anvil e reestimar a sequência quando os dois recibos estiverem disponíveis. |
| A3 | `ctx_572b89265cc2`, em execução | Validar a integração dos percursos no candidato e preparar a execução autenticada de JEV e Azure Foundry. Chamadas externas preservam as autorizações e os gates próprios. |
| A4 | [Handoff manual preparado](docs/handoff/A4-G1-G2-G3.md). Recebimento não observado. | Publicar `495dea9` e fechar I10, U11 e P11 contra o harness Anvil. Remoto ainda em `fb2d016` na conferência. |
| A5 | Orca aceitou `msg_a281917f9a53` no `ctx_cb551add2178`, em execução | Janela de 12h42 a 13h27 BRT para decidir a prova Q10. Conferir o inventário por componente dos quatro bundles e manter o gate bloqueado enquanto houver origem, licença ou aviso sem evidência. |
| A1 | Base publicada `1cbfa55` | Atualizar o protocolo de continuidade, verificar funding em leitura e revalidar a preparação Railway enquanto Q10 e I20 avançam. |

A1 adota [atribuição por componente](infra/q10-ci-distribuicao.md#critério-vigente-para-o-artefato-linux) e preserva a inspeção dirigida para contribuições ambíguas. A entrega exige inventário fechado e pré-release integral no SHA consolidado. O último tar verificado permanece inelegível. O preflight do funding buyer foi recusado pelo RPC público de arquivo com HTTP 429 e o diário permanece sem intento.

- A2 concluiu `ctx_426a622e3a8e` em `6597c36`, integrado em `71c9281`. A1 repetiu 14 testes Node, 21 Foundry focados e quatro em Anvil. O artefato Forge padrão falhou no Anvil ao tentar obter bytecode pelo endereço de cheatcodes. A recompilação com `--no-dynamic-test-linking` confirmou liquidação, reversão e restauração. O diário do buyer retornou `NO_INTENT`. [Sequência de 12 etapas](infra/s02/market-i20.md#sequência-por-recibo-da-renovação)
- A3 concluiu `ctx_572b89265cc2` em `8062844`, integrado em `1d9be6e`. A3 registrou duas passagens de 7/7 no standalone Windows em Anvil, com recuperação G1, perfil G2 privado, comparação P11 e plano offline AI10. O roteiro HTTP já integra o bloco manual de A4. As chamadas autenticadas aguardam os destinos e o orçamento autorizados. [Handoff A4](docs/handoff/A4-G1-G2-G3.md) · [Plano AI10](packages/decision/AI10-call-plan.md)
- A CI de `11cd6b3` aprovou `offline` e `licenses`. A5 continua no `ctx_cb551add2178` para o inventário físico Q10. A promoção Railway permanece condicionada ao relatório elegível do tar. [CI](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46684311935)
- O Orca registrou limite de A5 no `ctx_cb551add2178` e prevê retomada na mesma sessão em 01/12 às 17h07 BRT. A worktree `test/reliability-core` preserva o HEAD `67d951d` e as alterações locais. A1 revisou a auditoria de módulos e o aviso `react-loadable`, com dois testes, vínculo dos quatro bundles com as fontes e conferência do aviso contra o upstream. A lacuna de código gerado e a presença física do aviso no tar final seguem abertas. [Critério e evidência Q10](infra/q10-ci-distribuicao.md#critério-vigente-para-o-artefato-linux)
- A CI de `4336cc6` aprovou os 88 testes Foundry e o job de licenças. `offline` falhou no snapshot de dois testes I20. A1 recalculou somente as duas entradas de `I20CleanupTest` e repetiu `forge snapshot --root contracts --offline --check`. [CI](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46685966506)
- A CI de `bd8479d` aprovou `offline` e `licenses`. A5 encerrou `ctx_cb551add2178` e entregou `9899504`, integrado em `bddcfef`. A1 repetiu 20 testes Node, 13 Python e a auditoria dos quatro bundles sobre o replay pinado. O Orca aceitou o bloco `ctx_8057012d6cb2` na mesma sessão para identificar código gerado além dos módulos listados. O `unknown-component` continua bloqueante. [CI](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46689364455) · [Auditoria](infra/q10/next-server-acceptance.md)
- A5 encerrou `ctx_8057012d6cb2` com `b5d2a45`, integrado em `65631d8`. A1 encaminhou o parâmetro opt-in pelo workflow registrado, repetiu 37 testes e conferiu os 20 avisos locais. O replay Linux e a CI de `65631d8` passaram. A1 comparou o grafo nativo com a emissão dos quatro bundles e o Orca aceitou `ctx_004f0c0bce32` para atribuir contribuições internas e preparar a revisão final. O gate físico permanece bloqueado. [Replay](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46694700914) · [CI](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46694697444)
- A5 encerrou `ctx_004f0c0bce32` com `f2bc533`. A1 reproduziu o digest da emissão interna, revisou o registro e tornou a configuração, os destinos e os 26 avisos bloqueantes na pré-release. Passaram 42 testes Node e 13 Python. A promoção exige a fase `next-server` aprovada e o relatório vinculado ao hash do tar. [Prova e critérios](infra/q10/next-server-acceptance.md#condições-de-verificação-do-tar)
- A [pré-release integral de `10816ab`](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46699705749) passou com `eligible: true`. SHA-256 do tar `7418ded6f843964cff4f9e1cdb27e61472db40e2761e0b7afd04f4f768229545`. A1 baixou, revalidou o par e preparou o contexto local Railway com `prepare_railway.py`. O Orca aceitou `ctx_cd3bf99dfc9d` para A5 revisar o artefato e preparar os percursos humanos. A ativação externa segue pendente.
- A5 encerrou `ctx_cd3bf99dfc9d` em `9d57b93`, integrado em `049b737`. A1 confirmou novamente o tar e o SHA-256 do relatório e repetiu 7/7 fixtures Q12. O parecer independente sustenta o aceite Q10 de `10816ab`. Os roteiros Q11, Q12 e Q21 desse artefato estão prontos para o host e os ensaios autorizados. [Revisão independente](infra/q10/release-review-10816ab.md) · [CI](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46699701710)

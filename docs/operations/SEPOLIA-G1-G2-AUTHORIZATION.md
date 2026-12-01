# Sepolia · Próximas autorizações de G1 e G2

Chain ID 11155111. A criação do Market já está confirmada. Cada fase abaixo tem escopo próprio. As referências serão substituídas por envelopes revisados com calldata, nonce e limites individuais. O proprietário mantém o keystore administrativo. As carteiras dedicadas poderão usar autorização por bloco pelo provider existente, após o corte de proteção e a aprovação de parâmetros. Confira o recibo canônico e o estado antes da operação dependente. Reconcilie intentos indeterminados e interrompa diante de divergência material.

| Decisão | Escopo e dependências | Gas e teto financeiro | Operação manual e risco |
| --- | --- | --- | --- |
| 1 · Railway e signers | Um deploy do standalone Linux elegível em Railway production, uma réplica, SQLite existente em `/data`, verificações por manifesto e RPC canônico. Para G1, somente signer dedicado `0x9C0b…4864`. Para G2, comprador `0x9C0b…4864` e vendedor `0xB26B…034b`, após vínculo e atualização do manifesto. | Sem gas de configuração. Use os créditos já previstos. Cada capacidade fica limitada pelo funding, quota, valores e gas aprovados no envelope. I10 propõe lease de 300.000 ms e uma ação de até 30.000.000 atoms. | Provisione segredos uma vez no runtime, com arquivos privados, identidade de volume, HTTPS e RPC apto. Valide health, SQLite após reinício e reconciliador. A reserva única bloqueia uma segunda capacidade sobre os recursos compartilhados do piloto, inclusive após expiração. Para provar os dois cenários via runtime, provisione instância disjunta. |
| 2 · Funding e approvals G2 | Funding recalculado após simulação da rodada com o novo seller. Approvals exatos por rodada de 30.000.000 EURf atoms do seller e 32.340.000 USDf atoms do buyer ao Market. Tesouraria passiva. | Dois fundings autorizados até **1.178.988.910.451.968 wei** incluindo os créditos. Approval até 170.378 gas, taxa máxima de 100.000.016 wei/gas e prioridade de 100.000.000. | O proprietário mantém as assinaturas administrativas. Approvals seguem autorização própria da rodada I20. [Envelope pós-seed](#envelope-pós-seed-revisado) |
| 3 · I10 permitido e revert | Duas operações de 30.000.000 EURf atoms a partir de `0x9C0b98B39c731717041f87EDdFC43bd1ebCE4864`. Permitida para `0xDD569136a924783E48558DE87D64e6E68a4730fc`. Negativa fora da UI para `0x15DBeed8cc4197da6EbfEE834C7dFf0897FD1D62`. Reconfirme o nonce após o seed e o primeiro recibo. | Permitida 148.488 gas a até 1 gwei, prioridade 0,1 gwei, teto 148.488.000.000.000 wei. Revert 87.717 gas a 100.000.016 wei/gas, prioridade 100.000.000, teto 8.771.701.403.472 wei. Total proposto **0,000157259701403472 SepETH**. | O perfil do runtime cobre o permitido após autorização. Drene a capacidade e obtenha exclusão para a negativa no operador separado. Verifique política, simulação, `status=0`, zero logs e saldos preservados. A UI bloqueia a tentativa negada. |
| 4 · I20 | O plano de referência de 14 passos inclui funding, oferta integral de 30 EURf, proposta de 1.078.000 micros, aceite, segundo cenário, suspensão, revert e restauração. IDs e termsHash dependem dos recibos reais. A simulação de referência mediu 664.095 gas no aceite e 161.886 no revert. | Referência anterior de 13.138.545 gas a 100.000.016 wei/gas e débito administrativo de 0,001174138411620192 SepETH. Recalcule com o novo seller, os recibos prévios e o saldo após o seed. Limpeza posterior fica fora. | O proprietário aprova o digest atualizado. Assina as operações administrativas. Após o corte de proteção, as ações positivas dos dedicados podem usar o provider. A5 comprova liquidação e reversão. A suspensão exige autorização, reserva de restauração e contingência validada. [Procedimento atual](../../infra/s02/market-i20.md#operação-manual-por-etapa) |
| 5 · Capacidade adicional | Selecione perfis e atores disjuntos. Prepare offline os artefatos auditados, endereços, seed, nonces e catálogos indisponíveis. Promova perfis após confirmar os recibos e o manifesto. | Referências para comparação abaixo. Antes da aprovação, reestime as operações e reserve custos de uso e uma folga explícita. | O proprietário confirma signers e assina o lote por fase. Em cada passo, siga o preflight e confira o recibo. Use Lazy Lease Allocation e quotas. Um lease concedido consome a vaga mesmo quando abandonado. |

## Evidências e limites de I10

No bloco Sepolia 12.247.519, hash `0xcaeb0d5bcefe5bd9fa5cb70025b7c31723a6f0ff68f7ec69bc7898633f8f4b1d`, uma simulação validada por operação mediu 118.790 gas para a transferência permitida e 70.173 para a negativa. A política e o saldo de funding conferiram. Os tetos acima arredondam 25% de margem para cima. O teto anterior de 148.488 gas continua aplicável ao resultado reproduzido. O orçamento intermediário de 149.805 gas correspondia a outra estimativa de 119.844 gas. Se o preflight exceder o limite autorizado, revise o envelope. A negativa simulada tem `TransferRestricted(3, 2, 1795929600, 210000000)`. [Operador somente leitura](../../infra/s02/i10-negative.md) · [Matriz de aceite](../../infra/q10-matriz-i10-i20.md)

## Custódia I20 e próximo lote

A prova de mensagem v2 do seller `0xB26Bb1511526631C5f36591495B567274661034b` e do buyer `0x9C0b98B39c731717041f87EDdFC43bd1ebCE4864` foi confirmada por A1. Os endereços passivos do seed original permanecem no cenário G1. O Market existente permanece como alvo e o manifesto de evidência original fica preservado até o vínculo e seus efeitos serem confirmados. [Origem do seed](../evidence/s02-g1.md#plano-do-seed-na-sepolia)

No bloco Sepolia 12.247.702, hash `0x529ac484d58490870c2d1e2981e3b005579ebd4068f6b9212f7be4dd27b97a2f`, o vínculo do novo seller ao grupo aprovado de jurisdição B teve estimativa isolada de 243.874 gas. O seed de 60 EURf pelo buyer mediu 216.698 gas na simulação validada após o vínculo. A prévia I10 após seed permaneceu em 118.790 gas. O envelope inicial proposto tem 304.843 gas para `linkWallet` no nonce administrativo 26 e 270.873 gas para `EURf.transfer(seller, 60000000)` no nonce 0 do buyer. Ambos têm valor nativo zero, taxa máxima de 100.000.016 wei/gas e prioridade máxima de 100.000.000. Teto combinado **57.571.609.211.456 wei**. O seed real aguarda recibo de vínculo e estimativa própria. O buyer tem reserva para o seed e para o I10 anterior dentro dos tetos observados. Nenhuma aprovação de funding, allowances, suspensão, I10 ou I20 decorre deste lote.

O proprietário aprovou os dois passos nesses limites e assinou localmente apenas o vínculo. O operador em `5bef27b` reconciliou o recibo do vínculo `0x8a8ecece722032c1c79a7be4fd3ba0a3f6195e77727588234918b218c5fd09e0` no bloco Sepolia 12.247.906, hash `0x4b017d3f9daa0e4398649c4fd6517556666342312bf132dc3bc77b75ecb7a1af`. O recibo teve status `0x1`, consumo de 240.796 gas e custo de 24.079.601.926.368 wei. Uma consulta posterior confirmou o seller no grupo B, ativo no epoch 1.

O preflight recusou o seed pelo teto antigo de 270.873 gas. PublicNode, thirdweb e 1RPC estimaram 219.585 gas para o mesmo envelope no bloco canônico 12.247.918, hash `0xee2630b8ba5a92b7584163d59cacbef14e1b6693a18a6f08770c63936e33b1e0`. `eth_call` no mesmo hash retornou `true`. O proprietário autorizou **274.482 gas** exclusivamente para o seed de 60 EURf no nonce 0 do buyer. À taxa máxima original de 100.000.016 wei/gas, o teto fica em **27.448.204.391.712 wei** para o seed e **51.527.806.318.080 wei** incluindo o custo liquidado do vínculo. O buyer estava com 296.976.000.000.000 wei e nonce 0 em `latest` e `pending`. A nova reserva preserva o orçamento de I10.

O operador mantém o digest do plano original para reconciliar o vínculo e deriva outro digest para o intento do seed revisado. PublicNode e thirdweb repetiram 219.585 gas no bloco 12.247.942 com o teto revisado. O `check` retornou `NO_INTENT`. O script local `i20-seed-seller.ps1 -Mode Execute` roda o preflight completo com o RPC de arquivo autorizado, usa um desbloqueio do keystore dedicado `laplace-g1-sender` e transmite pelo operador existente. O recebimento de um hash abre a reconciliação antes da preparação da rodada I20.

O `check` confirmou o seed `0xbf181a11bea53a863752a1e9a9b6fb6ccbe9ba38ea3c575869930ccdbfcc3b37` no bloco Sepolia 12.247.952, hash `0xa689e0a015fb21f4471d271cc09f90260cb61c2578f66906c6fbb96cc1cf351e`. O recibo teve status `0x1`, evento `Transfer` de 60 EURf, consumo de 216.698 gas e custo de 21.669.801.733.584 wei. A leitura por hash no bloco anterior e no bloco do recibo confirmou os saldos em EURf do buyer de 150 para 90, do seller de 0 para 60 e do grupo B de 150 para 210. O saldo nativo do buyer passou de 296.976.000.000.000 para 275.306.198.266.416 wei, preservando a reserva I10 de 158.576.701.403.472 wei. O saldo nativo do seller permaneceu em zero. Havia dez confirmações e o nonce do buyer era 1 em `latest` e `pending` na consulta. O preparo da rodada I20 parte desses dois recibos e o funding exige autorização própria.

## Envelope pós-seed revisado

A2 simulou a rodada pós-seed com o seller real, validação ativa e sem overrides. O aceite positivo consumiu 762.003 gas e produziu 30 EURf, 31,6932 USDf líquidos e 0,6468 USDf à tesouraria. O aceite negativo consumiu 161.886 gas e reverteu com `EligibilityChanged` e zero logs. A margem de 25% eleva o teto do aceite positivo de 933.867 para 952.504 gas. Os IDs e `termsHash` simulados são diagnósticos. Use os recibos canônicos para cada ação dependente.

O planejador reabriu os dois recibos da migração no snapshot canônico 12.248.035 (`0xfd565220a0442c2716231c3e771a865ceef7c12609d9cf2b6d486c222795cb11`). O parser aceitou o plano local `i20-round-revised-12248035.json` com digest `0x2ef5c1d0e27a69b084f7ee9b94ca357eda5293a00e1e47012e99e19bff76e910`. O preflight do `fund-seller` passou no bloco 12.248.036. Repita `preview` imediatamente antes de assinar.

| Funding administrativo | Destino | Nonce | Crédito em wei | Gas estimado | Teto em wei com 259.239 gas |
| --- | --- | ---: | ---: | ---: | ---: |
| `fund-seller` | `0xB26Bb1511526631C5f36591495B567274661034b` | 27 | 598.309.095.729.440 | 207.391 | 624.232.999.877.264 |
| `fund-buyer` | `0x9C0b98B39c731717041f87EDdFC43bd1ebCE4864` | 28 | 528.832.006.426.880 | 21.000 | 554.755.910.574.704 |

O proprietário autorizou somente os dois fundings acima. A carteira administrativa assina no keystore, com taxa máxima de 100.000.016 wei/gas e prioridade máxima de 100.000.000. A segunda operação exige o primeiro recibo canônico. Os créditos preservam a reserva I10. Para as 14 etapas, os tetos de taxa somam 1.315.718.410.514.912 wei, incluindo taxas dos atores cobertas pelos créditos. O débito administrativo bruto de referência, incluindo os dois créditos e a reserva para suspensão e restauração, sobe para 1.198.988.913.651.968 wei. Oferta, proposta, aceite, suspensão, restauração e limpeza dependem de autorizações próprias. Os fundings não habilitam o runtime.

O operador reconciliou `fund-seller` na Sepolia no bloco 12.248.281, hash `0x361ad57b10c2e7b3ddcb3db717a6015325f5488946c1f430d836314e72636ee4`. O recibo confirmou `status=1`, 204.600 gas, custo de 20.460.001.636.800 wei e aumento de 598.309.095.729.440 wei no saldo nativo do seller entre os dois blocos canônicos. O débito administrativo foi 618.769.097.366.240 wei, dentro do teto. [Transação Sepolia](https://sepolia.etherscan.io/tx/0x959e41101233b57d4d026bc601fdeac62b005269eda58aaccf97defc0d15646b)

`fund-buyer` é a próxima operação autorizada. O preflight completo depende das leituras EIP-1898 por hash. Na sessão de A1, os RPCs públicos recusaram essas leituras ou limitaram a consulta. Preserve o nonce 28, o digest e os limites acima ao repetir com o RPC de arquivo autorizado.

### Concluir funding do buyer

No PowerShell que tem `SEPOLIA_ARCHIVE_RPC_URL` configurado, use o operador local da raiz do projeto. O modo `Execute` repete o preflight, confere o recibo do seller, o nonce 28, o destinatário, o valor e as taxas autorizados. Se já houver intento, ele reconcilia pelo hash gravado. Consulte o resultado após duas confirmações.

```powershell
Set-Location -LiteralPath 'C:\projetos2026\glinalab-laplace\glinalab-laplace'
if (-not $env:SEPOLIA_ARCHIVE_RPC_URL) { throw 'RPC de arquivo autorizado indisponível neste PowerShell.' }
& '.\.local\coordination\i20-funding-owner.ps1' -Actor buyer -Mode Execute
# Após a segunda confirmação
& '.\.local\coordination\i20-funding-owner.ps1' -Actor buyer -Mode Check
```

O diário local ainda estava sem intento e a leitura Sepolia retornou `latest = pending = 28`, com `275.306.198.266.416 wei` no buyer. O `preview` completo continua dependente do RPC de arquivo. Teto de `554.755.910.574.704 wei`, incluindo o crédito de `528.832.006.426.880 wei`.

### Próximas autorizações agrupadas

Os valores abaixo delimitam as fases para uma única revisão. I10 e I20 precisam de instâncias disjuntas para completar os percursos controlados. As capacidades de teste usam somente signers dedicados, manifesto verificado, janela de até 30 minutos e uma réplica sobre o mesmo SQLite. Reestime cada ação após o recibo anterior.

| Fase | Limites de referência a revisar | Dependência de execução |
| --- | --- | --- |
| Railway e perfis dedicados | Um deploy no serviço `glinalab-hackaton`, ambiente `production`, com créditos existentes. Ajuste direcionado de proprietário do `/data` durante a virada. Ativar apenas a partição, signer e quota do ensaio. | Q10 elegível para o SHA publicado, tar verificado, health e volume gravável pelo UID do runtime. Exclua chaves administrativas do host. [Preparação Railway](RAILWAY.md#preparar-a-promoção-no-windows) |
| I10 | Um envio permitido e uma reversão operacional separada de 30 EURf cada, teto combinado de `157.259.701.403.472 wei`. | Instância G1 disjunta, signer e destinatários verificados. A UI bloqueia a negativa. Nomeie a reserva, o nonce e as taxas no perfil final. |
| I20 positivo | Até cinco ações, `6.435.047 gas` e `643.504.802.960.752 wei`, com allowances exatas. | Fundings confirmados, dois atores isolados, preflights individuais e IDs derivados dos recibos. |
| I20 reversão e restauração | Sete etapas de referência, `6.203.657 gas` e `620.365.799.258.512 wei`, incluindo reserva para restauração. A limpeza de allowances e oferta tem envelope próprio. | Revisar com A2 a contingência e os recibos da rodada positiva antes de habilitar a suspensão. |
| Lens G3 | `29.182.212 gas` e `2.918.222.250.559.632 wei` no preflight atualizado a `100.000.036 wei/gas`. | I20 aceito e nonce real medido antes do deploy. Confirmar o bytecode e ativar o binding autenticado somente após o recibo. [Operador Lens](../../infra/s02/lens-preflight.md) |
| Capacidade para Q21 e banca | Começar com instâncias de transferência disjuntas. A tabela abaixo compara as alternativas de preparo e os créditos de uso. | Aprovar o número e os perfis após a revisão de orçamento e manter a exploração acessível sem lease. |

## Autonomia de ensaio · corte incremental

Use o [provider atual](../../packages/server/src/session/g1-signer-provider.ts) com os signers dedicados no runtime e mantenha o operador administrativo separado. O provider hoje valida a Sepolia, o endereço, o saldo, as taxas e o gas. Os handlers enumeram ações e usam idempotência e quota no SQLite. A autorização de ensaio acrescenta uma janela explícita com manifesto, capacidades, ordem, ações e argumentos aprovados, limites por passo e teto do lote. O agente chama as rotas já existentes. A1 usa o mesmo diário para verificar recibo e próximo passo.

| Perfil | Contratos, métodos e quantidades | Limites de ensaio |
|---|---|---|
| I10 positivo | Uma `transfer` de 30.000.000 EURf atoms para o destinatário aprovado da instância verificada. Valor nativo zero. | 148.488 gas por 1 gwei, prioridade de até 0,1 gwei, teto de 148.488.000.000.000 wei. Uma operação no lease de até 5 minutos, dentro de uma janela de autorização de até 30 minutos. |
| I20 positivo | Uma oferta de 30 EURf, uma proposta de 1.078.000 micros, um approval EURf de 30.000.000 e um USDf de 32.340.000, com spender fixo no Market, e um aceite sobre IDs e termos confirmados. Todos com valor nativo zero. | Até 5 ações em até 30 minutos. Tetos por passo de 2.084.358, 3.057.429, 170.378, 170.378 e 952.504 gas. Taxa máxima de 100.000.016 wei/gas. Teto total de 643.504.802.960.752 wei. Saldo de trabalho mínimo de 320.724.051.315.840 wei no seller e 322.780.751.644.912 wei no buyer, além de reservas pendentes. Reestime os passos dependentes após os recibos. |
| Reversão operacional | O operador separado valida o revert isolado, nonce, envelope e recibo. A UI continua impedindo o envio de ação negada. A suspensão e restauração da tesouraria usam o administrador. | Novo teto por ação e janela exclusiva após revisão da contingência de restauração. O provider normal espera estimativa com sucesso e não assina um revert deliberado. |

O proprietário provisiona as duas carteiras uma vez em runtime sob seu controle, por arquivo privado do provider ou cofre do host, após Q10 no Railway. Mantenha chaves e senhas fora das worktrees, transcrições, logs e do ambiente acessível aos agentes. Um arquivo local com ACL do mesmo usuário Windows não isola as chaves dos demais processos desse usuário. Em ambiente sem runtime isolado, preserve a assinatura assistida até o provisionamento. O modo habilitado expira, tem parada imediata de novas assinaturas e conserva a consulta/reconciliação de `SIGNED`, `BROADCAST` e `UNKNOWN`. O piloto permanece exclusivo por cenário.

Intervenções humanas indispensáveis neste desenho são a autorização de gasto por bloco, a primeira disponibilização protegida das chaves dedicadas e as assinaturas da carteira administrativa para vínculo, funding, suspensão, restauração ou mudança de política. Digitar senha para cada aprovação, oferta, proposta, aceite permitido e seed por um signer dedicado vem do operador atual. Essas operações podem rodar autonomamente quando cobertas pelo perfil aprovado. O gate demonstra cap, expiração, escopo, exclusão entre processos, restart, recibos e ausência de reenvio ambíguo em Anvil antes de uso real.

A entrega `afc9a3d` está integrada em `3708ade`, com os perfis desabilitados por padrão. A revisão de A5 em `ctx_7c1c59db1afa` confirmou a guarda no SQLite. A janela operacional de até 30 minutos depende dos horários no perfil revisado. A capacidade G2 dura no máximo cinco minutos e não é reemitida nessa instância. Antes da ativação, aprove uma contingência de revogação das allowances já mineradas. Se a rodada pausar ou expirar, reconcilie o último intento e verifique as allowances antes de autorizar a limpeza separada.

As provas v2 ficam no workspace ignorado. A1 repete a prova se mudar o responsável ou a carteira. O plano anterior, digest `0x4ca6ecf2c7c7c6045a2ecd5567325e770c4d54bcb4752d13b11f1ac66a8baa32`, permanece como referência de simulação e será substituído na etapa de aprovação.

## Incremento de capacidade

O piloto implantado tem uma instância compartilhada entre os cenários G1/G2. A disponibilidade pública confirmada é zero. Explore sem lease. Use o piloto para I20 controlado depois dos checkpoints G1 e de custódia. Reserve uma instância de transferência própria para cada perfil antes de liberar o público. Use o Anvil no desenvolvimento e QA enquanto o seed adicional é preparado. Mantenha as instâncias públicas e a janela da banca disjuntas no catálogo e no SQLite.

| Novas instâncias | Distribuição | Operações manuais de preparo | Gas de preparo (inclui taxas de funding) | Teto referencial com créditos de uso |
| --- | --- | ---: | ---: | ---: |
| 3 transferências, 0 Market | 1 QA, 1 ensaio e 1 banca | 72 | 144.802.365 | 0,015379068816837840 SepETH |
| 4 transferências, 0 Market | Os três perfis acima e 1 pública | 96 | 193.069.820 | 0,020505425089117120 SepETH |
| 5 transferências, 0 Market | Os três perfis e 2 públicas | 120 | 241.337.275 | 0,025631781361396400 SepETH |
| 4 transferências, das quais 1 com Market | Os mesmos quatro perfis, com uma instância de mercado independente | 98 | 227.632.592 | 0,030396749842497472 SepETH |

Cada transferência tem dois registries, 19 passos de seed, dois tokens e um funding. Equipar uma instância com Market adiciona uma criação, um funding de vendedor e **0,009891324753004352 SepETH** de reserva referencial com créditos de uso. A projeção usa 100.000.016 wei/gas de preparo, 1 gwei para os créditos de uso e o teto atualizado de 952.504 gas para o aceite. Os dois approvals e ações do marketplace ocorrem depois do preparo. A ampliação depende de autorização própria. [Receita de provisionamento](../../infra/s02/pool-planner.md#referência-para-3-5-e-10-instâncias-novas)

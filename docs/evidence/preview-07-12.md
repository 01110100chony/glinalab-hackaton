# LapLlace · Prévia 07/12

O [fechamento de 02/12](d09-closeout.md) registra a transferência G1 confirmada em sessão pública, a tentativa original em reconciliação e a capacidade atual. Os cortes abaixo registram a sequência de verificações durante a prévia.

- [Aplicação Railway](https://glinalab-hackaton-production.up.railway.app/) · [Mercado](https://glinalab-hackaton-production.up.railway.app/mercado) · [Central de evidências](https://glinalab-hackaton-production.up.railway.app/?view=evidence)
- Release Linux `b76deb21561ebaa1747786be2d7bc9ca6dc58c6d`, SHA-256 do tar `2a8229cf2d528fcb996dc360cd0827d8e27173ad4e114784bf8dc3b07749c8bb`. O deploy Railway `032f7412-5bbe-4341-ad3a-74209407bb78` apresentou os hashes do servidor e do build ID do tar verificado. [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46836266868) · [Q10](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46836267951)
- O diário consolidado contém 300 recibos de sucesso com hashes distintos, nonces 29 a 328, ligados ao manifesto SHA-256 `af33e53ec671cf69a49a3fe73d9e105e9029fa9ddb3883301eadf1186290bbcf`. Foram `62.390.992.497.524.912` wei em taxas e `42.205.602.000.000.000` wei em créditos de uso, somando `104.596.594.497.524.912` wei Sepolia. [Primeira transação](https://sepolia.etherscan.io/tx/0x365587c91515a70f7cda3d48a35c4396215bc30ae24655230896ba8459d9fe10) · [Última transação](https://sepolia.etherscan.io/tx/0x666299a26e58ca6126a1a0bd3a31ccc21a017fc6143191e562914979561eeff1)
- Um Chromium sem sessão abriu a home, o Mercado e a central de evidências e confirmou link para recibo Sepolia. A navegação não reservou vagas.
- O lote prevê três instâncias públicas, duas reservadas à banca e uma de contingência em cada modalidade. A janela termina em 07/12/2026 às 23h59 BRT. As chaves da contingência ficam no cofre local. [Orçamento e escopo](../operations/preview-07-12.json)

## Ativação inicial do pool

- O corte A4 final e o Copiloto estão publicados no candidato Linux `b12e908f64197bc7d0e8deee10e109131ac74316`. SHA-256 do tar `a8e384170628de0b69607f7876cc07f873eeed4681e46d9ecac041637f989697`. [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46922935300) · [Q10](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46922943011)
- O pool-readiness verificou as 12 instâncias dos três perfis no bloco Sepolia 12.256.112. O redeploy de ativação confirmou G1 e G2 em modo real e releu o marcador SQLite no mesmo volume.
- Um navegador com uma sessão pública G2 e a credencial de avaliador recebeu HTTP 200 do Copiloto. A geração produziu um rascunho para revisão, e o assessor respondeu com estado `assessed`.
- O teste público reservou uma instância G1 e um mercado G2. Permanecem duas instâncias públicas por modalidade, além das duas da banca e uma de contingência por modalidade. A consulta da sessão G1 e a leitura do livro G2 no Railway ficaram indisponíveis durante o teste. O leitor do livro respondeu com o mesmo manifesto em dois RPCs fora do Railway. As jornadas on-chain da configuração pública seguem sem confirmação.

## Release anterior ao aceite final

- **Código** `71909a93396b290e501fb0ccb1d180d90f768a88`. **Tar Linux** SHA-256 `87907cb5679ee47638952e0db82b0a24a4040f1771c98738fe8133a3073b51de`. O deploy `264b7611-ad7d-4e3c-a065-477458eeb3f2` respondeu 200 em `/api/health`. Os hashes do servidor e do build ID conferiram com o tar. O runtime releu o marcador SQLite anterior como usuário 65534, no mesmo volume. [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46928341631) · [Q10 Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46928341617)
- **Vagas restantes**. Em cada modalidade resta uma vaga pública, duas reservadas à banca e uma de contingência local. Dois ensaios públicos por modalidade deixaram concessões no SQLite. O G1 não registrou uma tentativa assinada e o diário G2 conserva os cinco recibos I20 anteriores. O volume contém 15 signers participantes. As três chaves de contingência ficam no cofre local. A interface recebe o código da banca exclusivamente no POST de admissão. O prazo de corte é 07/12/2026 às 23h59 BRT, com sessões de até 20 minutos.
- **Sepolia em leitura**. A consulta pública G1 observou permissão e bloqueios por carteira, concentração e jurisdição. O Alchemy rejeitou os 32 blocos por consulta de logs. O PublicNode aceitou janelas de 512 blocos a partir do Railway. A sondagem com o adaptador atualizado completou a primeira página do livro, sem continuação, em 1,92 s no bloco 12.257.808. O release usa contingência apenas para leituras e refaz uma consulta de transferência transitória antes da reserva de envio. Os cinco recibos históricos podem ser consultados sem sessão. [Liquidação I20](market-sepolia.md#rodada-positiva-i20-na-sepolia)
- **Navegador**. No deploy final, sete telas responderam HTTP 200 a 390 px e 1440 px. Os controles de acesso reservado apareceram em Transferir e Mercado. O Economics Lab recalculou o líquido do vendedor após a troca de cenário, e a simulação local de Lastro exibiu a guarda de cobertura insuficiente. As quatro consultas públicas G1 passaram no bloco 12.257.871. Este smoke manteve as chamadas de escrita bloqueadas.
- **Testes**. Bootstrap do release passou 38 casos Playwright e 96 casos Foundry, além de lint, typecheck, unitários, providers, build, inventário de licenças, verificação de gás e percursos G1/G2 Anvil. O Q10 marcou o tar Linux como elegível.
- **Copiloto**. O navegador hospedado confirmou geração e revisão HTTP 200 com GPT-6 Luna e Microsoft Decision 1.1. A candidata permaneceu consultiva. O comparativo P11 real retornou 503 e o host está sem MarketLens vinculado. JEV ficou desabilitado após a autenticação falhar.
- **Aceite transacional**. O último envio G1 ensaiado antes da correção parou em `RPC_UNAVAILABLE` sem registro de assinatura. A rodada visual completa do novo pool segue sem recibos próprios. As provas de mercado na Sepolia são do piloto I20. Expiração, cancelamento, revalidação, rollback, quotas e reconciliação após fechamento têm cobertura local. O Reserve Monitor oferece simulação rotulada e a guarda de emissão tem prova Anvil. O Q21 e o holdout humano continuam sem coleta registrada. [Relatório G2 em Anvil](i20-anvil.md) · [Matriz V01–V17](d09-delivery-evidence.md)

## Submissão

O pacote reúne os sete campos da plataforma, as declarações e o pitch de 175 segundos. A equipe grava, publica o vídeo e confirma a submissão. [Guia de avaliação e submissão](../demo/submissao-d09.md) · [Repositório](https://github.com/01110100chony/glinalab-hackaton)

## Copiloto sem credencial de visitante

O deploy `80e948b3-1ff7-420b-b815-852c123a48f4` corresponde ao SHA `048d7f124a56762ceb3b31ab1a12efdbe1854c6b` e ao tar Linux SHA-256 `28a29f2beadbc6943ff8350ed15e08f0b24c3b87e9919d615739a448c27b2364`. Em uma janela anônima, o Copiloto gerou e revisou uma candidata com Luna e Decision 1.1 pelo fluxo hospedado. A segunda janela recebeu histórico vazio. Nenhuma janela precisou de sessão de mercado ou chave de provedor. A cota de até 100 análises continua no SQLite, até 07/12/2026 às 23h59 BRT. As chaves são variáveis do serviço Railway. [Copiloto](https://glinalab-hackaton-production.up.railway.app/?view=policies) · [Q10 Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46946522562)

## Aceite final do lote 0712

O Railway publicou `efdceb218b88b9610463bd5f7e4aa83db13d6871`, no deploy `39847799-ae44-41d0-a1ff-f4688e038f8c`. O build ID correspondeu ao tar de SHA-256 `689c6a0918cf38fb475228ec0a2af8c0e767e27a8c1dac5e0ef84bca10ce5ef4`. A CI passou 38 casos Playwright e 96 Foundry. [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46956952363) · [Q10 Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46956952301)

Foram recuperadas as vagas públicas 1 e 2 de cada modalidade. No bloco 12.258.696, os seis signers ainda tinham nonce zero e os créditos e saldos do provisionamento. Os dois Markets estavam vazios e os allowances eram zero. O SQLite confirmou expiração e ausência de ações. O operador preservou os vínculos de endereços e a trilha de admissão, registrou a prova e arquivou as capacidades G2 expiradas em uma transação. As reservas da banca, a contingência e a vaga pública 3 ficaram fora do ensaio. SHA-256 da prova `f491c47447581f6463ba8063279bde8bf683b14ca791e194dc4918f7f553b711` e do backup SQLite `3cce925e456f4f07a70047aa05520be3cc8ad55e5ae73dd3b4227fa196b2d801`. [Operador](../../infra/s02/recover-unused-0712.cjs)

### G1 · Transferência

A consulta de 30 EURf e a revalidação passaram na interface hospedada. A transmissão ficou `UNKNOWN` no diário, com a vaga pendente preservada e sem reenvio. Os RPCs de produção e contingência retornaram ausência de transação e recibo e nonces confirmado e pendente iguais a zero na observação. O aceite da transferência segue aberto. [Hash G1 em reconciliação](https://sepolia.etherscan.io/tx/0xf865392d72f11a37257d660cfa4f2f48abf20319a92ed7a3739d1911f6d13a48)

Em 02/12/2026 às 19h58 BRT, a leitura do SQLite hospedado reencontrou `UNKNOWN`, nonce 0 e lease com `pending=1` em `g1-0712-publico-1`. O intento é `f6e7aa8c-08ac-4ca5-a163-a7aa710bb66c`, cadeia 11155111, remetente `0xfd6d3daafcd1f56e2a9a7d7ed50eee04858ae8aa`, token EURf `0xb735cec5df2c6bb30c1b921301557ed3d1765a13`, destino aprovado `0x4f4dba017fd3469875df3e526c14328560f84979` e `30000000` atoms. O calldata esperado é `transfer(destino,30000000)`, seletor `0xa9059cbb`. A existência de bytes assinados é sustentada pela transição do diário com nonce e hash. Para verificar os bytes fora do processo seria preciso localizar a serialização original. O diário conserva o hash e o nonce, sem o raw transaction. [Executor](../../packages/server/src/transfer/execute-transfer.ts) · [Reconciliação](../../packages/server/src/transfer/reconcile-transfer.ts)

PublicNode (reth v2.11.0-b9abbcc) e thirdweb (1.0) consultaram a mesma cabeça 12.259.463, hash `0xed49f9660ca7fbaf34ad49eff1052f5daf3eb5499b4bf826510d7cbe217c9191`. Transação e recibo vieram `null` e os dois nonces `latest`/`pending` eram 0. Isso classifica a transação como **não localizada nesses RPCs**. A pendência preserva a vaga. A recuperação disponível ao host é a reconciliação pelo hash original. Uma retransmissão dependeria dos bytes originais e de escopo autorizado.

A negativa separada foi simulada em Sepolia com `TransferRestricted(3, 2, 1795929600, 210000000)`, 70.173 gas e zero logs. O operador prevê vincular calldata, máscara e snapshots ao eventual recibo com `status=0`. Um revert minerado gasta gás nativo. A prova de efeitos de negócio exige comparar os saldos dos tokens, os agregados e os eventos. A simulação existente e a consulta preventiva permanecem acessíveis. [Preflight negativo](../../infra/s02/i10-negative.md) · [Verificador do recibo](../../infra/s02/i10-negative-receipt.md)

No lote 0712, PublicNode e thirdweb reproduziram a máscara 2 e o erro primário 3, com 70.173 gas e zero logs no bloco 12.259.557. O controle permitido consumiu 118.790 gas simulados e devolveu um evento. Essa primeira prévia usou a instância de contingência somente em leitura. O [escopo atual](g1-negative-0712-public2-preview.json) usa a instância pública `g1-0712-publico-2`, já expirada. [Prévia histórica](g1-negative-0712-preview.json)

### G2 · Mercado

Dois contextos anônimos entraram como vendedor e comprador em `g2-0712-publico-1`, leram o livro, criaram a oferta e a proposta, autorizaram os valores exatos e concluíram o aceite pela interface. A admissão inicial retornou 503 antes de alocar a vaga. A segunda tentativa entrou sem repetir envios. A interface confirmou os cinco recibos e exibiu a liquidação ao vivo. [Cinco recibos, gás e taxas E11](s02-gas.md#e11--aceite-g2-do-lote-0712)

O recibo do aceite, no bloco 12.258.734, contém um `TradeSettled` para a oferta 1 e a proposta 1. Os três eventos `Transfer` registraram 30 EURf do vendedor ao comprador, 31,6932 USDf do comprador ao vendedor e 0,6468 USDf do comprador à tesouraria. A proposta somou 32,34 USDf. As leituras de saldo em Sepolia conferiram com os eventos. [Recibo da liquidação](https://sepolia.etherscan.io/tx/0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd)

| Papel | EURf inicial → final | USDf inicial → final |
| --- | ---: | ---: |
| Vendedor | 100 → 70 | 110 → 141,6932 |
| Comprador | 150 → 180 | 320 → 287,66 |
| Tesouraria | 180 → 180 | 140 → 140,6468 |

Após o ensaio, cada modalidade tinha duas vagas públicas disponíveis, duas reservadas à banca e uma de contingência local. O acesso público dispensa cadastro, instalação e código. O código da equipe dá acesso às reservas. Consultas, evidências e cenários locais ficam acessíveis sem vaga. [Guia de avaliação](../demo/submissao-d09.md#guia-rápido-de-avaliação)

Em 02/12, ambos os RPCs confirmaram sucesso e os hashes canônicos dos blocos para **5/5 recibos**. O aceite está no bloco `0x76d63b3b8d836b7fea92c1fe2e41fdb899969694aeef0d3e368005e9447ceea2`. A thirdweb também retornou os saldos no pai e no bloco do aceite. O PublicNode retornou esses saldos parcialmente e exige autenticação para parte do histórico. As três transferências e os saldos observados conferem com a tabela. [Taxas por recibo](s02-gas.md#e11--aceite-g2-do-lote-0712)

### P11 no pool

O `MarketLens` incorpora um `market` imutável. O perfil hospedado não possui Lens nos Markets do pool e o comparativo real retorna HTTP 503. Em 02/12, dois RPCs aceitaram a criação simulada com gas combinado de 29,17 milhões. O preflight anterior havia limitado o **total** a 16.777.216 e reproduziu falta de gas no depósito de código. Glamsterdam mede gás de execução e de estado separadamente. Uma criação pode exigir um limite total acima desse valor. A simulação não criou um contrato. O produto oferece o cenário local de comparação com rótulo. [Reprodução e orçamento referencial](../../infra/s02/lens-preflight.md#criação-isolada-para-o-pool-0712) · [Ativação de Glamsterdam em testnets](https://blog.ethereum.org/en/2026/09/17/glamsterdam-testnet-announcement) · [EIP-8037](https://eips.ethereum.org/EIPS/eip-8037)

## Corte bilíngue em 02/12

O deploy `774cc4fc-dcd0-48ba-b1bf-e5f33499d6fb` serviu o runtime `effe0dae1d19ea697ba89906247c01fed0f3b15a`. A leitura em 02/12 às 19h58 BRT conferiu o diário G1 ainda pendente e os estados G2 registrados. Havia **uma instância pública G1** sem admissão consumida e **dois pares G2 públicos**. As duas reservas por modalidade estavam intactas. Cada modalidade mantém uma contingência local. O host tem 15 signers participantes e a contingência usa os outros três. A janela de admissão encerra em `2026-12-08T03:00:00Z`, equivalente à virada de 07/12 para 08/12 BRT. Consultas públicas dispensam vaga. [Bootstrap do corte](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46976005496) · [Q10 do corte](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46976005842)

## Corte com XML auditável

Em 02/12 às 20h15 BRT, o Railway serviu `0510e6f901814f5eab38c10a2fb080d48871c69b`. Os hashes do servidor e do build conferiram com o tar Q10. A jornada anônima confirmou chat PT/EN com fontes, interpretação de XML por Luna e Decision 1.1, revisão, comparação local, exportação e reimportação com digest verificado. A leitura do SQLite confirmou a pendência G1, as vagas e reservas. [Identidade do artefato, capturas e reprodução](consultant-xml-railway.md)

## Escopos que dependem de autorização própria

| Operação | Prova e limite disponíveis | Condição mínima de execução |
| --- | --- | --- |
| Negativa G1 | [Preflight 0712 da instância pública expirada](g1-negative-0712-public2-preview.json), 87.717 gas de limite, zero valor nativo de envio, 877.171.403.472 wei de teto referencial. | Proprietário aprova escopo. A1/A2 atualiza snapshot, confere diário, nonce, teto, validade e custódia local. Com recibo, verifique revert, causa e efeitos. |
| Binding P11 | [Criação isolada](../../infra/s02/lens-preflight.md#criação-isolada-para-o-pool-0712) comprovada por simulação. Um Lens tem teto referencial de 2.917.464.600.000.000 wei. | Proprietário aprova um Market específico e o envelope fresco. O operador administra o deploy localmente e vincula apenas o endereço verificado no recibo. |
| Piloto Lastro | [Anvil](d09-delivery-evidence.md#evidências-locais-do-nível-difícil) mediu 3.968.913 unidades de gás para seu lote. | A2 prepara preflight Sepolia com contratos auxiliares, atestador/minter e custos efetivos da rede. Proprietário aprova o piloto isolado e a custódia. |

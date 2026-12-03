# D09 · Fechamento em 02/12/2026

## Release publicado em 03/12

O Railway serve a main `33b7c5cc6cb5a15b14c339fa0c6699c676c3cabd`, com o Compliance Passport e o tar Linux Q10 de SHA-256 `33959f5e1f2c60b58fe04e618639fa60dab9d6e319bf906a09986e38787a7ca5`. O percurso de escrita e a inferência documentados abaixo conservam o contexto histórico de cada prova. [Publicação](https://github.com/01110100chony/glinalab-hackaton/pull/1) · [Q10](https://github.com/01110100chony/glinalab-hackaton/actions/runs/47082556224) · [Passport público](https://glinalab-hackaton-production.up.railway.app/?view=passport)

## Corte histórico de 02/12

Em 02/12, o Railway passou o health no runtime `0510e6f901814f5eab38c10a2fb080d48871c69b`, deploy `4328b381-f5c5-4eea-a81f-14ddd2d7a26d`. Os hashes de `server.js` e `BUILD_ID` coincidiam com o tar Linux Q10 de SHA-256 `c99dfe8b11632746df776a2a0e0bc96c6405e28ecac40ec33b0e750bb7d60f37`. A leitura do SQLite confirmou as admissões, o diário e os contadores do consultor. Bootstrap e Q10 passaram nesse SHA. [Build, testes e jornada XML em PT-BR e em inglês](consultant-xml-railway.md)

## G1 · Confirmação e reconciliação

Em **02/12 às 20h49m12s BRT**, a instância `g1-0712-publico-3` confirmou **30 EURf** no bloco **12.259.730**, hash `0x94dc5ea606279651bfe5ee4a5010f0f3d79a05351eb43eb711df7fc5dfb64144`. O diário Railway vincula a admissão pública ao intento `9deeb588-77b3-4b0b-98f7-52892c67aaf7` pela rota da aplicação `/api/demo-actions`, nonce `0`, estado `MINED_SUCCESS`. Os dois RPCs conferiram `status=1`, a inclusão e o calldata. O único evento `Transfer` confirmou a entrega de `30000000` atoms. As capturas da interface documentam os vereditos de consulta. A escrita tem prova do diário e do recibo e ficou sem captura do clique original. [Recibo G1](https://sepolia.etherscan.io/tx/0xae36dd0c56fa02af17ae2c0c2ea435b6e334bf2679fed52a7e3b323b56ba0c0d) · [Dados sanitizados](g1-0712-closeout.json) · [Captura da consulta](../demo/screenshots/release-g1-consulta-permitida-1440.png)

| Posição EURf | Bloco pai | Bloco do recibo |
| --- | ---: | ---: |
| Remetente | 150 | 120 |
| Destinatário | 100 | 130 |
| Grupo do remetente | 150 | 120 |
| Grupo do destinatário | 150 | 180 |
| Oferta emitida | 1.000 | 1.000 |

A thirdweb retornou os saldos pelo hash canônico de cada bloco. O PublicNode confirmou o recibo e recusou parte das leituras históricas com HTTP 403. O recibo mediu **118.790 gas** a **10.000.008 wei/gas**, total **1.187.900.950.320 wei** na moeda de teste.

Em separado, a tentativa `f6e7aa8c-08ac-4ca5-a163-a7aa710bb66c` de `g1-0712-publico-1` continua `UNKNOWN`. O corpo confere com o digest do diário. A consulta confirmou uma linha para o hash, uma para o nonce da instância e uma para a chave de idempotência dentro do lease. A vaga está marcada `pending=1`, com o campo de recibo vazio. PublicNode e thirdweb devolveram transação e recibo ausentes, com nonces `latest`, `pending` e do snapshot comum **12.259.940** iguais a zero. O diário guarda os metadados de assinatura. Os bytes originais estão indisponíveis. A reconciliação segue pelo hash `0xf865392d72f11a37257d660cfa4f2f48abf20319a92ed7a3739d1911f6d13a48`. [Tentativa original](https://sepolia.etherscan.io/tx/0xf865392d72f11a37257d660cfa4f2f48abf20319a92ed7a3739d1911f6d13a48) · [Mecanismo de reconciliação](../../packages/server/src/transfer/reconcile-transfer.ts)

## Negativa · Escopo para autorização

O candidato é `g1-0712-publico-2`, com duas admissões expiradas, zero ações e recuperação anterior já utilizada. No bloco **12.260.000**, de **02/12 às 21h50 BRT**, PublicNode e thirdweb concordaram quanto ao nonce `0`, remetente, destino, runtime e política. A simulação validada devolveu `TransferRestricted`, motivo carteira sem aprovação, máscara `2`, **70.173 gas** e zero logs. A chamada de controle passou no mesmo snapshot. O limite de execução é **87.717 gas**, com **10.000.016 wei/gas** de taxa máxima e teto de **877.171.403.472 wei** para uma única transação de teste sem valor nativo transferido. O arquivo da revisão tem SHA-256 `b8c208d3a3dd14f25cdfd3892d73d0a63fc8cf70b99bdf6f9d120394d5c4d4c0`. [Prévia atual](g1-negative-0712-public2-preview.json) · [Atualizar preflight e verificar recibo](../../infra/s02/i10-negative-receipt.md#lote-0712--instância-pública-expirada)

O escopo é `REVIEW_ONLY_UNSIGNED`. Para executar, o operador autorizado precisa conferir a aprovação desse escopo, o snapshot fresco, o nonce, o estado da instância no diário e a custódia do signer local. A simulação é a prova disponível do bloqueio técnico. Um recibo futuro terá de comprovar revert, ausência de eventos de transferência, conservação de saldos de carteira, grupos e supply. O saldo nativo pode baixar pelo custo do gás.

## Capacidade e pilotos

Na leitura do Railway de **02/12 às 21h35 BRT**, restavam **zero vagas públicas de escrita G1**, **dois pares públicos G2**, **duas reservas da banca por modalidade** e **uma contingência local por modalidade**. A janela vai até 07/12, 23h59 BRT. Consultas, histórico e consultor abrem sem alocação. O último par G2 de demonstração confirmou cinco recibos e as três pernas da liquidação em Sepolia. [G2 e gás](s02-gas.md#e11--aceite-g2-do-lote-0712) · [Acesso da banca](../demo/submissao-d09.md#acesso-reservado-da-banca)

O piloto de Lastro retornou `503 SNAPSHOT_UNAVAILABLE` no Railway. Os oito testes locais do token piloto passaram, inclusive cobertura, frescor e conservação. O P11 permanece sem MarketLens nos vínculos do pool. No bloco **12.259.975**, dois RPCs estimaram **23.345.757 gas** e simularam a criação com **23.160.774 gas** e `status=1`. As autorizações disponíveis cobrem a leitura. O fluxo de impacto utiliza o cenário local rotulado e Lastro tem evidência no Anvil. [Verificação P11](../../infra/s02/lens-preflight.md#criação-isolada-para-o-pool-0712) · [Piloto de lastro](d09-delivery-evidence.md#evidências-locais-do-nível-difícil)

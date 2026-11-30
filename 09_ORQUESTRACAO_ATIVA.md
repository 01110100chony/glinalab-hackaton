# 09 · Orquestração ativa do D09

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

# Liquidação verificável em um mercado permissionado

## Caso institucional

Duas mesas de tesouraria negociam ativos fictícios e precisam comprovar condições diferentes. O vendedor precisa saber se pode entregar EURf e quanto recebe líquido. O comprador quer conferir o custo total. A estrutura precisa aplicar as regras mesmo que a elegibilidade mude entre proposta e aceite. A auditoria precisa verificar que os três movimentos pertencem ao mesmo aceite. Esse cenário responde ao problema do Desafio 09 e pode ser ensaiado com dados sintéticos. [Enunciado D09](../../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/D09_enunciado_integral_extraido.md)

1. **Consulta preventiva.** Abra a rota de jurisdição bloqueada e peça a consulta dos 30 EURf. O veredito é uma leitura da regra vigente em um bloco da Sepolia. A interface indica a rota permitida como próximo passo. [Consulta pública](https://glinalab-hackaton-production.up.railway.app/?view=transfer&recipient=blocked-jurisdiction)
2. **Operação já confirmada.** O lote 0712 é outro caso. A cotação aceita foi de 1,078 USDf por EURf. O comprador pagou 32,34 USDf por 30 EURf. Spread e penalidade foram de 0,3234 USDf cada. O aceite incluiu 31,6932 USDf ao vendedor e 0,6468 USDf à tesouraria. Selecione **Pagamento ao vendedor** para abrir o evento **Transfer #13**. [Passaporte G2](https://glinalab-hackaton-production.up.railway.app/?view=passport&operation=g2-0712) · [Recibo](https://sepolia.etherscan.io/tx/0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd)
3. **Mudança consultiva.** Abra o estudo manual em Políticas e selecione o exemplo de teto **25% → 10%** em EURf. A proposta fictícia de 5 EURf segue elegível e a de 30 EURf falha por concentração. O simulador mostra a primeira perna bloqueada e a necessidade de novo consentimento. O comprovante do G2 traz a política válida no aceite histórico. [Políticas](https://glinalab-hackaton-production.up.railway.app/?view=policies&fromPassport=g2-0712)
4. **Falha e recuperação no laboratório.** O teste Solidity provoca uma reversão depois de efetuar as três transferências e verifica a restauração de saldos, agregados e allowances. O ensaio Anvil demonstra a reconciliação da aplicação. O benchmark abaixo executa também o mecanismo convencional em SQLite. [Teste de atomicidade](../../contracts/test/unit/Atomicity.t.sol) · [Ensaio Anvil](i20-anvil.md)

## Experimento reproduzível

Use Node 24.14.1, as dependências do lockfile, Foundry 1.10.1 e o Solc 0.8.39 disponível localmente. Rode na raiz, com as dependências instaladas conforme o README.

```sh
npm run benchmark:institutional
```

O experimento roda em três braços com proveniências próprias. A cotação e os três movimentos usam os mesmos inteiros de seis decimais. As contas fictícias do laboratório são da fixture Foundry, e o recibo do lote público conserva seus próprios saldos e participantes.

| Braço | Alcance e método | Evidência produzida |
| --- | --- | --- |
| Referência convencional | Livro de controle em um SQLite descartável, WAL e `synchronous=FULL`. Uma transação serializa a leitura da decisão, três movimentos, estado final e gravação de evidência assinada por Ed25519. Partes, decisão e época entram no registro. 20 aquecimentos e 200 medições por cenário, de forma sequencial com um escritor. | Aceite, negativa por jurisdição, consentimento obsoleto e interrupção após os três movimentos. Cada tentativa verifica estado, conservação e trilha. O aceite verifica recusa de duplicidade e integridade do registro assinado. |
| LapLlace em Foundry | Cinco testes existentes, com tokens e mercado do projeto. A suíte confere formação dos termos, três pernas, jurisdição em `transfer` e `transferFrom`, reconsentimento após mudança na elegibilidade da tesouraria e reversão após três pernas. | Desfechos contratuais locais. O teste direcional prova a regra no ativo e o teste de reconsentimento usa uma revogação de elegibilidade. |
| LapLlace em Sepolia | O script lê cinco registros arquivados do lote 0712 e confere unicidade, ordem de blocos e status. A verificação detalhada dos movimentos e do evento TradeSettled é feita no aceite histórico. | Valores exatos e 664.095 gas no aceite. O vínculo histórico entre ações e saldos pertence à evidência do lote. [Sequência e taxas](s02-gas.md#e11--aceite-g2-do-lote-0712) · [Aceite 0712](preview-07-12.md#g2--mercado) |

O SQLite mede o trecho síncrono de aceitar ou rejeitar, da abertura ao commit ou rollback. No sucesso, a medida inclui a assinatura do registro. A inicialização, a verificação posterior da assinatura e o setup de participantes ficam fora do cronômetro. A referência usa jurisdição e época controladas, destinatários distintos por ativo e pressupõe habilitação e carência resolvidas para esse recorte. Os testes dos contratos exercitam as suas próprias verificações de regra, allowances e estados. São invariantes selecionados, exercitados em recortes distintos. O percurso público de ponta a ponta tem cinco transações históricas, incluídas as autorizações. [Resultados da rodada local](institutional-results.json) · [Código do benchmark](../../scripts/benchmark-institutional.ts) · [Atomicidade SQLite](https://www.sqlite.org/atomiccommit.html) · [WAL e sincronização](https://www.sqlite.org/wal.html)

As latências p50 e p95 são da referência local, com um escritor e disco da estação. Gas e taxas são observações de um recibo público. A comparação de desfechos é controlada. Tempo até finalidade, TPS comparável, disponibilidade sob partição e economia operacional anual exigem medição em piloto. O experimento usa zero intervenções humanas dentro do trecho instrumentado. KYC, criação de propostas, aprovações, gestão de chaves e exceções operacionais ficam fora dessa contagem.

Na rodada registrada, **800 de 800 tentativas medidas** produziram os desfechos esperados no SQLite e **cinco de cinco testes** passaram no Foundry. O aceite SQLite mediu **4,399 ms p50** e **7,422 ms p95**. Em repetições anteriores com a mesma fixture, os pares p50/p95 foram **4,121/5,517 ms** e **101,247/486,819 ms**. Os desfechos coincidiram, e os tempos variaram na estação Windows. [Resultado em JSON](institutional-results.json)

Na leitura separada da Sepolia em 04/12/2026, o RPC público thirdweb concordou com os hashes de bloco, destinos, status e gas dos cinco recibos arquivados. O lote totalizou **4.792.274 gas**. O aceite histórico teve **664.095 gas** a **10.000.008 wei/gas**, com taxa de **6.640.955.312.760 wei**. [Sequência, hashes e taxas](s02-gas.md#e11--aceite-g2-do-lote-0712)

## Onde a arquitetura faz diferença

| Modelo | Controle e prova | Quando faz sentido |
| --- | --- | --- |
| Backend com motor de regras e banco ACID | Um operador autoriza a escrita e publica o registro. Um auditor com o registro e a chave pública pode verificar a assinatura sem consultar o operador. Completação da trilha e detecção de versões conflitantes dependem de uma fonte compartilhada ou de controles adicionais. | Uma autoridade é aceita por todas as partes. Privacidade, latência local e custo operacional dominam. |
| Motor off-chain com ancoragem posterior | Uma âncora permite conferir integridade dos bytes publicados. A política que permitiu a escrita continua na fronteira off-chain e a disponibilidade do conteúdo depende da distribuição. | Há necessidade de compromisso compartilhado sobre documentos, mantendo o processamento e o estado sob um operador. |
| LapLlace híbrido | Solidity aplica regras no ativo inclusive em chamadas diretas. O aceite revalida e liquida atomicamente, e participantes podem obter os eventos por um RPC ou explorador separado do operador. SQLite coordena sessão, idempotência e reconciliação. | Participantes precisam verificar condições e liquidação de um estado comum, com custos e latência da rede aceitos. |

As duas implementações locais preservam atomicidade no escopo testado. O diferencial do LapLlace está no local em que a regra é imposta e em quem pode obter a prova de execução. A integridade da leitura ainda depende de validação de bloco, disponibilidade e política de finalidade. A governança do registry, a custódia dos signers, o acesso à aplicação e a privacidade dos metadados continuam exigindo controles operacionais. [Regras e contratos](../interfaces-v1.md) · [Reversão EVM](https://eips.ethereum.org/EIPS/eip-140) · [Recibos via JSON-RPC](https://ethereum.org/en/developers/docs/apis/json-rpc/#eth_gettransactionreceipt)

O ganho econômico a investigar é reduzir o esforço para explicar exclusões e reconciliar registros entre participantes. Um piloto pode medir minutos por caso, quantidade de sistemas consultados, quantidade de exceções que exigem verificação humana e tempo para localizar evidência. O efeito financeiro depende do volume e dos custos medidos. O experimento aqui confirma a forma do recibo e o comportamento de falha, sem projetar economia comercial.

## Como iniciar um ensaio institucional

### 1. Sandbox em leitura

Consuma a consulta pública com dados fictícios. A API devolve denominação, posição de leitura, política e veredito. A integração deve explicitar frescor e diferenciar bloqueio de indisponibilidade. O exemplo verifica a forma da resposta, e o consumidor decide sua tolerância à idade do bloco.

```sh
node examples/institutional/consult-transfer.mjs EURf blocked-jurisdiction
```

Aceite proposto com os vetores permitido, bloqueado, saldo insuficiente e indisponível. Verifique que o motivo e o bloco aparecem no processo consumidor e que a indisponibilidade interrompe a triagem. A configuração de CAs da organização pode exigir iniciar o Node com `--use-system-ca`. [Cliente executável](../../examples/institutional/consult-transfer.mjs) · [Contrato da consulta pública](../interfaces-v1.md#consulta-pública-e-regras-de-transferência)

### 2. Piloto supervisionado

Escolha duas equipes de teste e um livro sintético. Conecte leitura de elegibilidade, recibo e política ao processo de conciliação. A execução seria operada em escopo separado e previamente autorizado. Registre uma base de casos reavaliados por duas pessoas, defina limiares de frescor e latência antes da medição e simule perda de RPC, rejeição e reinício. O aceite requer decisões coerentes nos casos rotulados, recuperação sem duplicar movimentos e evidências localizáveis pelos dois participantes. Defina limites e permissões antes de qualquer configuração operacional.

### 3. Precondições para produção

Antes de operar valores reais, valide governança dos registries e credenciais com custódia e segregação, auditoria de contratos e serviço, backup e restauração, resiliência dos RPCs, observabilidade, gestão de privilégios, minimização de dados, resposta a incidentes e desligamento. A instituição deve classificar a atividade e a incidência regulatória com as áreas responsáveis. Nenhum vínculo com sistemas internos da Glina foi assumido nesta proposta. [Resolução CMN 4.893 e atualizações](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=4893&tipo=Resolu%C3%A7%C3%A3o+CMN) · [Guia de continuidade LapLlace](../operations/GUIA-DE-CONTINUIDADE.md)

## Validação com pessoas

Convide profissionais de operação, engenharia e auditoria que não participaram do desenvolvimento. Sem instrução além da página inicial, peça que expliquem o bloqueio, encontrem a parcela do vendedor, identifiquem o ambiente da candidata e comparem quem atesta cada trilha. Registre conclusões corretas, pontos de abandono, passos e tempos observados. Use o mesmo roteiro e orçamento de tempo em todas as sessões. Recolha as respostas antes de apresentar a comparação do projeto. Essa coleta está proposta para o piloto.

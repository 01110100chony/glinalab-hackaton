# LapLlace · Entrega do Desafio 09

## Campos da plataforma

**Nome do projeto**  
LapLlace

**Resumo**  
O LapLlace é um mercado permissionado para EURf e USDf fictícios. Ele antecipa as quatro regras de transferência no navegador, explica bloqueios em português e compõe o preço de uma negociação antes da confirmação. Oferta, proposta e aceite ficam verificáveis, e o contrato liquida a troca e as taxas na mesma transação. A bancada de políticas combina simulação determinística com um Copiloto consultivo e revisão humana.

**Link da demonstração**  
https://glinalab-hackaton-production.up.railway.app/

**Link do código-fonte**  
https://github.com/01110100chony/glinalab-hackaton

**Link público do pitch**  
Preencher com a URL pública ou não listada da gravação da equipe. Duração alvo de 175 segundos. [Roteiro e storyboard](#roteiro-e-storyboard)

**Detalhes do projeto**  
Abra a demo em navegador anônimo e entre na aplicação pela landing. Em **Transferir**, consulte as regras para um destinatário permitido e compare com os casos de carteira não aprovada, jurisdição e concentração. A consulta é pública. Em **Mercado**, veja a referência de liquidação e confira os cinco recibos do ensaio completo pela interface hospedada. Use **Políticas** para analisar uma intenção em português e revisar a candidata, e **Economia** para comparar deságio, spread e resgate. A comparação de políticas via Lens e a guarda de emissão do **Lastro** têm cenários demonstráveis rotulados. A demonstração usa endereços de teste e ativos fictícios, sem valor financeiro e sem dados pessoais. [Aceite do lote 0712](../evidence/preview-07-12.md#aceite-final-do-lote-0712)

O frontend usa Next.js e TypeScript. O backend usa SQLite para reservas, idempotência e reconciliação. Contratos Solidity em Sepolia usam o mesmo avaliador para consultas e transferências, com viem no acesso à rede. A suite Foundry verifica regras, caminhos ERC-20, liquidação, fuzz e invariantes. Playwright e os gates do release verificam interface e artefato. As provas do piloto Sepolia, dos ensaios Anvil e da inferência real estão identificadas separadamente. Consulte os resultados hospedados antes de usar a janela transacional. [Arquitetura](../../LapLlace_Execucao_v2/04_ARQUITETURA_E_ESPECIFICACAO.md) · [Reprodução](../../README.md#bootstrap-local) · [Matriz D09](../evidence/d09-delivery-evidence.md) · [Estado do Railway](../evidence/preview-07-12.md) · [Licenças de terceiros](../dependencies.md)

**Declaração de uso de inteligência artificial**  
Codex e Antigravity auxiliaram na implementação, nos testes e na documentação. O Copiloto da aplicação usa GPT-6 Luna para extrair parâmetros de uma intenção de política em português e Microsoft Decision 1.1 para triagem semântica. A aplicação preserva a proveniência e apresenta o resultado para revisão humana. Aprovação e liquidação são determinadas pelos contratos. A IA não assina transações, concede permissão nem ativa regras.

## Guia rápido de avaliação

1. Em **Transferir**, experimente as consultas permitida e bloqueada. Abra o detalhe técnico para conferir as quatro regras e a proveniência. A tentativa de transferência pela interface segue em reconciliação.
2. Em **Mercado**, consulte as três parcelas e os recibos em Sepolia. Para negociar, escolha vendedor em uma janela e comprador em outro contexto de navegador. [Recibos da rodada 0712](../evidence/s02-gas.md#e11--aceite-g2-do-lote-0712)
3. Em **Políticas**, use **Manual** para editar as regras ou **Inteligente** para descrever a mudança, analisar a intenção e revisar a candidata em português. O Copiloto usa a conta da equipe e funciona sem login ou reserva transacional.
4. Confira o estado atual das funções hospedadas e as evidências locais de comparação, rollback e lastro antes de apresentar o pitch. [Evidências da prévia](../evidence/preview-07-12.md) · [Matriz D09](../evidence/d09-delivery-evidence.md)

A entrada pública se dá pelo botão de cada papel, sem código, conta ou instalação. A reserva é feita ao iniciar uma sessão transacional. Consultas, evidências e cenários de simulação não usam vaga. Para usar as vagas reservadas, abra **Acesso reservado da banca** em **Transferir** ou **Mercado** e informe o código recebido em privado da equipe. No mercado, use o mesmo código em dois contextos, um por papel.

## Roteiro e storyboard

| Tempo | Tela | Narração e ação |
| --- | --- | --- |
| 0:00–0:20 | Landing | “Uma carteira pode ter saldo suficiente e ainda assim estar impedida de transferir. No LapLlace, quem negocia entende o motivo antes de assinar.” Entre na aplicação. |
| 0:20–0:48 | Transferir | Consulte EURf para um destinatário permitido e para uma jurisdição bloqueada. Mostre a regra, a ação corretiva e o bloco da leitura. Explique que a negativa preventiva é uma consulta. |
| 0:48–1:19 | Mercado e Economia | Mostre deságio, spread, penalidade e líquido. Abra o recibo 0712 do aceite pelo navegador. Aponte a troca de 30 EURf por 32,34 USDf, com 31,6932 USDf ao vendedor e 0,6468 USDf à tesouraria. |
| 1:19–1:52 | Políticas | Peça ao Copiloto uma candidata de 10% de concentração. Mostre a proveniência, a revisão humana e o comparativo no cenário local rotulado. Aponte a inelegibilidade e o reconsentimento no caso de referência. |
| 1:52–2:19 | Lastro e Economia | Abra a simulação de cobertura insuficiente e mostre a prova do revert do piloto em Anvil. Compare a negociação com entrada primária e resgate. |
| 2:19–2:55 | Evidências | Abra a central e siga um link do explorer. Distinga o confirmado em Sepolia, o demonstrado em Anvil e a inferência consultiva. Feche com a URL da demo e o repositório. |

## Checklist da equipe

- Gravar o pitch no roteiro acima e confirmar até 175 segundos.
- Publicar o vídeo e conferir acesso sem autenticação em janela anônima.
- Entregar o código da reserva em canal privado da avaliação, caso a banca queira usar capacidade exclusiva.
- Colar os sete campos em **Meu projeto**, abrir demo, fonte e pitch em janela anônima e confirmar o selo **Projeto enviado**.

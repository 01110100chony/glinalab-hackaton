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
Abra a demo em navegador anônimo e entre na aplicação pela landing. Em **Transferir**, consulte as regras para um destinatário permitido e compare com os casos de carteira não aprovada, jurisdição e concentração. A leitura pública funciona sem reserva. Em **Mercado**, veja a liquidação histórica do piloto e confira os recibos Sepolia. As sessões de vendedor e comprador têm livro e operações próprios. Use **Políticas** para editar uma candidata e **Economia** para comparar deságio, spread e resgate. O **Lastro** mostra o piloto de atestação. A demonstração usa endereços de teste e ativos fictícios, sem valor financeiro e sem dados pessoais.

O frontend usa Next.js e TypeScript. O backend usa SQLite para reservas, idempotência e reconciliação. Contratos Solidity em Sepolia usam o mesmo avaliador para consultas e transferências, com viem no acesso à rede. A suite Foundry verifica regras, caminhos ERC-20, liquidação, fuzz e invariantes. Playwright e os gates do release verificam interface e artefato. As provas do piloto Sepolia, dos ensaios Anvil e da inferência real estão identificadas separadamente. Consulte os resultados hospedados antes de usar a janela transacional. [Arquitetura](../../LapLlace_Execucao_v2/04_ARQUITETURA_E_ESPECIFICACAO.md) · [Reprodução](../../README.md#bootstrap-local) · [Matriz D09](../evidence/d09-delivery-evidence.md) · [Estado do Railway](../evidence/preview-07-12.md) · [Licenças de terceiros](../dependencies.md)

**Declaração de uso de inteligência artificial**  
Codex e Antigravity auxiliaram na implementação, nos testes e na documentação. O Copiloto da aplicação usa GPT-6 Luna para extrair parâmetros de uma intenção de política em português e Microsoft Decision 1.1 para triagem semântica. A aplicação preserva a proveniência e apresenta o resultado para revisão humana. Aprovação e liquidação são determinadas pelos contratos. A IA não assina transações, concede permissão nem ativa regras.

## Guia rápido de avaliação

1. Em **Transferir**, experimente as consultas livre e bloqueada. Abra o detalhe técnico para conferir as quatro regras e a proveniência.
2. Em **Mercado**, consulte as três parcelas e os cinco recibos históricos em Sepolia. Para ensaiar oferta e proposta, use contextos distintos para vendedor e comprador.
3. Em **Políticas**, use **Manual** para editar as regras. Com a credencial de avaliador e uma sessão G2, use **Inteligente** para descrever a mudança, analisar a intenção e revisar a candidata em português.
4. Confira o estado atual das funções hospedadas e as evidências locais de comparação, rollback e lastro antes de apresentar o pitch. [Evidências da prévia](../evidence/preview-07-12.md) · [Matriz D09](../evidence/d09-delivery-evidence.md)

Para usar as vagas da banca, abra **Acesso reservado da banca** em **Transferir** ou **Mercado**, digite o código fornecido pela equipe e inicie a sessão. No mercado, cada navegador entra com um papel. Use o código de avaliador do Copiloto somente no campo do modo **Inteligente**.

## Roteiro e storyboard

| Tempo | Tela | Narração e ação |
| --- | --- | --- |
| 0:00–0:20 | Landing | “Uma carteira pode ter saldo suficiente e ainda assim estar impedida de transferir. No LapLlace, quem negocia entende o motivo antes de assinar.” Entre na aplicação. |
| 0:20–0:48 | Transferir | Consulte EURf para um destinatário permitido e para uma jurisdição bloqueada. Mostre a regra, a ação corretiva e o bloco da leitura. Explique que a negativa preventiva é uma consulta. |
| 0:48–1:19 | Mercado e Economia | Abra uma oferta e a composição do preço. Mostre deságio, spread, penalidade e líquido. Na evidência Sepolia do piloto, abra o recibo de liquidação e identifique as pernas da transação. |
| 1:19–1:52 | Políticas | Compare a política vigente com uma candidata de 10% de concentração. Mostre a origem do rascunho e a confirmação humana. Identifique a diferença entre inelegibilidade e a necessidade de reconsentimento no caso de referência. |
| 1:52–2:19 | Lastro e Economia | Mostre a atestação, o prazo de validade e a recusa de emissão sem cobertura no piloto. Compare uma negociação com entrada primária e resgate. |
| 2:19–2:55 | Evidências | Abra a central e siga um link do explorer. Distinga o confirmado em Sepolia, o demonstrado em Anvil e a inferência consultiva. Feche com a URL da demo e o repositório. |

## Checklist da equipe

- Gravar o pitch no roteiro acima e confirmar até 175 segundos.
- Publicar o vídeo e conferir acesso sem autenticação em janela anônima.
- Colar os sete campos em **Meu projeto**, abrir demo, fonte e pitch em janela anônima e confirmar o selo **Projeto enviado**.

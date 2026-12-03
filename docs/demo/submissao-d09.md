# LapLlace · Storyboard e submissão ao Hacklab Glina

**Desafio 09.** A submissão fecha em **04/12/2026 às 23h59 BRT**. A avaliação ocorre de 05 a 07/12. Abra **Times → Meu projeto**. O edital lista sete campos e exige o selo **Projeto enviado** no fechamento. [Portal de times](https://hacklabglina.com/times) · [Edital, itens 9.2, 9.2-A, 9.3 e Anexo II](../../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026.pdf)

## Campos da plataforma

Copie o texto de cada campo. O link público dos slides já preenche o campo do pitch.

### 1. Nome do projeto

LapLlace

### 2. Resumo do projeto

O LapLlace ajuda participantes e operadores de um mercado permissionado a entender por que uma transferência pode ser negada e a conferir o que uma negociação executou. Com EURf e USDf fictícios na Sepolia, a interface explica quatro regras antes do envio e o Compliance Passport liga os valores liquidados ao recibo. O Copiloto ajuda a preparar mudanças de política para revisão, com fontes, parâmetros e registro XML verificável.

### 3. Link público do vídeo pitch

Use este link público, aceito pelos itens 9.2(iii) e 9.2-A(b) do edital.

```text
https://github.com/01110100chony/glinalab-hackaton/blob/main/docs/demo/slides-d09.pdf
```

Se a gravação ficar pronta a tempo, a equipe pode substituir o link pelo vídeo de até **2 min 55 s**, público ou não listado e acessível sem login. [Slides públicos](slides-d09.pdf) · [Storyboard](#roteiro-e-storyboard)

### 4. Link do código-fonte

```text
https://github.com/01110100chony/glinalab-hackaton
```

### 5. Link da demo

```text
https://glinalab-hackaton-production.up.railway.app/
```

### 6. Detalhes do projeto

O LapLlace implementa o Desafio 09 com um mercado permissionado de moedas fictícias. As quatro regras vêm de um avaliador Solidity compartilhado pela consulta e pelos caminhos de transferência ERC-20. O preflight mostra o motivo do bloqueio e a ação corretiva. A elegibilidade on-chain usa endereços de teste e parâmetros de grupos sintéticos. Os ativos não têm valor financeiro. A demonstração não pede dados pessoais.

Para testar, abra a demo em aba anônima. A apresentação leva a Início, onde é possível perguntar sobre o projeto, abrir as fontes ou propor uma regra. Em Transferir, consulte os casos permitido e bloqueado. Em Mercado, confira o histórico, as parcelas e os recibos. Para negociar com uma vaga pública, entre como vendedor e comprador em dois contextos isolados de navegador, mantendo o código de acesso vazio. A navegação, a consulta de transferência, as evidências e os cenários locais dispensam cadastro, instalação, login e reserva.

A rodada G2 0712 confirmou cinco recibos em dois contextos da interface pública. O aceite entregou 30 EURf ao comprador, 31,6932 USDf ao vendedor e 0,6468 USDf à tesouraria. O comprador pagou 32,34 USDf. No G1, uma sessão pública confirmou 30 EURf no bloco 12.259.730. A prova combina diário da aplicação, recibo e deltas de saldo. A tentativa G1 original segue em reconciliação em uma instância distinta. O bloqueio preventivo é uma consulta Sepolia. A negativa controlada tem prova de simulação e aguarda autorização. Rollback, reconsentimento e lastro têm prova local. A comparação de políticas usa o cenário rotulado enquanto o vínculo do MarketLens estiver indisponível.

O frontend usa Next.js e React, com TypeScript. O backend usa SQLite para sessões, idempotência e reconciliação. Viem acessa os contratos Solidity na Sepolia. Encontram-se no repositório testes Foundry para regras, fuzz, invariantes, atomicidade e gás, testes Playwright de API, navegação e acessibilidade, e o gate Linux Q10 de empacotamento e licenças. O deploy bilíngue confirmou geração de resposta com fonte e análise de política em inglês, além da jornada em português documentada. A capacidade de operações fica sujeita às vagas e à janela da avaliação. Q21 e o holdout externo estão sem coleta registrada.

Cada resposta final do consultor, candidata, revisão e comparação tem um instantâneo verificável. A demo permite importar a solicitação de exemplo, revisar a candidata e abrir o XML exportado. O digest comprova integridade do conteúdo. O formato consultivo não autentica autoria nem publica políticas. Componentes de terceiros incluem Next.js, React, viem, OpenZeppelin Contracts e Ajv (MIT), TypeScript, Playwright e `canonicalize` (Apache-2.0) e `saxes` (ISC). O inventário do lockfile e os avisos Q10 detalham a distribuição.

Cole as referências abaixo junto com os detalhes.

```text
Guia técnico — https://github.com/01110100chony/glinalab-hackaton/blob/main/docs/operations/GUIA-DE-CONTINUIDADE.md
Matriz D09 — https://github.com/01110100chony/glinalab-hackaton/blob/main/docs/evidence/d09-delivery-evidence.md
Recibos e gás — https://github.com/01110100chony/glinalab-hackaton/blob/main/docs/evidence/s02-gas.md
Transferência G1 — https://sepolia.etherscan.io/tx/0xae36dd0c56fa02af17ae2c0c2ea435b6e334bf2679fed52a7e3b323b56ba0c0d
Aceite G2 — https://sepolia.etherscan.io/tx/0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd
Licenças — https://github.com/01110100chony/glinalab-hackaton/blob/main/docs/dependencies.md
XML e verificador — https://github.com/01110100chony/glinalab-hackaton/tree/main/docs/operations/consultant-xml
```

### 7. Declaração de uso de inteligência artificial

Usamos Codex e Antigravity como apoio à implementação, aos testes e à documentação. Na aplicação, GPT-6 Luna responde sobre o projeto com trechos versionados e extrai parâmetros de intenções regulatórias. Microsoft Decision 1.1 ajuda a avaliar a correspondência entre a intenção e a candidata. A interface indica a proveniência e solicita revisão humana. A validação de regras, a autorização e a liquidação são determinísticas. A IA opera de forma consultiva, sem poder de assinatura, concessão de elegibilidade ou ativação de políticas.

## Guia rápido de avaliação

**Percurso sem vaga.** Em Transferir, consulte a rota bloqueada e leia o motivo. Abra o comprovante G1, passe à liquidação G2 e selecione o pagamento ao vendedor para chegar ao evento. Em Política, abra o estudo de mudança e use o registro XML para verificar a integridade. Para testar quando o consultor estiver indisponível, importe o XML do ensaio. [Transferir](https://glinalab-hackaton-production.up.railway.app/?view=transfer) · [G1](https://glinalab-hackaton-production.up.railway.app/?view=passport&operation=g1-0712) · [G2](https://glinalab-hackaton-production.up.railway.app/?view=passport&operation=g2-0712) · [XML do ensaio](../evidence/consultant-xml-comparison.xml)

O Railway serve o release `33b7c5c` com o Passport. As capturas de inferência real e de revisão em XML são do corte histórico `0510e6f`. A comparação de impacto e o piloto de lastro têm prova local. A negativa é preventiva, por consulta e simulação. [Identidade do release e provas](../evidence/d09-closeout.md)

1. **Início.** Na [demo](https://glinalab-hackaton-production.up.railway.app/), selecione **Explorar demonstração**. Envie “Quais são as quatro regras de transferência?” e abra a fonte. O botão **English / PT-BR** ao lado de Aparência muda a interface e as próximas respostas do assistente.
2. **Transferir.** Compare a consulta para o destinatário permitido com a consulta para a jurisdição bloqueada. Leia a regra e a ação sugerida. Abra o recibo G1 de 30 EURf e confira os saldos no fechamento. As consultas são públicas e dispensam vaga. [Transferir](https://glinalab-hackaton-production.up.railway.app/?view=transfer) · [Recibo G1](https://sepolia.etherscan.io/tx/0xae36dd0c56fa02af17ae2c0c2ea435b6e334bf2679fed52a7e3b323b56ba0c0d) · [Deltas e estado](../evidence/d09-closeout.md#g1--confirmação-e-reconciliação)
3. **Mercado.** Abra o visualizador histórico e confira as três pernas. Para uma nova negociação, abra dois contextos isolados, por exemplo Chrome e Firefox. Entre em vendedor e comprador quase ao mesmo tempo. No perfil 0712, a interface apresenta a oferta de 30 EURf, a cotação de 1,078000 USDf/EURf e os approvals exatos de 30 EURf e 32,34 USDf. O vendedor confirma o aceite após os approvals. [Mercado](https://glinalab-hackaton-production.up.railway.app/mercado) · [Recibos da rodada 0712](../evidence/s02-gas.md#e11--aceite-g2-do-lote-0712)
4. **Políticas e XML.** Em Início, envie “Reduza a concentração de EURf para 10%”. Ou selecione **Importar XML → Carregar exemplo → Interpretar e propor regra**. Revise a candidata e abra o mesmo estudo em Políticas. Use **Simulação local** para o cenário rotulado. Em **Ver registro auditável**, confira a revisão e exporte o XML. Reabra em **Importar XML** para verificar o digest. [Políticas](https://glinalab-hackaton-production.up.railway.app/?view=policies) · [Formato XML](../operations/consultant-xml/README.md)
5. **Economia, Lastro e Evidências.** Compare a margem do vendedor com o resgate, abra a simulação de cobertura insuficiente e confira o recibo Sepolia da rodada. [Economia](https://glinalab-hackaton-production.up.railway.app/?view=economics) · [Lastro](https://glinalab-hackaton-production.up.railway.app/?view=reserve) · [Evidências](https://glinalab-hackaton-production.up.railway.app/?view=evidence)

### Acesso reservado da banca

A entrada pública se dá pelos botões públicos com o campo de acesso vazio. Para usar capacidade reservada, expanda **Acesso reservado da banca** em Transferir ou Mercado e informe o código fornecido pela equipe. Use o mesmo código nos dois contextos de um par reservado G2. A janela vai até 07/12/2026 às 23h59 BRT, com sessões de até 20 minutos e vagas finitas. Confira a capacidade com a equipe, que fornece o código no canal reservado da banca. O percurso de consulta e recibos continua acessível durante o esgotamento de vagas. [Capacidade e fechamento histórico](../evidence/d09-closeout.md#capacidade-e-pilotos)

## Roteiro e storyboard

Grave em português. Use a apresentação como abertura e recortes de tela para mostrar as evidências dentro do tempo. Se o tempo de resposta variar, capture as cenas antes de montar o vídeo e preserve o rótulo de cada ambiente.

| Tempo | O que mostrar | Narração sugerida |
| --- | --- | --- |
| **0:00–0:20** | Landing, nome LapLlace e entrada em Início. | “Uma carteira pode ter saldo e ainda estar impedida de transferir. Se as regras ficam em planilhas e o erro aparece como código, quem negocia não sabe o que corrigir. O LapLlace põe as regras no ativo e mostra o motivo antes da confirmação.” |
| **0:20–0:50** | **Transferir**. Mostre a consulta bloqueada por jurisdição, depois abra o recibo G1 de 30 EURf. | “O ativo verifica carteira habilitada, carência, concentração por grupo e jurisdição. A consulta mostra o motivo de uma negativa. O diário também registrou uma transferência pública de trinta EURf. Seu recibo confirma a entrega na Sepolia.” |
| **0:50–1:29** | **Mercado** e prova E11. Mostre oferta/proposta e as duas autorizações. Abra o recibo 0712 do aceite. Destaque as três pernas. | “No mercado permissionado, um cliente oferece 30 EURf e outro propõe pagar 32,34 USDf. O vendedor recebe 31,6932. A tesouraria recebe 0,6468, de spread e penalidade. As três transferências aparecem no mesmo recibo da Sepolia. O aceite passa pelas regras de novo. Se uma perna falhar, a troca inteira reverte, como no teste Anvil.” |
| **1:29–2:10** | **Início**. Abra uma fonte. Carregue o exemplo XML de 10% e mostre a candidata. Confirme a revisão e abra **Ver registro auditável**. Mostre a exportação e a verificação. | “O avaliador consegue perguntar como a regra funciona e abrir a fonte. Aqui a solicitação reduz o teto de EURf a 10%. O Copiloto traduz o pedido em um parâmetro. A proposta tem fonte, parâmetros, revisão e registro verificável. O mesmo estudo segue para Políticas. Esta comparação é uma simulação local. Uma publicação exigiria autorização separada.” |
| **2:10–2:26** | **Economia**. Troque antes/depois da maturidade. **Lastro**. Selecione queda de cobertura e indique o piloto local. | “A Economia compara venda e resgate. O piloto de lastro usa um ativo separado. Em Anvil, a cobertura insuficiente bloqueou nova emissão e preservou a quantidade emitida.” |
| **2:26–2:55** | **Evidências**. Mostre os recibos no explorador e o endereço da demo. Finalize com LapLlace e D09. | “A banca pode consultar as regras, verificar os recibos de transferência e liquidação, e repetir a jornada de revisão em português ou inglês. O LapLlace torna cada decisão explicável para quem negocia. A demo e o código estão abertos.” |

### Capturas e links para deixar prontos

- Grave o comparativo permitido e bloqueado por consulta. Mantenha rede, ativo, valor e mensagem de regra legíveis. [Transferir](https://glinalab-hackaton-production.up.railway.app/?view=transfer) · [Captura permitida](screenshots/release-g1-consulta-permitida-1440.png) · [Captura bloqueada](screenshots/release-g1-consulta-bloqueada-1440.png)
- Use o aceite **0712** na cena dos recibos da rodada hospedada. O cartão de referência de Mercado também tem recibos de um piloto anterior. Use o link do E11 para a rodada correta. [Recibo 0712](https://sepolia.etherscan.io/tx/0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd)
- Mostre **Candidata**, **Revisada** e **Simulação local** nos respectivos estados. Use cerca de 12 segundos para **Ver registro auditável** e a reimportação do arquivo. Corte a espera e preserve os rótulos de origem. [Guia técnico](../operations/GUIA-DE-CONTINUIDADE.md) · [Capturas de referência](README.md#evidência-visual-docsdemoscreenshots)
- Use os recortes do release para gravar sem nova negociação, com [resposta em português](screenshots/xml-01-resposta-pt-1440.png), [candidata](screenshots/xml-02-proposta-pt-1440.png), [registro](screenshots/xml-03-comparacao-pt-1440.png) e [reimportação em inglês](screenshots/xml-04-reimportacao-en-390.png). [Prova hospedada](../evidence/consultant-xml-railway.md)
- A [apresentação de seis slides](slides-d09.pdf) pode servir como base visual para a gravação. O [roteiro temporizado em SRT](pitch-d09.srt) acompanha as cenas até 2:55. Ajuste os tempos do SRT ao áudio gravado. Para regenerar o PDF a partir das capturas, rode `python -B docs/demo/gerar-slides-d09.py` com PyMuPDF disponível no ambiente de edição.

## Checklist da equipe

- [ ] Confirmar a equipe e o Desafio 09 em **Times → Meu projeto**.
- [ ] Colar o link público dos slides no campo do pitch. Se a gravação ficar pronta, testar a URL pública do vídeo e usá-la no mesmo campo.
- [ ] Colar os sete campos. Conferir a declaração de IA, as licenças e a linguagem dos materiais.
- [ ] Abrir demo, código, vídeo ou slides e links das evidências em aba anônima. Conferir que consulta e navegação não exigem cadastro.
- [ ] Se houver canal privado destinado à banca, encaminhar o código de demonstração reservado à organização.
- [ ] Salvar e conferir o selo **Projeto enviado**. Meta interna de **04/12 às 18h BRT**. Prazo oficial em **04/12/2026 às 23h59 BRT**. Registrar o comprovante na conta da equipe.

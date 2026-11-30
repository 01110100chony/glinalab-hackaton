# 02 · Quanto vira em dólar?

Materiais de apoio: roteiros, testes e referências sugeridos. As entregas exigidas continuam na aba Enunciado. Ferramentas são opcionais; use dados sintéticos, respeite as licenças das fontes e registre as versões consultadas.

Fazer o caminho real → dólar → cota fechar matematicamente e ser entendido por quem nunca fez uma remessa.

## Por onde começar

- Desenhe primeiro o recibo: valor inicial, cada desconto, valor convertido, preço unitário, quantidade e eventual saldo residual. Dê nome e moeda a cada linha.

- Defina a ordem dos cálculos e a base de cada percentual. Spread sobre a cotação, tributo sobre o aporte e tarifa fixa em dólar são operações diferentes. Não some percentuais com bases distintas.

- Use os cenários A e B do enunciado como conferência inicial. Mantenha o aporte como único campo da simulação; a situação documental aparece em um checklist separado.

- Pesquise KYC para entender a finalidade dos documentos, mas adote um conjunto didático explicitamente definido pelo time. Uma pendência documental não deve aparecer como desconto financeiro nem como aprovação real de identidade.

## Dados e materiais para preparar

- Tabela de parâmetros: cenário, cotação BRL/USD, spread, tributo simulado, base do tributo, tarifa USD, preço da cota USD, precisão e regra de arredondamento. Publique a versão usada no recibo.

- Três documentos FICTÍCIOS: ficha cadastral com identificador TESTE-001, endereço inventado e declaração de origem dos recursos. Não gere CPF válido, imagem de documento real ou assinatura de terceiro.

- Casos de KYC: todos os documentos presentes; comprovante ausente; dados inconsistentes. O checklist registra recebido, pendente ou precisa de revisão, com uma orientação compreensível.

- Há um kit baixável com parâmetros dos dois cenários, resultados esperados e modelos textuais de KYC. Ele é um ponto de partida que o time pode adaptar e versionar.

## Dois cenários conferíveis, sem taxa real

A: R$ 10.200 − 1% simulado = R$ 10.098. Câmbio efetivo: 5,00 × 1,02 = 5,10 BRL/USD. Conversão: US$ 1.980; menos US$ 10 = US$ 1.970; a US$ 10/cota: 197 cotas. B: com cotação 5,50, câmbio efetivo 5,61 e resultado de 179 cotas. O 1% é uma hipótese didática, não a alíquota vigente de IOF.

## Como testar

- Confira A e B sem usar o código da solução como gabarito. Planilha ou conta manual devem reproduzir o resultado.

- Inclua aporte zero, negativo, texto inválido, valor insuficiente para a tarifa e valor que gere fração de cota. Explique bloqueio e arredondamento.

- Declare se aceita cotas fracionárias. Se aceitar só inteiras, arredonde a quantidade para baixo e mostre o saldo que não comprou cota; nunca o faça desaparecer.

- Peça a uma pessoa leiga que diga quanto pagou de custo e por que recebeu aquela quantidade. Registre a compreensão, não apenas se o botão funcionou.

## Referências comentadas

- [Banco Central · Valor Efetivo Total](https://www.bcb.gov.br/meubc/faqs/p/o-que-e-valor-efetivo-total-vet) — Português. Entenda como câmbio, tarifas e tributos compõem o custo da operação. Use para explicar o custo por moeda estrangeira; diferencie esse custo das taxas posteriores da estrutura.

- [FATF/GAFI · Identidade digital](https://www.fatf-gafi.org/content/dam/fatf/documents/recommendations/Guidance-on-Digital-Identity.pdf) — Inglês · PDF. Leia a introdução e a relação com diligência do cliente. É referência conceitual de identificação e verificação, não uma lista universal de documentos obrigatórios para o protótipo.

- [Python · Aritmética decimal](https://docs.python.org/3/library/decimal.html) — Inglês. Veja precisão e arredondamento em cálculos monetários. A linguagem é opcional: pode-se aplicar a mesma preocupação em outra biblioteca decimal ou planilha.

## Termos para aprofundar

- Banco Central VET custo efetivo câmbio

- aritmética decimal arredondamento financeiro

- KYC identificação verificação diligência


Pesquisa e revisão: 28/10/2026. Referências externas podem mudar.

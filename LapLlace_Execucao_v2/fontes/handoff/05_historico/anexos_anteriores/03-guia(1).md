# 03 · Extrato que qualquer um entende

Materiais de apoio: roteiros, testes e referências sugeridos. As entregas exigidas continuam na aba Enunciado. Ferramentas são opcionais; use dados sintéticos, respeite as licenças das fontes e registre as versões consultadas.

Contar a história de um extrato sem confundir crescimento do saldo, aportes e rentabilidade.

## Por onde começar

- Comece pelas perguntas do investidor: quanto tenho, quanto coloquei, quanto retirei, o que mudou e quanto custou. Organize a primeira tela em torno dessas respostas.

- Crie os 12 meses e três perfis do cenário do desafio. Inclua meses de alta, queda, aportes, resgates e custos. Defina datas, moedas e convenção para o momento de cada movimentação.

- Faça uma reconciliação antes do gráfico: saldo inicial + entradas − saídas + resultado líquido = saldo final. Identifique a origem de cada parcela e evite contar uma taxa duas vezes.

- Separe a variação do ativo da variação cambial com uma convenção explícita. Se apresentar rentabilidade com movimentações no período, documente o método; a diferença percentual entre saldos não é automaticamente retorno.

## Dados e materiais para preparar

- Monte movimentos.csv com id, perfil, data, tipo, quantidade, preço unitário, moeda, câmbio aplicado e tarifa. Acrescente posições de abertura/fechamento e um dicionário das colunas.

- Use perfis fictícios: quem aporta todo mês; quem só mantém a posição; quem faz resgate parcial. Construa o gabarito mensal em uma planilha independente.

- Para cada frase automática, registre os ids das linhas que a sustentam. Quando faltarem dados, mostre “não foi possível calcular” em vez de inventar um valor.

- No nível avançado, planeje uma matriz de acesso: investidor vê sua posição, assessor vê apenas clientes autorizados, gestor vê o conjunto permitido.

## Ativo e câmbio podem andar em sentidos opostos

Sem movimentações ou taxas: 100 cotas × US$ 10 × R$ 5 = R$ 5.000. No fim, 100 × US$ 10,50 × R$ 4,80 = R$ 5.040. Uma decomposição possível mede primeiro o ativo ao câmbio inicial (+R$ 250), depois o câmbio sobre a posição final em dólar (−R$ 210). Total: +R$ 40. Explicite essa ordem; outras convenções distribuem o efeito combinado de outro modo.

## Como testar

- A soma das contribuições fecha todos os meses para os três perfis, inclusive um mês sem movimentos?

- Um aporte grande com ativo em queda continua sendo mostrado como aporte, e não como ganho?

- É possível sair de uma frase do resumo e conferir suas linhas de origem? Teste uma linha ausente e uma duplicada.

- Disponibilize uma tabela equivalente ao gráfico, unidades claras e explicação de meses negativos. Teste a leitura em tela pequena.

## Referências comentadas

- [W3C WAI · Tabelas acessíveis](https://www.w3.org/WAI/tutorials/tables/) — Inglês. Use cabeçalhos e relações entre células para que leitores de tela consigam interpretar valores e períodos. Tabelas devem continuar compreensíveis fora do gráfico.

- [W3C WAI · Gráficos e imagens complexas](https://www.w3.org/WAI/tutorials/images/complex/) — Inglês. Veja como oferecer descrição curta e informação detalhada equivalente. Use para explicar tendências e dar acesso aos números sem depender de cores ou do desenho.

- [CVM · Risco e retorno](https://www.gov.br/investidor/pt-br/investir/antes-de-investir/entenda-as-caracteristicas-dos-investimentos/risco-e-a-relacao-risco-x-retorno) — Português. Leia a explicação sobre risco de mercado e oscilações. Use-a para revisar a precisão das analogias e evitar que uma experiência educativa prometa segurança ou retorno.

## Termos para aprofundar

- reconciliação de extrato contribuição cambial

- time weighted return money weighted return diferença

- gráficos financeiros acessíveis


Pesquisa e revisão: 28/10/2026. Referências externas podem mudar.

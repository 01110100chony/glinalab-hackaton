# Desafio 09 — enunciado detalhado copiado da plataforma

Fonte: `Texto colado(1).txt`, seção 9. Extração textual, não um novo documento oficial. Em caso de conflito, prevalece o edital (item 19.7).

9:Como poderíamos…
Como poderíamos colocar as regras de transferência no próprio contrato, explicar em português por que uma operação não passou, e permitir que clientes verificados troquem ativos entre si em um mercado secundário que continua dentro das regras?

O problema
Ativos regulados não podem circular livremente. Regras como investidor habilitado, período de carência, limite de concentração por pessoa e jurisdição precisam ser aplicadas sempre do mesmo jeito, em toda transferência, sem depender de alguém conferir uma planilha. Hoje essas regras vivem em documentos e são conferidas manualmente, e quando o sistema bloqueia uma operação o investidor recebe apenas um código de erro, sem explicação.

O passo seguinte é a transferência direta entre dois clientes e a troca de tokens em um mercado secundário. Um mercado totalmente livre acabaria com o papel da estrutura, mas um mercado fechado a carteiras que passaram pelo cadastro continua dentro das regras: um contrato mantém a lista de endereços aprovados e só eles negociam entre si. Para não misturar com o produto de investimento, o cenário do mercado secundário aqui é câmbio: moedas tokenizadas fictícias (euro, libra, dólar). Alguém oferece 30 euros em tokens, outra pessoa dá um preço abaixo da cotação de tela, o vendedor aceita ou não. Há spread, há penalidade para quem sai antes do prazo e há a pergunta que a estrutura não responde sozinha: o que torna esse mercado atraente sem esvaziar a entrada de novos clientes?

Um simples `require` no contrato não basta se o sistema puder ser contornado por outro caminho, se as regras não puderem ser atualizadas com segurança ou se ninguém conseguir provar, com testes, que as operações proibidas realmente não passam. Colocar as regras na lógica do próprio ativo é só metade do trabalho. A outra metade é torná-las verificáveis e compreensíveis.

Sua missão
Construir ou adaptar um contrato em rede de teste para aplicar pelo menos quatro regras de transferência, explicar ao usuário em português por que uma operação foi bloqueada e o que ele pode fazer, e permitir transferências diretas entre carteiras aprovadas.

Depois, monte o mercado secundário de moedas tokenizadas: um cliente publica uma oferta de venda, outro faz uma proposta de compra, e o contrato só fecha a troca se as duas carteiras estiverem na lista de aprovados e se as regras permitirem. Proponha a regra econômica: como a cotação de tela, o spread da estrutura e a penalidade de saída antecipada aparecem no preço, e por que alguém prefere vender ali a resgatar. Prove, com testes automatizados, que cada regra bloqueia o que deve bloquear e permite o que deve permitir. Nenhum dado pessoal pode ir para a blockchain: uma carteira aprovada é um endereço com um sim ou um não.

O que é esperado na solução
Pelo menos quatro regras de transferência implementadas, por exemplo: carteira aprovada, carência, limite de concentração e jurisdição.
Transferência direta entre dois clientes verificados, e bloqueio quando um dos dois não está na lista.
Mercado secundário fictício de moedas tokenizadas: oferta de venda, proposta de compra, aceite e liquidação só entre carteiras aprovadas, com histórico das ofertas.
Uma regra de preço explicada: cotação de tela, spread da estrutura e penalidade de saída antecipada, com a conta aberta em um exemplo numérico.
Operações aprovadas e bloqueadas demonstráveis, visíveis no explorador da rede de teste.
Mensagens de erro legíveis na interface, com o motivo do bloqueio e a ação sugerida ("faltam 12 dias de carência").
Testes unitários para cada regra e testes baseados em propriedades ou fuzzing no nível avançado, com invariantes documentadas: o que nunca pode acontecer, e o teste que prova isso.
Nenhum dado pessoal sensível gravado on-chain; explicação de como a aprovação da carteira é registrada sem expor a pessoa.
No nível difícil: prova de lastro com atestações on-chain e pausa automática de emissões quando tokens e custódia divergem.
Níveis de solução
Fácil, explorar
Modelagem das regras, dos estados e dos casos de teste (quais transferências e trocas passam, quais não, e por quê), mais uma proposta escrita de como o mercado secundário de câmbio funcionaria: quem oferece, quem compra, como o preço se forma e onde a estrutura ganha.
Médio, construir
Contrato em rede de teste com pelo menos 4 regras, lista de carteiras aprovadas, transferência direta entre clientes, mercado secundário simples de moedas tokenizadas (oferta, proposta, aceite), transações aprovadas e bloqueadas visíveis no explorador, interface que explica o bloqueio em português e testes unitários de cada regra.
Difícil, ir além
Regras configuráveis por um gestor sem programar, fuzzing e invariantes de segurança documentadas, papéis e atualização segura das regras, análise de gás, regra econômica do mercado secundário testada em simulação (spread, penalidade, deságio de um câmbio futuro) com o argumento de por que ela não esvazia a entrada de novos clientes, e prova de lastro: um serviço que compara a quantidade de tokens emitidos com a posição de um custodiante simulado, publica atestações on-chain e pausa novas emissões quando a cobertura cai abaixo do limite.

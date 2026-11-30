# 05 · O que é a minha cota, afinal?

Materiais de apoio: roteiros, testes e referências sugeridos. As entregas exigidas continuam na aba Enunciado. Ferramentas são opcionais; use dados sintéticos, respeite as licenças das fontes e registre as versões consultadas.

Ligar uma explicação simples da cota à evidência verificável de cada movimentação em rede de teste.

## Por onde começar

- Desenhe a separação entre cota, token, carteira e documento que descreve direitos. Na tela, explique o que o registro comprova e quais informações continuam fora da blockchain.

- Escolha uma rede de teste e documente chainId, endereço do contrato, ABI e bloco inicial. Contrato, rede e explorador precisam apontar para o mesmo ambiente.

- Mapeie eventos para frases em português: emissão, transferência, bloqueio e resgate. ERC-20 oferece Transfer e Approval; bloqueio e certas etapas de resgate podem precisar de eventos próprios.

- Monte a linha do tempo com identificadores estáveis. Em uma indexação, considere hash da transação e índice do log, confirme o bloco e trate eventos repetidos e reorganizações.

## Dados e materiais para preparar

- Prepare carteiras de teste com saldo zero, recebimento, transferência e operação bloqueada. Inclua ABI, endereços públicos e instruções para reproduzir; nunca publique chaves privadas.

- Crie um mapa com nome do evento, campos, unidade, frase traduzida e link da evidência. Use transações reais da testnet no resultado; dados inventados servem apenas para desenvolver a interface.

- Documente decimals e a diferença entre unidades mínimas e quantidade exibida. Um saldo de 1000000 pode representar uma cota se decimals for 6.

- No nível de oráculo, registre preço, moeda, data da atualização e origem fictícia. Mostre quando o valor está desatualizado; preço publicado não constitui prova de lastro.

## O mesmo evento, duas camadas de leitura

Em uma emissão de teste, Transfer da carteira zero para a carteira do participante pode ser traduzido como “Você recebeu 100 cotas emitidas neste contrato”. Ao expandir, aparecem rede, contrato, quantidade, data e transação. A interface não deve concluir, só a partir desse evento, que houve pagamento ou que os ativos de lastro foram auditados.

## Como testar

- Compare saldo lido do contrato com saldo reconstruído pelos eventos; sinalize divergência.

- Teste endereço inválido, rede errada, carteira sem eventos, RPC indisponível e metadado ausente. Zero e erro de consulta não são a mesma resposta.

- Verifique a ordenação quando há vários eventos no mesmo bloco e se uma consulta repetida duplica a linha do tempo.

- Peça a uma pessoa que encontre uma movimentação no explorador sem ajuda e explique o que conseguiu confirmar.

## Referências comentadas

- [Ethereum · Anatomia de contratos](https://ethereum.org/developers/docs/smart-contracts/anatomy) — Inglês. Leia estado, funções e eventos para identificar quais informações sua interface pode consultar e quais precisam de outra fonte.

- [Ethereum · ERC-20](https://eips.ethereum.org/EIPS/eip-20) — Inglês. Leia métodos de saldo e transferência, aprovação de gastos e eventos. É uma interface técnica; por si só, não comprova lastro, direitos jurídicos nem autorização regulatória.

- [OpenZeppelin · Controle de acesso](https://docs.openzeppelin.com/contracts/5.x/access-control) — Inglês. Compare permissões por proprietário e por papel. Identifique quem pode emitir, bloquear ou alterar regras, e fixe a versão da biblioteca usada no projeto.

## Termos para aprofundar

- ERC-20 Transfer events decimals

- event logs indexer chain reorganization

- testnet block explorer contract verification


Pesquisa e revisão: 28/10/2026. Referências externas podem mudar.

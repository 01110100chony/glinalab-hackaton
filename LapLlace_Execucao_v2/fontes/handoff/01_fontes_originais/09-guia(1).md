# 09 · Transferência que só passa se puder

Materiais de apoio: roteiros, testes e referências sugeridos. As entregas exigidas continuam na aba Enunciado. Ferramentas são opcionais; use dados sintéticos, respeite as licenças das fontes e registre as versões consultadas.

Mostrar que uma transferência só é executada quando as regras são satisfeitas, mesmo fora da interface do site.

## Por onde começar

- Escreva as quatro regras e sua ordem de avaliação antes do contrato. Defina remetente, destinatário, jurisdição fictícia, carência e limite de concentração com unidades e fronteiras claras.

- Faça o contrato verificar as regras nos caminhos relevantes, inclusive transferências delegadas. Esconder um botão não impede alguém de chamar o contrato diretamente.

- Modele o mercado secundário: oferta, aceite, cancelamento, expiração e liquidação. Revalide as condições no momento da execução, pois a aprovação de uma carteira pode ter mudado.

- Separe preço, custo e elegibilidade. O usuário deve entender tanto a conta quanto o motivo de uma operação negada. Não trate implementação de um padrão como certificação regulatória.

## Dados e materiais para preparar

- Monte carteiras TESTE aprovadas, não aprovadas, revogadas, em carência e de jurisdição não permitida. A lista pública pode conter endereços e estados técnicos, sem documentos ou dados pessoais.

- Crie uma matriz de decisões com entrada, regra acionada, código e mensagem amigável. Inclua casos em que mais de uma regra falha.

- Defina preço fictício, spread, penalidade e quem paga cada custo. Publique uma memória de cálculo e estados da oferta para que outra equipe reproduza.

- No nível de lastro, modele uma atestação fictícia com emissor, data, validade e quantidade. Explique a fonte de confiança e o que acontece se a atestação expirar.

## Uma aprovação pode mudar entre oferta e aceite

A carteira A anuncia 20 cotas. B está aprovada quando vê a oferta, mas sua aprovação é revogada antes do aceite. A execução deve recusar a liquidação e manter saldos consistentes. O motivo exibido é “A carteira compradora precisa de nova aprovação”, com orientação de revisão, sem expor documentos do participante.

## Como testar

- Teste cada regra isolada e em combinação, incluindo exatamente o limite e um valor acima. Verifique carência antes, no instante e depois da liberação.

- Chame diretamente transfer e transferFrom no ambiente de teste; confirme que a política não é contornável por outro caminho.

- Tente liquidar a mesma oferta duas vezes e simule aceites concorrentes, cancelamento e aprovação revogada. Nunca devem surgir cotas extras.

- Defina invariantes: conservação de saldo em transferências, oferta liquidada no máximo uma vez e destinatário elegível em toda transferência válida. Fuzzing explora sequências de ações, não apenas valores soltos.

## Referências comentadas

- [Ethereum · ERC-3643](https://eips.ethereum.org/EIPS/eip-3643) — Inglês. Explore registro de identidade e interface de compliance como referência para transferências com restrições. O time pode escolher outra arquitetura se demonstrar as regras do desafio.

- [Ethereum · ERC-20](https://eips.ethereum.org/EIPS/eip-20) — Inglês. Leia métodos de saldo e transferência, aprovação de gastos e eventos. É uma interface técnica; por si só, não comprova lastro, direitos jurídicos nem autorização regulatória.

- [OpenZeppelin · Controle de acesso](https://docs.openzeppelin.com/contracts/5.x/access-control) — Inglês. Compare permissões por proprietário e por papel. Identifique quem pode emitir, bloquear ou alterar regras, e fixe a versão da biblioteca usada no projeto.

- [Foundry · Guias de testes](https://www.getfoundry.sh/guides/index.html) — Inglês. Abra o guia de Invariant Testing para estudar sequências de operações e propriedades persistentes. É uma opção de ferramenta para os testes avançados.

## Termos para aprofundar

- ERC-3643 identity registry compliance transfer

- smart contract invariant testing transferFrom

- mercado secundário liquidação concorrência


Pesquisa e revisão: 28/10/2026. Referências externas podem mudar.

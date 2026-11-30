# 08 · Do Pix à cota em 60 segundos

Materiais de apoio: roteiros, testes e referências sugeridos. As entregas exigidas continuam na aba Enunciado. Ferramentas são opcionais; use dados sintéticos, respeite as licenças das fontes e registre as versões consultadas.

Unir uma jornada simples a um processamento consistente: cada pagamento simulado pode gerar a posição uma única vez.

## Por onde começar

- Desenhe a experiência em linguagem comum: entrar, informar valor, confirmar pagamento simulado e ver recibo. Reserve a explicação técnica para uma camada de detalhes.

- Modele estados separados para cobrança, confirmação, emissão e recibo. Uma tela de sucesso só aparece depois da confirmação da operação correspondente.

- A API Pix oficial serve de referência para mensagens e identificadores; crie um provedor simulado local. Documentação pública não dá acesso ao arranjo Pix nem dispensa contratação de um provedor em produção.

- Planeje idempotência e recuperação: identificador único do pagamento, gravação durável do processamento e reconciliação com a transação. Não dependa só de uma variável em memória.

## Dados e materiais para preparar

- Crie uma cobrança DEMO com txid, valor, estado e vencimento fictícios. Use QR de demonstração sem chave ou instrução de pagamento real.

- Prepare eventos de webhook: confirmado, repetido, fora de ordem, valor divergente e assinatura inválida. O simulador deve deixar explícito como autentica esses eventos.

- Use contrato e carteiras de testnet, com ambiente, dependências e instruções de execução documentados. Nenhuma chave privada pode ficar no repositório.

- Prepare recibo com id do pagamento simulado, valor, quantidade, estado, rede e transação. Defina início e fim da medição dos 60 segundos para que o vídeo seja verificável.

## Um webhook repetido não pode repetir a compra

O evento DEMO-PAG-001 informa R$ 100 confirmados. O processamento emite 10 cotas fictícias e salva a transação. O mesmo evento chega novamente: a API devolve o estado já registrado, sem emitir mais 10 cotas. Se a emissão foi enviada e a rede caiu antes da resposta, a solução reconcilia a transação antes de tentar outra emissão.

## Como testar

- Dispare duas confirmações simultâneas e repita após reiniciar o servidor. Verifique uma única emissão e um único recibo lógico.

- Teste webhook falso, pagamento vencido, valor incorreto, rede indisponível e transação rejeitada. Nenhum deve virar sucesso silencioso.

- Explique a autorização antes de qualquer assinatura e mostre o que acontece na perda de acesso. Passkey autentica a pessoa; a estratégia de custódia ainda precisa ser definida.

- No nível avançado, explicite que Pix e blockchain não compartilham uma única transação de banco de dados. Delimite o que é atômico no ambiente simulado e como falhas entre sistemas são reconciliadas.

## Referências comentadas

- [Banco Central · API Pix](https://github.com/bacen/pix-api) — Português. Explore a especificação e os exemplos para modelar cobranças e notificações no simulador. Registre a versão consultada; não conecte pagamentos reais na demonstração.

- [Stripe · Requisições idempotentes](https://docs.stripe.com/api/idempotent_requests) — Inglês. Use o conceito de repetir uma requisição sem duplicar seu efeito. É referência de desenho de API, não uma indicação para usar Stripe como integração Pix.

- [W3C · Web Authentication](https://www.w3.org/TR/webauthn-2/) — Inglês. Consulte o modelo de credenciais de chave pública para login. Avalie origem, desafio e verificação no servidor ao escolher uma implementação de passkeys.

## Termos para aprofundar

- API Pix webhook txid simulador

- idempotência pagamentos reconciliação outbox

- WebAuthn passkeys recuperação de conta


Pesquisa e revisão: 28/10/2026. Referências externas podem mudar.
